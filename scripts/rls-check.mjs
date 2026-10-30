// Runs the RLS proof against the linked Supabase project and turns its result into an
// exit code. supabase/tests/rls.sql always ends by raising an error so that nothing it
// creates is kept; PASS or FAIL is in that error's message. Development project only.
import { spawnSync } from "node:child_process";

const run = spawnSync(
  "npx",
  ["supabase", "db", "query", "--linked", "-f", "supabase/tests/rls.sql"],
  { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] },
);
const output = `${run.stdout}${run.stderr}`;
const result = output.match(/(PASS|FAIL):[^\\"\n]*/);

if (!result) {
  console.error("RLS check could not run (no PASS or FAIL in the output):");
  console.error(output.slice(0, 600));
  process.exit(2);
}
console.log(result[0]);
process.exit(result[1] === "PASS" ? 0 : 1);
