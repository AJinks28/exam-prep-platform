import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { signUpData } from "@/lib/auth/signup-data";

const input = {
  fullName: "Name value",
  mobile: "Mobile value",
  collegeName: "College value",
  city: "City value",
  state: "State value",
  referralCode: "Referral value",
};

// A migration that defines the function, however its name and parentheses are spaced.
const DEFINES_THE_TRIGGER_FUNCTION =
  /create (or replace )?function public\.handle_new_user\s*\(\s*\)/i;

// The newest migration that defines the signup trigger's function: the one that is live.
function liveTriggerSql(): string {
  const dir = join(process.cwd(), "supabase/migrations");
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const defining = files.filter((name) =>
    DEFINES_THE_TRIGGER_FUNCTION.test(readFileSync(join(dir, name), "utf-8")),
  );
  expect(defining.length).toBeGreaterThan(0);
  return readFileSync(join(dir, defining[defining.length - 1]), "utf-8");
}

describe("finding the live trigger function", () => {
  it.each([
    "create function public.handle_new_user()",
    "create or replace function public.handle_new_user()",
    "CREATE OR REPLACE FUNCTION public.handle_new_user ()",
    "create or replace function public.handle_new_user( )",
    "create or replace function public.handle_new_user\n()",
  ])("recognises %j", (sql) => {
    expect(DEFINES_THE_TRIGGER_FUNCTION.test(sql)).toBe(true);
  });

  it.each([
    "revoke all on function public.handle_new_user() from public",
    "create trigger t execute function public.handle_new_user()",
    "create or replace function public.handle_new_user_other()",
  ])("does not mistake %j for a definition", (sql) => {
    expect(DEFINES_THE_TRIGGER_FUNCTION.test(sql)).toBe(false);
  });
});

describe("signUpData (DEC-72)", () => {
  it("puts each field under its own key, with distinct values so a swap shows", () => {
    expect(signUpData(input)).toEqual({
      full_name: "Name value",
      mobile: "Mobile value",
      college_name: "College value",
      city: "City value",
      state: "State value",
      referral_code: "Referral value",
    });
  });

  it("sends an empty string, not undefined, when there is no referral code", () => {
    expect(
      signUpData({ ...input, referralCode: undefined }).referral_code,
    ).toBe("");
  });

  it("uses only keys that the live signup trigger reads, and reads all of them", () => {
    const sql = liveTriggerSql();
    for (const key of Object.keys(signUpData(input))) {
      expect(sql, `the trigger does not read ${key}`).toContain(
        `raw_user_meta_data ->> '${key}'`,
      );
    }
    // The other direction: a key the trigger reads but this never sends is dead code.
    const read = [...sql.matchAll(/raw_user_meta_data ->> '([a-z_]+)'/g)].map(
      (match) => match[1],
    );
    expect(new Set(read)).toEqual(new Set(Object.keys(signUpData(input))));
  });
});
