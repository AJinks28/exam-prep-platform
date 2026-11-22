import { describe, expect, it } from "vitest";
import {
  CSV_HEADER,
  csvField,
  exportFileName,
  exportSchema,
  istDate,
  neutralise,
  studentsCsv,
  type ExportRow,
} from "@/lib/admin/students-csv";

const row: ExportRow = {
  full_name: "Asha Rao",
  email: "asha@example.com",
  mobile: "+919876543210",
  college_name: "Govt College of Pharmacy",
  city: "Pune",
  home_state: "Maharashtra",
  joined: "2026-11-20T20:00:00.000Z", // 01:30 on the 21st in India
  plan_name: "Monthly",
  plan_state: "active",
  plan_starts_at: "2026-11-21T00:00:00.000Z",
  plan_ends_at: "2026-12-21T00:00:00.000Z",
  referral_code_used: "REF1",
};

describe("neutralise: a spreadsheet must not run a student's text as a formula (DEC-75)", () => {
  it.each([
    '=HYPERLINK("http://evil","x")',
    "+SUM(1,1)",
    "-2+3",
    "@SUM(A1)",
    "\tcmd",
    "\rcmd",
  ])("puts a quote in front of %j", (value) => {
    expect(neutralise(value)).toBe(`'${value}`);
  });

  it.each([
    "Pune",
    "a=b",
    "1+1",
    "x-y",
    "o@example.com",
    " =spaced",
    "'quoted",
    "",
  ])("leaves %j alone", (value) => {
    expect(neutralise(value)).toBe(value);
  });
});

describe("csvField", () => {
  it("quotes a field with a comma, a quote or a line break, and doubles a quote", () => {
    expect(csvField("College, Pune")).toBe('"College, Pune"');
    expect(csvField('The "Best" College')).toBe('"The ""Best"" College"');
    expect(csvField("two\nlines")).toBe('"two\nlines"');
    expect(csvField("two\r\nlines")).toBe('"two\r\nlines"');
  });

  it("quotes a field with a space at either end, so it is kept", () => {
    expect(csvField(" lead")).toBe('" lead"');
    expect(csvField("trail ")).toBe('"trail "');
  });

  it("leaves a plain field bare and a missing one empty", () => {
    expect(csvField("Pune")).toBe("Pune");
    expect(csvField(null)).toBe("");
    expect(csvField(undefined)).toBe("");
  });

  it("neutralises first and then quotes, so a formula with a comma is both", () => {
    expect(csvField("=A1,B1")).toBe(`"'=A1,B1"`);
  });
});

describe("istDate", () => {
  it("is the day in India, not in UTC", () => {
    expect(istDate("2026-11-20T20:00:00.000Z")).toBe("2026-11-21");
    expect(istDate("2026-11-21T00:00:00.000Z")).toBe("2026-11-21");
    expect(istDate("2026-11-21T18:29:59.000Z")).toBe("2026-11-21");
    expect(istDate("2026-11-21T18:30:00.000Z")).toBe("2026-11-22");
  });

  it("is empty for nothing", () => {
    expect(istDate(null)).toBe("");
  });
});

describe("studentsCsv", () => {
  const text = studentsCsv([row]);
  const lines = text.slice(1).split("\r\n");

  it("starts with the byte order mark, so Excel reads Unicode", () => {
    expect(text.charCodeAt(0)).toBe(0xfeff);
  });

  it("has the header, one line a student, CRLF between lines and one at the end", () => {
    expect(lines[0]).toBe(CSV_HEADER.join(","));
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe("");
  });

  it("puts each value in its own column, with distinct values so a swap shows", () => {
    // The mobile starts with a plus: it is neutralised like any cell that starts with one.
    expect(lines[1]).toBe(
      "Asha Rao,asha@example.com,'+919876543210,Govt College of Pharmacy,Pune,Maharashtra,2026-11-21,Monthly,Active,2026-11-21,2026-12-21,REF1",
    );
  });

  it("says No plan and Not active in words, with empty plan cells for a student with no plan", () => {
    const none = studentsCsv([
      {
        ...row,
        plan_name: null,
        plan_state: "none",
        plan_starts_at: null,
        plan_ends_at: null,
      },
    ]).split("\r\n")[1];
    expect(none).toContain(",No plan,,");
    const ended = studentsCsv([{ ...row, plan_state: "ended" }]).split(
      "\r\n",
    )[1];
    expect(ended).toContain(",Not active,");
  });

  it("writes missing details as empty cells, not the word null", () => {
    const sparse = studentsCsv([
      {
        ...row,
        college_name: null,
        city: null,
        home_state: null,
        referral_code_used: null,
        email: null,
        mobile: null,
      },
    ]).split("\r\n")[1];
    expect(sparse).not.toMatch(/null/i);
    expect(sparse.split(",")).toHaveLength(CSV_HEADER.length);
  });

  it("neutralises a formula typed as a college name, and keeps a comma inside one column", () => {
    const hostile = studentsCsv([
      {
        ...row,
        college_name: '=HYPERLINK("http://evil","x")',
        city: "Pune, East",
      },
    ]).split("\r\n")[1];
    expect(hostile).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(hostile).toContain('"Pune, East"');
  });

  it("neutralises a name that starts with a minus or an at sign", () => {
    expect(studentsCsv([{ ...row, full_name: "-Name" }])).toContain(
      "\r\n'-Name,",
    );
    expect(studentsCsv([{ ...row, full_name: "@Name" }])).toContain(
      "\r\n'@Name,",
    );
  });

  it("keeps Indian-script text as it is", () => {
    expect(
      studentsCsv([{ ...row, full_name: "आशा राव", city: "पुणे" }]),
    ).toContain("आशा राव,");
  });

  it("is only the header for no students", () => {
    expect(studentsCsv([])).toBe(`\uFEFF${CSV_HEADER.join(",")}\r\n`);
  });
});

describe("exportFileName", () => {
  it("is students-<the day in India>.csv", () => {
    expect(exportFileName(new Date("2026-11-20T20:00:00.000Z"))).toBe(
      "students-2026-11-21.csv",
    );
  });
});

describe("exportSchema: the function's answer is checked on arrival", () => {
  it("accepts what the function returns and refuses another shape", () => {
    expect(exportSchema.safeParse({ count: 1, rows: [row] }).success).toBe(
      true,
    );
    expect(
      exportSchema.safeParse({
        count: 1,
        rows: [{ ...row, plan_state: "paused" }],
      }).success,
    ).toBe(false);
    expect(exportSchema.safeParse({ rows: [] }).success).toBe(false);
  });
});
