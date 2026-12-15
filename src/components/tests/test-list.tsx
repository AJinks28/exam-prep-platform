import Link from "next/link";
import { Button } from "@/components/ui/button";
import { isPaper, testKindLabel, type TestType } from "@/lib/admin/test-rules";
import { testScopeLabel } from "@/lib/tests/rules";

export type ListedTest = {
  id: string;
  title: string;
  test_type: TestType;
  duration_minutes: number;
  question_count: number;
  difficulty: string | null;
  subjects: { name: string; is_previous_year: boolean } | null;
  chapters: { name: string } | null;
};

// One list of tests to start, used by the Tests page and by the Previous Year Papers
// page (DEC-81, DEC-84). A paper's line says what it is, not its chapter, which is the
// paper's own name again.
export function TestList({ tests }: { tests: readonly ListedTest[] }) {
  return (
    <ul className="space-y-3">
      {tests.map((test) => {
        const paper = isPaper(test);
        return (
          <li key={test.id} className="space-y-2 rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <Link
                  href={`/tests/${test.id}`}
                  className="font-medium underline-offset-4 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
                >
                  {test.title}
                </Link>
                <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-sm">
                  <span>{testKindLabel(test.test_type, paper)}</span>
                  {paper ? null : (
                    <span>
                      {testScopeLabel({
                        subjectName: test.subjects?.name ?? null,
                        chapterName: test.chapters?.name ?? null,
                      })}
                    </span>
                  )}
                  {test.difficulty ? (
                    <span className="capitalize">{test.difficulty}</span>
                  ) : null}
                  <span>{test.duration_minutes} min</span>
                  <span>{test.question_count} questions</span>
                </p>
              </div>
              <Button asChild variant="outline" className="max-md:h-11">
                <Link href={`/tests/${test.id}`}>Details</Link>
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
