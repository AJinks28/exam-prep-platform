import { describe, expect, it } from "vitest";
import {
  INDIAN_STATES,
  INDIAN_STATES_AND_UTS,
  INDIAN_UNION_TERRITORIES,
} from "@/lib/india-states";

// The profiles.state length check in migration 17.
const DB_STATE_MAX = 60;

describe("the list of Indian states and union territories (DEC-72)", () => {
  it("has the 28 states and the 8 union territories", () => {
    expect(INDIAN_STATES).toHaveLength(28);
    expect(INDIAN_UNION_TERRITORIES).toHaveLength(8);
    expect(INDIAN_STATES_AND_UTS).toHaveLength(36);
  });

  it("names the places a student is most likely to look for", () => {
    for (const name of [
      "Maharashtra",
      "Karnataka",
      "Tamil Nadu",
      "Uttar Pradesh",
      "Delhi",
      "Jammu and Kashmir",
      "Ladakh",
    ]) {
      expect(INDIAN_STATES_AND_UTS as readonly string[], name).toContain(name);
    }
  });

  it("has no duplicate, no stray space and nothing longer than the database allows", () => {
    expect(new Set(INDIAN_STATES_AND_UTS).size).toBe(
      INDIAN_STATES_AND_UTS.length,
    );
    for (const name of INDIAN_STATES_AND_UTS) {
      expect(name, name).toBe(name.trim());
      expect(name, name).not.toMatch(/\s{2,}/);
      expect(name.length, name).toBeLessThanOrEqual(DB_STATE_MAX);
    }
  });

  it("keeps each group alphabetical, so the select is easy to scan", () => {
    for (const group of [INDIAN_STATES, INDIAN_UNION_TERRITORIES]) {
      expect([...group]).toEqual([...group].sort((a, b) => a.localeCompare(b)));
    }
  });
});
