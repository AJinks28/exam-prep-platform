import { requireAdmin } from "@/lib/auth/require-user";
import { TEMPLATE_FILE_NAME, templateCsv } from "@/lib/import/template";

// The downloadable template (section 13). Every admin page and action authorises
// for itself, and so does this route.
export async function GET() {
  await requireAdmin();
  return new Response(templateCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${TEMPLATE_FILE_NAME}"`,
      "Cache-Control": "no-store",
    },
  });
}
