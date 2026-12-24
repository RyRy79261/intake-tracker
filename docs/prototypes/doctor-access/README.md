# Care: doctor access and medical records (proposal)

Status: proposal, revised after the first review; nothing built. The clickable mock-up is `index.html` beside this file (sample data).

## In short

- A new app window called **Care**. First tab: **Doctors**, where you give a doctor timed access to chosen parts of your data. Results, letters and recordings become more tabs later.
- The doctor needs no account: your link, plus their email, plus a code from you. That gets them an emailed link that opens a one-hour session.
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
| **Log** (default) | Every entry in time order, like a diary. "Jump to a time" scrolls it. Works on a phone, prints well |
| **Lanes** (computer or tablet) | One row per metric along a time axis, with the EKG behind all of them. Pointing at a mark shows a card; clicking keeps it open. A card is at most 30% of the screen high and scrolls. Zoom from everything down to 10 seconds |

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
| Code | You choose it (6 or more letters or digits) or let the app make 8 digits. Spaces and capitals do not matter. Stored as a keyed hash | A short code is safe only because of the secret link and the limit on wrong tries |
| Wrong tries | 10 in the life of the access, then it locks until you make a new code. Counted in Postgres | The existing limiter counts in memory and resets on Vercel cold starts, so it cannot do this job |
| Wrong email or code | "That email and code don't match. 7 tries left." Never says which one | [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) prefers an answer that gives nothing away. Here only someone holding your secret link can ask, and a silent failure would leave the doctor waiting for an email that never comes |
| Emailed link | Works once, for 10 minutes. At most one a minute, ten a day | |
| Opening it | The page shows a button; only the button uses up the link | [Mail scanners open links](https://supabase.com/docs/guides/auth/auth-email-templates) and would burn it |
| Where it signs in | Only the browser that opened the email. The tab that asked stays signed out | Otherwise a thief with link and code could wait for the doctor to click |
| Session | 60 minutes from sign-in, not extended. Host-only, HttpOnly, SameSite=Strict cookie, holding a random token stored as a hash | |
| Every request | Server re-checks: not revoked, not expired, not locked, and which data is allowed | Revoking works on the next request |

**What this protects against:** a forwarded message, a leaked code, an old link found months later, someone guessing. Each alone gives nothing.

**What it does not:** someone who can read the doctor's inbox *and* has the link and code. A shared practice inbox means the practice can get in. And nobody can un-see: revoking stops the next look, not a screenshot or printout.

NIST's current guidance [no longer accepts email](https://pages.nist.gov/800-63-4/sp800-63b/changelog) as a second channel for high-assurance sign-in. For limited, short, revocable reading I think email is the right trade: the stronger options (authenticator app, passkey) need the set-up you want to spare the doctor.

## 3. What a doctor can be given

Adding a doctor takes a name or practice, an email, a code and an optional end date. With no end date, access lasts until you revoke it. You then set what they can see: a period, and a filter by metric.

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

**Edit** opens the same form filled in. Saving takes effect on the doctor's next request. A new code ends open sessions and resets the wrong tries; any other change leaves the link and code as they are. A revoked or ended access can be given again from the same place.

### Reading the times

- **Approximate times** stay marked with `~`, as in the Journal.
- **Time zone.** Times are shown in the zone each entry was logged in, with the zone named.
- **Freshness.** Doctors read the server copy, so cloud sync must be on. The page says "Data up to 09:55".

## 4. Architecture

- **Care window.** New app id `care`, route `/care`, in `SHELL_APPS`, `SYS_BAR_APPS`, `WINDOW_APPS` and the phone swipe order. One more sys-bar button has to fit on a phone; if it does not, Care opens from Profile.
- **Doctor pages.** `/shared` (sign in), `/shared/open` (from the email), `/shared/record` (timeline). Fixed paths, secrets after the `#`, so the Android static export still builds.
- **Kept apart from the app.** The root layout starts the service worker, the local database, sync, stock recalculation and the welcome dialog, and blocks zoom. None of that belongs on a doctor's computer. Move it into an `(app)` route group and give the doctor pages their own `(shared)` root layout.
- **API.** `/api/care/*` for you, behind `withAuth`. `/api/shared/*` for the doctor, behind a new `withShareSession`, which returns only `{ grantId, ownerId, scope }` and can never pass as a login. Every response is `no-store`; pages are `noindex` and `no-referrer`.
- **Queries.** One module, `lib/server/shared-timeline.ts`, reads Neon and decrypts the journal through the field vault. It cannot reuse the MCP queries as they are: those return notes and input text, and the dose query has no date range.
- **Online only.** Access rules live on the server, not in Dexie. A revoke queued offline would be a false promise, so the button needs a connection and says so.

### Email

Same approach as Camp 404: a plain `fetch` to Resend, no SDK; `RESEND_API_KEY` and `RESEND_FROM_EMAIL`; an idempotency key and a 10-second limit; a text and an HTML part; a capture file for end-to-end tests that refuses to run on Vercel; the link kept out of deployment logs.

The layout keeps Camp 404's structure (table, inline styles, dark header, one button, quiet footer) in Intake Tracker's own look: dark, square corners, IBM Plex with fallbacks. See the mock-up.

[Resend keeps message contents in the US for 30 days](https://resend.com/security/gdpr), even with an EU sending region. So the email carries **no health data and not your name**: only that the record they just asked for is ready. Leave open and click tracking off, because click tracking rewrites links.

## 5. Data

### Phase 1: server-only tables

```
care_contacts    id, user_id, name* (doctor or practice), email*, created_at, updated_at

share_grants     id, user_id, contact_id, label*
                 link_hash, link_enc*          so you can copy the link again
                 code_hmac, failed_tries, locked_at
                 scope text[]                  the metrics in section 3
                 data_from, data_to            data_to empty = up to now
                 expires_at                    empty = until revoked
                 revoked_at
                 created_at, updated_at

share_links      token_hash, grant_id, expires_at, used_at, created_at
share_sessions   token_hash, grant_id, expires_at, ended_at, last_seen_at, created_at
share_log        id, grant_id, at, event, detail
                 event: wrong_code | locked | email_sent | signed_in | viewed | signed_out | revoked
```

`*` is encrypted with the field vault. All rows go when the account is deleted. The daily clean-up job removes used links and old sessions, and an access with its log 12 months after it ends. The log keeps no IP addresses.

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

### EKG files, tried out

The mock-up opens an EDF file from a Bittium Faros in the browser (`ekg.js`, no library). The page streams it once from disk to build an outline and a heart rate, then reads only the seconds on screen. Nothing is uploaded, so the app never holds the recording. The doctor opens the file again on each visit.

| File | Size | Time to open |
|---|---|---|
| 1 hour, 1,000 samples a second | 9 MB | under 1 s |
| 19 hours, 250 a second, untouched Faros 180 export | 45 MB | 1.3 s |
| 72 hours, 1,000 a second (24 real hours, three times over) | 677 MB | 8 to 9 s |

Measured in headless Chromium on a cloud machine. The page stayed responsive throughout. Expect a 3-day, one-channel Faros file to be 105 MB at 125 samples a second or 170 MB at 250.

The heart rate is worked out from the EKG in 10-second blocks:

- Against the beat intervals the Faros itself stored in a [real file](https://doi.org/10.6084/m9.figshare.12646217.v6): 131 of 131 blocks within 5 bpm.
- Against NeuroKit2 on 12 hours of [BUT QDB](https://physionet.org/content/butqdb/1.0.0/) record 100001: 99.6% within 5 bpm, one block 23 off.
- Weak spot: in the parts experts marked as unreadable, it still gave a number for 14 of 24 blocks. It needs a stricter "not clear" test.

That is three recordings, two of them people and neither known to have a rhythm problem. It is not tested on irregular rhythms and is not a medical measurement, so the page says it is an estimate.

Also handled: the patient button on the Faros (shown as a dashed line), a file that was cut off, a file that is not an EDF, and a recorder clock that is wrong (the start time can be corrected). Not handled: EDF with gaps (EDF+D), choosing between several leads (the first is used), and closed vendor formats. **Ask the practice whether they can give you the raw EDF**; many only hand out a PDF report. [ISHNE](https://www.amps-llc.com/uploads/2017-12-7/The_ISHNE_Format.pdf) would be next.

`make-sample.py` builds the sample hour. The recordings themselves are not in this repository.

Letters stay in Google Drive. The app holds the title, date, sender, summary and a link that only you can open.

## 7. The flow

1. **Care › Doctors › Add a doctor.** Name or practice, email, code, optional end date. Period and metrics.
2. **Preview as doctor** if you like, then give access.
3. **Hand over.** Copy the link or show a QR. Give the code separately, in person or by phone.
4. **Doctor** opens the link, types email and code, reads "Check your email".
5. **Email**, one button.
6. **Log.** Jump to a time, filters, Lanes, print, time left, "Sign out".
7. **You** see who looked and when. You can change what is shared, set or move the end date, change the code or revoke.

## 8. Phases

| | What | Needs from you |
|---|---|---|
| **1. Timed access and timeline** | Care window, doctors, access, sign-in, email, timeline, access log, privacy page | Resend key and sender address; cloud sync on |
| **2. EKG on the lanes** | The recording behind the lanes, opened from the doctor's own disk and never uploaded (working in the mock-up) | Whether the practice can export EDF |
| **3. Results** | Blood tests typed or pasted in, charts per analyte, letters and referrals as Drive links | A few real reports to model on |
| **4. More** | Genetic results | |

Phase 1 also changes `turbo.json` (new variables), `SECURITY.md`, the privacy page (Resend, doctor access), account deletion, and adds end-to-end tests for: wrong code, lock, used link, expired session, revoke while a doctor is reading, and a scope that hides a field.

**Not checked:** legal duties. This proposal assumes you sharing your own data. If other people get this feature, health-data law applies to you as the operator, and that needs proper advice first.
