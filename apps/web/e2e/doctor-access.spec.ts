import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { farosFile, mailsTo, seedEntries, wipeServer, withCloudSync } from "./helpers/doctor";

/**
 * Doctor access from both sides: the owner in the app, the doctor in a
 * browser of their own that has no login and no app data. The emails are
 * read from the file the test server writes them to.
 *
 * Needs a signed-in owner and a database, so it runs where the sync specs run.
 */

base.skip(!process.env.NEON_AUTH_TEST_EMAIL || !process.env.DATABASE_URL, "needs a login and a database");
// One after the other, so that the clean-up comes after the last test.
base.describe.configure({ mode: "default" });
base.afterAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL: baseURL!, storageState: "playwright/.auth/user.json" });
  await wipeServer(request);
  await request.dispose();
});

interface Fixtures {
  /** A different doctor's address per test. */
  email: string;
  care: Locator;
  doctor: Page;
}
const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the pattern to find what a fixture needs.
  email: async ({}, use) => use(`doctor-${randomUUID()}@example.com`),
  care: async ({ page, context }, use) => {
    await seedEntries(page);
    await withCloudSync(context);
    await page.goto("/care");
    const care = page.getByRole("region", { name: "Care", exact: true });
    await expect(care.getByRole("heading", { name: "Who can see your logs" })).toBeVisible();
    await use(care);
  },
  doctor: async ({ browser }, use) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      storageState: { cookies: [], origins: [] },
      // Every doctor calls from an address of their own: requests are counted per address.
      extraHTTPHeaders: { "x-forwarded-for": `10.0.${randomInt(256)}.${randomInt(256)}` },
    });
    await use(await context.newPage());
    await context.close();
  },
});

const CODE = "4827-1950";
/** As it is typed: the dash is drawn. */
const digits = (code: string) => code.replace("-", "");
/** The tests share one owner, so each doctor has a name of their own. */
const nameOf = (email: string) => `Dr ${email.slice(7, 15)}`;

/** Fills in the form and gives access. Returns the link. */
async function giveAccess(page: Page, care: Locator, email: string, metrics: readonly string[] | "all", emailCode = true): Promise<string> {
  await care.getByRole("button", { name: "Add a doctor" }).click();
  await care.getByLabel("Doctor or practice").fill(nameOf(email));
  await care.getByLabel("Their email").fill(email);
  await care.getByLabel("Code", { exact: true }).fill(digits(CODE));
  await care.getByLabel("Your name, as they know you").fill("Sam Patient");
  if (!emailCode) await care.getByLabel("Put the code in the email").click();
  await care.getByLabel("Note (optional)").fill("Please look at Monday afternoon.");
  await care.getByLabel("Logs from").fill("2026-01-12");
  await care.getByLabel("Logs to").fill("2026-01-13");
  await care.getByRole("button", { name: "Filter" }).click();
  const filter = page.getByRole("dialog", { name: "Filter" });
  if (metrics === "all") await filter.getByRole("button", { name: "Select all" }).click();
  else for (const metric of metrics) await filter.getByRole("button", { name: new RegExp(`^${metric}, \\d+ records?$`) }).click();
  await filter.getByRole("button", { name: "Apply filter" }).click();
  await care.getByRole("button", { name: "Give access" }).click();
  const link = care.getByTestId("care-link");
  await expect(link).toContainText("/shared#");
  await expect(care.getByTestId("care-code")).toHaveText(CODE);
  return link.innerText();
}

async function askForEmail(doctor: Page, link: string, email: string, code = CODE): Promise<void> {
  await doctor.goto(link);
  await doctor.getByLabel("Your email").fill(email);
  await doctor.getByLabel("Code").fill(digits(code));
  await doctor.getByRole("button", { name: "Email me the link" }).click();
}

async function signIn(doctor: Page, link: string, email: string): Promise<string> {
  await askForEmail(doctor, link, email);
  await expect(doctor.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = mailsTo(email).at(-1)!;
  await doctor.goto(url);
  await doctor.getByRole("button", { name: "Open the record" }).click();
  await expect(doctor.getByRole("button", { name: "Sign out" })).toBeVisible();
  return url;
}

/** The doctor's card in the list. */
const cardOf = (care: Locator, email: string) => care.getByRole("article", { name: nameOf(email) });

test("a doctor signs in with link, email and code, and reads only what was picked", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Journal", "Blood pressure"]);
  await care.getByRole("button", { name: "Done" }).click();
  await expect(cardOf(care, email)).toContainText("Blood pressure and Journal");

  const used = await signIn(doctor, link, email);
  await expect(doctor.getByText("Heart pounding")).toBeVisible();
  await expect(doctor.getByText("138/84 mmHg")).toBeVisible();
  await expect(doctor.getByText("~18:30")).toBeVisible();
  // Heart rate comes from the same reading but was not picked. Notes are never sent.
  const source = await doctor.content();
  for (const hidden of ["104", "Lentil", "Flat white", "81.4", "PRIVATE"]) expect(source).not.toContain(hidden);
  // The secret of the link is out of the address, and the browser kept nothing.
  expect(new URL(doctor.url()).pathname + new URL(doctor.url()).hash).toBe("/shared/record");
  expect(await doctor.evaluate(async () => [localStorage.length, sessionStorage.length, (await indexedDB.databases()).length])).toEqual([0, 0, 0]);

  // The emailed link works once.
  await doctor.goto(used);
  await doctor.reload();
  await doctor.getByRole("button", { name: "Open the record" }).click();
  await expect(doctor.getByRole("heading", { name: "This link no longer works" })).toBeVisible();

  // And the owner sees who looked.
  await page.reload();
  await cardOf(care, email).getByRole("button", { name: "Who looked" }).click();
  await expect(care.getByRole("listitem")).toContainText(["Viewed the record", "Signed in", "Sign-in link emailed", "Email with the link sent", "You gave access"]);
});

test("giving access emails the subject, the name, the note and the link, and nothing from the record", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Journal"]);
  await expect(care.getByRole("heading", { name: "Email sent. They have all they need." })).toBeVisible();
  const [mail, ...more] = mailsTo(email);
  expect(more).toEqual([]);
  expect(mail!.subject).toBe("Patient Sam Patient - intake data for EKG insights");
  expect(mail!.text).toContain("A note from Sam Patient:\nPlease look at Monday afternoon.");
  expect(`${mail!.subject} ${mail!.text}`).not.toMatch(/journal|heart/i);
  expect(mail!.text).toContain(`Your code: ${CODE}`);
  expect(`${mail!.subject} ${mail!.text}`).not.toContain(nameOf(email));

  // The doctor starts from that email.
  expect(mail!.url).toBe(link);
  await signIn(doctor, mail!.url, email);
  expect(mailsTo(email)).toHaveLength(2);

  await care.getByRole("button", { name: "Send the email again" }).click();
  await expect(care.getByRole("alert").filter({ hasText: "Wait a minute to send it again." })).toBeVisible();
  await care.getByRole("button", { name: "Done" }).click();
});

test("a time of the day limits the logs and the access, and is there again on Edit", async ({ page, care, email }) => {
  await giveAccess(page, care, email, ["Journal"]);
  await care.getByRole("button", { name: "Done" }).click();
  const card = cardOf(care, email);
  await card.getByRole("button", { name: "Edit" }).click();
  await care.getByLabel("Start time (optional)").fill("08:00");
  await care.getByLabel("End time (optional)").fill("12:30");
  await care.getByLabel("Access ends (optional)").fill("2099-01-20");
  await care.getByLabel("Ends at (optional)").fill("18:00");
  await care.getByRole("button", { name: "Save changes" }).click();
  await expect(card).toContainText("Logs: 12 Jan 2026, 08:00 to 13 Jan 2026, 12:30. Ends 20 Jan 2099, 18:00.");
  await card.getByRole("button", { name: "Edit" }).click();
  await expect(care.getByLabel("End time (optional)")).toHaveValue("12:30");
  await expect(care.getByLabel("Ends at (optional)")).toHaveValue("18:00");
});

test("the code is typed in two groups, and can be pasted with its dash", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Weight"]);
  await doctor.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await doctor.goto(link);
  await doctor.getByLabel("Your email").fill(email);
  const code = doctor.getByLabel("Code");
  await code.pressSequentially("48-27x1");
  await expect(code).toHaveValue("48271");
  await code.fill("");
  await doctor.evaluate((text) => navigator.clipboard.writeText(text), CODE);
  await code.press("ControlOrMeta+v");
  await expect(code).toHaveValue(digits(CODE));
  await doctor.getByRole("button", { name: "Email me the link" }).click();
  await expect(doctor.getByRole("heading", { name: "Check your email" })).toBeVisible();
});

test("the code can be left out of the email, for a shared inbox", async ({ page, care, email }) => {
  await care.getByRole("button", { name: "Add a doctor" }).click();
  await care.getByLabel("Put the code in the email").click();
  await expect(care.getByText("Give them the code yourself, in person or by phone.")).toBeVisible();
  await care.getByRole("button", { name: "Cancel" }).click();
  await giveAccess(page, care, email, ["Weight"], false);
  await expect(care.getByRole("heading", { name: "Email sent. Now give them the code." })).toBeVisible();
  expect(mailsTo(email)[0]!.text).not.toContain(CODE);
});

test("the form turns away a code that is easy to guess and a missing name", async ({ care }) => {
  await care.getByRole("button", { name: "Add a doctor" }).click();
  await care.getByLabel("Doctor or practice").fill("Dr Code");
  await care.getByLabel("Their email").fill("code@example.com");
  await care.getByLabel("Code", { exact: true }).fill("12345678");
  await care.getByRole("button", { name: "Give access" }).click();
  await expect(care.getByText("This code is too easy to guess.")).toBeVisible();
  await care.getByRole("button", { name: "Make one" }).click();
  await care.getByLabel("Your name, as they know you").fill("");
  await care.getByRole("button", { name: "Give access" }).click();
  await expect(care.getByText("Enter your name, so the doctor knows whose records these are.")).toBeVisible();
});

test("an end date that passes clears the record from a page that is being read", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Journal"]);
  await doctor.clock.install();
  await signIn(doctor, link, email);
  await expect(doctor.getByText("Heart pounding")).toBeVisible();
  // What the server answers once the last day is over. That it does is in the integration test.
  await doctor.route("**/api/shared/session", (route) => route.fulfill({ status: 401, json: { refused: "ended" } }));
  await doctor.clock.runFor(70_000);
  await expect(doctor.getByRole("heading", { name: "This access has ended" })).toBeVisible();
  await expect(doctor.getByText("Heart pounding")).toHaveCount(0);
});

test("a wrong code is counted and the tenth locks it until there is a new one", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Weight"]);
  await askForEmail(doctor, link, email, "0000-0000");
  await expect(doctor.getByRole("alert").first()).toHaveText("That email and code don't match. 9 tries left.");
  await expect(doctor.getByLabel("Code")).toHaveValue("");
  // The rest go straight to the server: the form does the same ten times.
  for (let i = 0; i < 9; i++)
    await doctor.request.post("/api/shared/sign-in", { data: { link: link.split("#")[1], email, code: `wrong${i}` } });
  await doctor.getByLabel("Code").fill(digits(CODE));
  await doctor.getByRole("button", { name: "Email me the link" }).click();
  await expect(doctor.getByText("Locked after too many tries. Ask the patient for a new code.")).toBeVisible();
  // Only the one that gave them the link.
  expect(mailsTo(email)).toHaveLength(1);

  await care.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(cardOf(care, email).getByText("Locked", { exact: true })).toBeVisible();
  await cardOf(care, email).getByRole("button", { name: "Set a new code" }).click();
  await care.getByLabel(/^New code/).fill("22047719");
  await care.getByRole("button", { name: "Save changes" }).click();
  await expect(care.getByTestId("care-code")).toHaveText("2204-7719");
  await doctor.getByLabel("Code").fill("22047719");
  await doctor.getByRole("button", { name: "Email me the link" }).click();
  await expect(doctor.getByRole("heading", { name: "Check your email" })).toBeVisible();
});

test("revoking clears the record from a page that is being read", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Journal"]);
  await doctor.clock.install();
  await signIn(doctor, link, email);
  await expect(doctor.getByText("Heart pounding")).toBeVisible();

  await care.getByRole("button", { name: "Done" }).click();
  await cardOf(care, email).getByRole("button", { name: "Who looked" }).click();
  await care.getByRole("button", { name: "Revoke access" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke access" }).click();
  await expect(care.getByText("Revoked", { exact: true })).toBeVisible();

  await doctor.clock.runFor(70_000);
  await expect(doctor.getByRole("heading", { name: "This access has ended" })).toBeVisible();
  await expect(doctor.getByText("Heart pounding")).toHaveCount(0);
  await doctor.goto(link);
  await askForEmail(doctor, link, email);
  await expect(doctor.getByRole("heading", { name: "This access has ended" })).toBeVisible();
});

test("the record closes by itself after three hours, and when the doctor signs out", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Journal"]);
  await doctor.clock.install();
  await signIn(doctor, link, email);
  await expect(doctor.getByText(/Session ends in (3 h 0|2 h 59) min/)).toBeVisible();
  await doctor.clock.fastForward(181 * 60_000);
  await expect(doctor.getByRole("heading", { name: "You are signed out" })).toBeVisible();
  await expect(doctor.getByText("Heart pounding")).toHaveCount(0);

  // On the server the three hours are not over yet.
  await doctor.clock.setSystemTime(new Date());
  await doctor.reload();
  await expect(doctor.getByText("Heart pounding")).toBeVisible();
  await doctor.getByRole("button", { name: "Sign out" }).click();
  await expect(doctor.getByRole("heading", { name: "You are signed out" })).toBeVisible();
  await doctor.reload();
  await expect(doctor.getByRole("heading", { name: "You are signed out" })).toBeVisible();
});

test("a second record in the same browser closes the first", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Journal"]);
  await doctor.clock.install();
  await signIn(doctor, link, email);
  await expect(doctor.getByText("Heart pounding")).toBeVisible();

  const other = `doctor-${randomUUID()}@example.com`;
  await care.getByRole("button", { name: "Done" }).click();
  const otherLink = await giveAccess(page, care, other, ["Weight"]);
  const tab = await doctor.context().newPage();
  await signIn(tab, otherLink, other);
  await expect(tab.getByText("81.4 kg")).toBeVisible();

  await doctor.clock.runFor(70_000);
  await expect(doctor.getByRole("heading", { name: "You are signed out" })).toBeVisible();
  await expect(doctor.getByText("Heart pounding")).toHaveCount(0);
  await tab.reload();
  await expect(tab.getByText("81.4 kg")).toBeVisible();
});

test("the doctor filters by metric and jumps to a time", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, "all");
  await signIn(doctor, link, email);
  const entries = doctor.locator(".sr-ev");
  await expect(entries).toHaveCount(8);
  // A meal is one entry, with a total per metric.
  await expect(entries.filter({ hasText: "Lentil soup" })).toContainText("Sodium 850 mg, Sugar 6 g");

  await doctor.getByRole("button", { name: "Filter" }).click();
  const filter = doctor.getByRole("dialog", { name: "Filter" });
  await expect(filter.getByRole("button", { name: "Journal, 2 records" })).toHaveAttribute("aria-pressed", "true");
  await filter.getByRole("button", { name: "Clear" }).click();
  await expect(filter.getByRole("button", { name: "Apply filter" })).toBeDisabled();
  // Nothing changes until it is applied.
  await filter.getByRole("button", { name: "Cancel" }).click();
  await expect(entries).toHaveCount(8);
  await doctor.getByRole("button", { name: "Filter" }).click();
  await filter.getByRole("button", { name: "Clear" }).click();
  await filter.getByRole("button", { name: "Journal, 2 records" }).click();
  await filter.getByRole("button", { name: "Blood pressure, 1 record" }).click();
  await filter.getByRole("button", { name: "Apply filter" }).click();
  await expect(entries).toHaveCount(3);
  await expect(doctor.getByRole("button", { name: "Filter: 2 of 14" })).toBeVisible();

  await doctor.getByLabel("Day").fill("2026-01-12");
  await doctor.getByLabel("Time").fill("14:30");
  await doctor.getByRole("button", { name: "Jump to time" }).click();
  await expect(doctor.getByRole("status").filter({ hasText: "2 entries within 30 min of 14:30" })).toBeVisible();
  await expect(doctor.locator(".sr-ev.hit")).toContainText(["1 min before", "18 min after"]);
});

test("an EKG file is drawn above the lanes and never leaves the computer", async ({ page, care, doctor, email }) => {
  const link = await giveAccess(page, care, email, ["Journal", "Blood pressure"]);
  await signIn(doctor, link, email);
  // The button is there from the start; opening a file goes to Lanes.
  await expect(doctor.getByRole("button", { name: "Log", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(doctor.getByRole("button", { name: "Open EKG file" })).toBeVisible();

  const sent: string[] = [];
  doctor.on("request", (r) => r.method() !== "GET" && sent.push(`${r.method()} ${r.url()}`));
  await doctor.getByTestId("ekg-file").setInputFiles(farosFile());
  await expect(doctor.getByText("EKG, Bittium Faros 180")).toBeVisible({ timeout: 30_000 });
  await expect(doctor.getByLabel("Starts")).toHaveValue(/^2026-01-12T14:00/);

  // The button press is on the axis, at the time the file gives.
  const lanes = doctor.getByTestId("lanes");
  await expect(lanes.getByRole("button", { name: "EKG marks, Mon 12 Jan, 14:30:00, Button pressed" })).toBeVisible();

  // One view at a time, each on its own scale. The EKG opens close up, on EKG paper; going back restores the time shown.
  const views = doctor.getByRole("group", { name: "View of the EKG file" });
  const all = doctor.getByRole("button", { name: "All", exact: true });
  const wide = await all.getAttribute("aria-pressed");
  await expect(views.getByRole("button", { pressed: true })).toHaveText(["Heart rate"]);
  await views.getByRole("button", { name: "EKG" }).click();
  await expect(views.getByRole("button", { pressed: true })).toHaveText(["EKG"]);
  await expect(doctor.getByRole("button", { name: "10 s", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(lanes.getByText("Small box 0.04 s, 0.1 mV.")).toBeVisible();
  await views.getByRole("button", { name: "Heart rate" }).click();
  await expect(all).toHaveAttribute("aria-pressed", wide!);
  await expect(doctor.getByText("Heart rate 60 to 120 bpm here")).toBeVisible();
  await expect(lanes.locator(".sr-tag", { hasText: "138/84 mmHg" })).toBeVisible();

  // Point at an entry: a card. Click: it stays. Its heart rate is read from the EKG.
  const dot = lanes.getByRole("button", { name: /Heart pounding$/ });
  const { x, y, width, height } = (await dot.boundingBox())!;
  await doctor.mouse.move(x + width / 2, y + height / 2);
  const card = doctor.locator(".sr-card");
  await expect(card).toContainText("Heart pounding");
  await expect(card).toContainText("About 120 bpm on the EKG at this time");
  await doctor.mouse.click(x + width / 2, y + height / 2);
  await doctor.mouse.move(5, 5);
  const kept = doctor.getByRole("region", { name: "Kept open" });
  await expect(kept).toBeVisible();
  // A long entry scrolls inside the card.
  expect((await kept.boundingBox())!.height).toBeLessThanOrEqual(900 * 0.3 + 1);
  expect(await kept.locator("> div").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

  // Close up the samples are drawn, and dragging moves the time.
  await kept.getByRole("button", { name: "Show the EKG" }).click();
  const ticks = lanes.locator(".sr-ticks");
  await expect(ticks).toContainText("14:29:01");
  await expect
    .poll(() => lanes.locator("canvas").evaluate((c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v > 0).length))
    .toBeGreaterThan(1000);
  await doctor.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  const plot = (await lanes.boundingBox())!;
  await doctor.mouse.move(plot.x + 700, plot.y + 100);
  await doctor.mouse.down();
  await doctor.mouse.move(plot.x + 300, plot.y + 100, { steps: 5 });
  await doctor.mouse.up();
  await expect(ticks).toContainText("14:29:07");

  // The recorder's clock was an hour off: correct the start.
  await doctor.getByLabel("Starts").fill("2026-01-12T13:00:00");
  await doctor.getByLabel("Starts").press("Enter");
  await expect(lanes.getByRole("button", { name: /^EKG marks, Mon 12 Jan, 13:30:00/ })).toBeVisible();
  await doctor.getByRole("button", { name: "Use the file's time" }).click();
  await expect(lanes.getByRole("button", { name: /^EKG marks, Mon 12 Jan, 14:30:00/ })).toBeVisible();
  expect(sent).toEqual([]);
});

test("the preview is what the doctor gets, before anything is shared", async ({ page, care }) => {
  await care.getByRole("button", { name: "Add a doctor" }).click();
  await care.getByLabel("Logs from").fill("2026-01-12");
  await care.getByLabel("Logs to").fill("2026-01-12");
  await care.getByRole("button", { name: "Preview as doctor" }).click();
  await expect(care.getByRole("alert").filter({ hasText: "Pick at least one metric in Filter." })).toBeVisible();
  await care.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eating, 1 record", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Weight, 0 records" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Apply filter" }).click();
  await care.getByRole("button", { name: "Preview as doctor" }).click();
  await expect(care.getByText("Lentil soup")).toBeVisible();
  await expect(care.locator(".sr-ev")).toHaveCount(1);
  await care.getByRole("button", { name: "Back to the form" }).click();
  await expect(care.getByLabel("Logs from")).toHaveValue("2026-01-12");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });
  test("access can be given, and the doctor's log fits", async ({ page, care, doctor, email }) => {
    const link = await giveAccess(page, care, email, "all");
    const fits = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await fits(page)).toBe(true);
    await doctor.setViewportSize({ width: 360, height: 740 });
    await signIn(doctor, link, email);
    await expect(doctor.getByText("Heart pounding")).toBeVisible();
    await expect(doctor.getByText("Lanes and the EKG need a wider screen.")).toBeVisible();
    expect(await fits(doctor)).toBe(true);
  });
});
