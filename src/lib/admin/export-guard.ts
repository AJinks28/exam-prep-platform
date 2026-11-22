// Who may start a download of student data from where (DEC-75). The download is a GET that
// writes a log row and runs a large query, and the sign-in cookie is SameSite=Lax, so a page
// on another site could send an admin's browser to the address with a top-level navigation:
// it cannot read the file, but it would force a download, a log row and a query. A browser
// says where a request came from in Sec-Fetch-Site. Refused: another site, and a sibling
// site under the same domain. Allowed: this site (a click on the page's link), "none" (the
// address typed or opened from a bookmark) and no header at all (a client that does not send
// it: it still needs the admin's cookie).
export function isRefusedFetchSite(secFetchSite: string | null): boolean {
  return secFetchSite === "cross-site" || secFetchSite === "same-site";
}

// What the download answers when the export fails. A refusal because too many students
// match (the SQL raises 22023 above 50,000) says so and how to fix it; anything else is a
// plain failure, never a page with an error trace and never the text of the error.
export function exportFailureAnswer(error: unknown): {
  status: number;
  text: string;
} {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("22023")) {
    return {
      status: 422,
      text: "Too many students match to download at once. Narrow the filters and try again.",
    };
  }
  return {
    status: 500,
    text: "The students could not be downloaded. Please try again.",
  };
}
