/**
 * Canonical client data-model record types for intake-tracker.
 *
 * Moved verbatim out of `apps/web/src/lib/db.ts` in Phase 3a so the type root
 * lives in `@intake/types` (the Dexie runtime — the `new Dexie()` instance, the
 * `AppDatabase` type and the `version().stores()` migration blocks — stays in
 * the app). `db.ts` re-exports every symbol here, so existing `@/lib/db` type
 * importers are unaffected.
 *
 * PARITY COUPLING (do not break):
 *   - These interfaces are mirrored field-for-field by the Drizzle tables in
 *     `@intake/db/schema`. `apps/web/src/__tests__/schema-parity.test.ts` fails
 *     the build if they drift. When you add/rename a field here, update
 *     `@intake/db/schema` in the same change.
 *   - `apps/web/src/__tests__/dexie-schema-extractor.ts` parses THIS file as
 *     text (single-file `ts.createSourceFile`) and requires every Dexie table
 *     interface it checks (the 18 in its TABLE_TO_INTERFACE map) to be declared
 *     here. Keep every record interface in this one file — do not split them
 *     across modules, or the single-file parse will miss them.
 *
 * This module is pure types (zero runtime, zero imports) — keep it that way.
 */

/**
 * The substance a sodium entry was measured as. Salt (NaCl) and MSG are not
 * sodium: the record's `amount` is always the sodium they contain, in mg.
 */
export type SodiumSource = "sodium" | "salt" | "msg";

/** Unit of an entered sodium-source amount. */
export type SodiumSourceUnit = "mg" | "g";

export interface IntakeRecord {
  id: string;
  /**
   * "salt" is the historical key for the SODIUM tracker — its `amount` is
   * sodium mg, never grams of table salt. The key stays for data stability;
   * every label reads "Sodium".
   */
  type: "water" | "salt" | "sugar" | "potassium";
  amount: number; // ml for water, mg SODIUM for "salt", g for sugar, mg for potassium
  /**
   * Sodium rows only: what the user entered — `sourceAmount` `sourceUnit` of
   * `sodiumSource` (e.g. 2 g of salt), kept so the entry reads and edits as
   * typed while `amount` holds the converted sodium mg. Absent when the source
   * is unknown — rows written before these fields existed, and paths that only
   * ever produce sodium mg (voice, liquid presets): read those as sodium.
   */
  sodiumSource?: "sodium" | "salt" | "msg";
  sourceAmount?: number;
  sourceUnit?: "mg" | "g";
  timestamp: number; // Unix timestamp in milliseconds
  source?: string; // "manual", "food:apple", "voice", etc.
  note?: string; // Optional note for the entry
  createdAt: number; // Unix ms — set once on creation
  updatedAt: number; // Unix ms — updated on every mutation
  deletedAt: number | null; // null = active, number = soft-deleted timestamp
  deviceId: string; // device identifier for sync conflict resolution
  timezone: string; // IANA timezone, e.g. "Europe/Berlin"
  groupId?: string; // shared key linking records in a composable group
  originalInputText?: string; // stored on primary record only, for AI re-run
  groupSource?: string; // "ai_food_parse" | "ai_substance_lookup" | "manual"
}

export type AuditAction =
  | "ai_parse_request"
  | "ai_parse_success"
  | "ai_parse_error"
  | "data_export"
  | "data_import"
  | "data_clear"
  | "settings_change"
  | "api_key_set"
  | "api_key_clear"
  | "pin_set"
  | "pin_verify_success"
  | "pin_verify_failure"
  | "dose_taken"
  | "dose_skipped"
  | "dose_rescheduled"
  | "dose_time_edited"
  | "prescription_added"
  | "prescription_updated"
  | "inventory_adjusted"
  | "phase_activated"
  | "validation_error"
  | "dose_untaken"
  | "prescription_deleted"
  | "phase_completed"
  | "phase_started"
  | "stock_recalculated"
  | "inventory_added"
  | "inventory_deleted"
  | "titration_plan_updated"
  | "timezone_adjusted";

export interface AuditLog {
  id: string;
  timestamp: number;
  action: AuditAction;
  details?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

/**
 * How a weight, blood-pressure, urination or defecation record was entered:
 * "manual" = typed into a form, "voice" = the voice panel. Absent on rows
 * written before the field existed — read those as unknown.
 */
export type HealthRecordSource = "manual" | "voice";

export interface WeightRecord {
  id: string;
  weight: number; // in kg
  timestamp: number;
  note?: string;
  source?: HealthRecordSource; // absent = unknown (older rows)
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

export interface BloodPressureRecord {
  id: string;
  systolic: number; // top number (mmHg)
  diastolic: number; // bottom number (mmHg)
  heartRate?: number; // BPM (optional)
  irregularHeartbeat?: boolean; // optional flag for irregular heartbeat
  position: "standing" | "sitting";
  arm: "left" | "right";
  timestamp: number;
  note?: string;
  source?: HealthRecordSource; // absent = unknown (older rows)
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

export interface EatingRecord {
  id: string;
  timestamp: number;
  grams?: number; // optional weight in grams
  note?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
  groupId?: string; // shared key linking records in a composable group
  originalInputText?: string; // stored on primary record only, for AI re-run
  groupSource?: string; // "ai_food_parse" | "ai_substance_lookup" | "manual"
}

export interface UrinationRecord {
  id: string;
  timestamp: number;
  amountEstimate?: string;
  note?: string;
  source?: HealthRecordSource; // absent = unknown (older rows)
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

export interface DefecationRecord {
  id: string;
  timestamp: number;
  amountEstimate?: string; // "small" | "medium" | "large"
  note?: string;
  source?: HealthRecordSource; // absent = unknown (older rows)
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

export type PillShape = "round" | "oval" | "capsule" | "diamond" | "tablet";
export type FoodInstruction = "before" | "after" | "none";
export type DoseStatus = "taken" | "skipped" | "rescheduled" | "pending";

/** How a dose was logged: against a phase schedule, or as-needed (PRN). */
export type DoseKind = "scheduled" | "prn";

/**
 * One active ingredient of a combination drug, with its per-pill (or
 * per-reference-dose) strength. Combination tablets like Entresto/Vymada
 * carry two: e.g. `{ name: "Sacubitril", strength: 49 }` +
 * `{ name: "Valsartan", strength: 51 }` for a "Vymada 100" tablet.
 * The unit is shared with the parent record's `unit` field (normally "mg").
 */
export interface CompoundStrength {
  name: string;
  strength: number;
}

/** One active ingredient in "About this medicine" (plain English). */
export interface MedicineInfoCompound {
  name: string;
  /** The type of medicine, with a plain explanation in brackets. */
  drugClass: string;
  /** What it is for. */
  forText: string;
  howItWorks: string;
  sideEffects: string[];
}

/** A warning with what to do about it. */
export interface MedicineInfoWarning {
  risk: string;
  whatToDo: string;
}

/**
 * The stored "About this medicine" answer (POST /api/ai/medicine-about).
 * Written only by an explicit lookup or refresh. Non-indexed JSON — no Dexie
 * version bump. Pulled rows may carry `null` inside; read it through
 * `normalizeMedicineInfo`.
 */
export interface MedicineInfo {
  /** Epoch ms of the lookup. */
  fetchedAt: number;
  /**
   * The generic name the lookup was made for. When the prescription is
   * renamed, the stored answer is for another medicine. Absent on an answer
   * stored before this field existed.
   */
  forName?: string;
  /** The whole medicine's type; for a combination, how the parts work together. */
  drugClass: string;
  compounds: MedicineInfoCompound[];
  warnings: MedicineInfoWarning[];
  /** When not to take it. */
  contraindications: string[];
  foodInstruction: FoodInstruction;
  foodNote: string;
  pillDescription: string;
  visualIdentification?: string;
}

export type InteractionSeverity = "AVOID" | "CAUTION" | "OK";

export interface InteractionCheckRow {
  /** The other medication, as named in the request. */
  medication: string;
  severity: InteractionSeverity;
  description: string;
  /** The AI returned no result for this medication (shown as NOT ASSESSED). */
  notAssessed?: boolean;
}

/**
 * The last interaction check of a prescription against the user's other
 * active prescriptions. `medications` is the list it was checked against:
 * when the current list differs, the check is stale. Non-indexed JSON.
 */
export interface InteractionCheck {
  /** Epoch ms of the check. */
  checkedAt: number;
  /** The generic name the check was made for (see `MedicineInfo.forName`). */
  forName?: string;
  medications: string[];
  summary: string;
  rows: InteractionCheckRow[];
}

export interface Prescription {
  id: string;
  genericName: string;
  /** Optional: blank unless entered or suggested by the AI search. Pulled rows may carry `null`. */
  indication?: string;
  notes?: string;
  contraindications?: string[];
  warnings?: string[];
  /**
   * Active ingredients for a combination drug. Absent ⇒ single-compound
   * prescription (the common case). When present (length ≥ 2) the strengths
   * describe one standard reference dose and fix the compound ratio used to
   * label doses. Non-indexed — no Dexie version bump required.
   */
  compounds?: CompoundStrength[];
  /** "About this medicine", from the AI lookup. Non-indexed — no Dexie bump. */
  medicineInfo?: MedicineInfo;
  /** The last stored interaction check. Non-indexed — no Dexie bump. */
  interactionCheck?: InteractionCheck;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export type PhaseType = "maintenance" | "titration";

export interface MedicationPhase {
  id: string;
  prescriptionId: string;
  type: PhaseType;
  unit: string;
  startDate: number;
  endDate?: number;
  foodInstruction: FoodInstruction;
  foodNote?: string;
  notes?: string;
  status: "active" | "completed" | "cancelled" | "pending";
  titrationPlanId?: string; // links titration phases to their parent plan
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export type TitrationPlanStatus = "draft" | "active" | "completed" | "cancelled";

export interface TitrationPlan {
  id: string;
  title: string;
  conditionLabel: string; // e.g. "Heart failure", managed as unique labels
  recommendedStartDate?: number;
  status: TitrationPlanStatus;
  notes?: string;
  warnings?: string[]; // warning signs to look out for
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export interface PhaseSchedule {
  id: string;
  phaseId: string;
  /**
   * Canonical dose time: wall-clock "HH:MM" in `anchorTimezone`. This is what
   * the user chose and what stays fixed across DST changes.
   */
  time: string;
  /**
   * Derived from `time` + `anchorTimezone` (minutes from midnight UTC,
   * integer). A cache, not authoritative — it goes stale across DST, so
   * recompute from `time` rather than trusting it.
   */
  scheduleTimeUTC: number;
  anchorTimezone: string; // IANA timezone when schedule was created
  dosage: number;
  daysOfWeek: number[];
  enabled: boolean;
  unit?: string; // dosage unit for display, e.g. "mg"
  /**
   * First day the row applies ("YYYY-MM-DD", device-local date key, the same
   * key as `DoseLog.scheduledDate`). Set by an "Apply from" edit. A row
   * without it applies from the day it was created (`createdAt`).
   */
  effectiveFrom?: string;
  /**
   * First day the row no longer applies ("YYYY-MM-DD", exclusive). An
   * "Apply from" edit closes the old row at the new row's `effectiveFrom`.
   * A row without it applies until it is deleted (`deletedAt`).
   */
  effectiveTo?: string;
  /**
   * Set only on a row a pending "Switch to as needed" closed: the row's own
   * `effectiveTo` before the switch ("open" when it had none; not "",
   * which sync turns into NULL), so a cancel puts
   * back exactly that. Cleared when the switch is cancelled.
   */
  endBeforeSwitch?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export interface InventoryItem {
  id: string;
  prescriptionId: string;
  brandName: string;
  /** @deprecated Use inventoryTransactions sum. Will be removed in Phase 3. */
  currentStock?: number;
  /** Sum of `compounds` strengths for a combination tablet; the single
   *  per-pill strength otherwise. Always the pill-math denominator. */
  strength: number;
  /**
   * Per-pill breakdown for a combination tablet (e.g. Vymada 100 ⇒
   * Sacubitril 49 + Valsartan 51). Absent ⇒ single-compound pill.
   * `strength` stays authoritative for dose math; this is descriptive.
   */
  compounds?: CompoundStrength[];
  unit: string;
  pillShape: PillShape;
  pillColor: string;
  visualIdentification?: string;
  refillAlertDays?: number;
  refillAlertPills?: number;
  isActive: boolean;
  isArchived?: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

export interface InventoryTransaction {
  id: string;
  inventoryItemId: string;
  timestamp: number;
  amount: number;
  note?: string;
  type: "refill" | "consumed" | "adjusted" | "initial";
  doseLogId?: string; // links consumed transaction to the dose that caused it
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

export interface DailyNote {
  id: string;
  date: string; // YYYY-MM-DD
  prescriptionId?: string;
  doseLogId?: string;
  note: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

export interface DoseLog {
  id: string;
  /**
   * Absent only for an unlisted medicine: a PRN dose of something with no
   * prescription (a paracetamol), named by `medicineName`.
   */
  prescriptionId?: string;
  /** Name of an unlisted medicine. Set only when `prescriptionId` is absent. */
  medicineName?: string;
  /** Absent for PRN doses (kind='prn'), which have no phase/schedule. */
  phaseId?: string;
  scheduleId?: string;
  inventoryItemId?: string;
  scheduledDate: string;
  scheduledTime: string;
  status: DoseStatus;
  /** 'scheduled' (default) = from a phase schedule; 'prn' = as-needed. */
  kind?: DoseKind;
  /** Optional explicit dose (mg) for a PRN dose when not derivable from inventory. */
  doseMg?: number;
  /**
   * Snapshot of what was taken, frozen at log time so later schedule or
   * inventory edits cannot rewrite history. `doseAmount` is in `doseUnit`;
   * `pillsConsumed` pills of `pillStrength` each. Absent on older logs.
   */
  doseAmount?: number;
  doseUnit?: string;
  pillsConsumed?: number;
  pillStrength?: number;
  actionTimestamp?: number;
  /**
   * Legacy: the "HH:MM" an older build moved a rescheduled dose to. No
   * longer written; read only to convert old logs (see `remindAt`).
   */
  rescheduledTo?: string;
  /**
   * Epoch ms. The reminder instant after a reschedule (or a snooze). It
   * counts only while `status` is "rescheduled"; for any other status it is
   * history. Read it through `dueInstant`.
   */
  remindAt?: number;
  skipReason?: string;
  note?: string;
  timezone: string; // IANA timezone string, e.g. "Africa/Johannesburg"
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export interface SubstanceRecord {
  id: string;
  type: 'caffeine' | 'alcohol';
  amountMg?: number;           // caffeine mg
  amountStandardDrinks?: number; // alcohol: metric standard drinks (derived from abvPercent + volumeMl)
  abvPercent?: number;          // alcohol: alcohol by volume %, the user-entered input value
  volumeMl?: number;            // liquid volume for fluid balance linking
  description: string;
  source: 'water_intake' | 'eating' | 'standalone';
  sourceRecordId?: string;      // links to original intake record if migrated
  aiEnriched?: boolean;         // true if AI has refined the estimate
  timestamp: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
  groupId?: string; // shared key linking records in a composable group
  originalInputText?: string; // stored on primary record only, for AI re-run
  groupSource?: string; // "ai_food_parse" | "ai_substance_lookup" | "manual"
}

/** Sync queue op-log row (Dexie v16+, Phase 43 D-01).
 *  `id` is auto-increment (++id). `op: 'delete'` exists for future hard-delete paths
 *  but is unused in the P43 pilot (soft-deletes go through upsert with deletedAt set). */
export interface SyncQueueRow {
  id?: number;
  tableName: string;
  recordId: string;
  op: "upsert" | "delete";
  enqueuedAt: number;
  attempts: number;
}

/** Per-table pull cursor (Dexie v16+, Phase 43 D-07). Singleton per tableName. */
export interface SyncMetaRow {
  tableName: string;
  /**
   * Opaque cursor value returned by the pull route. Since the 2026-09 audit
   * it is the server-assigned write stamp (`server_updated_at`), not a row's
   * `updatedAt`; the name is kept for stored-cursor compatibility.
   */
  lastPulledUpdatedAt: number;
  /**
   * Tiebreaker for the keyset cursor — the `id` of the last row consumed at
   * `lastPulledUpdatedAt`. Pagination orders by `(updatedAt, id)` so that a
   * page boundary landing inside a run of rows that share one `updatedAt`
   * (e.g. the v11 migration stamped every record with a single timestamp)
   * cannot strand the rows after the boundary. Absent on cursors written by
   * pre-keyset clients — readers default it to `""` (sorts before any id).
   */
  lastPulledId?: string;
}

/** Source of a captured error/warning. Device-local debug data, never synced. */
export type ErrorLogSource =
  | "window-error"
  | "unhandled-rejection"
  | "error-boundary"
  | "console-error"
  | "console-warn"
  | "api-error";

/** Captured error/warning. Local-only (Dexie v17+); not part of backup or sync. */
export interface ErrorLogEntry {
  id: string;
  timestamp: number;
  source: ErrorLogSource;
  message: string;
  stack?: string;
  componentStack?: string;
  route?: string;
  userAgent?: string;
  appVersion?: string;
}

/**
 * Single-user medical profile (Dexie v18). Holds user-reported medical
 * conditions that give AI analytics insights clinical context (e.g. why the
 * sodium and fluid limits matter). The app treats it as a singleton — the
 * service layer reads the most-recently-updated active row — but each row
 * carries a globally-unique `id` so it backs up and cloud-syncs through the
 * standard record-oriented engine alongside every other table.
 */
export interface UserProfile {
  id: string;
  conditions: string[]; // user-reported medical conditions, e.g. "HFrEF"
  shareConditionsWithAI: boolean; // opt-in: include conditions in AI insights
  shareMedicationsWithAI: boolean; // opt-in: include active medications in AI insights
  aiInsightsConsentAt: number | null; // when the user first consented; null = never
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

/**
 * A cached AI analytics insight report (Dexie v19). Each row is one generated
 * "AI Insights" summary — the narrative and observations the model produced
 * for a rolling analysis window. Persisting them gives the user a history of
 * past assessments and lets a fresh analysis optionally compare against the
 * previous one. Synced and backed up like every other record-oriented table.
 */
export interface InsightReport {
  id: string;
  generatedAt: number; // when the AI produced this report (Unix ms)
  rangeStart: number; // analysis window start (Unix ms)
  rangeEnd: number; // analysis window end (Unix ms)
  narrative: string; // plain-language summary
  observations: string[]; // specific factual observations
  // URLs the model cited via web_search (deep mode only). Optional —
  // fast-mode reports and legacy rows from before sources were tracked
  // leave this undefined.
  sources?: string[];
  personalised: boolean; // whether the user's medical profile fed the analysis
  // "fast" = sync Sonnet summary; "deep" = async Opus + web-search deep
  // research. Optional for rows written before the two-tier rollout — the
  // client treats `undefined` as "fast".
  mode?: "fast" | "deep";
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

/** Felt (a symptom), Seen (a sign, such as a bruise) or Happened (an event). */
export type JournalEntryKind = "symptom" | "sign" | "event";

/** How exact the entry's time is: to the minute, roughly, or only the day. */
export type JournalTimePrecision = "exact" | "approx" | "day";

/**
 * One medical journal entry (Dexie v28): anything noticed about the body or
 * the day, in the person's own words, with whatever structure was said.
 * A logbook, not a tracker: an entry has one time and no end; if something
 * comes back, it is a new entry.
 *
 * `words` and `finding` are encrypted at rest on the server (see
 * apps/web/src/lib/server/field-vault.ts); on the device and on the wire
 * they are plain text. Deleting an entry blanks them, so a tombstone keeps
 * no content.
 */
export interface JournalEntry {
  id: string;
  /** When it happened (Unix ms). */
  timestamp: number;
  timePrecision: JournalTimePrecision;
  /** Exactly what was said or typed (at most 500 characters). */
  words: string;
  /** Short title a doctor reads first: "Knee pain", "Woke up late" (at most 60). */
  finding: string;
  kind: JournalEntryKind;
  /** Body-place ids from @intake/core journal (e.g. "knee-l"); empty when not tied to a place. */
  places: string[];
  /** 0–10 numeric rating (LOINC 72514-3), or null when not rated. */
  severity: number | null;
  source?: HealthRecordSource; // absent = unknown
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  timezone: string;
}

/**
 * A liquid preset as stored in the synced settings row. The app's
 * `LiquidPreset` (apps/web `lib/constants`) is the full shape; the synced row
 * keeps it opaque (Postgres `jsonb`) so a new preset field does not need a
 * schema change.
 */
export type SyncedLiquidPreset = { id: string; name: string } & Record<string, unknown>;

/**
 * The user's synced settings (Dexie v24) — the settings that describe the
 * user rather than the device: daily limits and their extended buffers,
 * optional trackers, the day-start hour, the week start, liquid presets,
 * medication regions, reminder follow-up settings and the home timezone.
 * Device-only preferences (theme, animation timing, swipe and quick-nav,
 * shake-to-report, clock format, +/- increments, storage mode) stay in
 * localStorage.
 *
 * Treated as a per-user singleton like `UserProfile`: the row id is the
 * account id when one is known, and readers take the newest live row. The
 * sync engine resolves conflicts per whole row (last write wins by
 * `updatedAt`). See apps/web `lib/settings-sync.ts`.
 */
export interface UserSettings {
  id: string;
  waterLimit: number; // ml
  saltLimit: number; // mg sodium
  sugarLimit: number; // g
  potassiumLimit: number; // mg
  waterExtendedBuffer: number; // ml
  saltExtendedBuffer: number; // mg
  sugarExtendedBuffer: number; // g
  optionalTrackers: { sugar: boolean; potassium: boolean };
  dayStartHour: number; // 0-23
  // First day of the displayed week, 0-6 (JS getDay; 1 = Monday). Absent on
  // rows written before the setting existed: readers keep their own value.
  weekStartsOn?: number;
  liquidPresets: SyncedLiquidPreset[];
  primaryRegion: string; // ISO code, "" = not specified
  secondaryRegion: string;
  reminderFollowUpCount: number;
  reminderFollowUpInterval: number; // minutes
  // Dose rules (minutes). Absent on rows written before they existed:
  // readers keep their own value.
  // Take asks for the time taken when later than this after the dose time.
  // 0 = always ask, -1 = never ask.
  lateWindowMinutes?: number;
  // Reminders repeat, and a dose with no action becomes missed, until this
  // long after the dose time.
  reminderPeriodMinutes?: number;
  // Skip asks why ("Ask me every time").
  askSkipReason?: boolean;
  // IANA zone the user's dose schedules belong to; null = never confirmed.
  homeTimezone: string | null;
  homeTimezoneConfirmedAt: number | null; // when homeTimezone was last set
  /**
   * When each setting was last changed on any device (`{ [key]: Unix ms }`).
   * Conflicts resolve per setting by these stamps, so two devices editing
   * different settings both keep their edit. Absent on rows written before
   * the field existed: every setting then counts as changed at `updatedAt`.
   */
  fieldUpdatedAt?: Record<string, number>;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}
