import {
  adminClient,
  EMAIL_DOMAIN,
  EMAIL_PREFIX,
  NAME_PREFIX,
} from "./helpers/admin";
import { deleteUser, listAllUsers } from "./helpers/users";
import { deleteWorld } from "./helpers/world";

// Before the first test: sweep what a crashed or killed earlier run left behind. Only
// what the suite itself makes: users e2e-...@example.test and subjects named "E2E ...".
export default async function globalSetup() {
  const admin = adminClient();
  const users = await listAllUsers(admin);
  for (const user of users) {
    const email = user.email ?? "";
    if (email.startsWith(EMAIL_PREFIX) && email.endsWith(EMAIL_DOMAIN)) {
      await deleteUser(admin, user.id);
    }
  }
  const { data: subjects, error } = await admin
    .from("subjects")
    .select("id")
    .like("name", `${NAME_PREFIX}%`);
  if (error) throw new Error(`sweeping subjects: ${error.code ?? "failed"}`);
  for (const subject of subjects) await deleteWorld(admin, subject.id);
}
