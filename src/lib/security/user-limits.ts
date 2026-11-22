import { createRateLimiter } from "@/lib/security/rate-limit";

// Limits per signed-in student (W5-04, DEC-71), for the two things a student can repeat
// without end: starting a payment (every call makes a real Razorpay order and a payment
// row, RISK-26b) and reporting questions (each up to 1,000 characters, RISK-23a). Every
// call counts, valid or not, so a flood of bad requests is limited too. In one process,
// like the auth limits: a restart clears them.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const USER_LIMITS = {
  createOrder: { limit: 10, windowMs: 10 * MINUTE },
  report: { limit: 30, windowMs: HOUR },
  // An admin's downloads of student data (DEC-75): each is a large query and a log row.
  studentExport: { limit: 20, windowMs: HOUR },
} as const;

export function createUserLimits(now?: () => number) {
  const orders = createRateLimiter({ ...USER_LIMITS.createOrder, now });
  const reports = createRateLimiter({ ...USER_LIMITS.report, now });
  const exports = createRateLimiter({ ...USER_LIMITS.studentExport, now });
  return {
    createOrderAllowed: (userId: string) => orders.hit(userId).allowed,
    reportAllowed: (userId: string) => reports.hit(userId).allowed,
    studentExportAllowed: (userId: string) => exports.hit(userId).allowed,
  };
}

// The one the running server uses.
export const userLimits = createUserLimits();
