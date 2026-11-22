import {
  adminClient,
  EMAIL_DOMAIN,
  EMAIL_PREFIX,
  NAME_PREFIX,
} from "./helpers/admin";
import { deleteUser, listAllUsers } from "./helpers/users";
import { deleteWorld, WORLD_DISPLAY_ORDER } from "./helpers/world";

// What is old enough to be left over from a run that died, not one still going: a second
// run started while the first is running must not delete the first one's data.
const OLDER_THAN_MS = 60 * 60 * 1000;

// Before the first test: sweep what a crashed or killed earlier run left behind. Only
// what the suite itself makes, and only what matches every mark it leaves: users
// e2e-...@example.test; subjects named "E2E ..." with the slug "e2e-..." and a display
// order at or above the suite's (the subjects the admin specs add through the pages come
// after it); plans named "E2E ...". One item that cannot be removed is reported and does
// not stop the others.
export default async function globalSetup() {
  const admin = adminClient();
  const cutoff = Date.now() - OLDER_THAN_MS;
  const problems: string[] = [];

  for (const user of await listAllUsers(admin)) {
    const email = user.email ?? "";
    const mine = email.startsWith(EMAIL_PREFIX) && email.endsWith(EMAIL_DOMAIN);
    if (!mine || new Date(user.created_at).getTime() > cutoff) continue;
    try {
      await deleteUser(admin, user.id);
    } catch (error) {
      problems.push(error instanceof Error ? error.message : "a user");
    }
  }

  const { data: subjects, error } = await admin
    .from("subjects")
    .select("id, slug, created_at")
    .like("name", `${NAME_PREFIX}%`)
    .like("slug", "e2e-%")
    .gte("display_order", WORLD_DISPLAY_ORDER);
  if (error) throw new Error(`sweeping subjects: ${error.code ?? "failed"}`);
  for (const subject of subjects) {
    if (new Date(subject.created_at).getTime() > cutoff) continue;
    try {
      await deleteWorld(admin, subject.id);
    } catch (failure) {
      problems.push(failure instanceof Error ? failure.message : "a subject");
    }
  }

  // A plan a spec added and a crashed run left. A plan that still has a payment or a
  // subscription cannot be deleted: the payments specs make both for a plan that can be
  // bought once (DEC-74), but the users they belong to were swept above, and their payments
  // and subscriptions with them, so the plan can go; one that cannot is reported.
  const { data: plans, error: plansError } = await admin
    .from("plans")
    .select("id, created_at")
    .like("name", `${NAME_PREFIX}%`);
  if (plansError)
    throw new Error(`sweeping plans: ${plansError.code ?? "failed"}`);
  for (const plan of plans) {
    if (new Date(plan.created_at).getTime() > cutoff) continue;
    const { error: planError } = await admin
      .from("plans")
      .delete()
      .eq("id", plan.id);
    if (planError) problems.push(`a plan: ${planError.code ?? "failed"}`);
  }

  // Blog posts a crashed run left (DEC-78): the suite titles every post "E2E <tag> ...".
  const posts = await admin
    .from("blog_posts")
    .delete()
    .like("title", `${NAME_PREFIX}%`)
    .lt("created_at", new Date(cutoff).toISOString());
  if (posts.error) problems.push(`blog posts: ${posts.error.code ?? "failed"}`);

  // Webhook events a crashed payments run left (they are not tied to a user): only the
  // ones with the suite's id prefix, and only older than an hour.
  const events = await admin
    .from("payment_events")
    .delete()
    .like("razorpay_event_id", "evt_e2e_%")
    .lt("processed_at", new Date(cutoff).toISOString());
  if (events.error)
    problems.push(`payment events: ${events.error.code ?? "failed"}`);

  if (problems.length > 0) {
    console.warn(
      `The sweep of an earlier run left ${problems.length} item(s): ${problems.join("; ")}`,
    );
  }
}
