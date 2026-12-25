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

const DOCTOR = { name: "Dr M. Adler", email: "adler@example.com", metrics: ["weight"], logs_from: "2027-01-12", timezone: ZONE };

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
  await ctx.pool.query("TRUNCATE care_contacts, weight_records, mcp_audit_log CASCADE");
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
    const saved = await claude<Saved>("add_doctor", { ...DOCTOR, logs_to: "2027-01-14", access_ends: "2027-01-31", patient_name: "Sam Patient", note });
    expect(saved).toMatchObject({
      ok: true,
      doctor: {
        name: "Dr M. Adler", email: "adler@example.com", status: "active", metrics: ["weight"], logs_from: "2027-01-12", logs_to: "2027-01-14",
        access_ends: "2027-01-31", patient_name: "Sam Patient", email_subject: "Patient Sam Patient - intake data for EKG insights", note, last_sign_in: null,
      },
      records: { weight: 2 },
      email_ready: true,
    });
    expect(saved.code).toMatch(/^\d{4} \d{4}$/);
    expect(saved.link).toMatch(/\/shared#[\w-]{43}$/);

    const read = await openRecord(saved.link, "adler@example.com", saved.code);
    expect(mails().at(-1)).toMatchObject({ to: "adler@example.com", text: expect.stringContaining(note) });
    const { body } = await read();
    expect(body.rows.map((r) => r.title)).toEqual(["80.2 kg", "80.3 kg"]);

    const id = saved.doctor.doctor_id;
    expect(await claude("get_doctor_link", { doctor_id: id })).toMatchObject({ link: saved.link, status: "active" });
    const log = await claude<Json & { events: { event: string }[] }>("get_doctor_log", { doctor_id: id });
    expect(log.events.map((e) => e.event)).toEqual(["viewed", "signed_in", "email_sent", "created"]);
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
      await edit(...args);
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
    expect(await signIn(saved.link, DOCTOR.email, again.code)).toEqual({ status: "ended" });
    expect(await signIn(again.link, DOCTOR.email, again.code)).toEqual({ status: "sent" });
  });

  it("removes a doctor with their log", async () => {
    const { doctor } = await claude<Saved>("add_doctor", DOCTOR);
    expect(await claude("remove_doctor", { doctor_id: doctor.doctor_id })).toEqual({ ok: true, removed: DOCTOR.name });
    expect(await claude("list_doctors")).toMatchObject({ doctors: [] });
    expect((await ctx.db.select().from(schema.shareLog))).toHaveLength(0);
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
    for (const name of ["get_doctor_link", "get_doctor_log", "preview_doctor_access", "revoke_doctor", "remove_doctor"])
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
