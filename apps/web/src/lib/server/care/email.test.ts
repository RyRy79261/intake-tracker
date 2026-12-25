import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildInviteEmail, buildSignInEmail, isEmailReady, sendInviteEmail, sendSignInEmail } from "@/lib/server/care/email";
import { renderEmail } from "@/lib/server/care/email-layout";

const URL_ = "https://app.test/shared/open#token";
const MAIL = { to: "d@example.com", url: URL_, patientName: "" };
const INVITE = { url: "https://app.test/shared#secret", code: "", ends: "", patientName: "", emailSubject: "", note: "" };
const fetchMock = vi.fn<typeof fetch>();
const logged = () => vi.mocked(console.error).mock.calls.flat().join(" ");

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_key");
  vi.stubEnv("RESEND_FROM_EMAIL", "Intake Tracker <notices@app.test>");
  vi.stubEnv("CARE_MAIL_CAPTURE_FILE", "");
  vi.stubEnv("VERCEL", "");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const reply = (status: number, body: object = {}) => new Response(JSON.stringify(body), { status });

describe("sendSignInEmail", () => {
  it("sends one message to one address, with an idempotency key and both parts", async () => {
    fetchMock.mockResolvedValue(reply(200, { id: "1" }));
    expect(await sendSignInEmail(MAIL, "hash")).toBe(true);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init!.headers).toMatchObject({ Authorization: "Bearer re_key", "Idempotency-Key": "share-link/hash" });
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({ from: "Intake Tracker <notices@app.test>", to: ["d@example.com"] });
    expect(body.text).toContain(URL_);
    expect(body.html).toContain(`href="${URL_}"`);
  });

  it("tries once more after a rate limit, a failure of theirs or no answer, with the same key", async () => {
    for (const first of [() => reply(429), () => reply(503), () => reply(409, { name: "concurrent_idempotent_requests" }), () => { throw new TypeError("offline"); }]) {
      fetchMock.mockReset();
      fetchMock.mockImplementationOnce(async () => first()).mockResolvedValueOnce(reply(200));
      expect(await sendSignInEmail(MAIL, "hash")).toBe(true);
      const keys = fetchMock.mock.calls.map(([, init]) => (init!.headers as Record<string, string>)["Idempotency-Key"]);
      expect(keys).toEqual(["share-link/hash", "share-link/hash"]);
    }
  });

  it("gives up on a refusal, and logs neither the address nor the link", async () => {
    fetchMock.mockResolvedValue(reply(422, { name: "validation_error", message: "d@example.com is not valid" }));
    expect(await sendSignInEmail(MAIL, "hash")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logged()).toContain("422 validation_error");
    expect(logged()).not.toMatch(/d@example|token/);
  });

  it("says no when it is not set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(isEmailReady()).toBe(false);
    expect(await sendSignInEmail(MAIL, "hash")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never writes to the test file on a deployment", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "mail-")), "mail.jsonl");
    vi.stubEnv("CARE_MAIL_CAPTURE_FILE", file);
    vi.stubEnv("VERCEL", "1");
    fetchMock.mockResolvedValue(reply(200));
    await sendSignInEmail(MAIL, "hash");
    expect(existsSync(file)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.stubEnv("VERCEL", "");
    await sendSignInEmail(MAIL, "hash");
    expect(existsSync(file)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

it("escapes everything put into the layout", () => {
  const html = renderEmail({
    preview: "<s>",
    title: "<b>t</b>",
    intro: "<i>p</i>",
    note: { label: "<em>", text: "<img src=x>\n<b>two</b>" },
    button: { text: "<u>b</u>", url: 'https://x/"><script>' },
    facts: [["<b>", "<i>"]],
    otherwise: "&",
    sections: [{ title: "<b>", text: "<i>" }],
    footer: "'f'",
  });
  expect(html).not.toMatch(/<b>|<i>|<u>|<s>|<em>|<img|<script/i);
  expect(html).toContain("&lt;img src=x&gt;<br>&lt;b&gt;two&lt;/b&gt;");
});

it("invites with the owner's name, note, link and last day, and leaves no empty blocks without them", () => {
  const note = "Palpitations since May.\nPlease look at 12 January.";
  const full = buildInviteEmail({ ...INVITE, patientName: "Sam O'Neil", ends: "31 January 2027", note });
  expect(full.subject).toBe("Patient Sam O'Neil - intake data for EKG insights");
  expect(full.text).toContain("Sam O'Neil is sharing their health record with you.");
  expect(full.text).toContain(`A note from Sam O'Neil:\n${note}`);
  expect(full.text).toContain("Works until: 31 January 2027");
  expect(full.html).toContain("Sam O&#39;Neil is sharing their health record with you");
  expect(full.html).toContain("Palpitations since May.<br>Please look at 12 January.");
  expect(full.html).toContain(`href="${INVITE.url}"`);
  expect(buildInviteEmail({ ...INVITE, patientName: "Sam", emailSubject: "For Tuesday" }).subject).toBe("For Tuesday");

  const withCode = buildInviteEmail({ ...INVITE, code: "48271950" });
  expect(withCode.text).toContain("Your code: 4827-1950");
  expect(withCode.html).toContain(">4827-1950</p>");
  expect(withCode.text).not.toContain("not in this email");

  const bare = buildInviteEmail(INVITE);
  expect(bare.subject).toBe("Intake data for EKG insights");
  for (const part of [bare.text, bare.html]) {
    expect(part).not.toMatch(/A note from|Patient|Works until/);
    expect(part).toContain("It is not in this email.");
    expect(part).toContain("What is Intake Tracker?");
    expect(part).toContain("Open EKG file");
  }
});

it("keeps an invitation and a sign-in apart for the email service", async () => {
  fetchMock.mockImplementation(async () => reply(200));
  await sendInviteEmail({ to: "d@example.com", ...INVITE }, "same");
  await sendSignInEmail(MAIL, "same");
  expect(fetchMock.mock.calls.map(([, init]) => (init!.headers as Record<string, string>)["Idempotency-Key"])).toEqual(["share-invite/same", "share-link/same"]);
});

it("sends only the one-time link at a sign-in", () => {
  const mail = buildSignInEmail({ url: URL_, patientName: "Sam" });
  expect(mail.subject).toBe("Open the health record of Sam");
  expect(mail.text).toContain("The health record of Sam is ready.");
  expect(mail.text).not.toMatch(/note|What is/i);
  expect(buildSignInEmail({ url: URL_, patientName: "" }).subject).toBe("Open the shared health record");
});
