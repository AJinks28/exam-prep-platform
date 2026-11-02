import type { Metadata } from "next";
import Link from "next/link";
import { ImportPanel } from "@/components/admin/import-panel";
import { requireAdmin } from "@/lib/auth/require-user";

export const metadata: Metadata = { title: "Import questions" };

export default async function ImportQuestionsPage() {
  await requireAdmin();

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1">
        <Link
          href="/admin/questions"
          className="text-muted-foreground text-sm underline-offset-4 hover:underline"
        >
          All questions
        </Link>
        <h1 className="text-2xl font-semibold">Import questions</h1>
      </div>

      <section aria-labelledby="rules" className="space-y-3">
        <h2 id="rules" className="text-lg font-semibold">
          Before you upload
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            <a
              href="/admin/questions/import/template"
              className="underline"
              download
            >
              Download the template
            </a>{" "}
            (CSV, opens in Excel). One question per row, in the first sheet.
          </li>
          <li>
            Required columns: subject, chapter, question, option_a, option_b,
            correct_option (A to E), explanation, difficulty (easy, medium or
            hard). Optional: option_c, option_d, option_e, and status (draft or
            published; empty means published).
          </li>
          <li>
            Subjects and chapters must already exist and are matched by name,
            ignoring capital letters. Nothing is created by an import.
          </li>
          <li>
            Options are filled in order (no gap), and no two options may be the
            same. Plain text only.
          </li>
          <li>
            A question whose text already exists in the same chapter, or appears
            twice in the file, is reported and skipped.
          </li>
          <li>Up to 5,000 questions and 5 MB. Save CSV files as UTF-8.</li>
        </ul>
        <p className="text-muted-foreground text-sm">
          You see a preview with every problem first. Nothing is stored until
          you confirm, and the import is all or nothing for the rows that are
          valid.
        </p>
      </section>

      <ImportPanel />
    </div>
  );
}
