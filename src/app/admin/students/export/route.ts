import { exportFileName, studentsCsv } from "@/lib/admin/students-csv";
import { exportStudents } from "@/lib/admin/load-people";
import { parseStudentParams } from "@/lib/admin/people-list";
import { requireAdmin } from "@/lib/auth/require-user";

// The download of the students the list shows (DEC-75): every student that matches the
// same search and filters, not one page. Every admin page and action authorises for itself,
// and so does this route; the SQL function checks that the id is an admin's and writes the
// log row of the download in the same call, so a download cannot skip the record. The file
// holds personal data: never cached.
export async function GET(request: Request) {
  const admin = await requireAdmin();
  const params = parseStudentParams(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  // The list's page number means nothing here: the file is everything that matches.
  const { rows } = await exportStudents(admin.id, params);
  return new Response(studentsCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName()}"`,
      "Cache-Control": "no-store",
    },
  });
}
