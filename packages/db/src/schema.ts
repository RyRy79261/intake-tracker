/**
 * Postgres schema — single source of truth for all 38 tables.
 *
 * Mirrors the @intake/types/records Dexie interfaces exactly (20 app tables),
 * plus 4 push notification tables that replace scripts/push-migration.sql,
 * and the server-only tables that have no Dexie counterpart: 4 for AI
 * (user_api_keys, user_key_shares, ai_usage, insight_jobs), 4 for the MCP
 * connector (mcp_oauth_clients, mcp_auth_codes, mcp_access_tokens,
 * mcp_audit_log), native_auth_codes, and 5 for doctor access
 * (care_contacts, share_grants, share_links, share_sessions, share_log).
 *
 * Conventions:
 *   - TS property: camelCase (matches Dexie interfaces)
 *   - SQL column:  snake_case (first arg to the column builder)
 *   - Unix-ms timestamps: bigint mode:"number" (matches Dexie's number-based timestamps)
 *   - Union types: text + CHECK constraint (D-04 — not pgEnum)
 *   - Arrays: native Postgres arrays (text[], integer[]) — D-03
 *   - user_id: text, NOT NULL, FK → neon_auth.users_sync(id) ON DELETE CASCADE (D-07)
 *   - Inner FKs (prescription_id, phase_id, etc.): declared without cascade (D-08)
 *   - Sync scaffolding on every app table: created_at / updated_at / deleted_at / device_id
 *
 * Parity enforcement: src/__tests__/schema-parity.test.ts (Plan 42-03) verifies that
 * every Dexie table field has a matching column here, with `userId` and
 * `serverUpdatedAt` (the server-assigned pull cursor) as the only permitted
 * Drizzle-only additions.
 *
 * NEVER edit this file without regenerating migrations: pnpm exec drizzle-kit generate
 */
import {
  pgSchema,
  pgTable,
  text,
  integer,
  bigint,
  boolean,
  real,
  jsonb,
  serial,
  date,
  timestamp,
  check,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Server-assigned change stamp (Unix ms) on every synced table — the pull
 * cursor. It is set by the push route on every insert/update/tombstone and is
 * never read from, or returned to, the client.
 *
 * Why not `updated_at`: that is the client's wall clock, kept for
 * last-write-wins. A record written offline and pushed hours later keeps its
 * old `updated_at`, which already sits below every other device's cursor, so
 * those devices never pulled it (audit sync-engine#3). The default covers
 * direct inserts (and the ADD COLUMN on existing rows before the backfill).
 */
const serverUpdatedAt = () =>
  bigint("server_updated_at", { mode: "number" })
    .notNull()
    .default(sql`(floor(extract(epoch from now()) * 1000))::bigint`);

// ─────────────────────────────────────────────────────────────────────────
// neon_auth.users_sync — local mirror of authenticated users.
//
// Neon Auth's hosted user-sync was never enabled on this database, so this
// table is created and populated by the app itself: 0000_init.sql creates it
// and withAuth() upserts {id, email} on every authenticated request. Every
// other table's user_id FK points here, so the upsert must happen before any
// user-scoped insert.
// ─────────────────────────────────────────────────────────────────────────
const neonAuth = pgSchema("neon_auth");
export const usersSync = neonAuth.table("users_sync", {
  id: text("id").primaryKey(),
  email: text("email"),
});

// ─────────────────────────────────────────────────────────────────────────
// Health records
// ─────────────────────────────────────────────────────────────────────────

export const intakeRecords = pgTable(
  "intake_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    amount: integer("amount").notNull(),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    source: text("source"),
    note: text("note"),
    groupId: text("group_id"),
    originalInputText: text("original_input_text"),
    groupSource: text("group_source"),
    // Sodium ("salt"-typed) rows: the substance the user entered and the
    // amount/unit as typed. `amount` stays the converted sodium mg.
    sodiumSource: text("sodium_source"),
    sourceAmount: real("source_amount"),
    sourceUnit: text("source_unit"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    typeCheck: check(
      "intake_records_type_check",
      sql`${t.type} IN ('water','salt','sugar','potassium')`,
    ),
    sodiumSourceCheck: check(
      "intake_records_sodium_source_check",
      sql`${t.sodiumSource} IS NULL OR ${t.sodiumSource} IN ('sodium','salt','msg')`,
    ),
    sourceUnitCheck: check(
      "intake_records_source_unit_check",
      sql`${t.sourceUnit} IS NULL OR ${t.sourceUnit} IN ('mg','g')`,
    ),
    userUpdatedIdx: index("idx_intake_user_updated").on(t.userId, t.updatedAt),
    userServerUpdatedIdx: index("idx_intake_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    typeTimestampIdx: index("idx_intake_type_ts").on(t.type, t.timestamp),
    groupIdx: index("idx_intake_group").on(t.groupId),
  }),
);

export const weightRecords = pgTable(
  "weight_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    // Dexie stores kg as number — commonly decimals like 72.5. Use `real` for
    // 4-byte floating point. Non-breaking upgrade from `integer` since the
    // Dexie interface already accepts decimals.
    weight: real("weight").notNull(),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    note: text("note"),
    // "manual" (form) or "voice"; null on rows written before it existed.
    source: text("source"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_weight_user_updated").on(t.userId, t.updatedAt),
    userServerUpdatedIdx: index("idx_weight_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
  }),
);

export const bloodPressureRecords = pgTable(
  "blood_pressure_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    systolic: integer("systolic").notNull(),
    diastolic: integer("diastolic").notNull(),
    heartRate: integer("heart_rate"),
    irregularHeartbeat: boolean("irregular_heartbeat"),
    position: text("position").notNull(),
    arm: text("arm").notNull(),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    note: text("note"),
    // "manual" (form) or "voice"; null on rows written before it existed.
    source: text("source"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    positionCheck: check(
      "blood_pressure_records_position_check",
      sql`${t.position} IN ('standing','sitting')`,
    ),
    armCheck: check(
      "blood_pressure_records_arm_check",
      sql`${t.arm} IN ('left','right')`,
    ),
    userUpdatedIdx: index("idx_bp_user_updated").on(t.userId, t.updatedAt),
    userServerUpdatedIdx: index("idx_bp_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    timestampIdx: index("idx_bp_ts").on(t.timestamp),
  }),
);

export const eatingRecords = pgTable(
  "eating_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    grams: integer("grams"),
    note: text("note"),
    groupId: text("group_id"),
    originalInputText: text("original_input_text"),
    groupSource: text("group_source"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_eating_user_updated").on(t.userId, t.updatedAt),
    userServerUpdatedIdx: index("idx_eating_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    groupIdx: index("idx_eating_group").on(t.groupId),
  }),
);

export const urinationRecords = pgTable(
  "urination_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    amountEstimate: text("amount_estimate"),
    note: text("note"),
    // "manual" (form) or "voice"; null on rows written before it existed.
    source: text("source"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_urination_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_urination_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
  }),
);

export const defecationRecords = pgTable(
  "defecation_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    amountEstimate: text("amount_estimate"),
    note: text("note"),
    // "manual" (form) or "voice"; null on rows written before it existed.
    source: text("source"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_defecation_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_defecation_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
  }),
);

export const substanceRecords = pgTable(
  "substance_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    amountMg: integer("amount_mg"),
    // Standard drinks are often fractional (e.g. 1.5). Use real.
    amountStandardDrinks: real("amount_standard_drinks"),
    // Alcohol by volume %, the user-entered input value. Fractional (e.g. 4.2).
    abvPercent: real("abv_percent"),
    volumeMl: integer("volume_ml"),
    description: text("description").notNull(),
    source: text("source").notNull(),
    // Inner FK without cascade (D-08). Lazy callback so forward-ref works if needed.
    sourceRecordId: text("source_record_id").references(
      () => intakeRecords.id,
    ),
    aiEnriched: boolean("ai_enriched"),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    groupId: text("group_id"),
    originalInputText: text("original_input_text"),
    groupSource: text("group_source"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    typeCheck: check(
      "substance_records_type_check",
      sql`${t.type} IN ('caffeine','alcohol')`,
    ),
    sourceCheck: check(
      "substance_records_source_check",
      sql`${t.source} IN ('water_intake','eating','standalone')`,
    ),
    abvPercentRangeCheck: check(
      "substance_records_abv_percent_range",
      sql`${t.abvPercent} IS NULL OR (${t.abvPercent} >= 0 AND ${t.abvPercent} <= 100)`,
    ),
    userUpdatedIdx: index("idx_substance_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_substance_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    typeTimestampIdx: index("idx_substance_type_ts").on(t.type, t.timestamp),
    groupIdx: index("idx_substance_group").on(t.groupId),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// Medication domain
//
// NOTE: `prescriptions` is defined first because it is referenced by
// `medicationPhases`, `inventoryItems`, `dailyNotes`, and `doseLogs`.
// `titrationPlans` is placed above `medicationPhases` because Drizzle's
// `.references(() => titrationPlans.id)` evaluates the callback lazily but
// module-scope `const` declarations cannot reference symbols declared later
// in the same file (TDZ). Keep declaration order: prescriptions → titrationPlans
// → medicationPhases → phaseSchedules → inventoryItems → doseLogs → inventoryTransactions.
// Parity test (Plan 42-03) does not care about file order, only exports.
// ─────────────────────────────────────────────────────────────────────────

export const prescriptions = pgTable(
  "prescriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    genericName: text("generic_name").notNull(),
    // Nullable: the add-medication wizard leaves it blank unless the AI search
    // suggests one, and the push route stores "" as NULL (audit sync-engine#10).
    indication: text("indication"),
    notes: text("notes"),
    contraindications: text("contraindications").array(),
    warnings: text("warnings").array(),
    // Combination-drug active ingredients (mirrors Dexie CompoundStrength[]).
    compounds: jsonb("compounds").$type<{ name: string; strength: number }[]>(),
    // "About this medicine" and the last stored interaction check (mirror
    // Dexie MedicineInfo / InteractionCheck). Opaque JSON to the server.
    medicineInfo: jsonb("medicine_info").$type<Record<string, unknown>>(),
    interactionCheck: jsonb("interaction_check").$type<Record<string, unknown>>(),
    isActive: boolean("is_active").notNull(),
    // NOTE: no timezone column — Prescription interface in @intake/types/records omits it.
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_prescriptions_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_prescriptions_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    isActiveIdx: index("idx_prescriptions_active").on(t.isActive),
  }),
);

export const titrationPlans = pgTable(
  "titration_plans",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    conditionLabel: text("condition_label").notNull(),
    recommendedStartDate: bigint("recommended_start_date", { mode: "number" }),
    status: text("status").notNull(),
    notes: text("notes"),
    warnings: text("warnings").array(),
    // NOTE: no timezone column — TitrationPlan interface omits it.
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    statusCheck: check(
      "titration_plans_status_check",
      sql`${t.status} IN ('draft','active','completed','cancelled')`,
    ),
    userUpdatedIdx: index("idx_titration_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_titration_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    conditionIdx: index("idx_titration_condition").on(t.conditionLabel),
    statusIdx: index("idx_titration_status").on(t.status),
  }),
);

export const medicationPhases = pgTable(
  "medication_phases",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    prescriptionId: text("prescription_id")
      .notNull()
      .references(() => prescriptions.id),
    type: text("type").notNull(),
    unit: text("unit").notNull(),
    startDate: bigint("start_date", { mode: "number" }).notNull(),
    endDate: bigint("end_date", { mode: "number" }),
    foodInstruction: text("food_instruction").notNull(),
    foodNote: text("food_note"),
    notes: text("notes"),
    status: text("status").notNull(),
    titrationPlanId: text("titration_plan_id").references(
      () => titrationPlans.id,
    ),
    // NOTE: no timezone column — MedicationPhase interface omits it.
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    typeCheck: check(
      "medication_phases_type_check",
      sql`${t.type} IN ('maintenance','titration')`,
    ),
    foodInstructionCheck: check(
      "medication_phases_food_instruction_check",
      sql`${t.foodInstruction} IN ('before','after','none')`,
    ),
    statusCheck: check(
      "medication_phases_status_check",
      sql`${t.status} IN ('active','completed','cancelled','pending')`,
    ),
    userUpdatedIdx: index("idx_phases_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_phases_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    prescriptionIdx: index("idx_phases_prescription").on(t.prescriptionId),
    statusTypeIdx: index("idx_phases_status_type").on(t.status, t.type),
  }),
);

export const phaseSchedules = pgTable(
  "phase_schedules",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    phaseId: text("phase_id")
      .notNull()
      .references(() => medicationPhases.id),
    /** Canonical wall-clock "HH:MM" in anchorTimezone; scheduleTimeUTC is derived. */
    time: text("time").notNull(),
    scheduleTimeUTC: integer("schedule_time_utc").notNull(),
    // PhaseSchedule uses anchorTimezone instead of a plain `timezone` column.
    anchorTimezone: text("anchor_timezone").notNull(),
    // Dosages commonly decimal (e.g. 0.5 mg half-pill).
    dosage: real("dosage").notNull(),
    daysOfWeek: integer("days_of_week").array().notNull(),
    enabled: boolean("enabled").notNull(),
    unit: text("unit"),
    // "Apply from" window: device-local date keys ("YYYY-MM-DD"), from
    // inclusive, to exclusive. Null on rows dated by createdAt/deletedAt.
    effectiveFrom: text("effective_from"),
    effectiveTo: text("effective_to"),
    // On a row a pending switch to as needed closed: its effectiveTo before
    // the switch ("open" = it had none). Null otherwise.
    endBeforeSwitch: text("end_before_switch"),
    // NOTE: no `timezone` column — PhaseSchedule omits it; anchorTimezone covers it.
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_phase_schedules_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_phase_schedules_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    phaseIdx: index("idx_phase_schedules_phase").on(t.phaseId),
    enabledIdx: index("idx_phase_schedules_enabled").on(t.enabled),
  }),
);

export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    prescriptionId: text("prescription_id")
      .notNull()
      .references(() => prescriptions.id),
    brandName: text("brand_name").notNull(),
    /** @deprecated Kept for Dexie interface parity; inventoryTransactions is authoritative. */
    currentStock: real("current_stock"),
    strength: real("strength").notNull(),
    // Per-pill combination-drug breakdown (mirrors Dexie CompoundStrength[]).
    compounds: jsonb("compounds").$type<{ name: string; strength: number }[]>(),
    unit: text("unit").notNull(),
    pillShape: text("pill_shape").notNull(),
    pillColor: text("pill_color").notNull(),
    visualIdentification: text("visual_identification"),
    refillAlertDays: integer("refill_alert_days"),
    refillAlertPills: integer("refill_alert_pills"),
    isActive: boolean("is_active").notNull(),
    isArchived: boolean("is_archived"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    pillShapeCheck: check(
      "inventory_items_pill_shape_check",
      sql`${t.pillShape} IN ('round','oval','capsule','diamond','tablet')`,
    ),
    userUpdatedIdx: index("idx_inventory_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_inventory_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    prescriptionIdx: index("idx_inventory_prescription").on(t.prescriptionId),
    isActiveIdx: index("idx_inventory_active").on(t.isActive),
  }),
);

export const doseLogs = pgTable(
  "dose_logs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    // Null only for an unlisted medicine (a paracetamol taken once): a PRN
    // dose with no prescription, named by `medicineName` instead.
    prescriptionId: text("prescription_id").references(() => prescriptions.id),
    medicineName: text("medicine_name"),
    // Nullable for PRN ("as needed") doses, which have no phase/schedule. The
    // kindFieldsCheck below still requires both for scheduled doses.
    phaseId: text("phase_id").references(() => medicationPhases.id),
    scheduleId: text("schedule_id").references(() => phaseSchedules.id),
    inventoryItemId: text("inventory_item_id").references(
      () => inventoryItems.id,
    ),
    scheduledDate: text("scheduled_date").notNull(),
    scheduledTime: text("scheduled_time").notNull(),
    status: text("status").notNull(),
    // 'scheduled' = logged against a phase schedule; 'prn' = an as-needed dose
    // (e.g. furosemide) with no phase/schedule. NOT NULL DEFAULT backfills
    // every existing server row, so kind is always present server-side.
    kind: text("kind").notNull().default("scheduled"),
    // Optional explicit dose (mg) for a PRN dose when it isn't derivable from
    // the linked inventory item + quantity.
    doseMg: real("dose_mg"),
    // Snapshot of what was actually taken, frozen at log time so later edits
    // to the schedule or inventory cannot rewrite history. `doseAmount` is in
    // `doseUnit`; `pillsConsumed` × `pillStrength` is the pill math used.
    doseAmount: real("dose_amount"),
    doseUnit: text("dose_unit"),
    pillsConsumed: real("pills_consumed"),
    pillStrength: real("pill_strength"),
    actionTimestamp: bigint("action_timestamp", { mode: "number" }),
    rescheduledTo: text("rescheduled_to"),
    // Epoch ms of the reminder after a reschedule; counts only while the
    // status is 'rescheduled'.
    remindAt: bigint("remind_at", { mode: "number" }),
    skipReason: text("skip_reason"),
    note: text("note"),
    // DoseLog DOES have a timezone column (see the DoseLog interface in @intake/types/records).
    timezone: text("timezone").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    statusCheck: check(
      "dose_logs_status_check",
      sql`${t.status} IN ('taken','skipped','rescheduled','pending')`,
    ),
    kindCheck: check(
      "dose_logs_kind_check",
      sql`${t.kind} IN ('scheduled','prn')`,
    ),
    // A scheduled dose must carry both phase and schedule; a PRN dose need not.
    kindFieldsCheck: check(
      "dose_logs_kind_fields_check",
      sql`${t.kind} = 'prn' OR (${t.phaseId} IS NOT NULL AND ${t.scheduleId} IS NOT NULL)`,
    ),
    // A dose belongs to a prescription, or it is an unlisted PRN dose with a
    // name of its own.
    medicineCheck: check(
      "dose_logs_medicine_check",
      sql`${t.prescriptionId} IS NOT NULL OR (${t.kind} = 'prn' AND ${t.medicineName} IS NOT NULL AND btrim(${t.medicineName}) <> '')`,
    ),
    userUpdatedIdx: index("idx_dose_logs_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_dose_logs_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    prescriptionDateIdx: index("idx_dose_logs_prescription_date").on(
      t.prescriptionId,
      t.scheduledDate,
    ),
    statusIdx: index("idx_dose_logs_status").on(t.status),
  }),
);

export const inventoryTransactions = pgTable(
  "inventory_transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    inventoryItemId: text("inventory_item_id")
      .notNull()
      .references(() => inventoryItems.id),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    amount: real("amount").notNull(),
    note: text("note"),
    type: text("type").notNull(),
    doseLogId: text("dose_log_id").references(() => doseLogs.id),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    typeCheck: check(
      "inventory_transactions_type_check",
      sql`${t.type} IN ('refill','consumed','adjusted','initial')`,
    ),
    userUpdatedIdx: index("idx_inventory_tx_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_inventory_tx_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    itemTimestampIdx: index("idx_inventory_tx_item_ts").on(
      t.inventoryItemId,
      t.timestamp,
    ),
    typeIdx: index("idx_inventory_tx_type").on(t.type),
  }),
);

export const dailyNotes = pgTable(
  "daily_notes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    prescriptionId: text("prescription_id").references(() => prescriptions.id),
    doseLogId: text("dose_log_id").references(() => doseLogs.id),
    note: text("note").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_daily_notes_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_daily_notes_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    dateIdx: index("idx_daily_notes_date").on(t.date),
    prescriptionIdx: index("idx_daily_notes_prescription").on(t.prescriptionId),
  }),
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    action: text("action").notNull(),
    details: text("details"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    // All 29 AuditAction values copied verbatim from the AuditAction type in @intake/types/records.
    actionCheck: check(
      "audit_logs_action_check",
      sql`${t.action} IN (
        'ai_parse_request','ai_parse_success','ai_parse_error','data_export',
        'data_import','data_clear','settings_change','api_key_set','api_key_clear',
        'pin_set','pin_verify_success','pin_verify_failure','dose_taken',
        'dose_skipped','dose_rescheduled','dose_time_edited','prescription_added',
        'prescription_updated','inventory_adjusted','phase_activated','validation_error',
        'dose_untaken','prescription_deleted','phase_completed','phase_started',
        'stock_recalculated','inventory_added','inventory_deleted','titration_plan_updated',
        'timezone_adjusted'
      )`,
    ),
    userUpdatedIdx: index("idx_audit_user_updated").on(t.userId, t.updatedAt),
    userServerUpdatedIdx: index("idx_audit_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    actionTimestampIdx: index("idx_audit_action_ts").on(
      t.action,
      t.timestamp,
    ),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// User medical profile — mirrors the UserProfile interface in @intake/types/records.
// Treated as a per-user singleton by the app, but stored as a normal synced
// table (globally-unique `id`). No `timezone` column — UserProfile omits it.
// ─────────────────────────────────────────────────────────────────────────

export const userProfile = pgTable(
  "user_profile",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    conditions: text("conditions").array().notNull(),
    shareConditionsWithAI: boolean("share_conditions_with_ai").notNull(),
    // .default(false) keeps the ADD COLUMN migration safe on existing rows.
    shareMedicationsWithAI: boolean("share_medications_with_ai")
      .notNull()
      .default(false),
    aiInsightsConsentAt: bigint("ai_insights_consent_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    userUpdatedIdx: index("idx_user_profile_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_user_profile_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// Cached AI analytics insight reports — mirrors the InsightReport interface
// in @intake/types/records. One row per generated "AI Insights" summary. No
// `timezone` column — InsightReport omits it.
// ─────────────────────────────────────────────────────────────────────────

export const insightReports = pgTable(
  "insight_reports",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    generatedAt: bigint("generated_at", { mode: "number" }).notNull(),
    rangeStart: bigint("range_start", { mode: "number" }).notNull(),
    rangeEnd: bigint("range_end", { mode: "number" }).notNull(),
    narrative: text("narrative").notNull(),
    observations: text("observations").array().notNull(),
    // URLs cited by the model when web_search was used (deep mode). Null
    // for fast-mode reports and for legacy rows persisted before sources
    // were tracked.
    sources: text("sources").array(),
    personalised: boolean("personalised").notNull(),
    // "fast" = sync Sonnet summary; "deep" = async Opus + web-search deep
    // research. Nullable for backward compatibility with rows written before
    // the two-tier rollout (treated as "fast" by the client).
    mode: text("mode"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    modeCheck: check(
      "insight_reports_mode_check",
      sql`${t.mode} IS NULL OR ${t.mode} IN ('fast','deep')`,
    ),
    userUpdatedIdx: index("idx_insight_reports_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_insight_reports_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
    generatedAtIdx: index("idx_insight_reports_generated").on(t.generatedAt),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// User settings — mirrors the UserSettings interface in @intake/types/records.
// The settings that describe the user rather than the device (limits,
// optional trackers, day-start hour, week start, liquid presets, regions,
// reminder follow-ups, home timezone). A per-user singleton by convention, stored as a
// synced table (globally-unique `id`). Conflicts resolve per setting by
// `fieldUpdatedAt` (see apps/web/src/lib/settings-merge.ts). No
// `timezone` column — UserSettings omits it.
// ─────────────────────────────────────────────────────────────────────────

export const userSettings = pgTable(
  "user_settings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    waterLimit: integer("water_limit").notNull(),
    saltLimit: integer("salt_limit").notNull(),
    sugarLimit: integer("sugar_limit").notNull(),
    potassiumLimit: integer("potassium_limit").notNull(),
    waterExtendedBuffer: integer("water_extended_buffer").notNull(),
    saltExtendedBuffer: integer("salt_extended_buffer").notNull(),
    sugarExtendedBuffer: integer("sugar_extended_buffer").notNull(),
    optionalTrackers: jsonb("optional_trackers")
      .$type<{ sugar: boolean; potassium: boolean }>()
      .notNull(),
    dayStartHour: integer("day_start_hour").notNull(),
    // First day of the displayed week (0-6, JS getDay; 1 = Monday). The
    // default fills existing rows and rows pushed by older clients.
    weekStartsOn: integer("week_starts_on").notNull().default(1),
    liquidPresets: jsonb("liquid_presets")
      .$type<Array<{ id: string; name: string } & Record<string, unknown>>>()
      .notNull(),
    primaryRegion: text("primary_region").notNull(),
    secondaryRegion: text("secondary_region").notNull(),
    reminderFollowUpCount: integer("reminder_follow_up_count").notNull(),
    reminderFollowUpInterval: integer("reminder_follow_up_interval").notNull(),
    // Dose rules. The defaults fill existing rows and rows pushed by older
    // clients. Late window: 0 = always ask, -1 = never ask.
    lateWindowMinutes: integer("late_window_minutes").notNull().default(40),
    reminderPeriodMinutes: integer("reminder_period_minutes").notNull().default(30),
    askSkipReason: boolean("ask_skip_reason").notNull().default(true),
    homeTimezone: text("home_timezone"),
    homeTimezoneConfirmedAt: bigint("home_timezone_confirmed_at", {
      mode: "number",
    }),
    // When each setting was last changed ({ [key]: Unix ms }), so a
    // conflict resolves per setting instead of per row. Null on rows written
    // before it existed: every key then counts as changed at `updatedAt`.
    fieldUpdatedAt: jsonb("field_updated_at").$type<Record<string, number>>(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    dayStartHourCheck: check(
      "user_settings_day_start_hour_check",
      sql`${t.dayStartHour} BETWEEN 0 AND 23`,
    ),
    weekStartsOnCheck: check(
      "user_settings_week_starts_on_check",
      sql`${t.weekStartsOn} BETWEEN 0 AND 6`,
    ),
    lateWindowMinutesCheck: check(
      "user_settings_late_window_minutes_check",
      sql`${t.lateWindowMinutes} BETWEEN -1 AND 1440`,
    ),
    reminderPeriodMinutesCheck: check(
      "user_settings_reminder_period_minutes_check",
      sql`${t.reminderPeriodMinutes} BETWEEN 1 AND 1440`,
    ),
    userUpdatedIdx: index("idx_user_settings_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_user_settings_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// Medical journal entries — mirrors the JournalEntry interface in
// @intake/types/records. `words` and `finding` hold AES-256-GCM ciphertext
// written by the sync push route (apps/web/src/lib/server/field-vault.ts),
// never plain text; an empty string is a deleted entry's blanked content.
// ─────────────────────────────────────────────────────────────────────────

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    timestamp: bigint("timestamp", { mode: "number" }).notNull(),
    timePrecision: text("time_precision").notNull(),
    words: text("words").notNull(),
    finding: text("finding").notNull(),
    kind: text("kind").notNull(),
    places: text("places").array().notNull(),
    severity: integer("severity"),
    // "manual" (form) or "voice".
    source: text("source"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    deviceId: text("device_id").notNull(),
    timezone: text("timezone").notNull(),
    serverUpdatedAt: serverUpdatedAt(),
  },
  (t) => ({
    kindCheck: check(
      "journal_entries_kind_check",
      sql`${t.kind} IN ('symptom','sign','event')`,
    ),
    timePrecisionCheck: check(
      "journal_entries_time_precision_check",
      sql`${t.timePrecision} IN ('exact','approx','day')`,
    ),
    severityCheck: check(
      "journal_entries_severity_check",
      sql`${t.severity} IS NULL OR ${t.severity} BETWEEN 0 AND 10`,
    ),
    userUpdatedIdx: index("idx_journal_entries_user_updated").on(
      t.userId,
      t.updatedAt,
    ),
    userServerUpdatedIdx: index("idx_journal_entries_user_server_updated").on(
      t.userId,
      t.serverUpdatedAt,
      t.id,
    ),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// Deep-research insight jobs — server-only state for async batch requests.
//
// Each row tracks one Anthropic Message Batches submission for the deep
// analytics summary (Opus 4.6 + web search). Polling endpoints look up the
// row, ask Anthropic for batch status, and on completion persist the result
// to `insight_reports` (synced) and flip status to "completed".
//
// Server-only — does NOT participate in Dexie sync. One pending job per user
// is enforced by a partial unique index on user_id.
// ─────────────────────────────────────────────────────────────────────────

export const insightJobs = pgTable(
  "insight_jobs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    // Nullable: we reserve the pending-job lock BEFORE submitting to
    // Anthropic so a duplicate submission is rejected by the DB rather
    // than leaking a paid batch. The polling endpoint only treats jobs
    // with a non-null batch_id as actually submitted.
    batchId: text("batch_id"),
    status: text("status").notNull(),
    // The validated AnalyticsInsightsRequest that was submitted, so we can
    // re-run or audit later without depending on Anthropic retaining bodies.
    requestPayload: jsonb("request_payload").notNull(),
    // FK with ON DELETE SET NULL so a hard-deleted insight_reports row
    // doesn't leave a dangling reference on the historical job. Soft-delete
    // is the normal path; this guards the rare hard-delete (data clear).
    resultReportId: text("result_report_id").references(
      (): typeof insightReports.id => insightReports.id,
      { onDelete: "set null" },
    ),
    // Free-text error from Anthropic or from server-side validation on
    // completion (e.g. tool_use input failed schema). Populated when
    // status="failed".
    error: text("error"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    completedAt: bigint("completed_at", { mode: "number" }),
  },
  (t) => ({
    statusCheck: check(
      "insight_jobs_status_check",
      sql`${t.status} IN ('pending','completed','failed','expired')`,
    ),
    // One pending job per user — partial unique index, only enforced on
    // pending rows so completed/failed history can accumulate freely.
    onePendingPerUser: uniqueIndex("insight_jobs_one_pending_per_user_uq")
      .on(t.userId)
      .where(sql`status = 'pending'`),
    userCreatedIdx: index("idx_insight_jobs_user_created").on(
      t.userId,
      t.createdAt,
    ),
    batchIdx: index("idx_insight_jobs_batch").on(t.batchId),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// Push notification tables (4)
//
// These tables replace scripts/push-migration.sql. Their SQL column shapes
// match exactly what src/lib/push-db.ts expects (SERIAL ids, TIMESTAMPTZ for
// created_at/updated_at on push_subscriptions, etc.) so the raw-SQL queries
// in push-db.ts continue to work unmodified apart from the table rename
// (push_dose_schedules → push_schedules, handled in Task 3 of this plan).
//
// The user_id FK is additive — push-db.ts INSERTs with user_id values that
// already come from Neon Auth sessions.
// ─────────────────────────────────────────────────────────────────────────

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => usersSync.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  authKey: text("auth_key").notNull(),
  timezone: text("timezone").notNull().default("UTC"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const pushSchedules = pgTable(
  "push_schedules",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    timeSlot: text("time_slot").notNull(),
    dayOfWeek: integer("day_of_week").notNull(),
    medicationsJson: text("medications_json").notNull(),
  },
  (t) => ({
    uniqueSlot: uniqueIndex("push_schedules_user_slot_dow_uq").on(
      t.userId,
      t.timeSlot,
      t.dayOfWeek,
    ),
  }),
);

export const pushSentLog = pgTable(
  "push_sent_log",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    timeSlot: text("time_slot").notNull(),
    sentDate: date("sent_date").notNull(),
    followUpIndex: integer("follow_up_index").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow(),
  },
  (t) => ({
    uniqueSend: uniqueIndex("push_sent_log_uq").on(
      t.userId,
      t.timeSlot,
      t.sentDate,
      t.followUpIndex,
    ),
  }),
);

export const pushSettings = pgTable("push_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => usersSync.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(true),
  followUpCount: integer("follow_up_count").notNull().default(2),
  followUpIntervalMinutes: integer("follow_up_interval_minutes")
    .notNull()
    .default(10),
  dayStartHour: integer("day_start_hour").notNull().default(2),
});

// ─────────────────────────────────────────────────────────────────────────
// User-supplied AI provider keys.
//
// One row per user. Each provider column stores a versioned encrypted blob
// (see src/lib/key-vault.ts). The `*Last4` columns hold the last 4 plaintext
// characters for UI display only — never the whole key. Encryption secret
// lives in API_KEY_ENCRYPTION_SECRET; rotating it invalidates every stored
// key (users re-enter). KMS migration: add a "v2:" prefix to the blob in
// the same column.
// ─────────────────────────────────────────────────────────────────────────

export const userApiKeys = pgTable("user_api_keys", {
  userId: text("user_id")
    .primaryKey()
    .references(() => usersSync.id, { onDelete: "cascade" }),
  anthropicKeyEncrypted: text("anthropic_key_encrypted"),
  anthropicLast4: text("anthropic_last4"),
  groqKeyEncrypted: text("groq_key_encrypted"),
  groqLast4: text("groq_last4"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ─────────────────────────────────────────────────────────────────────────
// Key sharing — a grantor lets a grantee use the grantor's stored key for a
// specific provider. Both ids reference users_sync; the composite primary key
// (grantor, grantee, provider) prevents duplicate grants.
// ─────────────────────────────────────────────────────────────────────────

export const userKeyShares = pgTable(
  "user_key_shares",
  {
    grantorId: text("grantor_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    granteeId: text("grantee_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    granteeEmail: text("grantee_email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.grantorId, t.granteeId, t.provider] }),
    providerCheck: check(
      "user_key_shares_provider_check",
      sql`${t.provider} IN ('anthropic','groq')`,
    ),
    granteeIdx: index("idx_user_key_shares_grantee").on(t.granteeId, t.provider),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// AI usage tracking — one row per AI call, fire-and-forget insert after the
// upstream provider responds. `userId` is the caller; `keyOwnerId` is whose
// key was used (self, a grantor, or null for the env-var fallback).
// ─────────────────────────────────────────────────────────────────────────

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: serial("id").primaryKey(),
    timestamp: timestamp("timestamp", { withTimezone: true })
      .defaultNow()
      .notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    keyOwnerId: text("key_owner_id").references(() => usersSync.id, {
      onDelete: "set null",
    }),
    keySource: text("key_source").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    route: text("route").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheCreateTokens: integer("cache_create_tokens").notNull().default(0),
    audioSeconds: integer("audio_seconds"),
    status: text("status").notNull(),
    durationMs: integer("duration_ms"),
    // Paid server-side web searches the call ran (Anthropic
    // usage.server_tool_use.web_search_requests), billed per search on top
    // of tokens.
    webSearchRequests: integer("web_search_requests").notNull().default(0),
    // Message Batches calls (deep insights) bill at 50% of the standard rate.
    isBatch: boolean("is_batch").notNull().default(false),
  },
  (t) => ({
    keySourceCheck: check(
      "ai_usage_key_source_check",
      sql`${t.keySource} IN ('own_stored','shared_from','env_var')`,
    ),
    providerCheck: check(
      "ai_usage_provider_check",
      sql`${t.provider} IN ('anthropic','groq')`,
    ),
    statusCheck: check(
      "ai_usage_status_check",
      sql`${t.status} IN ('success','error')`,
    ),
    userTsIdx: index("idx_ai_usage_user_ts").on(t.userId, t.timestamp),
    keyOwnerTsIdx: index("idx_ai_usage_owner_ts").on(t.keyOwnerId, t.timestamp),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// MCP (Model Context Protocol) custom connector for claude.ai.
//
// These four tables back an OAuth 2.1 + DCR (RFC 7591) authorization
// server that lets claude.ai's "Custom Connectors" feature query this
// app's data on behalf of an authenticated Neon Auth user. User identity
// is delegated to the existing Neon Auth Google sign-in flow; these
// tables only persist the OAuth state needed to mint and validate tokens
// scoped to a userId. See docs/mcp-connector.md.
//
// All four are server-only — they do NOT participate in Dexie sync.
// ─────────────────────────────────────────────────────────────────────────

export const mcpOauthClients = pgTable(
  "mcp_oauth_clients",
  {
    clientId: text("client_id").primaryKey(),
    clientSecretHash: text("client_secret_hash"),
    clientName: text("client_name").notNull(),
    redirectUris: text("redirect_uris").array().notNull(),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method").notNull(),
    scope: text("scope"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
  },
  (t) => ({
    authMethodCheck: check(
      "mcp_oauth_clients_auth_method_check",
      sql`${t.tokenEndpointAuthMethod} IN ('none','client_secret_basic','client_secret_post')`,
    ),
  }),
);

export const mcpAuthCodes = pgTable(
  "mcp_auth_codes",
  {
    code: text("code").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => mcpOauthClients.clientId, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    redirectUri: text("redirect_uri").notNull(),
    codeChallenge: text("code_challenge").notNull(),
    codeChallengeMethod: text("code_challenge_method").notNull(),
    scope: text("scope").notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    consumedAt: bigint("consumed_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => ({
    challengeMethodCheck: check(
      "mcp_auth_codes_challenge_method_check",
      sql`${t.codeChallengeMethod} IN ('S256','plain')`,
    ),
    clientIdx: index("idx_mcp_auth_codes_client").on(t.clientId),
    expiresIdx: index("idx_mcp_auth_codes_expires").on(t.expiresAt),
  }),
);

export const mcpAccessTokens = pgTable(
  "mcp_access_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    refreshTokenHash: text("refresh_token_hash").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => mcpOauthClients.clientId, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    refreshExpiresAt: bigint("refresh_expires_at", { mode: "number" }),
    revokedAt: bigint("revoked_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
  },
  (t) => ({
    userIdx: index("idx_mcp_access_tokens_user").on(t.userId),
    expiresIdx: index("idx_mcp_access_tokens_expires").on(t.expiresAt),
  }),
);

export const mcpAuditLog = pgTable(
  "mcp_audit_log",
  {
    id: serial("id").primaryKey(),
    timestamp: timestamp("timestamp", { withTimezone: true })
      .defaultNow()
      .notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    tool: text("tool").notNull(),
    argsJson: text("args_json"),
    status: text("status").notNull(),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms"),
  },
  (t) => ({
    statusCheck: check(
      "mcp_audit_log_status_check",
      sql`${t.status} IN ('success','error')`,
    ),
    userTsIdx: index("idx_mcp_audit_user_ts").on(t.userId, t.timestamp),
  }),
);

// Native (Capacitor) Google sign-in bridge — server-only (no Dexie mirror).
//
// After the Neon Auth OAuth exchange completes INSIDE the system-browser Custom
// Tab (where the PKCE challenge cookie lives), the /native-auth/bridge page mints
// a one-time `code` bound to the resulting Neon session token and hands ONLY the
// code back to the app via a verified HTTPS App Link (never the token in a URL).
// The app exchanges it (POST /api/auth/native-claim) for the session token and
// uses it on the existing Bearer path. Single-use + short-lived: the row is
// deleted on claim and ignored past `expiresAt` (~60s). The session token lives
// here only for that window; the row is removed the instant it is claimed.
export const nativeAuthCodes = pgTable(
  "native_auth_codes",
  {
    code: text("code").primaryKey(),
    sessionToken: text("session_token").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => ({
    expiresIdx: index("idx_native_auth_codes_expires").on(t.expiresAt),
  }),
);

// ─────────────────────────────────────────────────────────────────────────
// Doctor access (the Care window) — server-only (no Dexie mirror).
//
// The owner gives one doctor timed, read-only access to chosen metrics. The
// rules live only here: access that a phone believed revoked while offline
// would still be open. Names, emails and labels are encrypted with the field
// vault; links, codes and sessions are stored only as hashes (the owner's own
// copy of the link is `link_enc`). See apps/web/src/lib/server/care/.
// ─────────────────────────────────────────────────────────────────────────

export const careContacts = pgTable(
  "care_contacts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    /** Encrypted: a doctor's name, or a practice. */
    name: text("name").notNull(),
    /** Encrypted: where the sign-in link is sent. */
    email: text("email").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => ({
    userIdx: index("idx_care_contacts_user").on(t.userId),
  }),
);

export const shareGrants = pgTable(
  "share_grants",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => usersSync.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => careContacts.id, { onDelete: "cascade" }),
    /** SHA-256 of the 256-bit secret after the `#` of the doctor's link. */
    linkHash: text("link_hash").notNull(),
    /** The same secret, encrypted, so the owner can copy the link again. */
    linkEnc: text("link_enc").notNull(),
    /** HMAC of the code, keyed from the server secret. */
    codeHmac: text("code_hmac").notNull(),
    /** Encrypted: the owner's name, as the emails give it. Empty: none. */
    patientName: text("patient_name").notNull().default(""),
    /** Encrypted: the subject of that email. Empty: the standard one. */
    emailSubject: text("email_subject").notNull().default(""),
    /** Encrypted: the owner's words to the doctor, sent in the email with the link. Empty: none. */
    note: text("note").notNull().default(""),
    /** Wrong tries since the code was set; at the limit `locked_at` is set. */
    failedTries: integer("failed_tries").notNull().default(0),
    lockedAt: bigint("locked_at", { mode: "number" }),
    /** Metric keys the doctor may read (lib/care/metrics.ts). */
    scope: text("scope").array().notNull(),
    dataFrom: bigint("data_from", { mode: "number" }).notNull(),
    /** Null: up to now. */
    dataTo: bigint("data_to", { mode: "number" }),
    /** Null: until revoked. */
    expiresAt: bigint("expires_at", { mode: "number" }),
    /** The IANA zone these three were set in, to show them as they were given. Null: set as whole days, before times were possible. */
    zone: text("zone"),
    revokedAt: bigint("revoked_at", { mode: "number" }),
    /**
     * Emailed links and sessions count only while their round is this one. A
     * new code, a new email address and a revoke start the next round, so one
     * UPDATE of this row ends them all, also those still being made.
     */
    round: integer("round").notNull().default(1),
    /** When the last sign-in email was asked for (one a minute). */
    lastEmailAt: bigint("last_email_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => ({
    linkUnique: uniqueIndex("uq_share_grants_link").on(t.linkHash),
    contactUnique: uniqueIndex("uq_share_grants_contact").on(t.contactId),
    userIdx: index("idx_share_grants_user").on(t.userId),
    scopeCheck: check("share_grants_scope_check", sql`cardinality(${t.scope}) > 0`),
    periodCheck: check(
      "share_grants_period_check",
      sql`${t.dataTo} IS NULL OR ${t.dataTo} > ${t.dataFrom}`,
    ),
  }),
);

/** Emailed sign-in links: single use, ten minutes. */
export const shareLinks = pgTable(
  "share_links",
  {
    tokenHash: text("token_hash").primaryKey(),
    grantId: text("grant_id")
      .notNull()
      .references(() => shareGrants.id, { onDelete: "cascade" }),
    /** The access's round when the code was checked. */
    round: integer("round").notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    usedAt: bigint("used_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => ({
    grantIdx: index("idx_share_links_grant").on(t.grantId, t.createdAt),
  }),
);

/** A doctor's one-hour sessions. The cookie holds the token, this its hash. */
export const shareSessions = pgTable(
  "share_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    grantId: text("grant_id")
      .notNull()
      .references(() => shareGrants.id, { onDelete: "cascade" }),
    /** The round of the emailed link that opened it. */
    round: integer("round").notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    endedAt: bigint("ended_at", { mode: "number" }),
    lastSeenAt: bigint("last_seen_at", { mode: "number" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => ({
    grantIdx: index("idx_share_sessions_grant").on(t.grantId),
    expiresIdx: index("idx_share_sessions_expires").on(t.expiresAt),
  }),
);

/** "Who looked": what happened to an access. Never an IP address. */
export const shareLog = pgTable(
  "share_log",
  {
    id: serial("id").primaryKey(),
    grantId: text("grant_id")
      .notNull()
      .references(() => shareGrants.id, { onDelete: "cascade" }),
    at: bigint("at", { mode: "number" }).notNull(),
    event: text("event").notNull(),
  },
  (t) => ({
    eventCheck: check(
      "share_log_event_check",
      sql`${t.event} IN ('created','changed','new_code','invited','wrong_code','locked','email_sent','signed_in','viewed','signed_out','revoked')`,
    ),
    grantAtIdx: index("idx_share_log_grant_at").on(t.grantId, t.at),
  }),
);
