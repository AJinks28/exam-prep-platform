"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  confirmImport,
  previewImport,
  type ImportOutcome,
  type ImportPreview,
} from "@/app/admin/questions/import/actions";
import { MAX_FILE_BYTES } from "@/lib/import/limits";

const plural = (count: number, word: string) =>
  `${count.toLocaleString("en-IN")} ${word}${count === 1 ? "" : "s"}`;

// Upload, check, confirm (section 13). "Check file" stores nothing. "Import" sends the
// same file again and the server checks it again, so what is imported is always what
// the server has just validated, never what an earlier page said.
export function ImportPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function chooseFile(next: File | null) {
    setPreview(null);
    setOutcome(null);
    if (next && next.size > MAX_FILE_BYTES) {
      setFile(null);
      setError("The file is larger than 5 MB.");
      return;
    }
    setError(null);
    setFile(next);
  }

  function check() {
    if (!file) return;
    const data = new FormData();
    data.set("file", file);
    startTransition(async () => {
      const result = await previewImport(data);
      if (result.ok) {
        setPreview(result.data);
        setError(null);
      } else {
        setPreview(null);
        setError(result.error);
      }
    });
  }

  function importNow() {
    if (!file || !preview) return;
    const data = new FormData();
    data.set("file", file);
    data.set("expectedValid", String(preview.valid));
    startTransition(async () => {
      const result = await confirmImport(data);
      if (result.ok) {
        setOutcome(result.data);
        setPreview(null);
        setError(null);
        setFile(null);
        setInputKey((key) => key + 1);
      } else {
        // Whatever went wrong, the preview is out of date: ask for a new check.
        setPreview(null);
        setError(result.error);
      }
    });
  }

  if (outcome) {
    return (
      <div className="space-y-4">
        <Alert>
          <AlertDescription role="status">
            Imported {plural(outcome.imported, "question")}.
            {outcome.skipped > 0
              ? ` ${plural(outcome.skipped, "row")} with problems ${outcome.skipped === 1 ? "was" : "were"} skipped. Fix ${outcome.skipped === 1 ? "it" : "them"} in the file and upload the file again: the questions already imported are recognised and left out.`
              : ""}
          </AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-3">
          <Button asChild className="max-md:h-11">
            <Link href="/admin/questions">View the questions</Link>
          </Button>
          <Button
            variant="outline"
            className="max-md:h-11"
            onClick={() => setOutcome(null)}
          >
            Import another file
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="import-file">File (.csv or .xlsx, up to 5 MB)</Label>
        <Input
          key={inputKey}
          id="import-file"
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          disabled={pending}
          className="h-auto min-h-11 py-2 md:h-auto"
        />
      </div>

      <Button
        onClick={check}
        disabled={!file || pending}
        className="max-md:h-11"
      >
        {pending && !preview ? "Checking..." : "Check file"}
      </Button>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {preview ? (
        <section aria-labelledby="preview-heading" className="space-y-4">
          <h2 id="preview-heading" className="text-lg font-semibold">
            What the file contains
          </h2>
          <p role="status" className="text-sm">
            {plural(preview.total, "row")} read:{" "}
            <strong>
              {preview.valid.toLocaleString("en-IN")} ready to import
            </strong>
            {preview.invalid > 0
              ? `, ${plural(preview.invalid, "row")} with problems`
              : ""}
            .
            {preview.valid > 0
              ? ` ${preview.published.toLocaleString("en-IN")} will be published and ${preview.draft.toLocaleString("en-IN")} saved as draft.`
              : ""}
          </p>

          {preview.ignoredColumns.length > 0 ? (
            <p className="text-muted-foreground text-sm">
              Columns not used: {preview.ignoredColumns.join(", ")}.
            </p>
          ) : null}

          {preview.issueCount > 0 ? (
            <div className="space-y-2">
              <h3 className="font-medium">
                Problems ({preview.issueCount.toLocaleString("en-IN")})
              </h3>
              <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border text-sm">
                {preview.issues.map((issue, index) => (
                  <li key={index} className="space-y-0.5 p-2">
                    <span className="font-medium">
                      Row {issue.row}
                      {issue.column ? `, ${issue.column}` : ""}
                    </span>
                    <br />
                    <span className="text-destructive">{issue.message}</span>
                  </li>
                ))}
              </ul>
              {preview.issueCount > preview.issues.length ? (
                <p className="text-muted-foreground text-sm">
                  Showing the first{" "}
                  {preview.issues.length.toLocaleString("en-IN")}. Fix these and
                  check the file again to see the rest.
                </p>
              ) : null}
            </div>
          ) : null}

          {preview.sample.length > 0 ? (
            <div className="space-y-2">
              <h3 className="font-medium">
                First questions that will be imported
              </h3>
              <ul className="divide-y rounded-lg border text-sm">
                {preview.sample.map((row) => (
                  <li key={row.row} className="space-y-0.5 p-2">
                    <span className="text-muted-foreground">
                      Row {row.row}: {row.subject} / {row.chapter}
                    </span>
                    <br />
                    {row.question}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {preview.valid > 0 ? (
            <div className="space-y-2">
              <Button
                onClick={importNow}
                disabled={pending}
                className="max-md:h-11"
              >
                {pending
                  ? "Importing..."
                  : `Import ${plural(preview.valid, "question")}`}
              </Button>
              {preview.invalid > 0 ? (
                <p className="text-muted-foreground text-sm">
                  The {plural(preview.invalid, "row")} with problems will be
                  skipped.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm">
              Nothing can be imported yet. Fix the problems in the file and
              check it again.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
