import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildSignInEmail, isEmailReady, sendSignInEmail } from "@/lib/server/care/email";
import { renderEmail } from "@/lib/server/care/email-layout";

const URL_ = "https://app.test/shared/open#token";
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
    expect(await sendSignInEmail("d@example.com", URL_, "hash")).toBe(true);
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
      expect(await sendSignInEmail("d@example.com", URL_, "hash")).toBe(true);
      const keys = fetchMock.mock.calls.map(([, init]) => (init!.headers as Record<string, string>)["Idempotency-Key"]);
      expect(keys).toEqual(["share-link/hash", "share-link/hash"]);
    }
  });

  it("gives up on a refusal, and logs neither the address nor the link", async () => {
    fetchMock.mockResolvedValue(reply(422, { name: "validation_error", message: "d@example.com is not valid" }));
    expect(await sendSignInEmail("d@example.com", URL_, "hash")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logged()).toContain("422 validation_error");
    expect(logged()).not.toMatch(/d@example|token/);
  });

  it("says no when it is not set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(isEmailReady()).toBe(false);
    expect(await sendSignInEmail("d@example.com", URL_, "hash")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never writes to the test file on a deployment", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "mail-")), "mail.jsonl");
    vi.stubEnv("CARE_MAIL_CAPTURE_FILE", file);
    vi.stubEnv("VERCEL", "1");
    fetchMock.mockResolvedValue(reply(200));
    await sendSignInEmail("d@example.com", URL_, "hash");
    expect(existsSync(file)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.stubEnv("VERCEL", "");
    await sendSignInEmail("d@example.com", URL_, "hash");
    expect(existsSync(file)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

it("escapes everything put into the layout", () => {
  const html = renderEmail({
    title: "<b>t</b>", paragraphs: ["<i>p</i>"], button: { text: "<u>b</u>", url: 'https://x/"><script>' }, afterButton: ["&"], footer: "'f'",
  });
  expect(html).not.toMatch(/<b>|<i>|<u>|<script/i);
  expect(buildSignInEmail(URL_).subject).toBe("Your link to the shared record");
});
