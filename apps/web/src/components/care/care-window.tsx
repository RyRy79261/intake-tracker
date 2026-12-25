"use client";

/**
 * The Care window: who can see the logs. A list of doctors, the form that
 * gives one access, the link and code to pass on, and who has looked. What a
 * doctor sees is drawn by the same component as the doctor's own page
 * (components/shared-record).
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@intake/ui/button";
import { Input } from "@intake/ui/input";
import { Label } from "@intake/ui/label";
import { Textarea } from "@intake/ui/textarea";
import { Spinner } from "@intake/ui/spinner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@intake/ui/alert-dialog";
import { Switch } from "@intake/ui/switch";
import { useAuth } from "@/components/auth-guard";
import { CodeInput } from "@/components/care/code-input";
import { QrCode } from "@/components/care/qr-code";
import { SharedFrame } from "@/components/shared-record/frame";
import { MetricFilter } from "@/components/shared-record/metric-filter";
import { SharedRecordView } from "@/components/shared-record/shared-record-view";
import { momentText, plural } from "@/components/shared-record/time";
import {
  careError,
  previewPage,
  useCareCounts,
  useDoctorLink,
  useDoctorLog,
  useDoctors,
  useInviteDoctor,
  useRemoveDoctor,
  useRevokeDoctor,
  useSaveDoctor,
} from "@/hooks/use-care-queries";
import { openSettings } from "@/hooks/use-window-history";
import { NAME_MAX, NOTE_MAX, SUBJECT_MAX, showCode, standardSubject, type AccessStatus, type Doctor, type LogEvent, type Period, type SavedDoctor, type Timeline } from "@/lib/care/contract";
import { BLANK, checkForm, formFor, formPeriod, makeCode, zoneOf, type DoctorForm, type FormField } from "@/lib/care/form";
import { METRIC_KEYS, metricNames, type MetricKey } from "@/lib/care/metrics";
import { endText, periodText, withEarlier } from "@/lib/care/period";
import { getDeviceTimezone } from "@/lib/timezone";
import { useSettingsStore } from "@/stores/settings-store";
import { cn } from "@/lib/utils";

const STATUS: Record<AccessStatus, { label: string; color: string }> = {
  active: { label: "Active", color: "text-weight" },
  locked: { label: "Locked", color: "text-bp" },
  ended: { label: "Ended", color: "text-muted-foreground" },
  revoked: { label: "Revoked", color: "text-muted-foreground" },
};
const isLive = (d: Doctor) => d.status === "active" || d.status === "locked";

const EVENTS: Record<LogEvent, string> = {
  created: "You gave access",
  changed: "You changed this access",
  new_code: "You set a new code",
  invited: "Email with the link sent",
  wrong_code: "Wrong email or code",
  locked: "Locked after 10 wrong tries",
  email_sent: "Sign-in link emailed",
  signed_in: "Signed in",
  viewed: "Viewed the record",
  signed_out: "Signed out",
  revoked: "You revoked access",
};

type Screen =
  | { is: "list" }
  | { is: "form"; doctor?: Doctor | undefined; form: DoctorForm }
  | { is: "preview"; doctor?: Doctor | undefined; form: DoctorForm }
  | { is: "access"; id: string; code: string | null; emailed: boolean | null; withCode: boolean }
  | { is: "log"; id: string };

const noteClass = "text-sm text-muted-foreground";
const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="text-sm font-semibold text-bp">
    {children}
  </p>
);
const Heading = ({ children }: { children: ReactNode }) => <h2 className="text-lg font-semibold leading-tight">{children}</h2>;

function accessEnd(d: Doctor, zone: string): string {
  if (d.expiresAt === null) return "No end date";
  return `${d.expiresAt <= Date.now() ? "Ended" : "Ends"} ${endText(d.expiresAt, d.zone, zone)}`;
}

export function CareWindowBody() {
  const router = useRouter();
  const { ready, authenticated, user } = useAuth();
  const cloud = useSettingsStore((s) => s.storageMode) === "cloud-sync";

  if (!ready) return <Loading />;
  if (!authenticated)
    return (
      <div className="space-y-3 pb-4">
        <About />
        <p className={noteClass}>
          The doctor reads the copy of your logs in the cloud, so you need to sign in and turn on cloud sync.
        </p>
        <Button onClick={() => router.push("/auth")}>Sign in</Button>
      </div>
    );
  // An account without a name has the address in its place.
  return <Care cloud={cloud} myName={user.name.includes("@") ? "" : user.name.slice(0, NAME_MAX)} />;
}

const About = () => (
  <>
    <Heading>Let a doctor read your logs</Heading>
    <p>You pick the metrics and the period. The doctor gets an email with a link, opens it with a code from you, and needs no account.</p>
  </>
);

/** Sync is off on this device. Access given from another device still shows, and can be revoked. */
const SyncOff = () => (
  <>
    <p className={noteClass}>
      The doctor reads the copy of your logs in the cloud, so cloud sync has to be on. It is off on this device.
    </p>
    <Button onClick={() => openSettings("data")}>Open cloud sync settings</Button>
  </>
);

const Loading = () => (
  <div className="flex justify-center p-8" role="status" aria-label="Loading">
    <Spinner className="size-5 text-muted-foreground" />
  </div>
);

function Care({ cloud, myName }: { cloud: boolean; myName: string }) {
  const [screen, setScreen] = useState<Screen>({ is: "list" });
  const top = useRef<HTMLDivElement>(null);
  const { data, error, refetch, isFetching } = useDoctors(true);
  const [zone] = useState(getDeviceTimezone);
  const list = () => setScreen({ is: "list" });

  // A new screen starts at the top of the window.
  useEffect(() => {
    const body = top.current?.closest('[data-testid="window-body"]');
    if (body) body.scrollTop = 0;
  }, [screen.is]);

  let content: ReactNode;
  if (screen.is === "preview")
    content = <Preview form={screen.form} doctor={screen.doctor} zone={zoneOf(screen.doctor, zone)} onBack={() => setScreen({ ...screen, is: "form" })} />;
  else if (screen.is === "form")
    content = (
      <DoctorFields
        form={screen.form}
        doctor={screen.doctor}
        zone={zoneOf(screen.doctor, zone)}
        device={zone}
        onChange={(form) => setScreen({ ...screen, form })}
        onPreview={() => setScreen({ ...screen, is: "preview" })}
        onCancel={list}
        // Straight to the code when there is something to pass on, or an email to tell about.
        onSaved={({ id, emailed }, code) => (code || emailed !== null ? setScreen({ is: "access", id, code: code ?? null, emailed, withCode: screen.form.emailCode }) : list())}
      />
    );
  else if (!data)
    content = error ? (
      <div className="space-y-3">
        <Problem>{careError(error)}</Problem>
        <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <Loading />
    );
  else {
    const doctor = screen.is === "list" ? undefined : data.doctors.find((d) => d.id === screen.id);
    const edit = (d: Doctor) => setScreen({ is: "form", doctor: d, form: { ...formFor(d, zone), patientName: d.patientName || myName } });
    if (screen.is === "access" && doctor)
      content = <LinkAndCode doctor={doctor} code={screen.code} emailed={screen.emailed} withCode={screen.withCode} zone={zone} emailReady={data.emailReady} onDone={list} onEdit={() => edit(doctor)} />;
    else if (screen.is === "log" && doctor)
      content = <WhoLooked doctor={doctor} zone={zone} onEdit={() => edit(doctor)} onBack={list} />;
    // Just added, and the list has not caught up yet.
    else if (screen.is !== "list" && isFetching) content = <Loading />;
    else if (!cloud && !data.doctors.length)
      content = (
        <div className="space-y-3">
          <About />
          <SyncOff />
        </div>
      );
    else
      content = (
        <div className="space-y-3">
          <Heading>Who can see your logs</Heading>
          {!data.emailReady && (
            <Problem>No email service is set up on this server yet, so a doctor cannot sign in. Set RESEND_API_KEY and RESEND_FROM_EMAIL.</Problem>
          )}
          {error && <Problem>{careError(error)}</Problem>}
          {!data.doctors.length && <p className={noteClass}>No one yet. A doctor sees only the metrics and the days you pick.</p>}
          {data.doctors.map((d) => (
            <article key={d.id} aria-label={d.name} className="border border-line bg-background p-3">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 break-words font-semibold">{d.name}</h3>
                <StatusTag status={d.status} />
              </div>
              <p className={cn(noteClass, "mt-1 break-words")}>
                {d.email}
                <br />
                {metricNames(d.scope)}
                <br />
                Logs: {periodText(d, zone)}. {accessEnd(d, zone)}.
                <br />
                {d.lastSignIn !== null
                  ? `Last sign-in ${momentText(d.lastSignIn, zone)}`
                  : d.lastInvite !== null
                    ? `Emailed ${momentText(d.lastInvite, zone)}, not opened yet`
                    : "Not emailed yet"}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => edit(d)}>
                  {d.status === "locked" ? "Set a new code" : isLive(d) ? "Edit" : "Give access again"}
                </Button>
                {isLive(d) && (
                  <Button variant="outline" onClick={() => setScreen({ is: "access", id: d.id, code: null, emailed: null, withCode: false })}>
                    Link and code
                  </Button>
                )}
                <Button variant="outline" onClick={() => setScreen({ is: "log", id: d.id })}>
                  Who looked
                </Button>
              </div>
            </article>
          ))}
          {cloud ? <Button onClick={() => setScreen({ is: "form", form: { ...BLANK, patientName: myName } })}>Add a doctor</Button> : <SyncOff />}
        </div>
      );
  }

  return (
    <div ref={top} className="pb-4">
      {content}
    </div>
  );
}

function StatusTag({ status }: { status: AccessStatus }) {
  const { label, color } = STATUS[status];
  return <span className={cn("shrink-0 border border-current px-2 text-[0.8125rem]", color)}>{label}</span>;
}

/* ------------------------------------------------------------------ */
/* Add or edit                                                         */

interface FieldsProps {
  form: DoctorForm;
  doctor: Doctor | undefined;
  /** The days and times below are written in this zone. */
  zone: string;
  /** The zone of this device. */
  device: string;
  onChange: (form: DoctorForm) => void;
  onPreview: () => void;
  onCancel: () => void;
  onSaved: (saved: SavedDoctor, code: string | undefined) => void;
}

function DoctorFields({ form, doctor, zone, device, onChange, onPreview, onCancel, onSaved }: FieldsProps) {
  const root = useRef<HTMLFormElement>(null);
  const [wrong, setWrong] = useState<{ field: FormField; text: string } | null>(null);
  const [filtering, setFiltering] = useState(false);
  const save = useSaveDoctor();
  const period = formPeriod(form, zone, doctor);
  const backwards = period.dataTo !== null && period.dataTo <= period.dataFrom;
  const counts = useCareCounts(backwards ? { dataFrom: 0, dataTo: null } : period);
  const again = doctor !== undefined && !isLive(doctor);

  const complain = (field: FormField, text: string) => {
    setWrong({ field, text });
    root.current?.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const checked = checkForm(form, zone, doctor);
    if (!checked.ok) return complain(checked.field, checked.text);
    setWrong(null);
    save.mutate({ id: doctor?.id, ...checked.request }, { onSuccess: (saved) => onSaved(saved, checked.request.code) });
  };
  const preview = () => {
    if (backwards) return complain("to", '"Logs to" is before "Logs from".');
    if (!form.scope.length) return complain("scope", "Pick at least one metric in Filter.");
    onPreview();
  };
  const field = (name: Exclude<FormField, "code" | "scope" | "note" | "emailCode">, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="min-w-[9.5rem] flex-1 space-y-1">
      <Label htmlFor={`care-${name}`}>{label}</Label>
      <Input
        id={`care-${name}`}
        data-field={name}
        value={form[name]}
        aria-invalid={wrong?.field === name}
        aria-describedby={wrong?.field === name ? "care-problem" : undefined}
        onChange={(e) => {
          onChange({ ...form, [name]: e.target.value });
          if (wrong?.field === name) setWrong(null);
        }}
        {...props}
      />
    </div>
  );
  const records = counts.data ? form.scope.reduce((n, k) => n + counts.data[k], 0) : null;

  return (
    <form ref={root} noValidate onSubmit={submit} className="max-w-xl space-y-3">
      <Heading>{again ? "Give access again" : doctor ? "Edit access" : "Add a doctor"}</Heading>
      {field("name", "Doctor or practice", { autoComplete: "off", maxLength: 120 })}
      {field("email", "Their email", { type: "email", autoComplete: "off", maxLength: 254 })}
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="care-code">{doctor ? "New code (empty keeps the old one)" : "Code"}</Label>
          <CodeInput
            id="care-code"
            data-field="code"
            value={form.code}
            aria-invalid={wrong?.field === "code"}
            aria-describedby={wrong?.field === "code" ? "care-problem" : undefined}
            onChange={(code) => {
              onChange({ ...form, code });
              if (wrong?.field === "code") setWrong(null);
            }}
          />
        </div>
        <Button type="button" variant="outline" onClick={() => onChange({ ...form, code: makeCode() })}>
          Make one
        </Button>
      </div>
      <div className="flex flex-wrap gap-3">
        {field("ends", "Access ends (optional)", { type: "date" })}
        {field("endsTime", "Ends at (optional)", { type: "time" })}
      </div>
      <p className={noteClass}>The last day it works, or the time it stops that day. Leave it empty and access lasts until you revoke it.</p>

      <h3 className="pt-2 font-semibold">The email they get</h3>
      <p className={noteClass}>
        {doctor && !again
          ? `It was sent when you gave access. Saving sends it again to a new address${form.emailCode ? ", or with a new code" : ""}. To send a changed note, use Link and code.`
          : `It is sent as soon as you tap Give access: who you are, your note, their link${form.emailCode ? " and the code" : ", but not the code"}.`}
      </p>
      <div className="flex items-start justify-between gap-3">
        <div>
          <Label htmlFor="care-email-code">Put the code in the email</Label>
          <p id="care-email-code-help" className={noteClass}>
            {form.emailCode
              ? doctor && !again
                ? "Only a new code can go in: the old one is stored scrambled."
                : "Turn it off for an inbox that others read too, such as a shared practice address."
              : "Give them the code yourself, in person or by phone."}
          </p>
        </div>
        <Switch
          id="care-email-code"
          aria-describedby="care-email-code-help"
          checked={form.emailCode}
          onCheckedChange={(emailCode) => onChange({ ...form, emailCode })}
        />
      </div>
      {field("patientName", "Your name, as they know you", { autoComplete: "name", maxLength: 120 })}
      {field("emailSubject", "Subject (empty uses the one shown)", { maxLength: SUBJECT_MAX, placeholder: standardSubject(form.patientName) })}
      <div className="space-y-1">
        <Label htmlFor="care-note">Note (optional)</Label>
        <Textarea
          id="care-note"
          rows={4}
          maxLength={NOTE_MAX}
          value={form.note}
          aria-describedby="care-note-help"
          placeholder="Why you are sharing your records, and what to look at"
          onChange={(e) => onChange({ ...form, note: e.target.value })}
        />
        <p id="care-note-help" className={noteClass}>
          Email is less private than the record itself, so keep out what only the record should hold.
        </p>
      </div>

      <h3 className="pt-2 font-semibold">What they can see</h3>
      <div className="flex flex-wrap gap-3">
        {field("from", "Logs from", { type: "date" })}
        {field("fromTime", "Start time (optional)", { type: "time" })}
      </div>
      <div className="flex flex-wrap gap-3">
        {field("to", "Logs to", { type: "date" })}
        {field("toTime", "End time (optional)", { type: "time" })}
      </div>
      <p className={noteClass}>
        Without a time, the whole day counts. With an end time they see what was logged before it.
        {zone !== device && ` Days and times here are in ${zone.replaceAll("_", " ")}, where you set them.`}
      </p>
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" data-field="scope" onClick={() => setFiltering(true)}>
          Filter
        </Button>
        <p className={noteClass}>
          {form.scope.length ? (
            <>
              <span className="font-medium text-foreground">{metricNames(form.scope)}</span>
              <br />
              {records !== null && `${plural(records, "record")} so far, `}
              {periodText(period, zone)}
            </>
          ) : (
            "No metrics picked yet. The doctor would see nothing."
          )}
        </p>
      </div>
      <p className={noteClass}>
        The words of entries are shown as you logged them: food and drink names, medicines, and the text of the journal if you pick it. Notes and
        reasons for skipped doses are never shown.
      </p>
      {wrong ? <div id="care-problem"><Problem>{wrong.text}</Problem></div> : save.error && <Problem>{careError(save.error)}</Problem>}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving" : doctor && !again ? "Save changes" : "Give access"}
        </Button>
        <Button type="button" variant="outline" onClick={preview}>
          Preview as doctor
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {filtering && (
        <MetricFilter
          keys={METRIC_KEYS}
          value={form.scope}
          counts={counts.data ?? null}
          period={periodText(period, zone)}
          lead={`Pick the metrics ${form.name.trim() || "the doctor"} can see.`}
          onApply={(scope: MetricKey[]) => {
            onChange({ ...form, scope });
            if (wrong?.field === "scope") setWrong(null);
            setFiltering(false);
          }}
          onClose={() => setFiltering(false)}
        />
      )}
    </form>
  );
}

function Preview({ form, doctor, zone, onBack }: { form: DoctorForm; doctor: Doctor | undefined; zone: string; onBack: () => void }) {
  const [period] = useState<Period>(() => formPeriod(form, zone, doctor));
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { scope } = form;

  useEffect(() => {
    let current = true;
    previewPage(period, scope, null).then(
      (page) => current && setTimeline(page),
      (error: unknown) => current && setProblem(careError(error)),
    );
    return () => {
      current = false;
    };
  }, [period, scope, attempt]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-foreground p-3">
        <p>
          <b className="font-semibold">Preview.</b> This is what {form.name.trim() || "the doctor"} would see. Nothing is shared by looking.
        </p>
        <Button variant="outline" onClick={onBack}>
          Back to the form
        </Button>
      </div>
      {timeline ? (
        <SharedFrame wide side={periodText(period, zone)}>
          <SharedRecordView
            scope={scope}
            period={periodText(period, zone)}
            timeline={timeline}
            onEarlier={async () => setTimeline(withEarlier(timeline, await previewPage(period, scope, timeline.before)))}
          />
        </SharedFrame>
      ) : problem ? (
        <>
          <Problem>{problem}</Problem>
          <Button
            variant="outline"
            onClick={() => {
              setProblem("");
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </>
      ) : (
        <Loading />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Link and code                                                       */

interface LinkProps {
  doctor: Doctor;
  /** Only known right after it was set: the server keeps no readable copy. */
  code: string | null;
  /** Whether saving just now emailed them. Null: it was not called for. */
  emailed: boolean | null;
  /** The code goes in the email. */
  withCode: boolean;
  zone: string;
  emailReady: boolean;
  onDone: () => void;
  onEdit: () => void;
}

function LinkAndCode({ doctor, code, emailed, withCode, zone, emailReady, onDone, onEdit }: LinkProps) {
  const { data, error } = useDoctorLink(doctor.id);
  const invite = useInviteDoctor();
  const [qr, setQr] = useState(false);
  const [said, setSaid] = useState("");
  const link = data?.link;
  const sent = invite.data?.emailed ?? emailed;
  const codeSent = code !== null && withCode;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!);
      setSaid("Link copied.");
    } catch {
      setSaid("Could not copy it. Select the link and copy it by hand.");
    }
  };

  return (
    <div className="max-w-xl space-y-3">
      <Heading>{sent ? (codeSent ? "Email sent. They have all they need." : "Email sent. Now give them the code.") : `Link and code for ${doctor.name}`}</Heading>
      {!emailReady ? (
        <Problem>No email service is set up on this server yet, so the doctor cannot sign in.</Problem>
      ) : sent === false ? (
        <Problem>The email to {doctor.email} could not be sent. The access is saved: send the email again, or copy the link below.</Problem>
      ) : (
        <p role="status" className={noteClass}>
          {sent
            ? `${doctor.email} has the link, ${codeSent ? "the code" : "your subject"} and your note.`
            : doctor.lastInvite !== null
              ? `The email with the link last went to them ${momentText(doctor.lastInvite, zone)}.`
              : "They have not been emailed their link yet."}
        </p>
      )}
      <h3 className="pt-1 font-semibold">The code</h3>
      <div className="border border-line bg-background p-3">
        {code ? (
          <>
            <p className="font-mono text-3xl font-semibold tracking-wide [overflow-wrap:anywhere]" data-testid="care-code">
              {showCode(code)}
            </p>
            <p className={noteClass}>
              {codeSent ? (sent === false ? "It goes in the email when you send that again. " : "It is in the email too. ") : "It is not in the email: give it in person or by phone. "}
              Note it down now if you want to keep it, because it is stored scrambled and cannot be shown again.
            </p>
          </>
        ) : (
          <p className={noteClass}>The code is stored scrambled and cannot be shown again, or go in an email sent from here. If it is lost, set a new one. The link stays the same.</p>
        )}
      </div>
      <h3 className="pt-1 font-semibold">The link</h3>
      <p className={noteClass}>{sent === false ? "The email with it was not sent." : "It is in the email. Here it is again in case that does not arrive."} They sign in with {doctor.email}.</p>
      <div className="border border-line bg-background p-3 font-mono text-sm [overflow-wrap:anywhere]" data-testid="care-link">
        {link ?? (error ? <Problem>{careError(error)}</Problem> : "Loading")}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {doctor.status === "active" && emailReady && (
          <Button variant="outline" disabled={invite.isPending} onClick={() => invite.mutate({ id: doctor.id, code: codeSent ? code : undefined })}>
            {invite.isPending ? "Sending" : sent === false || (!sent && doctor.lastInvite === null) ? "Send the email" : "Send the email again"}
          </Button>
        )}
        <Button variant="outline" disabled={!link} onClick={() => void copy()}>
          Copy link
        </Button>
        <Button variant="outline" disabled={!link} aria-expanded={qr} onClick={() => setQr(!qr)}>
          {qr ? "Hide QR code" : "Show QR code"}
        </Button>
        <span role="status" className={noteClass}>
          {said}
        </span>
      </div>
      {invite.error && <Problem>{careError(invite.error)}</Problem>}
      {qr && link && <QrCode text={link} label="QR code of the link" />}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button onClick={onDone}>Done</Button>
        {!code && (
          <Button variant="outline" onClick={onEdit}>
            Set a new code
          </Button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Who looked                                                          */

function WhoLooked({ doctor, zone, onEdit, onBack }: { doctor: Doctor; zone: string; onEdit: () => void; onBack: () => void }) {
  const { data, error } = useDoctorLog(doctor.id);
  const revoke = useRevokeDoctor();
  const remove = useRemoveDoctor();
  const [asking, setAsking] = useState<"revoke" | "remove" | null>(null);
  const live = isLive(doctor);
  const failed = revoke.error ?? remove.error;

  return (
    <div className="max-w-xl space-y-3">
      <div className="flex items-start justify-between gap-3">
        <Heading>Who looked: {doctor.name}</Heading>
        <StatusTag status={doctor.status} />
      </div>
      <p className={noteClass}>
        {accessEnd(doctor, zone)}.{" "}
        {doctor.status === "revoked" && "The link, the code and any open session have stopped working. "}
        {doctor.status === "locked" && "No one can sign in until you set a new code. "}
        {doctor.status === "active" && doctor.triesLeft < 10 && `${10 - doctor.triesLeft} of 10 tries used up. `}
      </p>
      {data ? (
        <ul className="border-t border-line">
          {data.items.map((item, i) => (
            <li key={`${item.at}-${i}`} className="grid grid-cols-[148px_minmax(0,1fr)] gap-3 border-b border-line py-2 text-sm">
              <time className="font-mono text-muted-foreground">{momentText(item.at, zone)}</time>
              <span>{EVENTS[item.event]}</span>
            </li>
          ))}
        </ul>
      ) : error ? (
        <Problem>{careError(error)}</Problem>
      ) : (
        <Loading />
      )}
      {failed && <Problem>{careError(failed)}</Problem>}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button variant="outline" onClick={onBack}>
          Back to doctors
        </Button>
        <Button variant="outline" onClick={onEdit}>
          {live ? "Edit" : "Give access again"}
        </Button>
        {live ? (
          <Button variant="destructive" disabled={revoke.isPending} onClick={() => setAsking("revoke")}>
            Revoke access
          </Button>
        ) : (
          <Button variant="outline" disabled={remove.isPending} onClick={() => setAsking("remove")}>
            Remove from list
          </Button>
        )}
      </div>
      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === "remove" ? `Remove ${doctor.name}?` : `Revoke access for ${doctor.name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "remove"
                ? "This deletes their name, email and the list of who looked. Your logs stay."
                : "The link, the code and any open session stop working right away. You can give access again later with a new code and a new link."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => (asking === "remove" ? remove.mutate(doctor.id, { onSuccess: onBack }) : revoke.mutate(doctor.id))}
            >
              {asking === "remove" ? "Remove" : "Revoke access"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
