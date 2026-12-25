/**
 * Claude sets up a doctor, against a real Postgres: the real MCP tools, the
 * real rules of doctor access, and the doctor then signs in with what the
 * tools returned. Only the email goes to a file.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { Client } from "@modelcontextprotocol/client";
import { NextRequest } from "next/server";
import { setupTestDb, type TestDbContext } from "@/__tests__/helpers/test-db";
import * as schema from "@intake/db/schema";
import { eq } from "drizzle-orm";
import type { SharedRecord, SignInAnswer } from "@/lib/care/contract";

let ctx: TestDbContext;
vi.mock("@intake/db/client", () => ({
  get db() {
    return ctx.db;
  },
}));
// The doctor's routes share a file with the owner's, which are not used here.
vi.mock("@/lib/auth-middleware", () => ({ withAuth: vi.fn() }));

const dir = mkdtempSync(path.join(tmpdir(), "mcp-care-mail-"));
const MAIL = path.join(dir, "mail.jsonl");
const OTHER = "other-owner";
const AUDITED = "audited-owner";
const ZONE = "Europe/Berlin";
const NOW = Date.UTC(2027, 0, 15, 12);
const COOKIE = "__Host-shared-record";
const SCOPES = ["read", "write", "journal", "care"];

type Json = Record<string, unknown> & { ok: boolean; message?: string };
type Saved = Json & { doctor: Record<string, unknown> & { doctor_id: string }; records: Record<string, number>; link: string; code: string };

async function connect(userId: string, scopes = SCOPES) {
  const { registerReadOnlyTools, registerWriteTools } = await import("@/lib/mcp/tools");
  const server = new McpServer({ name: "test", version: "0.0.0" });
  registerReadOnlyTools(server);
  registerWriteTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const send = clientTransport.send.bind(clientTransport);
  clientTransport.send = (message, options) =>
    send(message, {
      ...options,
      authInfo: { token: "t", clientId: "c", scopes: scopes.map((s) => `intake-tracker:${s}`), extra: { userId, clientId: "c" } },
    });
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await client.connect(clientTransport);
  return async <T = Json>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const res = await client.callTool({ name, arguments: args });
    const text = (res.content as { text: string }[])[0]!.text;
    expect(res.isError, text).toBeFalsy();
    return JSON.parse(text) as T;
  };
}

const post = (url: string, body: unknown) =>
  new NextRequest(`https://app.test${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.1, ${Math.random()}` },
    body: JSON.stringify(body),
  });
const secretOf = (link: string) => link.split("#")[1]!;
const mails = () => readFileSync(MAIL, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; subject: string; url: string; text: string });

async function signIn(link: string, email: string, code: string): Promise<SignInAnswer> {
  const { POST } = await import("@/app/api/shared/sign-in/route");
  return (await (await POST(post("/api/shared/sign-in", { link: secretOf(link), email, code }))).json()) as SignInAnswer;
}
async function openRecord(link: string, email: string, code: string) {
  expect(await signIn(link, email, code)).toEqual({ status: "sent" });
  const { POST } = await import("@/app/api/shared/open/route");
  const opened = await POST(post("/api/shared/open", { token: secretOf(mails().at(-1)!.url) }));
  const cookie = opened.cookies.get(COOKIE)!.value;
  const { GET } = await import("@/app/api/shared/record/route");
  return async () => {
    const res = await GET(new NextRequest("https://app.test/api/shared/record", { headers: { cookie: `${COOKIE}=${cookie}` } }));
    return { status: res.status, body: (await res.json()) as SharedRecord };
  };
}

async function weigh(userId: string, id: string, at: number, weight: number) {
  await ctx.db.insert(schema.weightRecords).values({
    id, userId, weight, timestamp: at, note: "private note",
    createdAt: at, updatedAt: at, deletedAt: null, deviceId: "d", timezone: ZONE, serverUpdatedAt: at,
  });
}

const DOCTOR = { name: "Dr M. Adler", email: "adler@example.com", metrics: ["weight"], patient_name: "Sam Patient", logs_from: "2027-01-12", timezone: ZONE };

let claude: Awaited<ReturnType<typeof connect>>;

beforeAll(async () => {
  vi.stubEnv("API_KEY_ENCRYPTION_SECRET", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("CARE_MAIL_CAPTURE_FILE", MAIL);
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("VERCEL_URL", undefined);
  vi.stubEnv("VERCEL_BRANCH_URL", undefined);
  ctx = await setupTestDb();
  await ctx.pool.query("INSERT INTO neon_auth.users_sync (id) VALUES ($1), ($2)", [OTHER, AUDITED]);
}, 120_000);
afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await ctx?.teardown();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  await ctx.pool.query("TRUNCATE care_contacts, weight_records, journal_entries, mcp_audit_log CASCADE");
  claude = await connect(ctx.testUserId);
  // Berlin days: 11 January 23:30, 12 January 00:30, 14 January 23:30.
  await weigh(ctx.testUserId, "w1", Date.UTC(2027, 0, 11, 22, 30), 80.1);
  await weigh(ctx.testUserId, "w2", Date.UTC(2027, 0, 11, 23, 30), 80.2);
  await weigh(ctx.testUserId, "w3", Date.UTC(2027, 0, 14, 22, 30), 80.3);
  await weigh(OTHER, "x1", Date.UTC(2027, 0, 13), 99.9);
});

describe("Claude sets up a doctor", () => {
  it("adds one who can then sign in, and sees only the chosen days", async () => {
    expect(await claude("count_shareable_records", { logs_from: "2027-01-12", timezone: ZONE })).toMatchObject({ records: { weight: 2, bp: 0 } });
    const note = "Three days of Holter from 12 January.";
    const saved = await claude<Saved>("add_doctor", { ...DOCTOR, logs_to: "2027-01-14", access_ends: "2027-01-31", note });
    expect(saved).toMatchObject({
      ok: true,
      doctor: {
        name: "Dr M. Adler", email: "adler@example.com", status: "active", metrics: ["weight"], logs_from: "2027-01-12", logs_to: "2027-01-14",
        access_ends: "2027-01-31", patient_name: "Sam Patient", email_subject: "Patient Sam Patient - intake data for EKG insights", note, last_sign_in: null,
      },
      records: { weight: 2 },
      emailed: true,
      email_ready: true,
    });
    // The doctor already has the link, the note the last day and the code.
    const mail = mails().at(-1)!;
    expect(mail).toMatchObject({ to: "adler@example.com", url: saved.link, subject: "Patient Sam Patient - intake data for EKG insights" });
    expect(mail.text).toContain(note);
    expect(mail.text).toMatch(/Works until: The end of 31 Jan 2027/);
    expect(mail.text).toContain(`Your code: ${saved.code}`);
    expect(saved.code_emailed).toBe(true);
    expect(saved.code).toMatch(/^\d{4}-\d{4}$/);
    expect(saved.link).toMatch(/\/shared#[\w-]{43}$/);

    const read = await openRecord(saved.link, "adler@example.com", saved.code);
    const { body } = await read();
    expect(body.rows.map((r) => r.title)).toEqual(["80.2 kg", "80.3 kg"]);

    const id = saved.doctor.doctor_id;
    expect(await claude("get_doctor_link", { doctor_id: id })).toMatchObject({ link: saved.link, status: "active" });
    const log = await claude<Json & { events: { event: string }[] }>("get_doctor_log", { doctor_id: id });
    expect(log.events.map((e) => e.event)).toEqual(["viewed", "signed_in", "email_sent", "invited", "created"]);
    // What Claude is shown is what the doctor got.
    const seen = await claude<Json & { entries: { title: string }[] }>("preview_doctor_access", { doctor_id: id });
    expect(seen.entries.map((e) => e.title)).toEqual(body.rows.map((r) => r.title));
    expect(JSON.stringify(seen)).not.toContain("private note");
    expect(JSON.stringify(await claude("list_doctors"))).not.toContain(saved.code);
  });

  it("changes only what it is given, and an open page follows", async () => {
    const saved = await claude<Saved>("add_doctor", { ...DOCTOR, logs_to: "2027-01-12", note: "Hello" });
    const id = saved.doctor.doctor_id;
    const read = await openRecord(saved.link, DOCTOR.email, saved.code);
    expect((await read()).body.rows).toHaveLength(1);
    // Asked from another time zone, the days that were not named keep their exact moment.
    const changed = await claude<Saved>("update_doctor", { doctor_id: id, logs_to: null, timezone: "Asia/Tokyo" });
    expect(changed).toMatchObject({ ok: true, doctor: { name: DOCTOR.name, note: "Hello", logs_to: null, access_ends: null }, records: { weight: 2 } });
    expect(changed.code).toBeUndefined();
    expect(changed).toMatchObject({ emailed: null, code_emailed: false });
    expect((await read()).body).toMatchObject({ dataFrom: Date.UTC(2027, 0, 11, 23), dataTo: null });
    expect((await read()).body.rows).toHaveLength(2);
    expect(await claude("update_doctor", { doctor_id: id, note: "" })).toMatchObject({ doctor: { note: "" } });
  });

  it("keeps a restriction that was made while another change was under way", async () => {
    const { doctor } = await claude<Saved>("add_doctor", { ...DOCTOR, metrics: ["weight", "bp"] });
    const doctors = await import("@/lib/server/care/doctors");
    const edit = doctors.editDoctor;
    // Between the note's read and its write, another call takes blood pressure away.
    const spy = vi.spyOn(doctors, "editDoctor").mockImplementationOnce(async (...args) => {
      await edit(ctx.testUserId, doctor.doctor_id, { scope: ["weight"], dataFrom: Date.UTC(2027, 0, 14, 23) });
      return edit(...args);
    });
    const saved = await claude<Saved>("update_doctor", { doctor_id: doctor.doctor_id, note: "Hello" });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    expect(saved.doctor).toMatchObject({ note: "Hello", metrics: ["weight"], logs_from: "2027-01-15" });
  });

  it("revokes at once, and gives access again only with a new code and link", async () => {
    const saved = await claude<Saved>("add_doctor", DOCTOR);
    const id = saved.doctor.doctor_id;
    const read = await openRecord(saved.link, DOCTOR.email, saved.code);
    expect(await claude("revoke_doctor", { doctor_id: id })).toMatchObject({ ok: true, status: "revoked" });
    expect(await claude("revoke_doctor", { doctor_id: id })).toMatchObject({ ok: true, status: "revoked" });
    expect((await read()).status).toBe(401);
    expect(await claude("update_doctor", { doctor_id: id, name: "Dr Adler" })).toEqual({ ok: false, message: "Set a new code to give access again." });
    const again = await claude<Saved>("update_doctor", { doctor_id: id, make_new_code: true });
    expect(again.doctor.status).toBe("active");
    expect(again.link).not.toBe(saved.link);
    expect(again.emailed).toBe(true);
    expect(mails().at(-1)!).toMatchObject({ url: again.link, text: expect.stringContaining(`Your code: ${again.code}`) });
    expect(await claude("email_doctor", { doctor_id: id })).toMatchObject({ ok: false, message: expect.stringContaining("just now") });
    vi.setSystemTime(NOW + 61_000);
    expect(await claude("email_doctor", { doctor_id: id })).toEqual({ ok: true, doctor_id: id, emailed: true, code_emailed: false });
    vi.setSystemTime(NOW + 122_000);
    expect(await claude("email_doctor", { doctor_id: id, code: "2204-7719" })).toMatchObject({ ok: false, message: expect.stringContaining("not the code") });
    expect(await claude("email_doctor", { doctor_id: id, code: again.code })).toMatchObject({ emailed: true, code_emailed: true });
    expect(await signIn(saved.link, DOCTOR.email, again.code)).toEqual({ status: "ended" });
    expect(await signIn(again.link, DOCTOR.email, again.code)).toEqual({ status: "sent" });
  });

  it("leaves the code out of the email for a shared inbox", async () => {
    const saved = await claude<Saved>("add_doctor", { ...DOCTOR, email_code: false });
    expect(saved).toMatchObject({ emailed: true, code_emailed: false });
    expect(mails().at(-1)!.text).not.toContain(saved.code);
    const sent = mails().length;
    const changed = await claude<Saved>("update_doctor", { doctor_id: saved.doctor.doctor_id, make_new_code: true, email_code: false });
    expect(changed).toMatchObject({ emailed: null, code_emailed: false });
    expect(mails()).toHaveLength(sent);
    expect(await claude("update_doctor", { doctor_id: saved.doctor.doctor_id, make_new_code: true })).toMatchObject({ emailed: true, code_emailed: true });
  });

  it("removes a doctor with their log", async () => {
    const { doctor } = await claude<Saved>("add_doctor", DOCTOR);
    expect(await claude("remove_doctor", { doctor_id: doctor.doctor_id })).toEqual({ ok: true, removed: DOCTOR.name });
    expect(await claude("list_doctors")).toMatchObject({ doctors: [] });
    expect((await ctx.db.select().from(schema.shareLog))).toHaveLength(0);
  });

  it("refuses a code that is easy to guess, for a new doctor and for a change", async () => {
    const refused = { ok: false, message: expect.stringContaining("too easy to guess") };
    for (const code of ["11111111", "12345678", "48204820"]) expect(await claude("add_doctor", { ...DOCTOR, code }), code).toEqual(refused);
    expect(await claude("list_doctors")).toMatchObject({ doctors: [] });
    const { doctor, link, code } = await claude<Saved>("add_doctor", DOCTOR);
    expect(await claude("update_doctor", { doctor_id: doctor.doctor_id, name: "Changed", code: "7777 7777" })).toEqual(refused);
    expect(await claude("list_doctors")).toMatchObject({ doctors: [{ name: DOCTOR.name }] });
    expect(await signIn(link, DOCTOR.email, code)).toEqual({ status: "sent" });
  });

  it("uses the name in the account when none is given, and asks when there is none", async () => {
    const { patient_name: _given, ...unnamed } = DOCTOR;
    const asks = { ok: false, message: expect.stringContaining("patient_name") };
    const nameIs = (name: string) =>
      ctx.pool.query('INSERT INTO neon_auth."user" (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name', [ctx.testUserId, name]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    // The sign-in service's table is not there, then has no such person, then only their address.
    expect(await claude("add_doctor", unnamed)).toEqual(asks);
    await ctx.pool.query('CREATE TABLE neon_auth."user" (id text PRIMARY KEY, name text NOT NULL)');
    try {
      expect(await claude("add_doctor", unnamed)).toEqual(asks);
      await nameIs("sam@example.com");
      expect(await claude("add_doctor", unnamed)).toEqual(asks);
      expect(await claude("list_doctors")).toMatchObject({ doctors: [] });

      await nameIs("Alex  Account");
      const { doctor } = await claude<Saved>("add_doctor", unnamed);
      expect(doctor.patient_name).toBe("Alex Account");
      expect(mails().at(-1)!.subject).toBe("Patient Alex Account - intake data for EKG insights");
      expect((await claude<Saved>("add_doctor", { ...DOCTOR, email: "b@example.com" })).doctor.patient_name).toBe("Sam Patient");

      // An access from before names were needed: emailed with the account's, or not at all.
      const { shareGrants } = schema;
      await ctx.db.update(shareGrants).set({ patientName: "" }).where(eq(shareGrants.id, doctor.doctor_id));
      vi.setSystemTime(NOW + 61_000);
      expect(await claude("email_doctor", { doctor_id: doctor.doctor_id })).toMatchObject({ emailed: true });
      expect(mails().at(-1)!.subject).toContain("Alex Account");
      await nameIs("");
      vi.setSystemTime(NOW + 130_000);
      expect(await claude("email_doctor", { doctor_id: doctor.doctor_id })).toEqual(asks);
      expect(await claude("update_doctor", { doctor_id: doctor.doctor_id, email: "c@example.com" })).toEqual(asks);
      // Showing less never waits for a name.
      expect(await claude("update_doctor", { doctor_id: doctor.doctor_id, logs_to: "2027-01-12" })).toMatchObject({ ok: true, emailed: null });
    } finally {
      await ctx.pool.query('DROP TABLE neon_auth."user"');
    }
  });

  it("starts and ends the days at midnight where the user is, to the millisecond", async () => {
    await ctx.pool.query("TRUNCATE weight_records");
    // New York is five hours behind UTC: 12 January is from 05:00 UTC to 05:00 UTC the next day.
    const [start, end] = [Date.UTC(2027, 0, 12, 5), Date.UTC(2027, 0, 13, 5)];
    for (const [id, at] of [["n1", start - 1], ["n2", start], ["n3", end - 1], ["n4", end]] as const) await weigh(ctx.testUserId, id, at, 80);
    const days = { logs_from: "2027-01-12", logs_to: "2027-01-12", timezone: "America/New_York" };
    const saved = await claude<Saved>("add_doctor", { ...DOCTOR, ...days });
    expect(saved.records).toEqual({ weight: 2 });
    const { body } = await (await openRecord(saved.link, DOCTOR.email, saved.code))();
    expect(body.rows.map((r) => r.id)).toEqual(["weight-n2", "weight-n3"]);
    expect(body.counts).toEqual({ weight: 2 });
    expect((await claude<Saved>("count_shareable_records", days)).records.weight).toBe(2);
  });

  it("shares up to a time, and stops at another", async () => {
    // Weights at 11:59, 12:00 on 14 January in Berlin, besides the 00:30 of 12 January and 23:30 of the 14th.
    await weigh(ctx.testUserId, "t1", Date.UTC(2027, 0, 14, 10, 59), 81);
    await weigh(ctx.testUserId, "t2", Date.UTC(2027, 0, 14, 11), 82);
    const entry = (id: string, day: number, timePrecision: "day" | "approx") => ({
      id, userId: ctx.testUserId, words: id, finding: id, kind: "event" as const, places: [], severity: null, timePrecision,
      timestamp: Date.UTC(2027, 0, day, 8), createdAt: NOW, updatedAt: NOW, deletedAt: null, deviceId: "d", timezone: ZONE, serverUpdatedAt: NOW,
    });
    await ctx.db.insert(schema.journalEntries).values([entry("13th", 13, "day"), entry("14th", 14, "day"), entry("About", 14, "approx")]);
    const limits = { logs_from: "2027-01-12T08:00", logs_to: "2027-01-14T12:00" };
    const saved = await claude<Saved>("add_doctor", { ...DOCTOR, ...limits, metrics: ["weight", "journal"], access_ends: "2027-01-15T14:00" });
    expect(saved.doctor).toMatchObject({ ...limits, access_ends: "2027-01-15T14:00", timezone: ZONE });
    // Nobody knows whether the entry of the 14th was before noon.
    expect(saved.records).toEqual({ weight: 1, journal: 2 });
    expect(mails().at(-1)!.text).toContain("Works until: 15 Jan 2027, 14:00 (Europe/Berlin time)");
    const read = await openRecord(saved.link, DOCTOR.email, saved.code);
    const { body } = await read();
    expect(body.rows.map((r) => r.id)).toEqual(["journal-13th", "journal-About", "weight-t1"]);
    expect(body).toMatchObject({ counts: { weight: 1, journal: 2 }, zone: ZONE, sessionEndsAt: Date.UTC(2027, 0, 15, 13) });

    // From another place: the times given before keep their moment and their zone.
    const id = saved.doctor.doctor_id;
    await claude("update_doctor", { doctor_id: id, name: "Dr A", timezone: "America/New_York" });
    expect(await claude("list_doctors", { timezone: "America/New_York" })).toMatchObject({ doctors: [{ ...limits, timezone: ZONE }] });
    expect(await claude("update_doctor", { doctor_id: id, logs_to: "2027-01-14T12:01" })).toMatchObject({ doctor: { logs_to: "2027-01-14T12:01", timezone: ZONE }, records: { weight: 2 } });
    // Johannesburg is an hour ahead of Berlin. A limit that stays keeps its zone, or 23:00 could turn into midnight.
    await claude("update_doctor", { doctor_id: id, logs_to: "2027-01-14T23:00" });
    const south = { doctor_id: id, timezone: "Africa/Johannesburg" };
    expect(await claude("update_doctor", { ...south, access_ends: "2027-01-15T15:00" })).toMatchObject({
      doctor: { logs_to: "2027-01-14T23:00", access_ends: "2027-01-15T14:00", timezone: ZONE }, records: { journal: 2 },
    });
    expect(await claude("update_doctor", { ...south, logs_from: "2027-01-12T09:00" })).toMatchObject({ doctor: { ...limits, logs_to: "2027-01-14T23:00", timezone: ZONE }, records: { journal: 2 } });
    // Back to whole days, both entries of a day count again.
    expect(await claude("update_doctor", { doctor_id: id, logs_to: "2027-01-14" })).toMatchObject({ doctor: { logs_to: "2027-01-14" }, records: { weight: 3, journal: 3 } });
    expect(await claude("update_doctor", { doctor_id: id, logs_to: "2027-03-28T02:30" })).toMatchObject({ ok: false, message: expect.stringContaining("skip this time") });

    vi.setSystemTime(Date.UTC(2027, 0, 15, 13));
    expect(await read()).toEqual({ status: 401, body: { refused: "ended" } });
  });

  it("explains a refusal", async () => {
    const add = (over: object) => claude("add_doctor", { ...DOCTOR, ...over });
    expect(await add({ logs_to: "2027-01-11" })).toEqual({ ok: false, message: "logs_to is before logs_from." });
    expect(await add({ access_ends: "2027-01-14" })).toMatchObject({ ok: false, message: expect.stringContaining("end date has passed") });
    const { doctor } = await claude<Saved>("add_doctor", DOCTOR);
    // A retried call must not give a second access.
    expect(await add({ email: "ADLER@example.com" })).toMatchObject({ ok: false, message: expect.stringContaining(doctor.doctor_id) });
    expect(await add({ allow_same_email: true })).toMatchObject({ ok: true });
    expect(await claude("revoke_doctor", { doctor_id: "6f1c2a8e-5b7d-4c3a-9e2f-1a2b3c4d5e6f" })).toMatchObject({ ok: false });
  });

  it("shows the journal to nobody through a connection that may not read it", async () => {
    const metrics = ["weight", "journal"];
    const { doctor } = await claude<Saved>("add_doctor", { ...DOCTOR, metrics });
    const without = await connect(ctx.testUserId, ["read", "write", "care"]);
    const refused = { ok: false, message: expect.stringContaining("journal") };
    expect(await without("add_doctor", { ...DOCTOR, metrics, email: "b@example.com" })).toMatchObject(refused);
    expect((await without<Saved>("count_shareable_records")).records).not.toHaveProperty("journal");
    expect(await without("preview_doctor_access", { metrics })).toMatchObject(refused);
    expect(await without("preview_doctor_access", { doctor_id: doctor.doctor_id })).toMatchObject(refused);
    // Changing the address would send a journal that was already shared to someone else.
    expect(await without("update_doctor", { doctor_id: doctor.doctor_id, email: "b@example.com" })).toMatchObject(refused);
    expect(await without("update_doctor", { doctor_id: doctor.doctor_id, metrics: ["weight"] })).toMatchObject({ ok: true });
  });

  it("keeps two owners apart", async () => {
    const { doctor } = await claude<Saved>("add_doctor", DOCTOR);
    const other = await connect(OTHER);
    expect(await other("list_doctors")).toMatchObject({ doctors: [] });
    for (const name of ["get_doctor_link", "get_doctor_log", "preview_doctor_access", "email_doctor", "revoke_doctor", "remove_doctor"])
      expect(await other(name, { doctor_id: doctor.doctor_id }), name).toMatchObject({ ok: false });
    expect(await other("update_doctor", { doctor_id: doctor.doctor_id, email: "b@example.com" })).toMatchObject({ ok: false });
    expect(await claude("list_doctors")).toMatchObject({ doctors: [{ status: "active", email: DOCTOR.email }] });
  });

  it("pages back through a long period", async () => {
    type Page = Json & { entries: { title: string }[]; before_ms: number | null };
    const first = await claude<Page>("preview_doctor_access", { metrics: ["weight"], limit: 2 });
    expect(first.entries.map((e) => e.title)).toEqual(["80.2 kg", "80.3 kg"]);
    const second = await claude<Page>("preview_doctor_access", { metrics: ["weight"], limit: 2, before_ms: first.before_ms });
    expect(second).toMatchObject({ entries: [{ title: "80.1 kg" }], before_ms: null, records: { weight: 3 } });
  });

  it("writes no name, address, code or link to the audit log", async () => {
    // The log is written after the answer, so the test before this one can still
    // add its own row. An owner of its own keeps the two apart.
    const { code, link } = await (await connect(AUDITED))<Saved>("add_doctor", { ...DOCTOR, note: "Private words" });
    await vi.waitFor(async () => {
      const { rows } = await ctx.pool.query("SELECT t::text AS all FROM mcp_audit_log t WHERE user_id = $1", [AUDITED]);
      expect(rows).toHaveLength(1);
      for (const secret of ["Adler", "adler", code, secretOf(link), "Private words"]) expect(rows[0].all).not.toContain(secret);
    });
  });
});
