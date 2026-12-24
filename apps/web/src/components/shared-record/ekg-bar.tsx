"use client";

import { useRef, type FormEvent } from "react";
import type { Answers } from "@intake/recordings";
import { startField, type Ekg, type EkgState, type OpenEkg } from "@/components/shared-record/ekg";
import { dayKey, dayText, fromWall, lengthText } from "@/components/shared-record/time";

interface Props {
  ekg: Ekg;
  state: EkgState;
  /** Whether the open recording overlaps the log. */
  meets: boolean;
  onOpen: (files: readonly File[]) => void;
  onAnswer: (answers: Answers) => void;
  onStart: (at: number) => void;
  onFileTime: () => void;
  onRemove: () => void;
}

/** Opens an EKG file and says what is known about it. */
export function EkgBar({ ekg, state, meets, onOpen, onAnswer, onStart, onFileTime, onRemove }: Props) {
  const input = useRef<HTMLInputElement>(null);

  if (state.status === "reading")
    return (
      <div className="sr-ekg">
        <progress max={1} value={state.progress} aria-label="Reading the EKG" />
        <span>Reading {state.name}</span>
        <button type="button" onClick={onRemove}>
          Cancel
        </button>
      </div>
    );

  if (state.status === "asking") {
    const { formatName, preview, questions } = state.ask;
    const submit = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      onAnswer(Object.fromEntries(new FormData(e.currentTarget)) as Answers);
    };
    return (
      <div className="sr-ekg">
        <form className="sr-ask" onSubmit={submit}>
          <b>
            {state.name}: {formatName}
          </b>
          {preview && preview.lines.length > 0 && <pre>{preview.lines.slice(0, 5).map((l) => l.slice(0, 90)).join("\n")}</pre>}
          {questions.map((q) => (
            <label key={q.id}>
              {q.text}
              {q.number ? (
                <>
                  <input name={q.id} type="number" min="0.001" step="any" required list={`sr-${q.id}`} defaultValue={q.suggestion ?? ""} />
                  <datalist id={`sr-${q.id}`}>
                    {q.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </datalist>
                </>
              ) : (
                <select name={q.id} required defaultValue={q.suggestion ?? ""}>
                  {q.suggestion === null && <option value="">Choose</option>}
                  {q.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </label>
          ))}
          <div className="sr-row">
            <button className="go">Open</button>
            <button type="button" onClick={onRemove}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (state.status === "open")
    return <OpenBar ekg={ekg} open={state} meets={meets} onStart={onStart} onFileTime={onFileTime} onRemove={onRemove} />;

  return (
    <div className="sr-ekg">
      <button type="button" onClick={() => input.current?.click()}>
        Open EKG file
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid="ekg-file"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onOpen(files);
        }}
      />
      <span className="sr-mut">
        EDF, ISHNE, MIT, SCP, HL7, GE, Philips, DICOM or CSV. Choose all files of a recording together. Read on this computer, never
        uploaded.
      </span>
      {state.problem && (
        <p className="sr-err" role="alert">
          {state.problem}
        </p>
      )}
    </div>
  );
}

function OpenBar({
  ekg,
  open,
  meets,
  onStart,
  onFileTime,
  onRemove,
}: Pick<Props, "ekg" | "meets" | "onStart" | "onFileTime" | "onRemove"> & { open: OpenEkg }) {
  const { info, overview, clock, fixes, marks } = open;
  const leads = info.channels.filter((c) => c.kind === "ecg");
  const pressed = marks.some((m) => m.marker.kind === "button");
  const about = [
    ...info.warnings.map((w) => w.text),
    !pressed && info.buttonSupport === "yes" && "No button presses in this file.",
    !pressed && info.buttonSupport === "no" && "This kind of file cannot hold button presses.",
    !info.canShowGaps && "This kind of file does not say whether the recorder paused.",
    !fixes.length && info.start.doubt,
  ].filter((text): text is string => Boolean(text));
  const start = startField(open, ekg.zone);

  return (
    <div className="sr-ekg">
      <span>
        <b>EKG{info.device && `, ${info.device}`}</b>{" "}
        <span className="sr-mut">
          {info.formatName}, {lengthText(info.durationSec)}
          {overview.lostSec >= 1 && `, ${lengthText(overview.lostSec)} without signal`}
        </span>
      </span>
      {leads.length > 1 && (
        <label>
          Lead
          <select value={overview.channel} onChange={(e) => void ekg.showLead(e.target.value)}>
            {leads.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label || c.id}
                {(c.origin === "derived" || c.origin === "rebuilt") && " (calculated)"}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* Taken over when the person is done, not on every key: a half-typed year is a valid date. */}
      <label>
        Starts
        <input
          key={start}
          type="datetime-local"
          step={1}
          defaultValue={start}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          onBlur={(e) => {
            const wall = Date.parse(`${e.target.value}Z`);
            if (e.target.value && e.target.value !== start && !Number.isNaN(wall)) onStart(fromWall(wall, ekg.zone));
          }}
        />
      </label>
      {fixes.length > 0 && info.start.date && info.start.time && (
        <button type="button" onClick={onFileTime}>
          Use the file&apos;s time
        </button>
      )}
      <button type="button" onClick={onRemove}>
        Remove
      </button>
      {!clock ? (
        <p className="sr-err" role="status">
          This file does not say {info.start.time ? "on which day" : "when"} it was recorded. Enter the start to line it up with the log.
        </p>
      ) : (
        !meets && (
          <p className="sr-err" role="status">
            This EKG is from {dayText(dayKey(open.from, ekg.zone))}, outside these logs. If the recorder&apos;s clock was wrong, correct the
            start.
          </p>
        )
      )}
      {about.length > 0 && (
        <details>
          <summary>About this file</summary>
          {about.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </details>
      )}
    </div>
  );
}
