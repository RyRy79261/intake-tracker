/**
 * The metrics a doctor can be given: the app's own, one by one, in their own
 * colours. Shared by the Care window, the doctor's pages and the server, which
 * reads nothing that is not in this list (lib/server/care/timeline.ts).
 */
export const METRIC_KEYS = [
  "water",
  "sodium",
  "sugar",
  "potassium",
  "caffeine",
  "alcohol",
  "eating",
  "weight",
  "bp",
  "hr",
  "urination",
  "defecation",
  "meds",
  "journal",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

interface Metric {
  label: string;
  /** A usable CSS colour, from the theme's domain tokens. */
  color: string;
}

const token = (name: string) => `hsl(var(--${name}))`;

export const METRICS: Record<MetricKey, Metric> = {
  water: { label: "Water", color: token("water") },
  sodium: { label: "Sodium", color: token("sodium") },
  sugar: { label: "Sugar", color: token("sugar") },
  potassium: { label: "Potassium", color: token("steel") },
  caffeine: { label: "Caffeine", color: token("caffeine") },
  alcohol: { label: "Alcohol", color: token("alcohol") },
  eating: { label: "Eating", color: token("sodium") },
  weight: { label: "Weight", color: token("weight") },
  bp: { label: "Blood pressure", color: token("bp") },
  hr: { label: "Heart rate", color: token("bp") },
  urination: { label: "Urination", color: token("bath") },
  defecation: { label: "Defecation", color: token("bath") },
  meds: { label: "Medications", color: token("meds") },
  journal: { label: "Journal", color: token("journal") },
};

export const isMetricKey = (v: unknown): v is MetricKey =>
  typeof v === "string" && (METRIC_KEYS as readonly string[]).includes(v);

/** In the app's order, whatever order they were picked in. */
export const inOrder = (keys: readonly MetricKey[]): MetricKey[] => METRIC_KEYS.filter((k) => keys.includes(k));

/** "Blood pressure, Heart rate and Journal". */
export function metricNames(keys: readonly MetricKey[]): string {
  const names = inOrder(keys).map((k) => METRICS[k].label);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export type MetricCounts = Record<MetricKey, number>;
