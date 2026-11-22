import { describe, expect, it } from "vitest";
import {
  forgotPasswordSchema,
  loginSchema,
  readFields,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";

const valid = {
  fullName: "  Asha Rao ",
  email: "  Asha@Example.COM ",
  mobile: "98765 43210",
  password: "password1",
  confirmPassword: "password1",
  collegeName: "  Government College of Pharmacy ",
  city: " Pune ",
  state: "Maharashtra",
  referralCode: "  REF 1 ",
  acceptTerms: "on",
};

describe("registerSchema: the terms box (OQ-26)", () => {
  it("accepts a ticked box, which a browser sends as on", () => {
    expect(
      registerSchema.safeParse({ ...valid, acceptTerms: "on" }).success,
    ).toBe(true);
  });

  it.each([
    ["missing (an unticked box sends nothing)", undefined],
    ["empty", ""],
    ["off", "off"],
    ["true", "true"],
    ["On, in capitals", "ON"],
  ])("refuses a box that is %s, with a message on the box", (_label, value) => {
    const result = registerSchema.safeParse({ ...valid, acceptTerms: value });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.acceptTerms?.[0]).toMatch(
        /Accept the Terms/,
      );
    }
  });

  it("reports the box with the other errors, not instead of them", () => {
    const result = registerSchema.safeParse({
      ...valid,
      email: "nope",
      acceptTerms: undefined,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.flatten().fieldErrors;
      expect(fields.email).toBeDefined();
      expect(fields.acceptTerms).toBeDefined();
    }
  });
});

describe("registerSchema", () => {
  it("trims and normalises a valid registration", () => {
    const result = registerSchema.parse(valid);
    expect(result.fullName).toBe("Asha Rao");
    expect(result.email).toBe("asha@example.com");
    expect(result.mobile).toBe("+919876543210");
    expect(result.referralCode).toBe("REF 1");
  });

  it.each([
    ["+91 98765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["6000000000", "+916000000000"],
  ])("accepts mobile %s", (input, expected) => {
    expect(registerSchema.parse({ ...valid, mobile: input }).mobile).toBe(
      expected,
    );
  });

  it.each([
    "5876543210", // must start 6-9
    "987654321", // too short
    "98765432101", // too long
    "abcdefghij",
    "",
    "0987654321",
  ])("rejects mobile %j", (mobile) => {
    expect(registerSchema.safeParse({ ...valid, mobile }).success).toBe(false);
  });

  it("treats a blank or missing referral code as not provided", () => {
    expect(
      registerSchema.parse({ ...valid, referralCode: "   " }).referralCode,
    ).toBeUndefined();
    expect(
      registerSchema.parse({ ...valid, referralCode: undefined }).referralCode,
    ).toBeUndefined();
  });

  it("enforces password length of 8 to 72", () => {
    const short = { ...valid, password: "short1", confirmPassword: "short1" };
    const long = {
      ...valid,
      password: "a".repeat(73),
      confirmPassword: "a".repeat(73),
    };
    expect(registerSchema.safeParse(short).success).toBe(false);
    expect(registerSchema.safeParse(long).success).toBe(false);
  });

  it("counts the password limit in bytes, not characters", () => {
    const ok = "€".repeat(24); // 24 x 3 bytes = 72 bytes
    const tooLong = "€".repeat(25); // 75 bytes, only 25 characters
    expect(
      registerSchema.safeParse({ ...valid, password: ok, confirmPassword: ok })
        .success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({
        ...valid,
        password: tooLong,
        confirmPassword: tooLong,
      }).success,
    ).toBe(false);
  });

  it("reports a password mismatch on confirmPassword", () => {
    const result = registerSchema.safeParse({
      ...valid,
      confirmPassword: "different1",
    });
    expect(result.success).toBe(false);
    expect(
      result.error?.issues.some((i) => i.path[0] === "confirmPassword"),
    ).toBe(true);
  });

  it("rejects a bad email and a too-short name", () => {
    expect(registerSchema.safeParse({ ...valid, email: "nope" }).success).toBe(
      false,
    );
    expect(registerSchema.safeParse({ ...valid, fullName: "A" }).success).toBe(
      false,
    );
  });
});

describe("other auth schemas", () => {
  it("login accepts any non-empty password (no policy hints)", () => {
    expect(
      loginSchema.safeParse({ email: "a@b.co", password: "x" }).success,
    ).toBe(true);
    expect(
      loginSchema.safeParse({ email: "a@b.co", password: "" }).success,
    ).toBe(false);
  });

  it("forgot password normalises the email", () => {
    expect(forgotPasswordSchema.parse({ email: " A@B.co " }).email).toBe(
      "a@b.co",
    );
  });

  it("reset password needs matching passwords of at least 8 characters", () => {
    expect(
      resetPasswordSchema.safeParse({
        password: "password1",
        confirmPassword: "password2",
      }).success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({
        password: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({
        password: "password1",
        confirmPassword: "password1",
      }).success,
    ).toBe(true);
  });
});

describe("readFields", () => {
  it("reads only the requested string fields and ignores hidden ones", () => {
    const form = new FormData();
    form.set("email", "a@b.co");
    form.set("$ACTION_ID_abc", "x");
    form.set("file", new Blob(["x"]), "f.txt");
    const fields = readFields(form, ["email", "password", "file"]);
    expect(fields.email).toBe("a@b.co");
    expect(fields.password).toBeUndefined();
    expect(fields.file).toBeUndefined();
    expect("$ACTION_ID_abc" in fields).toBe(false);
  });
});

describe("registerSchema: student details (DEC-72)", () => {
  it("trims the college and city and keeps the chosen state", () => {
    const result = registerSchema.parse(valid);
    expect(result.collegeName).toBe("Government College of Pharmacy");
    expect(result.city).toBe("Pune");
    expect(result.state).toBe("Maharashtra");
  });

  it("collapses runs of spaces and line breaks to one space", () => {
    const result = registerSchema.parse({
      ...valid,
      collegeName: "  COP \n\t  Pune   East ",
      city: "New\r\n  Delhi",
    });
    expect(result.collegeName).toBe("COP Pune East");
    expect(result.city).toBe("New Delhi");
  });

  it.each(["collegeName", "city", "state"] as const)(
    "requires %s: missing, empty and blank are refused with a message on the field",
    (field) => {
      for (const value of [undefined, "", "   ", "\n"]) {
        const result = registerSchema.safeParse({ ...valid, [field]: value });
        expect(result.success, `${field}=${JSON.stringify(value)}`).toBe(false);
        if (!result.success) {
          expect(result.error.flatten().fieldErrors[field]?.length).toBe(1);
        }
      }
    },
  );

  it.each([
    ["two zero width spaces", "\u200B\u200B"],
    ["a word joiner and a zero width space", "\u2060\u200B"],
    ["a byte order mark and a zero width space", "\uFEFF\u200B"],
    ["a control character and a space", "\u0007 "],
  ])("refuses a college or city that shows nothing: %s", (_label, value) => {
    for (const field of ["collegeName", "city"] as const) {
      const result = registerSchema.safeParse({ ...valid, [field]: value });
      expect(result.success, `${field}`).toBe(false);
    }
  });

  it("removes zero width characters and turns control characters into a space", () => {
    const result = registerSchema.parse({
      ...valid,
      collegeName: "Pu\u200Bne\u2060 College",
      city: "Pu\u0000ne",
    });
    expect(result.collegeName).toBe("Pune College");
    expect(result.city).toBe("Pu ne");
  });

  it("keeps the joiner characters that some Indian scripts need", () => {
    // U+200D (joiner) and U+200C (non-joiner) change how a word is drawn; stripping
    // them would damage a real name, so only the characters that show nothing go.
    const result = registerSchema.parse({
      ...valid,
      city: "A\u200DB\u200CC",
    });
    expect(result.city).toBe("A\u200DB\u200CC");
  });

  it("replaces a lone surrogate, which the sign-up data could not carry", () => {
    const result = registerSchema.parse({ ...valid, city: "Pu\uD800ne" });
    expect(result.city).toBe("Pu\uFFFDne");
  });

  it("refuses a one-letter college or city", () => {
    expect(
      registerSchema.safeParse({ ...valid, collegeName: "A" }).success,
    ).toBe(false);
    expect(registerSchema.safeParse({ ...valid, city: "P" }).success).toBe(
      false,
    );
  });

  it("allows exactly 150 characters of college and 80 of city, and no more", () => {
    expect(
      registerSchema.safeParse({ ...valid, collegeName: "c".repeat(150) })
        .success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({ ...valid, collegeName: "c".repeat(151) })
        .success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({ ...valid, city: "y".repeat(80) }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({ ...valid, city: "y".repeat(81) }).success,
    ).toBe(false);
  });

  it("measures the length after the spaces are collapsed, as the database does", () => {
    // 150 letters with padding and doubled spaces is still 150 once normalised.
    const padded = `  ${"c".repeat(70)}   ${"c".repeat(79)}  `;
    const result = registerSchema.parse({ ...valid, collegeName: padded });
    expect(result.collegeName).toBe(`${"c".repeat(70)} ${"c".repeat(79)}`);
    expect(result.collegeName.length).toBe(150);
  });

  it.each([
    "Maharashtra",
    "Delhi",
    "Jammu and Kashmir",
    "Dadra and Nagar Haveli and Daman and Diu",
  ])("accepts the state %s", (state) => {
    expect(registerSchema.parse({ ...valid, state }).state).toBe(state);
  });

  it.each([
    "maharashtra", // the list is case-exact: the select sends the list's own spelling
    " Maharashtra",
    "Maharastra",
    "Atlantis",
    "Choose your state",
  ])("refuses the state %j", (state) => {
    const result = registerSchema.safeParse({ ...valid, state });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.state?.[0]).toBe(
        "Choose your state.",
      );
    }
  });

  it("reports the new fields with the other errors, not instead of them", () => {
    const result = registerSchema.safeParse({
      ...valid,
      email: "nope",
      collegeName: "",
      state: "",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.flatten().fieldErrors;
      expect(fields.email).toBeDefined();
      expect(fields.collegeName).toBeDefined();
      expect(fields.state).toBeDefined();
    }
  });
});
