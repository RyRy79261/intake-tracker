export interface RxEntry {
  prescriptionId: string;
  schedules: { time: string; daysOfWeek: number[]; dosage: string }[];
  /** Set for a medicine added from the plan, from what the wizard entered. */
  foodInstruction?: "before" | "after" | "none" | undefined;
  foodNote?: string | undefined;
}

export const DAY_LABELS_LONG = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
