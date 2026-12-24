"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "@intake/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@intake/ui/dialog";
import { METRICS, inOrder, type MetricCounts, type MetricKey } from "@/lib/care/metrics";
import { cn } from "@/lib/utils";
import { plural } from "@/components/shared-record/time";
import "@/components/shared-record/shared-record.css";

interface Props {
  /** The metrics on offer. */
  keys: readonly MetricKey[];
  /** The filter in force now. */
  value: readonly MetricKey[];
  /** Records per metric in this period. Null while they are being counted. */
  counts: Partial<MetricCounts> | null;
  period: string;
  lead: ReactNode;
  /** The doctor's view is always dark. */
  dark?: boolean;
  onApply: (keys: MetricKey[]) => void;
  onClose: () => void;
}

/** Sets which metrics are shown. A draft: only "Apply filter" changes anything. */
export function MetricFilter({ keys, value, counts, period, lead, dark, onApply, onClose }: Props) {
  const [on, setOn] = useState<readonly MetricKey[]>(value);
  const toggle = (key: MetricKey) => setOn((was) => (was.includes(key) ? was.filter((k) => k !== key) : [...was, key]));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn("gap-3 p-3 text-foreground", dark && "dark")}>
        <div className="flex flex-wrap items-baseline gap-x-3 pr-10">
          <DialogTitle>Filter</DialogTitle>
          <span className="text-sm text-muted-foreground">{period}</span>
        </div>
        <DialogDescription>{lead} The number is how many records each has in this period.</DialogDescription>
        <div className="sr-metrics">
          {keys.map((key) => {
            const { label, color } = METRICS[key];
            const n = counts ? (counts[key] ?? 0) : null;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on.includes(key)}
                aria-label={n === null ? label : `${label}, ${plural(n, "record")}`}
                style={{ "--c": color } as CSSProperties}
                onClick={() => toggle(key)}
              >
                <span>{label}</span>
                <b>{n === null ? "…" : n.toLocaleString("en-GB")}</b>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={on.length === keys.length} onClick={() => setOn(keys)}>
            Select all
          </Button>
          <Button type="button" variant="outline" disabled={!on.length} onClick={() => setOn([])}>
            Clear
          </Button>
          <span role="status" className="ml-auto text-sm text-muted-foreground">
            {on.length ? `${on.length} of ${keys.length} metrics` : "Pick at least one"}
          </span>
        </div>
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!on.length} onClick={() => onApply(inOrder(on))}>
            Apply filter
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
