/**
 * Tool layer of doctor access: scopes, validation, refusals and what reaches
 * the audit log. The work itself runs against a real Postgres in
 * mcp-doctor-access.integration.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { Client } from "@modelcontextprotocol/client";

const care = vi.hoisted(() => ({
  doctors: vi.fn(),
  lookedLog: vi.fn(),
  linkFor: vi.fn(),
  counts: vi.fn(),
  preview: vi.fn(),
  add: vi.fn(),
  update: vi.fn(),
  invite: vi.fn(),
  revoke: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/mcp/care", () => care);
const writeMcpAudit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mcp/audit", () => ({ writeMcpAudit }));

import { registerCareReadTools, registerCareWriteTools } from "@/lib/mcp/care-tools";
import { CARE_TOOLS } from "@/lib/mcp/tool-catalog";

const OLD = ["intake-tracker:read", "intake-tracker:write", "intake-tracker:journal"];
const ALL = [...OLD, "intake-tracker:care"];

async function connect(scopes = ALL): Promise<Client> {
  const server = new McpServer({ name: "test", version: "0.0.0" });
  registerCareReadTools(server);
  registerCareWriteTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const send = clientTransport.send.bind(clientTransport);
  clientTransport.send = (message, options) =>
    send(message, {
      ...options,
      authInfo: { token: "t", clientId: "client-1", scopes, extra: { userId: "user-1", clientId: "client-1" } },
    });
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await client.connect(clientTransport);
  return client;
}
const textOf = (r: Awaited<ReturnType<Client["callTool"]>>) => (r.content as { text: string }[]).map((c) => c.text).join("\n");
const called = () => Object.values(care).some((fn) => fn.mock.calls.length > 0);

const ID = "6f1c2a8e-5b7d-4c3a-9e2f-1a2b3c4d5e6f";
const DOCTOR = {
  name: "Dr M. Adler",
  email: "adler@example.com",
  metrics: ["bp", "journal"],
  logs_from: "2027-01-12",
};
const ARGS: Record<string, Record<string, unknown>> = {
  list_doctors: {},
  get_doctor_log: { doctor_id: ID },
  get_doctor_link: { doctor_id: ID },
  count_shareable_records: {},
  preview_doctor_access: { metrics: ["bp"] },
  add_doctor: DOCTOR,
  update_doctor: { doctor_id: ID, name: "Practice" },
  email_doctor: { doctor_id: ID },
  revoke_doctor: { doctor_id: ID },
  remove_doctor: { doctor_id: ID },
};

let client: Client;
beforeEach(async () => {
  for (const fn of Object.values(care)) fn.mockReset().mockResolvedValue({ ok: true });
  writeMcpAudit.mockReset();
  client = await connect();
});

describe("doctor access tools", () => {
  it("registers every care tool, and marks those that share as reaching outside", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...CARE_TOOLS].sort());
    expect(Object.keys(ARGS).sort()).toEqual([...CARE_TOOLS].sort());
    for (const name of ["add_doctor", "update_doctor"]) {
      const tool = tools.find((t) => t.name === name)!;
      expect(tool.annotations).toMatchObject({ readOnlyHint: false, openWorldHint: true });
      expect(tool.description).toMatch(/wait for their yes/);
      expect(tool.description).toMatch(/never put it in an email or message to the doctor/);
      expect(tool.description).toMatch(/shared practice address, ask the user/);
    }
  });

  it("asks a connection approved before the care scope to reconnect", async () => {
    const old = await connect(OLD);
    for (const [name, args] of Object.entries(ARGS)) {
      const res = await old.callTool({ name, arguments: args });
      expect(res.isError, name).toBe(true);
      expect(textOf(res), name).toMatch(/doctor access.*connect it again/);
    }
    expect(called()).toBe(false);
  });

  it("changes nothing without the write scope", async () => {
    const reader = await connect(["intake-tracker:read", "intake-tracker:care"]);
    for (const name of ["add_doctor", "update_doctor", "email_doctor", "revoke_doctor", "remove_doctor"])
      expect((await reader.callTool({ name, arguments: ARGS[name]! })).isError, name).toBe(true);
    expect(called()).toBe(false);
    expect((await reader.callTool({ name: "list_doctors", arguments: {} })).isError).toBeFalsy();
  });

  it("puts the code in the email unless told not to", async () => {
    for (const [args, emailCode] of [[{}, true], [{ email_code: true }, true], [{ email_code: false }, false]] as const) {
      await client.callTool({ name: "add_doctor", arguments: { ...DOCTOR, ...args } });
      expect(care.add.mock.lastCall![1]).toMatchObject({ emailCode });
      await client.callTool({ name: "update_doctor", arguments: { doctor_id: ID, make_new_code: true, ...args } });
      expect(care.update.mock.lastCall![2]).toMatchObject({ emailCode });
    }
    await client.callTool({ name: "email_doctor", arguments: { doctor_id: ID, code: "4827 1950" } });
    expect(care.invite.mock.lastCall!.slice(1)).toEqual([ID, "4827 1950"]);
  });

  it("says whether the connection may read the journal", async () => {
    await client.callTool({ name: "add_doctor", arguments: DOCTOR });
    expect(care.add.mock.calls[0]![0]).toMatchObject({ userId: "user-1", journal: true });
    const without = await connect(ALL.filter((s) => !s.endsWith("journal")));
    await without.callTool({ name: "add_doctor", arguments: DOCTOR });
    expect(care.add.mock.calls[1]![0]).toMatchObject({ journal: false });
  });

  it.each([
    ["add_doctor", { ...DOCTOR, logs_from: undefined }, /logs_from/],
    ["add_doctor", { ...DOCTOR, logs_from: "12/01/2027" }, /YYYY-MM-DD/],
    ["add_doctor", { ...DOCTOR, logs_from: "2027-01-12T24:00" }, /YYYY-MM-DDTHH:MM/],
    ["add_doctor", { ...DOCTOR, logs_to: "2027-02-30T12:00" }, /does not exist/],
    ["add_doctor", { ...DOCTOR, logs_from: "2027-02-30" }, /does not exist/],
    ["add_doctor", { ...DOCTOR, email: "adler" }, /email/i],
    ["add_doctor", { ...DOCTOR, metrics: [] }, /metrics/],
    ["add_doctor", { ...DOCTOR, metrics: ["ecg"] }, /metrics/],
    ["add_doctor", { ...DOCTOR, code: "12 34" }, /8 digits/],
    ["add_doctor", { ...DOCTOR, note: "x".repeat(601) }, /note/],
    ["revoke_doctor", { doctor_id: "adler@example.com" }, /list_doctors/],
    ["update_doctor", { doctor_id: ID }, /at least one thing/],
    ["update_doctor", { doctor_id: ID, make_new_code: false, email_code: true }, /at least one thing/],
    ["preview_doctor_access", {}, /either doctor_id or metrics/],
    ["preview_doctor_access", { doctor_id: ID, metrics: ["bp"] }, /either doctor_id or metrics/],
    ["preview_doctor_access", { doctor_id: ID, logs_from: "2027-01-12" }, /saved days/],
  ])("refuses %s with %j", async (name, args, reason) => {
    const res = await client.callTool({ name, arguments: args });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toMatch(reason);
    expect(called()).toBe(false);
    expect(writeMcpAudit).not.toHaveBeenCalled();
  });

  it("keeps null (no limit) apart from left out (unchanged)", async () => {
    await client.callTool({ name: "update_doctor", arguments: { doctor_id: ID, logs_to: null } });
    const change = care.update.mock.calls[0]![2] as Record<string, unknown>;
    expect(change.logsTo).toBeNull();
    expect(change.logsFrom).toBeUndefined();
    expect(change.accessEnds).toBeUndefined();
  });

  it("keeps names, addresses, codes and the note out of the audit log", async () => {
    const secret = { name: "SECRET-1", email: "secret-2@example.com", code: "7025-3386", patient_name: "SECRET-4", email_subject: "SECRET-5", note: "SECRET-6" };
    await client.callTool({ name: "add_doctor", arguments: { ...DOCTOR, ...secret } });
    await client.callTool({ name: "update_doctor", arguments: { doctor_id: ID, ...secret } });
    expect(JSON.stringify(writeMcpAudit.mock.calls)).not.toMatch(/secret|7025/i);
    expect(writeMcpAudit.mock.calls[0]![0]).toMatchObject({ argsForAudit: { metrics: ["bp", "journal"], logs_from: "2027-01-12" } });
    expect(writeMcpAudit.mock.calls[1]![0]).toMatchObject({ argsForAudit: { doctor_id: ID } });
  });
});
