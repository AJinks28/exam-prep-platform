import type { Browser, Page, Response } from "@playwright/test";
import type { TestUser } from "./users";

export async function login(
  page: Page,
  user: Pick<TestUser, "email" | "password">,
) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Log in" }).click();
}

// Logs in and waits until the app has taken the user to their own area.
export async function loginAndLand(
  page: Page,
  user: Pick<TestUser, "email" | "password">,
) {
  await login(page, user);
  await page.waitForURL(/\/(dashboard|admin)(\/|\?|$)/);
}

// Logs out and waits until it is done (the home page or the login page). Navigating
// somewhere else right after the click would race the redirect of the logout.
export async function logout(page: Page) {
  await page.getByRole("button", { name: "Log out" }).click();
  await page.waitForURL(
    (url) => url.pathname === "/" || url.pathname === "/login",
  );
}

// A fresh browser context (its own cookies: another device) with the user logged in.
export async function openSession(browser: Browser, user: TestUser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAndLand(page, user);
  return { context, page };
}

// Everything the browser receives from now on, as text: documents (with the data the
// framework puts in them) and the answers of server actions. For the leak audits: the
// DOM alone would miss what is sent but not shown.
export function collectResponses(page: Page) {
  const pending: Promise<void>[] = [];
  const bodies: string[] = [];
  const onResponse = (response: Response) => {
    const type = response.headers()["content-type"] ?? "";
    if (!/text|json|x-component/.test(type)) return;
    pending.push(
      response.text().then(
        (text) => {
          bodies.push(text);
        },
        // A redirect has no body to read.
        () => undefined,
      ),
    );
  };
  page.on("response", onResponse);
  return {
    // Everything received so far, while collecting goes on.
    async snapshot() {
      await Promise.all(pending);
      return [...bodies];
    },
    async stop() {
      page.off("response", onResponse);
      await Promise.all(pending);
      return bodies;
    },
  };
}

// The numbers of the questions whose explanation text appears in these texts.
export function markersIn(texts: readonly string[], marker: string): number[] {
  const found = new Set<number>();
  const pattern = new RegExp(`${marker} #(\\d+)`, "g");
  for (const text of texts) {
    for (const match of text.matchAll(pattern)) found.add(Number(match[1]));
  }
  return [...found].sort((a, b) => a - b);
}

// Which question of the world a page is showing, read from its text.
export async function shownQuestion(page: Page, tag: string): Promise<number> {
  const text = await page.locator("main").innerText();
  const match = text.match(new RegExp(`E2E ${tag} question (\\d+)`));
  if (!match) throw new Error("no question of the test content is on the page");
  return Number(match[1]);
}
