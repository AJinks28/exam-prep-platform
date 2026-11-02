import { z } from "zod";
import { slugify } from "@/lib/admin/catalog";

export const idSchema = z.uuid();

const name = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(100, "Use at most 100 characters.");

export const chapterSchema = z.object({ name });

// The name also becomes the subject's URL slug, so it needs a letter or digit.
export const subjectSchema = z.object({
  name: name.refine((value) => slugify(value) !== "", {
    message: "Use at least one letter or number (A to Z, 0 to 9).",
  }),
  // Empty means no description; stored as null.
  description: z
    .string()
    .trim()
    .max(300, "Use at most 300 characters.")
    .transform((value) => (value === "" ? null : value)),
});

export const directionSchema = z.enum(["up", "down"]);

export const activeSchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true");
