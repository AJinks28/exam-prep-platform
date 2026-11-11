import { randomBytes } from "node:crypto";
import { NAME_PREFIX, type Admin } from "./admin";

// The question content the tests run on: a subject and a chapter of their own, so the
// counts are exact whatever else is in the database, and a marker in every explanation
// so a test can tell whether an explanation reached the page (AC-TEST-07).
export type WorldQuestion = {
  id: string;
  n: number;
  stem: string;
  correct: "A" | "B" | "C" | "D";
  wrong: "A" | "B" | "C" | "D";
};

export type World = {
  tag: string;
  // The text in front of every explanation: `${marker} #${n}`.
  marker: string;
  subjectId: string;
  subjectName: string;
  chapterId: string;
  questions: WorldQuestion[];
};

// The display order that marks a subject as the suite's (the real ones are 1, 2, 3 ...).
export const WORLD_DISPLAY_ORDER = 1_000_000;

const CORRECT = ["B", "C", "A", "D", "B", "C", "A", "D"] as const;
const KEYS = ["A", "B", "C", "D"] as const;

function fail(
  what: string,
  error: { code?: string; message?: string } | null,
): never {
  throw new Error(`${what}: ${error?.code ?? error?.message ?? "failed"}`);
}

async function buildWorld(admin: Admin, count: number): Promise<World> {
  const tag = randomBytes(3).toString("hex");
  const subjectName = `${NAME_PREFIX}${tag}`;
  const { data: subject, error: subjectError } = await admin
    .from("subjects")
    .insert({
      name: subjectName,
      slug: `e2e-${tag}`,
      display_order: WORLD_DISPLAY_ORDER,
    })
    .select("id")
    .single();
  if (subjectError) fail("creating the subject", subjectError);
  const { data: chapter, error: chapterError } = await admin
    .from("chapters")
    .insert({
      subject_id: subject.id,
      name: `Chapter ${tag}`,
      display_order: 1,
    })
    .select("id")
    .single();
  if (chapterError) fail("creating the chapter", chapterError);

  const marker = `ZZEXPLAINZZ${tag}`;
  const difficulties = ["easy", "medium", "hard"] as const;
  const questions: WorldQuestion[] = [];
  for (let n = 1; n <= count; n += 1) {
    const correct = CORRECT[(n - 1) % CORRECT.length];
    const wrong = KEYS.find((key) => key !== correct) ?? "A";
    const stem = `E2E ${tag} question ${n}: which option is right?`;
    const { data: question, error } = await admin
      .from("questions")
      .insert({
        subject_id: subject.id,
        chapter_id: chapter.id,
        stem,
        options: KEYS.map((key) => ({
          key,
          text: `Option ${key} of question ${n}`,
        })),
        difficulty: difficulties[n % 3],
        status: "published",
      })
      .select("id")
      .single();
    if (error) fail(`creating question ${n}`, error);
    const solution = await admin.from("question_solutions").insert({
      question_id: question.id,
      correct_option: correct,
      explanation: `${marker} #${n}`,
    });
    if (solution.error)
      fail(`creating the key of question ${n}`, solution.error);
    questions.push({ id: question.id, n, stem, correct, wrong });
  }
  return {
    tag,
    marker,
    subjectId: subject.id,
    subjectName,
    chapterId: chapter.id,
    questions,
  };
}

// A failure halfway (a question that cannot be created) must not leave the subject and
// the questions made so far behind: the caller never gets the world to delete.
export async function createWorld(admin: Admin, count = 6): Promise<World> {
  try {
    return await buildWorld(admin, count);
  } catch (error) {
    const { data } = await admin
      .from("subjects")
      .select("id")
      .eq("display_order", WORLD_DISPLAY_ORDER)
      .like("slug", "e2e-%")
      .gte("created_at", new Date(Date.now() - 120_000).toISOString());
    for (const subject of data ?? []) {
      await deleteWorld(admin, subject.id).catch(() => undefined);
    }
    throw error;
  }
}

// A published subject test on the world's subject.
export async function createTest(
  admin: Admin,
  world: World,
  options: { questionCount?: number; minutes?: number } = {},
) {
  const { questionCount = 3, minutes = 10 } = options;
  const title = `${NAME_PREFIX}${world.tag} test`;
  const { data, error } = await admin
    .from("tests")
    .insert({
      title,
      test_type: "subject",
      subject_id: world.subjectId,
      duration_minutes: minutes,
      question_count: questionCount,
      is_published: true,
    })
    .select("id")
    .single();
  if (error) fail("creating the test", error);
  return { id: data.id, title };
}

// Tests first (attempts reference them), then the questions (their answers, bookmarks
// and reports go with them), the chapter and the subject. The users' attempts must be
// gone already: attempt_questions point at the questions.
export async function deleteWorld(admin: Admin, subjectId: string) {
  await admin.from("tests").delete().eq("subject_id", subjectId);
  await admin.from("questions").delete().eq("subject_id", subjectId);
  await admin.from("chapters").delete().eq("subject_id", subjectId);
  const { error } = await admin.from("subjects").delete().eq("id", subjectId);
  if (error) fail("deleting the subject", error);
}
