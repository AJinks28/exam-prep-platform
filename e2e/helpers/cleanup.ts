// Runs every clean-up step even if one fails, then throws once with what failed: one
// step that cannot finish (a row someone else started using) must not leave the rest
// of what a run made behind. The messages are codes only.
export async function runAll(steps: readonly (() => Promise<void>)[]) {
  const failures: string[] = [];
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : "failed");
    }
  }
  if (failures.length > 0) {
    throw new Error(`clean-up did not finish: ${failures.join("; ")}`);
  }
}
