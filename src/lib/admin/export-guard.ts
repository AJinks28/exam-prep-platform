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
