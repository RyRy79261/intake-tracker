/**
 * Doctor access end to end on the server, against a real Postgres: the real
 * route handlers, the real SQL, the email written to a file. Only the owner's
 * login is stubbed.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { setupTestDb, type TestDbContext } from "@/__tests__/helpers/test-db";
import * as schema from "@intake/db/schema";
import type { Doctor, SharedRecord, SignInAnswer, Timeline } from "@/lib/care/contract";
import { METRIC_KEYS, type MetricKey } from "@/lib/care/metrics";

let ctx: TestDbContext;
let owner: string;
const OTHER = "other-owner";

vi.mock("@intake/db/client", () => ({
  get db() {
    return ctx.db;
  },
}));
vi.mock("@/lib/auth-middleware", () => ({
  withAuth: (handler: (c: { request: NextRequest; auth: object }) => Promise<Response>) => (request: NextRequest) =>
    handler({ request, auth: { success: true, userId: owner } }),
}));

const dir = mkdtempSync(path.join(tmpdir(), "care-mail-"));
const MAIL = path.join(dir, "mail.jsonl");
const START = Date.UTC(2027, 0, 12, 8);
const HOUR = 3_600_000;
const MIN = 60_000;
const COOKIE = "__Host-shared-record";

const request = (url: string, method = "GET", body?: unknown, cookie?: string) =>
  new NextRequest(`https://app.test${url}`, {
    method,
    headers: {
      ...(body !== undefined && { "content-type": "application/json" }),
      ...(cookie && { cookie: `${COOKIE}=${cookie}` }),
      "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}, ${Math.random()}`,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const none = { params: Promise.resolve({}) };
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

const routes = {
  doctors: () => import("@/app/api/care/doctors/route"),
  doctor: () => import("@/app/api/care/doctors/[id]/route"),
  revoke: () => import("@/app/api/care/doctors/[id]/revoke/route"),
  link: () => import("@/app/api/care/doctors/[id]/link/route"),
  invite: () => import("@/app/api/care/doctors/[id]/invite/route"),
  log: () => import("@/app/api/care/doctors/[id]/log/route"),
  counts: () => import("@/app/api/care/counts/route"),
  preview: () => import("@/app/api/care/preview/route"),
  signIn: () => import("@/app/api/shared/sign-in/route"),
  open: () => import("@/app/api/shared/open/route"),
  record: () => import("@/app/api/shared/record/route"),
  session: () => import("@/app/api/shared/session/route"),
  signOut: () => import("@/app/api/shared/sign-out/route"),
};

const CODE = "4827-1950";
const EMAIL = "doctor@example.com";
const input = (over: object = {}) => ({
  name: "Dr M. Adler",
  email: EMAIL,
  code: CODE,
  patientName: "Sam",
  scope: ["weight", "journal"] as MetricKey[],
  dataFrom: START - 24 * HOUR,
  dataTo: null,
  expiresAt: null,
  ...over,
});
type Edit = Partial<Omit<ReturnType<typeof input>, "dataTo" | "expiresAt">> & { emailCode?: boolean; emailSubject?: string; note?: string; dataTo?: number | null; expiresAt?: number | null };

async function add(over: object = {}): Promise<{ id: string; link: string }> {
  const res = await (await routes.doctors()).POST(request("/api/care/doctors", "POST", input(over)), none);
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return { id, link: await linkOf(id) };
}
async function linkOf(id: string): Promise<string> {
  const res = await (await routes.link()).GET(request("/x"), withId(id));
  const { link } = (await res.json()) as { link: string };
  expect(link).toMatch(/^https:\/\/app\.test\/shared#[\w-]{43}$/);
  return link.split("#")[1]!;
}
async function edit(id: string, over: Edit = {}): Promise<Response> {
  const { code: _code, patientName: _name, ...rest } = input();
  return (await routes.doctor()).PUT(request("/x", "PUT", { ...rest, ...over }), withId(id));
}
/** Runs `change` in place of the next query for exactly these columns, which then answers `rows`: a change that comes in between. */
function between(columns: string[], change: () => Promise<unknown>, rows: unknown[]): void {
  const select = ctx.db.select.bind(ctx.db) as (fields?: object) => unknown;
  const spy = vi.spyOn(ctx.db, "select").mockImplementation(((fields?: object) => {
    if (Object.keys(fields ?? {}).join() !== columns.join()) return fields ? select(fields) : select();
    spy.mockRestore();
    return { from: () => ({ where: () => change().then(() => rows) }) };
  }) as never);
}
const revoke = async (id: string) => (await routes.revoke()).POST(request("/x", "POST"), withId(id));
async function list(): Promise<Doctor[]> {
  const res = await (await routes.doctors()).GET(request("/x"), none);
  return ((await res.json()) as { doctors: Doctor[] }).doctors;
}
async function events(id: string): Promise<string[]> {
  const res = await (await routes.log()).GET(request("/x"), withId(id));
  return ((await res.json()) as { items: { event: string }[] }).items.map((i) => i.event);
}
async function signIn(link: string, code = CODE, email = EMAIL): Promise<SignInAnswer> {
  const res = await (await routes.signIn()).POST(request("/api/shared/sign-in", "POST", { link, email, code }));
  return (await res.json()) as SignInAnswer;
}
const mails = () =>
  readFileSync(MAIL, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; subject: string; url: string; text: string; html: string });
const lastToken = () => mails().at(-1)!.url.split("#")[1]!;
async function open(token: string): Promise<{ status: string; cookie: string | undefined; header: string }> {
  const res = await (await routes.open()).POST(request("/api/shared/open", "POST", { token }));
  const { status } = (await res.json()) as { status: string };
  return { status, cookie: res.cookies.get(COOKIE)?.value, header: res.headers.get("set-cookie") ?? "" };
}
async function enter(link: string, code = CODE, email = EMAIL): Promise<string> {
  tick(1000);
  expect(await signIn(link, code, email)).toEqual({ status: "sent" });
  const { status, cookie } = await open(lastToken());
  expect(status).toBe("open");
  return cookie!;
}
async function read(cookie: string | undefined, query = ""): Promise<{ status: number; body: SharedRecord & { refused?: string } }> {
  const res = await (await routes.record()).GET(request(`/api/shared/record${query}`, "GET", undefined, cookie));
  expect(res.headers.get("cache-control")).toBe("no-store");
  return { status: res.status, body: (await res.json()) as SharedRecord };
}

const tick = (ms: number) => vi.setSystemTime(Date.now() + ms);
const sync = (at: number) => ({ createdAt: at, updatedAt: at, deletedAt: null, deviceId: "secret-device", timezone: "Europe/Berlin", serverUpdatedAt: at });

/** One record of every metric, and in every free-text field a word that must never be sent. */
async function seedAll(userId: string, at: number): Promise<void> {
  const { encryptField } = await import("@/lib/server/field-vault");
  const row = (id: string) => ({ id: `${userId}-${id}`, userId, timestamp: at, ...sync(at) });
  const hidden = { note: "HIDDEN note", originalInputText: "HIDDEN input" };
  const db = ctx.db;
  await db.insert(schema.intakeRecords).values(
    (["water", "salt", "sugar", "potassium"] as const).map((type, i) => ({ ...row(type), type, amount: 100 + i, ...hidden })),
  );
  await db.insert(schema.substanceRecords).values([
    { ...row("caf"), type: "caffeine", amountMg: 95, volumeMl: 250, description: "Coffee", source: "standalone", originalInputText: "HIDDEN input" },
    { ...row("alc"), type: "alcohol", amountStandardDrinks: 1.5, abvPercent: 5, volumeMl: 330, description: "Beer", source: "standalone" },
  ]);
  await db.insert(schema.eatingRecords).values({ ...row("eat"), note: "Lentil soup", grams: 400, originalInputText: "HIDDEN input" });
  await db.insert(schema.weightRecords).values({ ...row("weight"), weight: 81.4, note: "HIDDEN note" });
  await db.insert(schema.bloodPressureRecords).values({
    ...row("bp"), systolic: 138, diastolic: 84, heartRate: 104, irregularHeartbeat: true, position: "sitting", arm: "left", note: "HIDDEN note",
  });
  await db.insert(schema.urinationRecords).values({ ...row("wee"), amountEstimate: "medium", note: "HIDDEN note" });
  await db.insert(schema.defecationRecords).values({ ...row("poo"), amountEstimate: "small", note: "HIDDEN note" });
  const { timestamp: _t, timezone, ...plain } = row("rx");
  void timezone;
  await db.insert(schema.prescriptions).values({ ...plain, genericName: "Bisoprolol", notes: "HIDDEN notes", indication: "HIDDEN indication", isActive: true });
  await db.insert(schema.medicationPhases).values({
    ...plain, id: `${userId}-ph`, prescriptionId: `${userId}-rx`, type: "maintenance", unit: "mg", startDate: at, foodInstruction: "none", status: "active",
  });
  await db.insert(schema.phaseSchedules).values({
    ...plain, id: `${userId}-ps`, phaseId: `${userId}-ph`, time: "08:00", scheduleTimeUTC: 420, anchorTimezone: "Europe/Berlin", dosage: 2.5, daysOfWeek: [2], enabled: true,
  });
  const { timestamp: _t2, ...rest } = row("dose");
  const dose = { ...rest, prescriptionId: `${userId}-rx`, phaseId: `${userId}-ph`, scheduleId: `${userId}-ps` };
  await db.insert(schema.doseLogs).values([
    { ...dose, scheduledDate: "2027-01-12", scheduledTime: "08:00", status: "taken", actionTimestamp: at, doseAmount: 2.5, doseUnit: "mg", note: "HIDDEN note" },
    { ...dose, id: `${userId}-skip`, scheduledDate: "2027-01-12", scheduledTime: "20:00", status: "skipped", actionTimestamp: at + 1, skipReason: "HIDDEN reason" },
    { ...dose, id: `${userId}-pending`, scheduledDate: "2027-01-13", scheduledTime: "08:00", status: "pending", actionTimestamp: null },
  ]);
  const secret = (field: string, text: string) =>
    encryptField(text, { userId, tableName: "journalEntries", rowId: `${userId}-j`, field });
  await db.insert(schema.journalEntries).values({
    ...row("j"), timePrecision: "approx", words: secret("words", "Carried two bags upstairs"), finding: secret("finding", "Heart pounding"), kind: "symptom", places: ["chest"], severity: 4,
  });
}

beforeAll(async () => {
  vi.stubEnv("API_KEY_ENCRYPTION_SECRET", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("CARE_MAIL_CAPTURE_FILE", MAIL);
  vi.stubEnv("VERCEL", "");
  ctx = await setupTestDb();
  await ctx.pool.query(`INSERT INTO neon_auth.users_sync (id) VALUES ($1)`, [OTHER]);
}, 60_000);

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true });
  await ctx?.teardown();
}, 30_000);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  owner = ctx.testUserId;
  await ctx.pool.query(
    "TRUNCATE care_contacts, intake_records, substance_records, eating_records, weight_records, blood_pressure_records, urination_records, defecation_records, dose_logs, phase_schedules, medication_phases, prescriptions, journal_entries CASCADE",
  );
});

describe("signing in", () => {
  it("goes from link, email and code to the record", async () => {
    await seedAll(owner, START - HOUR);
    const { id, link } = await add();
    tick(1000);
    expect(await signIn(link, " 4827-1950 ", " DOCTOR@example.com ")).toEqual({ status: "sent" });
    tick(1000);
    const { status, cookie, header } = await open(lastToken());
    expect(status).toBe("open");
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/Secure/i);
    expect(header).toMatch(/SameSite=strict/i);
    expect(header).toMatch(/Max-Age=10800/i);
    const { body } = await read(cookie);
    expect(body.rows.map((r) => r.title).sort()).toEqual(["81.4 kg", "Heart pounding"]);
    expect(body.sessionEndsAt).toBe(Date.now() + 3 * HOUR);
    await read(cookie);
    expect(await events(id)).toEqual(["viewed", "signed_in", "email_sent", "invited", "created"]);
    expect((await list())[0]).toMatchObject({ name: "Dr M. Adler", email: EMAIL, status: "active", triesLeft: 10, lastSignIn: Date.now() });
  });

  it("stores no name, address, link, code or token that can be read", async () => {
    const { link } = await add();
    const cookie = await enter(link);
    const token = lastToken();
    for (const table of ["care_contacts", "share_grants", "share_links", "share_sessions", "share_log"]) {
      const { rows } = await ctx.pool.query(`SELECT t::text AS all FROM ${table} t`);
      expect(rows.length).toBeGreaterThan(0);
      const text = rows.map((r) => r.all).join("\n");
      for (const secret of ["Adler", EMAIL, link, "48271950", CODE, token, cookie]) expect(text).not.toContain(secret);
    }
  });

  it("sends the owner's name and note, stored encrypted, and keeps them through an edit that leaves them out", async () => {
    const note = "Palpitations since May.\nPlease look at 12 January.";
    const { id } = await add({ patientName: "Sam  Patient", emailSubject: "My logs\r\nBcc: x@example.com", note: ` ${note.replaceAll("\n", "\r\n")} ` });
    const stored = async () => (await ctx.db.select().from(schema.shareGrants).where(eq(schema.shareGrants.id, id)))[0]!;
    expect(await stored()).toMatchObject({ patientName: expect.stringMatching(/^f1:/), note: expect.stringMatching(/^f1:/) });
    expect((await list())[0]).toMatchObject({ patientName: "Sam Patient", note });
    // One line: a subject cannot add a header.
    expect(mails().at(-1)!.subject).toBe("My logs Bcc: x@example.com");
    expect(mails().at(-1)!.text).toContain(`A note from Sam Patient:\n${note}`);

    expect((await edit(id)).status).toBe(200);
    expect((await list())[0]).toMatchObject({ patientName: "Sam Patient", note });
    expect((await edit(id, { note: "" })).status).toBe(200);
    expect(await stored()).toMatchObject({ patientName: expect.stringMatching(/^f1:/), note: "" });
    expect((await edit(id, { note: "x".repeat(601) })).status).toBe(400);
  });

  it("says nothing of its own about the owner's health in the email", async () => {
    const { link } = await add();
    await signIn(link);
    const mail = mails().at(-1)!;
    expect(mail.to).toBe(EMAIL);
    expect(mail.url).toMatch(/^https:\/\/app\.test\/shared\/open#[\w-]{43}$/);
    for (const part of [mail.text, mail.html]) {
      expect(part).toContain(mail.url);
      const words = part.replace(/<[^>]*>/g, " ");
      expect(words).not.toMatch(/adler|weight|journal|blood|doctor/i);
    }
  });

  describe("the email that gives the doctor their link", () => {
    const invite = async (id: string, code?: string) => (await routes.invite()).POST(request("/x", "POST", { code }), withId(id));
    const since = (n: number) => mails().slice(n);
    const count = () => (existsSync(MAIL) ? mails().length : 0);
    const emailed = async (res: Response) => ((await res.json()) as { emailed: boolean | null }).emailed;

    it("goes out when access is given, with the link that signs them in and without the code", async () => {
      const before = count();
      const { id, link } = await add({ patientName: "Sam Patient", note: "For Tuesday." });
      const sent = since(before);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: EMAIL, url: `https://app.test/shared#${link}` });
      for (const part of [sent[0]!.text, sent[0]!.html]) {
        expect(part).toContain("For Tuesday.");
        expect(part).toContain(link);
        expect(part).not.toMatch(/4827|1950/);
        expect(part.replace(/<[^>]*>/g, " ")).not.toMatch(/adler|weight|blood|heart/i);
      }
      expect(await events(id)).toEqual(["invited", "created"]);
      expect((await list())[0]!.lastInvite).toBe(Date.now());
      // It does not use up the doctor's own emails.
      expect(await signIn(link)).toEqual({ status: "sent" });
    });

    it("has the code when the owner asks for that, and never one that is not theirs", async () => {
      const last = () => mails().at(-1)!;
      const { id } = await add({ emailCode: true });
      expect(last().text).toContain(`Your code: ${CODE}`);
      tick(MIN);
      await invite(id, "48271950");
      expect(last().text).toContain(`Your code: ${CODE}`);
      tick(MIN);
      const before = count();
      expect((await invite(id, "2204-7719")).status).toBe(400);
      expect(since(before)).toEqual([]);
      expect((await list())[0]!.triesLeft).toBe(10);
      await invite(id);
      expect(last().text).toContain("It is not in this email.");

      // A new code is emailed, and an address changed without one gets no code.
      expect(await emailed(await edit(id, { code: "2204-7719", emailCode: true }))).toBe(true);
      expect(last().text).toContain("Your code: 2204-7719");
      expect(await emailed(await edit(id, { note: "Words", emailCode: true }))).toBeNull();
      expect(await emailed(await edit(id, { email: "new@example.com", emailCode: true }))).toBe(true);
      expect(last().text).toContain("It is not in this email.");
      const [row] = await ctx.db.select().from(schema.shareGrants).where(eq(schema.shareGrants.id, id));
      expect(JSON.stringify(row)).not.toMatch(/2204/);
    });

    it("never takes the code to an address it was not meant for", async () => {
      const { id } = await add({ emailCode: true });
      tick(MIN);
      const before = count();
      // The address changes, without the code, while a resend with the code is on its way.
      between(["n", "last"], () => edit(id, { email: "shared@example.com", emailCode: false }), [{ n: 0, last: null }]);
      expect(await emailed(await invite(id, CODE))).toBe(false);
      expect(since(before).map((m) => m.to)).toEqual(["shared@example.com"]);
      expect(since(before)[0]!.text).not.toContain(CODE);
    });

    it("counts as sent when only the log could not be written", async () => {
      const { id } = await add();
      tick(MIN);
      const before = count();
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(ctx.db, "insert").mockImplementationOnce(() => {
        throw new Error("down");
      });
      expect(await emailed(await invite(id))).toBe(true);
      expect(since(before)).toHaveLength(1);
      expect(await events(id)).toEqual(["invited", "created"]);
    });

    it("goes out again only when someone gets access they did not have", async () => {
      const { id } = await add({ expiresAt: START + HOUR });
      const before = count();
      expect(await emailed(await edit(id, { note: "New words", expiresAt: START + 2 * HOUR }))).toBeNull();
      expect(await emailed(await edit(id, { code: "2204-7719", expiresAt: START + 2 * HOUR }))).toBeNull();
      expect(since(before)).toEqual([]);
      expect(await emailed(await edit(id, { email: "new@example.com", expiresAt: START + 2 * HOUR }))).toBe(true);
      expect(since(before).map((m) => m.to)).toEqual(["new@example.com"]);
      tick(3 * HOUR);
      expect(await emailed(await edit(id, { email: "new@example.com", expiresAt: null }))).toBe(true);
      await revoke(id);
      expect((await invite(id)).status).toBe(409);
      expect(await emailed(await edit(id, { email: "new@example.com", code: "6418-2973" }))).toBe(true);
      expect(since(before)).toHaveLength(3);
      expect(since(before)[2]!.url).toBe(`https://app.test/shared#${await linkOf(id)}`);
      expect(since(before)[2]!.url).not.toBe(since(before)[1]!.url);
    });

    it("is sent again when the owner asks, once a minute and ten times a day", async () => {
      const { id } = await add();
      expect((await invite(id)).status).toBe(409);
      for (let i = 1; i < 10; i++) {
        tick(MIN);
        expect(await emailed(await invite(id))).toBe(true);
      }
      tick(MIN);
      expect((await invite(id)).status).toBe(409);
      tick(24 * HOUR);
      expect((await invite(id)).status).toBe(200);
      owner = OTHER;
      expect((await invite(id)).status).toBe(404);
    });

    it("keeps the access when the email fails, and says so", async () => {
      vi.stubEnv("CARE_MAIL_CAPTURE_FILE", "");
      vi.stubEnv("RESEND_API_KEY", "");
      vi.spyOn(console, "error").mockImplementation(() => {});
      const res = await (await routes.doctors()).POST(request("/x", "POST", input()), none);
      vi.stubEnv("CARE_MAIL_CAPTURE_FILE", MAIL);
      expect(res.status).toBe(201);
      const { id, emailed: went } = (await res.json()) as { id: string; emailed: boolean };
      expect(went).toBe(false);
      expect((await list())[0]).toMatchObject({ id, status: "active", lastInvite: null });
      // Nothing went out, so there is no minute to wait.
      expect(await emailed(await invite(id))).toBe(true);
    });
  });

  it("never says whether the email or the code was wrong", async () => {
    const { id, link } = await add();
    expect(await signIn(link, "wrong-code")).toEqual({ status: "wrong", triesLeft: 9 });
    expect(await signIn(link, CODE, "someone@example.com")).toEqual({ status: "wrong", triesLeft: 8 });
    expect((await list())[0]).toMatchObject({ status: "active", triesLeft: 8 });
    // A right answer does not hand the tries back.
    expect(await signIn(link)).toEqual({ status: "sent" });
    expect((await list())[0]!.triesLeft).toBe(8);
    expect(await events(id)).toEqual(["email_sent", "wrong_code", "wrong_code", "invited", "created"]);
  });

  it("locks after ten wrong tries, for good, until there is a new code", async () => {
    const { id, link } = await add();
    for (let left = 9; left > 0; left--) expect(await signIn(link, "nope00")).toEqual({ status: "wrong", triesLeft: left });
    expect(await signIn(link, "nope00")).toEqual({ status: "locked" });
    tick(30 * 24 * HOUR);
    expect(await signIn(link)).toEqual({ status: "locked" });
    expect((await list())[0]!.status).toBe("locked");
    expect((await edit(id, { code: "2204-7719" })).status).toBe(200);
    expect(await signIn(link)).toEqual({ status: "wrong", triesLeft: 9 });
    expect(await signIn(link, "2204 7719")).toEqual({ status: "sent" });
  });

  it("gives no more than ten tries to many requests at once", async () => {
    const { link } = await add();
    const answers = await Promise.all(Array.from({ length: 40 }, (_, i) => signIn(link, `guess${i}0`)));
    expect(answers.filter((a) => a.status === "wrong")).toHaveLength(9);
    expect(answers.filter((a) => a.status === "locked")).toHaveLength(31);
  });

  it("answers the same for an unknown, a revoked and an ended link", async () => {
    const revoked = await add();
    await revoke(revoked.id);
    const ended = await add({ expiresAt: START + HOUR });
    tick(HOUR);
    expect(await signIn("x".repeat(43))).toEqual({ status: "ended" });
    expect(await signIn(revoked.link)).toEqual({ status: "ended" });
    expect(await signIn(ended.link)).toEqual({ status: "ended" });
  });

  it("sends at most one email a minute and ten a day, also for requests at once", async () => {
    const { link } = await add();
    const before = mails().length;
    const answers = await Promise.all([signIn(link), signIn(link), signIn(link)]);
    expect(answers.map((a) => a.status).sort()).toEqual(["sent", "wait", "wait"]);
    tick(20_000);
    expect(await signIn(link)).toEqual({ status: "wait", why: "minute", seconds: 40 });
    for (let i = 1; i < 10; i++) {
      tick(MIN);
      expect(await signIn(link)).toEqual({ status: "sent" });
    }
    tick(MIN);
    expect(await signIn(link)).toMatchObject({ status: "wait", why: "day" });
    expect(mails().length - before).toBe(10);
    tick(24 * HOUR);
    expect((await signIn(link)).status).toBe("sent");
  });

  it("does not take a form posted from another site", async () => {
    const { link } = await add();
    const form = new NextRequest("https://app.test/api/shared/sign-in", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ link, email: EMAIL, code: CODE }),
    });
    expect((await (await routes.signIn()).POST(form)).status).toBe(415);
  });
});

describe("the emailed link", () => {
  it("works once", async () => {
    const { link } = await add();
    tick(1000);
    await signIn(link);
    const token = lastToken();
    const both = await Promise.all([open(token), open(token)]);
    expect(both.map((b) => b.status).sort()).toEqual(["open", "used"]);
    expect(both.filter((b) => b.cookie)).toHaveLength(1);
  });

  it("stops after ten minutes, and when access was revoked or the code changed", async () => {
    const { id, link } = await add();
    await signIn(link);
    const [first] = [lastToken()];
    tick(10 * MIN);
    expect((await open(first)).status).toBe("used");
    await signIn(link);
    tick(1000);
    await edit(id, { code: "7025-3386" });
    expect((await open(lastToken())).status).toBe("used");
    tick(1000);
    await signIn(link, "7025-3386");
    await revoke(id);
    expect((await open(lastToken())).status).toBe("ended");
  });
});

describe("a session", () => {
  it("ends after three hours, however much it is used", async () => {
    const { link } = await add();
    const cookie = await enter(link);
    for (let i = 0; i < 5; i++) {
      tick(35 * MIN);
      expect((await read(cookie)).status).toBe(200);
    }
    tick(5 * MIN);
    expect(await read(cookie)).toMatchObject({ status: 401, body: { refused: "signed_out" } });
  });

  it("is refused on the next request after a revoke, an end date, a new code, a new address or a lock", async () => {
    const cases: [string, (id: string, link: string) => Promise<unknown>][] = [
      ["ended", (id) => revoke(id)],
      ["ended", async (id) => { await edit(id, { expiresAt: Date.now() + MIN }); tick(MIN); }],
      ["signed_out", (id) => edit(id, { code: "5309-1174" })],
      ["signed_out", (id) => edit(id, { email: "colleague@example.com" })],
      ["signed_out", async (_id, link) => { for (let i = 0; i < 10; i++) await signIn(link, "nope00"); }],
    ];
    for (const [refused, change] of cases) {
      const { id, link } = await add();
      const cookie = await enter(link);
      expect((await read(cookie)).status).toBe(200);
      tick(1000);
      await change(id, link);
      expect(await read(cookie)).toMatchObject({ status: 401, body: { refused } });
      const session = await (await routes.session()).GET(request("/x", "GET", undefined, cookie));
      expect(session.status).toBe(401);
    }
  });

  it("keeps going when only the period, the metrics or the end date change, and follows them", async () => {
    await seedAll(owner, START - HOUR);
    const { id, link } = await add();
    const cookie = await enter(link);
    await edit(id, { scope: ["water"], expiresAt: Date.now() + 10 * MIN });
    const { status, body } = await read(cookie);
    expect(status).toBe(200);
    expect(body.scope).toEqual(["water"]);
    expect(body.rows.map((r) => r.metric)).toEqual(["water"]);
    expect(body.sessionEndsAt).toBe(Date.now() + 10 * MIN);
  });

  it("ends when the doctor signs out", async () => {
    const { id, link } = await add();
    const cookie = await enter(link);
    const res = await (await routes.signOut()).POST(request("/x", "POST", {}, cookie));
    expect(res.headers.get("set-cookie")).toMatch(/Max-Age=0/i);
    expect((await read(cookie)).status).toBe(401);
    expect((await events(id))[0]).toBe("signed_out");
  });

  it("never answers for the record of another tab", async () => {
    const [a, b] = [await add(), await add()];
    const first = await enter(a.link);
    const { sessionId } = (await read(first)).body;
    tick(MIN);
    await signIn(b.link);
    const opened = await (await routes.open()).POST(request("/api/shared/open", "POST", { token: lastToken() }, first));
    const second = opened.cookies.get(COOKIE)!.value;
    // The first tab now sends the second cookie, with the first session's name.
    const from = (path: string, method = "GET") => {
      const r = request(path, method, method === "POST" ? {} : undefined, second);
      r.headers.set("x-shared-session", sessionId);
      return r;
    };
    expect((await (await routes.record()).GET(from("/api/shared/record?before=1"))).status).toBe(401);
    expect((await (await routes.session()).GET(from("/x"))).status).toBe(401);
    // Its "Sign out" leaves the second record open. The first session ended when it was replaced.
    const out = await (await routes.signOut()).POST(from("/x", "POST"));
    expect(out.headers.get("set-cookie")).toBeNull();
    expect((await read(second)).status).toBe(200);
    expect((await read(first)).status).toBe(401);
    expect(await events(a.id)).toContain("signed_out");
  });

  it("does not outlive a new code that is set while a sign-in is running, whatever the clocks say", async () => {
    const { requestSignIn, openLink } = await import("@/lib/server/care/sign-in");
    const { id, link } = await add();
    await edit(id, { code: "5309-1174" });
    // The code is right again, but this request read the access before the next change.
    const later = Date.now() + 5000;
    expect(await requestSignIn({ link, email: EMAIL, code: "5309-1174" }, "https://app.test", later)).toEqual({ status: "sent" });
    const token = lastToken();
    await edit(id, { code: "8146-2057" });
    expect((await openLink(token, later + 1)).answer).toEqual({ status: "used" });
  });

  it("is refused without a cookie or with a made-up one", async () => {
    expect((await read(undefined)).status).toBe(401);
    expect((await read("x".repeat(43))).status).toBe(401);
  });
});

describe("what a doctor reads", () => {
  it("has every metric that was picked, in words, and no notes", async () => {
    await seedAll(owner, START - HOUR);
    const { link } = await add({ scope: [...METRIC_KEYS] });
    const { body } = await read(await enter(link));
    const by = (m: MetricKey) => body.rows.filter((r) => r.metric === m).map((r) => [r.title, r.detail, r.exact]);
    expect(by("water")).toEqual([["Water", "100 ml", "exact"]]);
    expect(by("sodium")).toEqual([["Sodium", "101 mg", "exact"]]);
    expect(by("sugar")).toEqual([["Sugar", "102 g", "exact"]]);
    expect(by("potassium")).toEqual([["Potassium", "103 mg", "exact"]]);
    expect(by("caffeine")).toEqual([["Coffee", "250 ml", "exact"]]);
    expect(by("alcohol")).toEqual([["Beer", "330 ml, 5% alcohol", "exact"]]);
    expect(body.rows.flatMap((r) => (r.amount === null ? [] : [[r.metric, r.amount]])).sort()).toEqual([
      ["alcohol", 1.5], ["caffeine", 95], ["potassium", 103], ["sodium", 101], ["sugar", 102], ["water", 100],
    ]);
    expect(by("eating")).toEqual([["Lentil soup", "400 g", "exact"]]);
    expect(by("weight")).toEqual([["81.4 kg", "", "exact"]]);
    expect(by("bp")).toEqual([["138/84 mmHg", "Sitting, left arm", "exact"]]);
    expect(by("hr")).toEqual([["104 bpm", "The monitor showed an irregular heartbeat", "exact"]]);
    expect(by("urination")).toEqual([["Urination", "Medium", "exact"]]);
    expect(by("defecation")).toEqual([["Defecation", "Small", "exact"]]);
    expect(by("meds")).toEqual([["Bisoprolol", "2.5 mg, taken (due 08:00)", "exact"], ["Bisoprolol", "Skipped (due 20:00)", "exact"]]);
    expect(by("journal")).toEqual([["Heart pounding", "“Carried two bags upstairs” Chest, 4/10 moderate", "about"]]);
    expect(JSON.stringify(body)).not.toMatch(/HIDDEN|secret-device/);
    expect(body.dataUpTo).toBe(START - HOUR);
    expect(body.rows.every((r) => r.zone === "Europe/Berlin")).toBe(true);
  });

  it("does not tell when something outside the period changed", async () => {
    await seedAll(owner, START - HOUR);
    const { link } = await add({ dataTo: START - 2 * HOUR });
    const { body } = await read(await enter(link));
    expect(body.rows).toEqual([]);
    expect(body.dataUpTo).toBeNull();
  });

  it("has nothing of a metric that was not picked, one at a time", async () => {
    await seedAll(owner, START - HOUR);
    for (const key of METRIC_KEYS) {
      const { id, link } = await add({ scope: [key] });
      const { body } = await read(await enter(link));
      expect(new Set(body.rows.map((r) => r.metric))).toEqual(new Set([key]));
      expect(Object.keys(body.counts)).toEqual([key]);
      if (key === "bp") expect(JSON.stringify(body)).not.toMatch(/104|irregular/);
      if (key === "hr") expect(JSON.stringify(body)).not.toMatch(/138|sitting/i);
      await (await routes.doctor()).DELETE(request("/x", "DELETE"), withId(id));
    }
  });

  it("keeps to the period, leaves out deleted and future entries, and another person's", async () => {
    await seedAll(OTHER, START - HOUR);
    const at = (id: string, timestamp: number, over = {}) => ({ id, userId: owner, weight: 80, timestamp, ...sync(START - HOUR), ...over });
    await ctx.db.insert(schema.weightRecords).values([
      at("before", START - 25 * HOUR),
      at("first", START - 24 * HOUR),
      at("last", START - 2 * HOUR - 1),
      at("end", START - 2 * HOUR),
      at("deleted", START - 5 * HOUR, { deletedAt: START }),
      at("future", START + 5 * HOUR),
    ]);
    const { id, link } = await add({ scope: ["weight"], dataTo: START - 2 * HOUR });
    const cookie = await enter(link);
    const ids = async () => (await read(cookie)).body.rows.map((r) => r.id);
    expect(await ids()).toEqual(["weight-first", "weight-last"]);
    await edit(id, { scope: ["weight"], dataFrom: 0, dataTo: null });
    expect(await ids()).toEqual(["weight-before", "weight-first", "weight-last", "weight-end"]);
  });

  it("counts the same records it shows, and the preview is what the doctor gets", async () => {
    await seedAll(owner, START - HOUR);
    const period = { dataFrom: START - 24 * HOUR, dataTo: null };
    const { link } = await add({ scope: [...METRIC_KEYS] });
    const { body } = await read(await enter(link));
    const res = await (await routes.counts()).POST(request("/x", "POST", period), none);
    const { counts } = (await res.json()) as { counts: Record<MetricKey, number> };
    for (const key of METRIC_KEYS) expect(counts[key], key).toBe(body.rows.filter((r) => r.metric === key).length);
    expect(body.counts).toEqual(counts);
    const preview = (await (await (await routes.preview()).POST(request("/x", "POST", { ...period, scope: METRIC_KEYS }), none)).json()) as Timeline;
    expect(preview.rows).toEqual(body.rows);
  });

  it("comes in pages without losing or repeating a row", async () => {
    const { readTimeline } = await import("@/lib/server/care/timeline");
    // Three rows share each moment, so page edges fall inside one.
    await ctx.db.insert(schema.weightRecords).values(
      Array.from({ length: 30 }, (_, i) => ({ id: `w${i}`, userId: owner, weight: i, timestamp: START - Math.floor(i / 3) * MIN, ...sync(START) })),
    );
    const seen: string[] = [];
    let before: number | null = null;
    let pages = 0;
    do {
      const page = await readTimeline(owner, { dataFrom: 0, dataTo: null }, ["weight"], { before, pageRows: 7 });
      seen.unshift(...page.rows.map((r) => r.id));
      before = page.before;
      expect(++pages).toBeLessThan(10);
    } while (before !== null);
    expect(new Set(seen).size).toBe(30);
    expect(seen).toHaveLength(30);
  });

  it("does not put a cut-off title above the whole text", async () => {
    const { titleFromWords } = await import("@intake/core/journal");
    const words = "Walked up four flights of stairs\nand had to stop twice for breath";
    const entry = (id: string, finding: string, timestamp: number) => ({
      id, userId: owner, words, finding, kind: "event" as const, places: ["chest"], severity: null, timePrecision: "exact" as const, timestamp, ...sync(START),
    });
    await ctx.db.insert(schema.journalEntries).values([
      entry("cut", titleFromWords(words), START - 3 * MIN),
      entry("own", "Out of breath", START - 2 * MIN),
      entry("dots", "Still going…", START - MIN),
    ]);
    const { link } = await add({ scope: ["journal"] });
    const { body } = await read(await enter(link));
    expect(body.rows.map((r) => [r.title, r.detail])).toEqual([
      [words, "Chest"],
      ["Out of breath", `“${words}” Chest`],
      ["Still going…", `“${words}” Chest`],
    ]);
  });

  it("leaves out a day's entry that arrives while the record is being read", async () => {
    const entry = { id: "late", userId: owner, words: "Late", finding: "Late", kind: "event" as const, places: [], severity: null, timePrecision: "day" as const, timestamp: START - HOUR, ...sync(START) };
    const { link } = await add({ scope: ["journal"], dataTo: START - MIN, zone: "Europe/Berlin" });
    const cookie = await enter(link);
    between(["id", "timestamp", "timezone"], () => ctx.db.insert(schema.journalEntries).values(entry), []);
    for (let i = 0; i < 2; i++) expect((await read(cookie)).body).toMatchObject({ rows: [], counts: { journal: 0 }, dataUpTo: null });
    expect(await ctx.db.select().from(schema.journalEntries)).toHaveLength(1);
  });

  it("gives nothing more when the page's own request asks for more", async () => {
    await seedAll(owner, START - HOUR);
    await ctx.db.insert(schema.weightRecords).values({ id: "old", userId: owner, weight: 70, timestamp: START - 48 * HOUR, ...sync(START - HOUR) });
    const { link } = await add({ scope: ["weight"] });
    const cookie = await enter(link);
    const asked = `scope=journal&scope=bp&metrics=journal&dataFrom=0&dataTo=&ownerId=${OTHER}`;
    for (const query of [asked, `${asked}&before=${START - 24 * HOUR}`]) {
      const res = await (await routes.record()).GET(request(`/api/shared/record?${query}`, "GET", undefined, cookie));
      const body = (await res.json()) as SharedRecord;
      expect(body.rows.map((r) => r.id)).toEqual(query === asked ? [`weight-${owner}-weight`] : []);
      expect(body.counts).toEqual({ weight: 1 });
    }
  });

  it("survives a journal entry that no longer decrypts", async () => {
    await seedAll(owner, START - HOUR);
    await ctx.db.update(schema.journalEntries).set({ words: "f1:AAAA:AAAA:AAAA" }).where(eq(schema.journalEntries.id, `${owner}-j`));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { link } = await add();
    const { status, body } = await read(await enter(link));
    expect(status).toBe(200);
    expect(body.rows.find((r) => r.metric === "journal")!.detail).toContain("could not be decrypted");
  });
});

describe("the owner's side", () => {
  it("only reaches their own doctors", async () => {
    const { id } = await add();
    owner = OTHER;
    expect(await list()).toEqual([]);
    expect((await edit(id)).status).toBe(404);
    expect((await revoke(id)).status).toBe(404);
    for (const res of [
      await (await routes.link()).GET(request("/x"), withId(id)),
      await (await routes.log()).GET(request("/x"), withId(id)),
      await (await routes.doctor()).DELETE(request("/x", "DELETE"), withId(id)),
    ])
      expect(res.status).toBe(404);
    owner = ctx.testUserId;
    expect((await list())[0]!.status).toBe("active");
  });

  it("gives revoked access again only with a new code, and with a new link", async () => {
    const { id, link } = await add();
    const cookie = await enter(link);
    await revoke(id);
    expect((await list())[0]!.status).toBe("revoked");
    const refused = await edit(id);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toBe("Set a new code to give access again.");
    tick(1000);
    expect((await edit(id, { code: CODE })).status).toBe(200);
    expect(await signIn(link)).toEqual({ status: "ended" });
    expect((await read(cookie)).status).toBe(401);
    tick(MIN);
    expect((await read(await enter(await linkOf(id)))).status).toBe(200);
  });

  it("turns away an end date that has passed, an empty filter, a short code and a period that ends first", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const over of [{ expiresAt: START }, { scope: [] }, { scope: ["notes"] }, { code: "a-b-c-1" }, { code: "1111-1111" }, { code: "12345678" }, { patientName: " " }, { email: "x" }, { dataTo: 5, dataFrom: 5 }]) {
      const res = await (await routes.doctors()).POST(request("/x", "POST", input(over)), none);
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
    expect(await list()).toEqual([]);

    const { id, link } = await add();
    const weak = await edit(id, { code: "11223344" });
    expect(weak.status).toBe(400);
    expect(((await weak.json()) as { error: string }).error).toContain("too easy to guess");
    // The old code still works.
    expect(await signIn(link)).toEqual({ status: "sent" });
  });

  it("loses everything with the account, and with the cloud copy", async () => {
    const { deleteAllUserData, wipeCloudData } = await import("@/lib/user-data-deletion");
    for (const remove of [deleteAllUserData, wipeCloudData]) {
      const { link } = await add();
      const cookie = await enter(link);
      owner = OTHER;
      const kept = await add();
      owner = ctx.testUserId;
      await remove(owner);
      expect((await read(cookie)).status).toBe(401);
      const left = await ctx.db.select({ id: schema.shareGrants.id }).from(schema.shareGrants);
      expect(left).toEqual([{ id: kept.id }]);
      expect(await ctx.db.select().from(schema.shareSessions)).toEqual([]);
      await ctx.db.delete(schema.careContacts);
    }
  });
});

it("the daily clean-up keeps what still works and drops the rest", async () => {
  const { purgeCare } = await import("@/lib/server/care/purge");
  const open = await add();
  await enter(open.link);
  const gone = await add();
  await enter(gone.link);
  await revoke(gone.id);
  await purgeCare();
  expect(await ctx.db.select().from(schema.shareSessions)).toHaveLength(2);
  tick(3 * 24 * HOUR);
  await purgeCare();
  expect(await ctx.db.select().from(schema.shareSessions)).toHaveLength(0);
  expect(await ctx.db.select().from(schema.shareLinks)).toHaveLength(0);
  expect(await list()).toHaveLength(2);
  tick(364 * 24 * HOUR);
  await purgeCare();
  expect((await list()).map((d) => d.id)).toEqual([open.id]);
  expect(await ctx.db.select().from(schema.careContacts)).toHaveLength(1);
});
