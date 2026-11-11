import { randomBytes } from "node:crypto";
import { EMAIL_DOMAIN, EMAIL_PREFIX, type Admin } from "./admin";

export type PlanState = "active" | "expired" | "none";

export type TestUser = {
  id: string;
  email: string;
  password: string;
  name: string;
  role: "student" | "admin";
};

const hex = (bytes = 4) => randomBytes(bytes).toString("hex");

// Generated per run, held in memory, never written anywhere.
export const newPassword = () =>
  `Pw-${randomBytes(9).toString("base64url")}-9A`;

function fail(
  what: string,
  error: { code?: string; message?: string } | null,
): never {
  // The code only: a message can carry what was submitted.
  throw new Error(`${what}: ${error?.code ?? error?.message ?? "failed"}`);
}

// A subscription of any shape, to test every way access can be present or absent: the
// status, and when it starts and ends relative to now (negative is the past).
export type SubscriptionShape = {
  status: "active" | "expired" | "cancelled";
  startsInMs: number;
  endsInMs: number;
};

const DAY_MS = 86_400_000;

async function clearPlan(admin: Admin, userId: string) {
  const dropped = await admin
    .from("subscriptions")
    .delete()
    .eq("user_id", userId);
  if (dropped.error) fail("clearing subscriptions", dropped.error);
  const refunded = await admin.from("payments").delete().eq("user_id", userId);
  if (refunded.error) fail("clearing payments", refunded.error);
}

async function insertSubscription(
  admin: Admin,
  userId: string,
  shape: SubscriptionShape,
) {
  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("id, price_paise")
    .eq("is_active", true)
    .order("display_order")
    .limit(1)
    .single();
  if (planError)
    fail("finding a plan (run supabase/seed.sql first)", planError);

  const { data: payment, error: paymentError } = await admin
    .from("payments")
    .insert({
      user_id: userId,
      plan_id: plan.id,
      razorpay_order_id: `e2e_${hex(8)}`,
      amount_paise: plan.price_paise,
      status: "paid",
      paid_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (paymentError) fail("creating a payment", paymentError);

  const { error } = await admin.from("subscriptions").insert({
    user_id: userId,
    plan_id: plan.id,
    payment_id: payment.id,
    status: shape.status,
    starts_at: new Date(Date.now() + shape.startsInMs).toISOString(),
    ends_at: new Date(Date.now() + shape.endsInMs).toISOString(),
  });
  if (error) fail("creating a subscription", error);
}

// Replaces whatever plan the user has with exactly this one.
export async function setSubscription(
  admin: Admin,
  userId: string,
  shape: SubscriptionShape,
) {
  await clearPlan(admin, userId);
  await insertSubscription(admin, userId, shape);
}

// A plan is a paid payment and the subscription it activated, dated so that
// has_active_subscription is true, or not. Replaces any plan the user has.
export async function setPlan(admin: Admin, userId: string, state: PlanState) {
  await clearPlan(admin, userId);
  if (state === "none") return;
  await insertSubscription(
    admin,
    userId,
    state === "active"
      ? { status: "active", startsInMs: -DAY_MS, endsInMs: 30 * DAY_MS }
      : { status: "active", startsInMs: -40 * DAY_MS, endsInMs: -3 * DAY_MS },
  );
}

export async function createUser(
  admin: Admin,
  options: {
    role?: "student" | "admin";
    plan?: PlanState;
    label?: string;
  } = {},
): Promise<TestUser> {
  const { role = "student", plan = "active", label = role } = options;
  const email = `${EMAIL_PREFIX}${label}-${hex()}${EMAIL_DOMAIN}`;
  const password = newPassword();
  const name = `E2E ${label}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: name,
      mobile: `+9190000${String(10_000 + Math.floor(Math.random() * 90_000))}`,
    },
  });
  if (error) fail("creating a user", error);
  const id = data.user.id;
  try {
    if (role === "admin") {
      const promoted = await admin
        .from("profiles")
        .update({ role: "admin" })
        .eq("id", id);
      if (promoted.error) fail("making an admin", promoted.error);
    } else {
      await setPlan(admin, id, plan);
    }
  } catch (error) {
    // The caller never gets the id, so it could not delete the user.
    await deleteUser(admin, id).catch(() => undefined);
    throw error;
  }
  return { id, email, password, name, role };
}

// Payments and subscriptions do not cascade from the user (financial records): they go
// first, or the user cannot be deleted.
export async function deleteUser(admin: Admin, userId: string) {
  for (const table of ["attempts", "subscriptions", "payments"] as const) {
    const cleared = await admin.from(table).delete().eq("user_id", userId);
    if (cleared.error) fail(`clearing ${table}`, cleared.error);
  }
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) fail("deleting a user", error);
}

// Every user, page by page: PostgREST and the auth API both stop at a page.
export async function listAllUsers(admin: Admin) {
  const users = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) fail("listing users", error);
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

// A reset link without sending email: the hashed token is opened at /auth/confirm.
export async function recoveryLink(
  admin: Admin,
  email: string,
): Promise<string> {
  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
  });
  if (error) fail("generating a recovery link", error);
  return `/auth/confirm?token_hash=${data.properties.hashed_token}&type=recovery`;
}
