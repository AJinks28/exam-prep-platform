import { exportFileName, studentsCsv } from "@/lib/admin/students-csv";
import { exportStudents } from "@/lib/admin/load-people";
import { firstValues, parseStudentParams } from "@/lib/admin/people-list";
import {
  exportFailureAnswer,
  isRefusedFetchSite,
} from "@/lib/admin/export-guard";
import { requireAdmin } from "@/lib/auth/require-user";
import { userLimits } from "@/lib/security/user-limits";

// The download of the students the list shows (DEC-75): every student that matches the
// same search and filters, not one page. Every admin page and action authorises for itself,
// and so does this route; the SQL function checks that the id is an admin's and writes the
// log row of the download in the same call, so a download cannot skip the record. The file
// holds personal data: never cached.
export async function GET(request: Request) {
  const admin = await requireAdmin();
  // A GET that writes a log row and runs a large query: not from another site, and not
  // without limit (DEC-75).
  if (isRefusedFetchSite(request.headers.get("sec-fetch-site"))) {
    return new Response(
      "This download must be started from the students page.",
      {
        status: 403,
      },
    );
  }
  if (!userLimits.studentExportAllowed(admin.id)) {
    return new Response("Too many downloads. Try again later.", {
      status: 429,
    });
  }
  // The first value of a repeated key, as the page reads it, so the file holds what the
  // page showed. The page number means nothing here: the file is everything that matches.
  const params = parseStudentParams(
    firstValues(new URL(request.url).searchParams),
  );
  let rows;
  try {
    ({ rows } = await exportStudents(admin.id, params));
  } catch (error) {
    // A code only: never the text of an error, which can name a column or a value.
    console.error(
      "[admin:student-export]",
      error instanceof Error ? error.message : "unknown",
    );
    const answer = exportFailureAnswer(error);
    return new Response(answer.text, { status: answer.status });
  }
  return new Response(studentsCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName()}"`,
      "Cache-Control": "no-store",
    },
  });
}
