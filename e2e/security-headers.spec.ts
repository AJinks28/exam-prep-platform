import { expect, test } from "@playwright/test";

// The security headers (section 9, W5-04): on pages, redirects and API errors alike, and
// nothing that names the framework. Before W5-04 they were checked by hand in Week 1 only.
// No login: it needs nothing but a running app.
const PATHS = [
  ["a public page", "/"],
  ["the login page", "/login"],
  ["a static page", "/terms"],
  ["a redirect to login", "/dashboard"],
  ["a redirect from the admin area", "/admin"],
  ["an API route refusing a GET", "/api/payments/create-order"],
  ["the webhook refusing a GET", "/api/webhooks/razorpay"],
  ["a page that does not exist", "/no-such-page-for-headers"],
] as const;

test.describe("security headers", () => {
  for (const [what, path] of PATHS) {
    test(`${what} (${path}) carries them and does not name the framework`, async ({
      request,
    }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      const headers = response.headers();
      expect(headers["x-content-type-options"], "nosniff").toBe("nosniff");
      expect(headers["referrer-policy"]).toBe(
        "strict-origin-when-cross-origin",
      );
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["strict-transport-security"]).toBe("max-age=2592000");
      // Not for every subdomain of the client's domain.
      expect(headers["strict-transport-security"]).not.toMatch(
        /includeSubDomains/i,
      );
      expect(headers["x-powered-by"]).toBeUndefined();
    });
  }

  test("a page for a signed-in area is never cached by a shared cache", async ({
    request,
  }) => {
    // /login and the homepage read cookies, so they are dynamic: no-store on both.
    for (const path of ["/", "/login", "/terms"]) {
      const response = await request.get(path);
      expect(response.headers()["cache-control"], path).toMatch(/no-store/);
    }
  });
});
