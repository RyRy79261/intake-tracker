/**
 * The data each MCP tool exposes or changes, in words a user can consent to.
 *
 * `registerReadOnlyTools` and `registerWriteTools` register exactly the tools
 * named here (their tool names are typed as `McpToolName`), and the OAuth
 * consent screen lists `consentDataCategories()` and, when the write scope is
 * asked for, `consentWriteActions()`. A new tool therefore can't ship without
 * a consent line, and the screen can't under-state what is shared or changed.
 *
 * Kept free of query/DB imports so the authorize route can load it cheaply.
 */
export const MCP_READ_TOOL_CONSENT = {
  get_today_summary:
    "Today's intake totals, latest blood pressure and weight, and today's dose status",
  query_intake_history: "Water, sodium, sugar and potassium intake history",
  query_weight_history: "Weight history",
  query_blood_pressure_history: "Blood pressure and heart rate history",
  query_eating_history: "Food log history",
  query_substance_history: "Caffeine and alcohol history",
  query_urination_history: "Urination history",
  list_medications: "Active medications, dosing phases and schedules",
  list_titration_plans:
    "Titration plans, including their clinical notes and warnings",
  list_recent_doses: "Medication dose logs",
  get_inventory_status: "Medication inventory and refill thresholds",
  query_defecation_history: "Bowel movement history",
  query_journal: "Your medical journal: what you noticed, its title, kind, body places and rating",
  get_profile:
    "Your medical conditions and app settings (daily limits, day start, home time zone)",
  list_insight_reports: "AI analyses saved in the app",
  list_doctors: "The doctors you gave access: name, email, what they can see and your note to them",
  get_doctor_log: "When each doctor signed in, looked, or typed a wrong code",
  get_doctor_link: "A doctor's link",
  count_shareable_records: "How many records you have of each metric, to choose what a doctor sees",
  preview_doctor_access: "What a doctor sees, or would see",
} as const;

export const MCP_WRITE_TOOL_CONSENT = {
  log_food: "Log meals you ate, with their water, sodium, sugar and potassium",
  log_drink: "Log drinks, with their caffeine, alcohol, sodium, sugar and potassium",
  log_sodium: "Log salt, MSG or sodium you added to food",
  log_weight: "Log a weight reading",
  log_blood_pressure: "Log a blood pressure and heart rate reading",
  log_urination: "Log a urination",
  log_defecation: "Log a bowel movement",
  add_journal_entry: "Add an entry to your medical journal",
  log_dose: "Mark a scheduled medicine dose as taken or skipped, or undo that (stock follows)",
  log_extra_medicine: "Log a medicine taken outside the schedule (stock follows)",
  refill_stock: "Add pills to the stock of a medicine on your list",
  delete_logged_entry: "Remove a meal or drink that Claude logged (never one you logged)",
  delete_logged_record:
    "Remove a reading, journal entry, extra dose or refill that Claude logged (never one you logged)",
  add_doctor: "Give a doctor access to your records, for the metrics and dates Claude sets up with you, and email them the link and the code (the code can be left out)",
  update_doctor: "Change a doctor's details, code, metrics, dates or end date, or give access again. A new address, a new code or access given again emails them",
  email_doctor: "Email a doctor their link, with your subject and note, and the code if Claude has it",
  revoke_doctor: "End a doctor's access",
  remove_doctor: "Take a doctor off your list, with the log of when they looked",
} as const;

export const MCP_TOOL_CONSENT = {
  ...MCP_READ_TOOL_CONSENT,
  ...MCP_WRITE_TOOL_CONSENT,
} as const;

export type McpReadToolName = keyof typeof MCP_READ_TOOL_CONSENT;
export type McpWriteToolName = keyof typeof MCP_WRITE_TOOL_CONSENT;
export type McpToolName = keyof typeof MCP_TOOL_CONSENT;

export const MCP_TOOL_NAMES = Object.keys(MCP_TOOL_CONSENT) as McpToolName[];

/** The tools that also need the journal scope. */
export const JOURNAL_TOOLS: readonly McpToolName[] = ["query_journal", "add_journal_entry"];

/** The tools that also need the care scope. */
export const CARE_TOOLS: readonly McpToolName[] = [
  "list_doctors",
  "get_doctor_log",
  "get_doctor_link",
  "count_shareable_records",
  "preview_doctor_access",
  "add_doctor",
  "update_doctor",
  "email_doctor",
  "revoke_doctor",
  "remove_doctor",
];

interface Asked {
  journal?: boolean;
  care?: boolean;
}

const lines = (catalog: Record<string, string>, { journal = true, care = true }: Asked) =>
  Object.entries(catalog)
    .filter(([name]) => journal || !JOURNAL_TOOLS.includes(name as McpToolName))
    .filter(([name]) => care || !CARE_TOOLS.includes(name as McpToolName))
    .map(([, line]) => line);

/**
 * One line per exposed data category, in registration order. The lines of the
 * journal and of doctor access show only when their scope is asked for.
 */
export function consentDataCategories(asked: Asked = {}): string[] {
  return Array.from(new Set(lines(MCP_READ_TOOL_CONSENT, asked)));
}

/** One line per change the write scope allows. */
export function consentWriteActions(asked: Asked = {}): string[] {
  return lines(MCP_WRITE_TOOL_CONSENT, asked);
}
