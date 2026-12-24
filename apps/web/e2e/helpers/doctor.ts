import { existsSync, readFileSync } from "node:fs";
import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";
import { heartbeat, makeEdf } from "../../../../packages/recordings/test/make";

/** What the doctor's side of an E2E run needs: entries on the server, the emails, an EKG file. */

/** 12 January 2027 is in the future, so the sample days are a year before. Berlin is UTC+1 then. */
export const at = (hour: number, minute = 0, day = 12) => Date.UTC(2026, 0, day, hour - 1, minute);

const SYNCED = { deletedAt: null, deviceId: "e2e", timezone: "Europe/Berlin" };
type Row = { id: string } & Record<string, unknown>;
const op = (tableName: string, timestamp: number, row: Row) => ({
  tableName,
  row: { ...SYNCED, timestamp, createdAt: timestamp, updatedAt: timestamp, ...row },
});

/** A day of entries, the same for every test and every run. */
const ENTRIES = [
  op("substanceRecords", at(10, 15), { id: "e2e-care-coffee", type: "caffeine", amountMg: 95, volumeMl: 250, description: "Flat white", source: "standalone" }),
  op("intakeRecords", at(12, 50), { id: "e2e-care-water", type: "water", amount: 330, note: "PRIVATE NOTE" }),
  op("eatingRecords", at(13, 10), { id: "e2e-care-lunch", note: "Lentil soup", grams: 400 }),
  // Saved with the soup: the log shows them as one entry.
  op("intakeRecords", at(13, 10), { id: "e2e-care-lunch-salt", type: "salt", amount: 820, note: "PRIVATE NOTE" }),
  op("intakeRecords", at(13, 10), { id: "e2e-care-lunch-salt-2", type: "salt", amount: 30 }),
  op("intakeRecords", at(13, 10), { id: "e2e-care-lunch-sugar", type: "sugar", amount: 6 }),
  op("journalEntries", at(14, 29), {
    id: "e2e-care-stairs", timePrecision: "exact", finding: "Heart pounding", kind: "symptom", places: ["chest"], severity: 4,
    words: "Put the second bag down on the landing and felt it straight away. ".repeat(14).trim(),
  }),
  op("bloodPressureRecords", at(14, 48), { id: "e2e-care-bp", systolic: 138, diastolic: 84, heartRate: 104, position: "sitting", arm: "left", note: "PRIVATE NOTE" }),
  op("journalEntries", at(18, 30), { id: "e2e-care-bike", timePrecision: "approx", finding: "Cycled home", kind: "event", places: [], severity: null, words: "Flat, easy pace." }),
  op("weightRecords", at(7, 30, 13), { id: "e2e-care-weight", weight: 81.4 }),
];

/** Puts the entries on the server the way the app does: through a sync push. */
export async function seedEntries(page: Page): Promise<void> {
  const answer = await page.request.post("/api/sync/push", {
    data: { ops: ENTRIES.map((entry, i) => ({ queueId: i + 1, op: "upsert", ...entry })) },
  });
  const body = (await answer.json()) as { rejected?: unknown[] };
  if (!answer.ok() || body.rejected?.length) throw new Error(`Seeding failed: ${answer.status()} ${JSON.stringify(body)}`);
}

/** Cloud sync on, in every page of this context. */
export async function withCloudSync(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const key = "intake-tracker-settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as { state?: object; version?: number };
    localStorage.setItem(key, JSON.stringify({ version: 18, ...saved, state: { ...saved.state, storageMode: "cloud-sync" } }));
  });
}

/**
 * Deletes everything the test account has on the server. The other specs share
 * the account, and the app would sync these entries into theirs.
 */
export async function wipeServer(request: APIRequestContext): Promise<void> {
  const answer = await request.post("/api/sync/wipe");
  if (!answer.ok()) throw new Error(`Could not clean up: ${answer.status()} ${await answer.text()}`);
}

interface Mail {
  to: string;
  subject: string;
  url: string;
  text: string;
}
/** The emails sent to an address, oldest first: the server writes them to a file instead of sending them. */
export function mailsTo(address: string): Mail[] {
  const file = process.env.CARE_MAIL_CAPTURE_FILE;
  if (!file || !existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Mail)
    .filter((mail) => mail.to === address);
}

/** An hour of EKG as a Bittium Faros writes it, from 14:00: 60 beats a minute, 120 from 14:28 to 14:33, the button pressed at 14:30. */
export function farosFile(date = "12.01.26"): { name: string; mimeType: string; buffer: Buffer } {
  const SECONDS = 3600;
  const PRESSED = 30 * 60;
  const file = makeEdf({
    start: [date, "14.00.00"],
    recording: "Startdate X X X DEVTYPE=Faros180_TZ=+0100",
    onsets: Array.from({ length: SECONDS }, (_, i) => i),
    signals: [
      { label: "ECG", n: 125, value: (s, i) => Math.round(heartbeat(s + i / 125, s >= 28 * 60 && s < 33 * 60 ? 0.5 : 1)) },
      { label: "Marker", unit: "", n: 1, value: (s) => (s === PRESSED ? 1 : 0) },
    ],
  });
  return { name: "holter.edf", mimeType: "application/octet-stream", buffer: Buffer.from(file) };
}
