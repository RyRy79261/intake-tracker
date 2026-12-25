# Care: doctor access and medical records

Status: phases 1 and 2 are built. Phases 3 and 4 are a proposal. The clickable mock-up is `index.html` beside this file (sample data); where the two differ, the app is right.

## In short

- A new app window called **Care**. First tab: **Doctors**, where you give a doctor timed access to chosen parts of your data. Results, letters and recordings become more tabs later.
- The doctor needs no account: your link, plus their email, plus a code from you. That gets them an emailed link that opens a 3-hour session.
- They see your log in time order. A second view, Lanes, plots the same entries along a time axis.
- Phase 1 stores no files. It needs one new outside service, Resend.

**What the app cannot show today.** There is no continuous heart rate, only the pulse saved with a blood pressure reading. There is no activity tracking either. For a question like "why did the heart rate jump at 14:32?", the **Journal** is the source: "carried 50 kg upstairs" exists only if it was logged there. The doctor brings the ECG; the app brings the explanation.

## 1. What others do

| Product | How a doctor gets in | Worth taking | Gap for us |
|---|---|---|---|
| [MyChart Share Everywhere](https://shareeverywhere.epic.com/FAQ) (Epic) | One-time code plus the patient's date of birth, on a public site. Code lasts up to 60 minutes by Epic's FAQ; older hospital leaflets say 5. Ends at log-out | Short, one-off access. A few wrong tries kill the code (three, by one leaflet I saw quoted but did not open). The doctor can write a note back | Nothing ties the code to one doctor. Patient must be present for each visit |
| [SMART Health Links](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html) (HL7 standard) | A secret link or QR, optional passcode and expiry | 256-bit secret, kept after the `#` so it is not sent to the server on page load; a *lifetime* count of wrong passcodes | Passes files between systems; no inbox check |
| [Guava](https://guavahealth.com/faq) | "Share by email"; you choose which data and for how long | Choice of data and duration on one screen | Its FAQ does not say whether the doctor needs an account, or how to revoke |
| [Apple Health](https://support.apple.com/en-us/108323) | Shares topics with a contact | Suggested topics, so you do not start from a blank list | Built for family on iPhones, not a doctor at a desk |
| [Holter Diary](https://apps.apple.com/app/id6803771479) | No doctor access; exports a PDF | Saves **the monitor's clock against the phone's clock** | Doctor gets a flat document |
| Zio and similar [ECG reports](https://www.cdx.bostonscientific.com/content/dam/bsc/us/crmdx/cdx/Sample-Report.pdf) | Doctor's own system | Doctors already read min / average / max heart rate, and events matched to a time | Patient's day is a thin diary at best |

None of the ones I looked at combines "doctor needs no account" with "limited to this one doctor's inbox". Your flow does.

I read vendor pages and FAQs, not the products from the inside. I could not confirm details of Kardia's clinician portal.

### Timeline layouts

The research behind clinical timelines is [LifeLines](https://www.cs.umd.edu/projects/hcil/lifelines/): one screen, one row per kind of data. A follow-up study found that [lining records up on a chosen event](https://www.cs.umd.edu/~ben/papers/Wang2008Aligning.pdf) made complex tasks 61% faster. The doctor gets two views:

| View | Use |
|---|---|
| **Log** (default) | Every entry in time order, like a diary. A meal is one entry: the foods and drinks, then one total per metric. "Jump to a time" scrolls it. Works on a phone, prints well |
| **Lanes** (computer or tablet) | One row per metric along a time axis, with a chart of the EKG file above them. Buttons switch it between Heart rate, EKG and Movement, because the three have no scale in common. EKG opens at 10 seconds (or stays where it is when single beats already show) and goes back to the time shown before when it is left. Entries are written beside their marks where there is room. Pointing at a mark shows a card; clicking keeps it open. A card is at most 30% of the screen high and scrolls. Zoom from everything down to 10 seconds |

A third layout, one moment with 30 minutes either side, was tried and dropped. Doctor pages and the email are dark only; printing uses black on white.

## 2. Sign-in

```
You                         Doctor                         Server
 | make access  ------------------------------------------> store hashes, limits
 | send link (message, QR)  |                               |
 | say code (phone, visit)  |                               |
 |                          | open link, email + code ----> check, count wrong tries
 |                          | <---- email, 10-minute link   |
 |                          | press "Open the record" ----> use up link, start 1 h session
 |                          | read timeline --------------> check access again, every request
 | see who looked, revoke ---------------------------------> next request is refused
```

| Piece | Rule | Why |
|---|---|---|
| Your link | 256 random bits after the `#`. Same link for the whole access period | Cannot be guessed; stays out of server logs |
| Code | 8 digits, chosen by you or made by the app, written and typed as `4827-1950`. Stored as a keyed hash | A short code is safe only because of the secret link and the limit on wrong tries |
| Wrong tries | 10 in the life of the access, then it locks until you make a new code. Counted in Postgres | The existing limiter counts in memory and resets on Vercel cold starts, so it cannot do this job |
| Wrong email or code | "That email and code don't match. 7 tries left." Never says which one | [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) prefers an answer that gives nothing away. Here only someone holding your secret link can ask, and a silent failure would leave the doctor waiting for an email that never comes |
| Emailed link | Works once, for 10 minutes. At most one a minute, ten a day | |
| Opening it | The page shows a button; only the button uses up the link | [Mail scanners open links](https://supabase.com/docs/guides/auth/auth-email-templates) and would burn it |
| Where it signs in | Only the browser that opened the email. The tab that asked stays signed out | Otherwise a thief with link and code could wait for the doctor to click |
| Session | 3 hours from sign-in, not extended. Host-only, HttpOnly, SameSite=Strict cookie, holding a random token stored as a hash | |
| Two patients | One browser holds one record. Opening another ends the first, and its tab closes the record | Two patients' logs can never mix |
| Every request | Server re-checks: not revoked, not expired, not locked, and which data is allowed | Revoking works on the next request |

**What this protects against:** a forwarded message, a leaked code, an old link found months later, someone guessing. Each alone gives nothing.

**What it does not:** someone who can read the doctor's inbox *and* has the link and code. A shared practice inbox means the practice can get in. And nobody can un-see: revoking stops the next look, not a screenshot or printout.

NIST's current guidance [no longer accepts email](https://pages.nist.gov/800-63-4/sp800-63b/changelog) as a second channel for high-assurance sign-in. For limited, short, revocable reading I think email is the right trade: the stronger options (authenticator app, passkey) need the set-up you want to spare the doctor.

## 3. What a doctor can be given

Adding a doctor takes a name or practice, an email, a code and an optional end date. With no end date, access lasts until you revoke it. You then set what they can see: a period, and a filter by metric.

The start and end of the period and the end of access can each have a time of day. Without one, the whole day counts. An end time is exclusive: "to 12:00" shows what was logged before 12:00. The time zone they were set in is saved with them. If the clocks go back and a time comes twice, the one that shares less counts; a time the clocks skip is refused. A journal entry marked "about" a time counts by that time. One with only a day is left out when a limit falls inside that day, because nobody knows on which side it was.

**Filter** opens a modal with a grid of buttons, one per metric, in that metric's colour. Each shows how many records it has in the chosen period. Taps change a draft: **Apply filter** saves it, Cancel (or Esc) leaves the filter as it was. Select all and Clear sit under the grid, and Apply needs at least one metric. The form then lists the chosen metrics by name. The metrics are the app's own, nothing grouped or renamed by purpose, and none is picked to start with.

| Metric | Source |
|---|---|
| Water, Sodium, Sugar, Potassium | `intakeRecords` |
| Caffeine, Alcohol | `substanceRecords` |
| Eating | `eatingRecords` |
| Weight | `weightRecords` |
| Blood pressure | `bloodPressureRecords`, without the heart rate |
| Heart rate | the heart rate saved with a blood pressure reading |
| Urination, Defecation | `urinationRecords`, `defecationRecords` |
| Medications | `doseLogs`, `prescriptions` |
| Journal | `journalEntries` |

The doctor gets the same Filter button and modal, limited to the metrics you picked. Theirs only changes their own view. Counts come from the synced copy, so they match what the doctor will see.

The server builds each row from a fixed list of allowed fields. Free-text notes, except the food's own description, AI input text, device ids and AI reports are never sent. Notes can hold things you forgot you wrote.

Before saving, **Preview as doctor** shows exactly what they will see, marked as a preview, with a way back to the form.

**Edit** opens the same form filled in. Saving takes effect on the doctor's next request. A new code or a new email ends open sessions, and a new code resets the wrong tries; any other change leaves the link and code as they are. A revoked access can be given again from the same place: it needs a new code and gets a new link. **Remove from list** deletes the doctor with the log. There can be 50 doctors.

The code is shown once, right after you set it. Only its hash is kept.

### Reading the times

- **Approximate times** stay marked with `~`, as in the Journal.
- **Time zone.** The page uses the zone most entries were logged in, and names it. An entry from another zone also shows its own time.
- **No time.** An entry with only a date says "No time".
- **Freshness.** Doctors read the server copy, so cloud sync must be on. The page says when the last change was received.
- **Doses.** Only doses logged as taken or skipped are listed, without the reason for skipping.
- **Length.** The page loads the newest 5,000 entries; a button loads earlier ones.

## 4. Architecture

- **Care window.** New app id `care`, route `/care`, in `SHELL_APPS`, `SYS_BAR_APPS`, `WINDOW_APPS` and the phone swipe order. The sys-bar buttons are a little narrower below 360 px, so it fits a phone.
- **Doctor pages.** `/shared` (sign in), `/shared/open` (from the email), `/shared/record` (timeline). Fixed paths, secrets after the `#`, so the Android static export still builds.
- **Kept apart from the app.** The root layout starts the service worker, the local database, sync, stock recalculation and the welcome dialog, and blocks zoom. None of that belongs on a doctor's computer. So the app's pages sit in an `(app)` route group and `app/shared/` has its own root layout.
- **API.** `/api/care/*` for you, behind `withAuth`. `/api/shared/*` for the doctor, behind a session of its own that can never pass as a login. Every response is `no-store`; pages are `noindex` and `no-referrer`.
- **Queries.** One module, `lib/server/care/timeline.ts`, reads Neon and decrypts the journal through the field vault. It cannot reuse the MCP queries as they are: those return notes and input text, and the dose query has no date range.
- **Online only.** Access rules live on the server, not in Dexie. A revoke queued offline would be a false promise, so the button needs a connection and says so.

### Email

Same approach as Camp 404: a plain `fetch` to Resend, no SDK; `RESEND_API_KEY` and `RESEND_FROM_EMAIL`; an idempotency key and a 10-second limit; a text and an HTML part; a capture file for end-to-end tests that refuses to run on Vercel; the link kept out of deployment logs.

The layout keeps Camp 404's structure (table, inline styles, dark header, one button, quiet footer) in Intake Tracker's own look: dark, square corners, IBM Plex with fallbacks. See the mock-up.

[Resend keeps message contents in the US for 30 days](https://resend.com/security/gdpr), even with an EU sending region. So the email carries **no health data of its own**: only that the record they just asked for is ready, how the link works and what Intake Tracker is. Your name, your own subject line and an optional note to the doctor are sent as you wrote them, and the form says so. It also tells the doctor they can open a Holter or EKG file above the entries. Leave open and click tracking off, because click tracking rewrites links.

## 5. Data

### Server-only tables (built)

```
care_contacts    id, user_id, name* (doctor or practice), email*, created_at, updated_at

share_grants     id, user_id, contact_id, label*
                 link_hash, link_enc*          so you can copy the link again
                 code_hmac, failed_tries, locked_at
                 scope text[]                  the metrics in section 3
                 data_from, data_to            data_to empty = up to now
                 expires_at                    empty = until revoked
                 zone                          time zone of the limits; empty = whole days
                 round                         a new code, a new email or a revoke
                                               starts the next one; links and
                                               sessions of earlier rounds do not count
                 last_email_at
                 revoked_at
                 created_at, updated_at

share_links      token_hash, grant_id, round, expires_at, used_at, created_at
share_sessions   token_hash, grant_id, round, expires_at, ended_at, last_seen_at, created_at
share_log        id, grant_id, at, event, detail
                 event: created | changed | new_code | wrong_code | locked | email_sent |
                        signed_in | viewed | signed_out | revoked
```

`*` is encrypted with the field vault. One access per doctor. All rows go when the account is deleted, or when cloud sync is turned back to this device only. The daily clean-up job removes used links and old sessions, and an access with its log 12 months after it ends. The log keeps no IP addresses.

### Later: medical records (synced like other health data)

The tables follow the usual medical split of *report* and *result*, so one analyte can be charted across years.

```
medical_documents  kind (letter | referral | report | imaging), title*, author*, date,
                   summary*, file_ref*         a link to your own Drive, never the file
test_reports       kind (blood | urine | genetic | other), lab*, ordered_by, sampled_at,
                   reported_at, document_id
test_results       report_id, name, loinc, value_num | value_text, comparator (< >),
                   unit, ref_low, ref_high, flag, method, specimen
genetic_results    report_id, gene, variant (HGVS), rsid, genotype, meaning*, classification
recordings         kind (holter | bp24h), started_at, ended_at, device, clock_offset_sec,
                   summary, submitted_by grant
recording_series   recording_id, metric (hr_avg | hr_min | hr_max), start_at, step_sec, values
```

Lab reference ranges are stored per result, because they differ by lab.

## 6. Files and storage

No file storage. A known file is read in the browser, the numbers are shown for checking, and only those numbers are saved.

### EKG files

The mock-up opens an EKG file in the browser with [`@intake/recordings`](../../../packages/recordings/README.md), the same package the app uses. It reads EDF, MIT, ISHNE, SCP, HL7, GE, Philips, DICOM and CSV files. The page streams the file once from disk to build an outline and a heart rate, then reads only the seconds on screen. Nothing is uploaded, so the app never holds the recording. The doctor opens the file again on each visit.

| File | Size | Time to open |
|---|---|---|
| 1 hour, 1,000 samples a second | 9 MB | under 1 s |
| 72 hours, 1,000 a second (24 real hours, three times over) | 677 MB | 10 s |

Measured in headless Chromium on a cloud machine. The page stayed responsive throughout. Expect a 3-day, one-channel Faros file to be 105 MB at 125 samples a second or 170 MB at 250.

On the lanes:

- **EKG marks** is the first row: button presses, rhythm notes and comments from the file, with the same cards as the log. A press is also a dashed line across all rows.
- **A pause of the recorder stays empty.** It is not closed up, so everything after it still sits at the right time.
- **Wrong clock.** Correct the start by hand, or open a press and pick the log entry that is the same moment. The page says how far off times can be when it is more than a few seconds.
- **The EKG view is drawn on EKG paper:** 25 mm a second and 10 mm to the millivolt in proportion, so small boxes are square. Beats too tall for their strip are halved in height until they fit. The size of a box is written on the chart. Slow drift is taken out, which can shift the ST segment, and the page says so.
- **Several leads:** the first three are on, each in a strip of its own; the others are a button away. Leads that were calculated and not recorded say so.
- **Something missing in a CSV** (unit, rate, which column): the page asks, and shows the first lines.
- Times in the log marked `~` are drawn as dashed outlines.

The heart rate is worked out from the EKG in 10-second blocks. It is an estimate and not a medical measurement, and the page says so. **Ask the practice whether they can give you the raw file** (EDF, ISHNE, MIT or DICOM); many only hand out a PDF report.

`make-sample.py` builds the sample hour, `build.sh` rebuilds `recordings.js`.

Letters stay in Google Drive. The app holds the title, date, sender, summary and a link that only you can open.

## 7. The flow

1. **Care › Doctors › Add a doctor.** Name or practice, email, code, optional end date. Period and metrics.
2. **Preview as doctor** if you like, then give access.
3. **Hand over.** The doctor is emailed at once: your name, subject, note, the link and the code. For a shared inbox, turn the code off and give it in person or by phone. The link can also be copied or shown as a QR.
4. **Doctor** opens the link in the email, types email and code, reads "Check your email".
5. **Second email**, one button.
6. **Log.** Jump to a time, filters, Lanes, print, time left, "Sign out".
7. **You** see who looked and when. You can change what is shared, set or move the end date, change the code or revoke.

Claude can do steps 1, 2, 3 and 7 through the MCP connector, with the same rules: see "Doctor access tools" in `docs/mcp-connector.md`.

## 8. Phases

| | What | Needs from you |
|---|---|---|
| **1. Timed access and timeline** (built) | Care window, doctors, access, sign-in, email, timeline, access log, privacy page | Resend key and sender address; cloud sync on |
| **2. EKG on the lanes** (built) | The recording above the lanes, opened from the doctor's own disk and never uploaded | Whether the practice can export the raw file |
| **3. Results** | Blood tests typed or pasted in, charts per analyte, letters and referrals as Drive links | A few real reports to model on |
| **4. More** | Genetic results | |

The end-to-end tests are in `apps/web/e2e/doctor-access.spec.ts`.

**Not checked:** legal duties. This proposal assumes you sharing your own data. If other people get this feature, health-data law applies to you as the operator, and that needs proper advice first.
