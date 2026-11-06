import { z } from "zod";

// The shape student_dashboard_stats (migration 10) returns. Parsed rather than cast:
// the function is the database's, and a change to it must fail loudly here instead of
// showing wrong figures.
export const dashboardStatsSchema = z.object({
  attempted: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
  incorrect: z.number().int().nonnegative(),
  answered_questions: z.number().int().nonnegative(),
  published_questions: z.number().int().nonnegative(),
  subjects: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      answered: z.number().int().nonnegative(),
      total: z.number().int().nonnegative(),
    }),
  ),
  subscription: z.object({
    state: z.enum(["active", "expired", "none"]),
    ends_at: z.string().nullable(),
  }),
});

export type DashboardStats = z.infer<typeof dashboardStatsSchema>;
