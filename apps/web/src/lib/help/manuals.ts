import {
  Activity,
  BookOpen,
  CalendarClock,
  Compass,
  CupSoda,
  Droplets,
  HeartPulse,
  Mic,
  NotebookPen,
  Pencil,
  Pill,
  PlusCircle,
  Salad,
  Scale,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  Stethoscope,
  Bath,
  type LucideIcon,
} from "lucide-react";
import type { Domain } from "@/lib/domain-colors";

/**
 * Content model for the in-app user manual. Each `Manual` is a self-contained
 * guide for one component or interaction; manuals are grouped into domains for
 * the help index. Content is plain structured data so new manuals can be added
 * here without touching any rendering code.
 */

export type ManualDomainId =
  | "getting-started"
  | "intake"
  | "health"
  | "medications"
  | "voice"
  | "ai"
  | "system";

export type CalloutTone = "tip" | "note" | "warning" | "privacy";

export interface Callout {
  tone: CalloutTone;
  text: string;
}

export interface ManualSection {
  heading: string;
  /** Intro prose. Split into paragraphs on a blank line. */
  body?: string;
  /** Ordered how-to steps, rendered as a numbered list. */
  steps?: string[];
  /** Unordered points, rendered as a bullet list. */
  bullets?: string[];
  /** Highlighted aside shown after the section's other content. */
  callout?: Callout;
}

export interface Manual {
  slug: string;
  title: string;
  domain: ManualDomainId;
  icon: LucideIcon;
  /** One-line description used on the index and as the page subtitle. */
  summary: string;
  /** Where the feature lives in the app. */
  whereToFind: string;
  sections: ManualSection[];
}

export interface ManualDomain {
  id: ManualDomainId;
  label: string;
  blurb: string;
  icon: LucideIcon;
  /** Heading and icon colour; null for the muted foreground. */
  color: Domain | null;
}

export const MANUAL_DOMAINS: ManualDomain[] = [
  {
    id: "getting-started",
    label: "Getting started",
    blurb: "New here? Start with the big picture.",
    icon: Compass,
    color: "water",
  },
  {
    id: "intake",
    label: "Food & drink",
    blurb: "Logging what you drink and eat.",
    icon: Droplets,
    color: "water",
  },
  {
    id: "health",
    label: "Health metrics",
    blurb: "Vitals and body measurements.",
    icon: HeartPulse,
    color: "bp",
  },
  {
    id: "medications",
    label: "Medications",
    blurb: "Prescriptions, doses and titrations.",
    icon: Pill,
    color: "meds",
  },
  {
    id: "voice",
    label: "Voice",
    blurb: "Hands-free logging.",
    icon: Mic,
    color: "alcohol",
  },
  {
    id: "ai",
    label: "AI & privacy",
    blurb: "Optional smart helpers and your data.",
    icon: Sparkles,
    color: "sodium",
  },
  {
    id: "system",
    label: "App & settings",
    blurb: "Configuring the app.",
    icon: SlidersHorizontal,
    color: null,
  },
];

export const MANUALS: Manual[] = [
  {
    slug: "how-it-works",
    title: "How Intake Tracker works",
    domain: "getting-started",
    icon: Compass,
    summary: "What the app is, where your data lives, and how to get around.",
    whereToFind: "Everywhere — this is the big picture.",
    sections: [
      {
        heading: "What this app is for",
        body: "Intake Tracker is a personal health log. It keeps a record of your hydration, nutrition, vitals and medications in one place so you can manage a chronic condition day to day.\n\nIt is a single-person app. Everything you see belongs to you — there is no feed, no sharing, and no other users.",
      },
      {
        heading: "Your data lives on your device",
        body: "The app is offline-first. Every entry is saved straight into your phone or browser's own storage, so logging works with no signal and the app loads instantly.",
        callout: {
          tone: "privacy",
          text: "Nothing leaves your device unless you turn on cloud sync or use an AI feature — and even then, only the minimum needed is sent. See the Privacy manual for the full picture.",
        },
      },
      {
        heading: "Daily budgets, not just totals",
        body: "Water and sodium are tracked against a daily budget rather than a running lifetime total. The progress rings and bars show how much of today's allowance you have used.\n\nThe day rolls over at an hour you choose, so a late-night drink still counts toward the correct day. Set it under Settings → Tracking → Day start.",
      },
      {
        heading: "Getting around",
        bullets: [
          "The bar along the top opens the apps: Medications, Journal, Metrics, History, Care and your Profile, plus Settings. Each app opens in its own window.",
          "On a phone a window fills the screen and only one is open at a time: opening another closes it, and Home (or Back) closes it too. On a tablet windows sit side by side, and Esc closes the one in front.",
          "On a phone, swipe left to move along the top bar: Home, Medications, Journal, Metrics, History, Care, then Profile (when signed in). Swipe right to go back the other way.",
          "On a phone the bottom bar has Home and Hold to talk (when signed in). Above it on Home, the quick links (Liquids, Food, BP, Weight, Urine, Bowel) jump to each card; the card in view is marked. Tapping Home on Home goes back to the top.",
          "On a tablet the bottom bar also has Windows, to switch between or close the open windows.",
          "On a computer (a screen 1024 pixels wide or more, with a mouse or trackpad) everything is a window on a desk. Today, Liquids, Food, Blood Pressure, Weight, Urination and Defecation each have their own window, all open the first time, side by side. Drag a window by its title bar to move it. Drag any edge or corner to resize it. Click a window to bring it to the front.",
          "Double-click a title bar to fill the screen, and again to go back. Drag a window to the left or right edge to fill that half, or to the top edge to fill the screen. Dragging it away gives it its old size back. Windows stay where you put them until you close the tab.",
          "Minimising one of those seven windows (or closing it with ×) turns it into a square icon at the bottom left of the desk; click the icon to put the window back where it was. They are never lost, and where you leave them is remembered on this computer.",
          "On a computer the top bar lists every open app window (Medications, Journal, Metrics, Care, Profile). Click a window's button to bring it to the front, and click it again to minimise it. Home (the house) minimises the app windows, and Tidy puts the seven windows back in their starting places.",
          "Along the bottom of the desk: the warning triangle on the left opens Report a bug, and Hold to talk (when signed in) is the microphone button on the right. Windows cannot go under this strip.",
          "With the keyboard: Tab to a window's title, then the arrow keys move it and Shift with the arrow keys resizes it. Ctrl+` (or Alt+`) goes to the next window, with Shift to go back. Esc closes the window in front.",
          "Shaking your device opens the bug reporter — and from there you can reach this manual.",
        ],
      },
      {
        heading: "Where to go next",
        body: "Each card and feature has its own manual in this section. If you are setting up for the first time, the food, drink and medication guides are a good place to start.",
      },
    ],
  },
  {
    slug: "logging-drinks",
    title: "Logging water & drinks",
    domain: "intake",
    icon: CupSoda,
    summary: "Track water and any other drink against your daily fluid budget.",
    whereToFind: "Home screen → Water & drinks card",
    sections: [
      {
        heading: "Three tabs, three ways to log",
        bullets: [
          "Water — quick taps for plain water.",
          "Beverage — log any drink by name and volume, including alcohol by its ABV.",
          "Preset — your saved favourite drinks, ready for one tap.",
        ],
      },
      {
        heading: "Logging plain water",
        steps: [
          "Open the Water tab on the card.",
          "Tap the add button to log one serving. The serving size comes from Settings → Tracking → Water step.",
          "Tap again for more — the ring-3 fills as you approach your daily limit.",
        ],
      },
      {
        heading: "Logging another drink",
        steps: [
          "Open the Beverage tab.",
          "Enter the drink's name and volume.",
          "For an alcoholic drink, set its ABV so units are tracked correctly.",
          "Save the entry.",
        ],
      },
      {
        heading: "Saving favourites as presets",
        body: "Drinks you log often can become presets so they are one tap away on the Preset tab. Add and edit them under Settings → Tracking → Drink presets.",
        callout: {
          tone: "tip",
          text: "The Preset tab can also use AI to recognise a drink you describe and fill in its details automatically — see the AI features manual.",
        },
      },
      {
        heading: "Fixing a mistake",
        body: "Logged the wrong amount? Every drink appears in the card's recent list. See the Editing & correcting entries manual to change or delete one.",
      },
    ],
  },
  {
    slug: "food-and-sodium",
    title: "Tracking food, sodium & sugar",
    domain: "intake",
    icon: Salad,
    summary: "Log meals and keep your sodium and sugar intake within budget.",
    whereToFind: "Home screen → Food card",
    sections: [
      {
        heading: "What it tracks",
        body: "The Food card tracks sodium and sugar. Sodium can be entered as an amount of sodium, table salt (about 39% sodium) or MSG (about 12% sodium), in mg or g; the app stores the sodium it contains and remembers what you entered. Two progress bars show how much of each daily allowance you have used — the defaults are 1500 mg sodium and 30 g sugar, adjustable under Settings → Sodium Settings and Settings → Sugar Settings.\n\nFood can also carry water content, which counts toward your fluid total.",
      },
      {
        heading: "Logging a meal",
        steps: [
          "Open the Food card.",
          "Describe what you ate.",
          "Enter the sodium amount if you know it from a label, or use the AI helper below.",
          "Optionally add a sugar estimate — handy for keeping an eye on sugar intake.",
          "Save the entry.",
        ],
      },
      {
        heading: "The sparkle button",
        body: "A small sparkle icon sits inside the food input. Type a plain-language description like \"two slices of pizza\", tap the sparkle, and the app estimates the sodium, sugar and water content for you, with a short note explaining the estimate.",
        callout: {
          tone: "note",
          text: "The sparkle only appears once an Anthropic API key is set up. See the AI features & API keys manual to switch it on.",
        },
      },
      {
        heading: "Building a composed meal",
        body: "For a meal made of several items, you can assemble it from parts and review the combined totals in the preview before saving.",
        callout: {
          tone: "tip",
          text: "AI estimates are a starting point. If you have the packaging, trust the label and adjust the number.",
        },
      },
    ],
  },
  {
    slug: "blood-pressure",
    title: "The blood pressure card",
    domain: "health",
    icon: Activity,
    summary: "Record systolic, diastolic and heart rate with at-a-glance colour coding.",
    whereToFind: "Home screen → Blood pressure card",
    sections: [
      {
        heading: "What to enter",
        bullets: [
          "Systolic — the top (higher) number on your monitor.",
          "Diastolic — the bottom (lower) number.",
          "Heart rate — your pulse, in beats per minute.",
        ],
      },
      {
        heading: "Logging a reading",
        steps: [
          "Open the Blood pressure card.",
          "Enter systolic, diastolic and heart rate from your monitor.",
          "If the reading was taken earlier, open the time control and set when it happened.",
          "Save the entry.",
        ],
      },
      {
        heading: "Reading the colours",
        body: "The card colour-codes pulse pressure — the gap between systolic and diastolic — so an unusually wide or narrow reading stands out at a glance. Recent readings are listed just below the card, and the Analytics page plots the trend over time.",
        callout: {
          tone: "warning",
          text: "This app records numbers; it does not diagnose. Always discuss your readings with your clinician.",
        },
      },
    ],
  },
  {
    slug: "weight",
    title: "The weight card",
    domain: "health",
    icon: Scale,
    summary: "Log your weight and follow the trend over time.",
    whereToFind: "Home screen → Weight card",
    sections: [
      {
        heading: "Logging your weight",
        steps: [
          "Open the Weight card.",
          "Enter your current weight.",
          "Adjust the date or time if you are logging an earlier weigh-in.",
          "Save the entry.",
        ],
      },
      {
        heading: "The +/- step",
        body: "Set how much each +/- tap changes the weight under Settings → Tracking → Weight step.",
      },
      {
        heading: "Seeing the trend",
        body: "The card shows your recent entries and the direction of travel. For the full picture, the Analytics page → Summary tab plots weight across the date range you pick.",
        callout: {
          tone: "tip",
          text: "Weigh yourself at a consistent time of day — first thing in the morning works well — so the numbers are comparable.",
        },
      },
    ],
  },
  {
    slug: "urination-and-bowel",
    title: "Urination & bowel movements",
    domain: "health",
    icon: Bath,
    summary: "Log bathroom visits — frequency, amount and consistency.",
    whereToFind: "Home screen → Urination and Bowel movement cards",
    sections: [
      {
        heading: "Two cards, the same idea",
        body: "The home screen has two separate cards. The Urination card records how often you go and roughly how much. The Bowel movement card records frequency, amount and an optional consistency note.",
      },
      {
        heading: "Logging a visit",
        steps: [
          "Open the relevant card.",
          "Pick the amount.",
          "On the bowel card, add a consistency note if it is worth recording.",
          "Adjust the time if the visit happened earlier, then save.",
        ],
      },
      {
        heading: "Setting your defaults",
        body: "The amount options and the frequency thresholds that flag an unusual day come from Settings → Tracking → Urination and Defecation default amount.",
        callout: {
          tone: "note",
          text: "Every entry can be corrected later from the card's recent list — see the Editing & correcting entries manual.",
        },
      },
    ],
  },
  {
    slug: "editing-entries",
    title: "Editing & correcting entries",
    domain: "intake",
    icon: Pencil,
    summary: "Fix a wrong amount, change a time, or delete something logged by mistake.",
    whereToFind: "Any card's recent list, or Analytics → Records",
    sections: [
      {
        heading: "Saving is instant",
        body: "There is no separate \"save all\" step. The moment you confirm an entry it is written to your device's storage. That means a mistake is saved too — but every entry stays editable.",
      },
      {
        heading: "Editing a recent entry",
        steps: [
          "Find the entry in the recent list just below its card.",
          "Tap it to open its edit dialog.",
          "Change the amount, notes or timestamp.",
          "Save your changes — or tap Delete to remove the entry entirely.",
        ],
      },
      {
        heading: "Editing older entries",
        body: "Anything that has scrolled off the recent list is still reachable from the Analytics page → Records tab — a filterable table of every record you have logged. Tap a row to open the same edit dialog.",
      },
      {
        heading: "Fixing the time",
        body: "Most entries default to \"now\". The collapsible time control lets you set when something actually happened. This matters for your daily budget: an entry's time decides which day it counts toward, based on your day-start hour.",
        callout: {
          tone: "tip",
          text: "Took a medication dose late? Doses have their own retroactive time picker — see Your medication schedule & doses.",
        },
      },
    ],
  },
  {
    slug: "adding-medication",
    title: "Adding a medication",
    domain: "medications",
    icon: PlusCircle,
    summary: "Add a prescription with the step-by-step wizard.",
    whereToFind: "Medications → Rx → Add prescription",
    sections: [
      {
        heading: "Starting the wizard",
        body: "Open Medications, go to the Rx tab and tap Add prescription to open the Add medication wizard. It walks you through a few steps, one screen at a time, and you can move back to an earlier step at any point. The + button on the Schedule tab logs an extra dose instead.",
      },
      {
        heading: "The steps",
        steps: [
          "Search — find the drug by name and pick the brand or generic form.",
          "Appearance — set the pill's colour, shape and any imprint so it is easy to recognise.",
          "Indication — note what you are taking it for.",
          "Dosage — set the strength and how much you take.",
          "Schedule — choose the times of day and the days of the week.",
          "Inventory — enter how many you currently have and a reorder threshold.",
        ],
      },
      {
        heading: "The drug interaction check",
        body: "If AI is set up, the wizard can run a conflict check that compares the new medication against the ones you already take and flags possible interactions before you finish.",
        callout: {
          tone: "note",
          text: "Everything entered in the wizard can be changed later from the medication's edit drawer — nothing here is permanent.",
        },
      },
    ],
  },
  {
    slug: "medication-schedule",
    title: "Your medication schedule & doses",
    domain: "medications",
    icon: CalendarClock,
    summary: "Take, skip and adjust scheduled doses, and keep track of stock.",
    whereToFind: "Medications page → schedule",
    sections: [
      {
        heading: "The daily schedule",
        body: "The Medications page lays out each day's doses grouped by time of day. A summary at the top tracks how many doses you have taken and warns you when a medication is running low.",
      },
      {
        heading: "Taking or skipping a dose",
        steps: [
          "Find the dose in the schedule.",
          "Tap Take when you take it.",
          "If you took it earlier, use the retroactive time picker to record the real time.",
          "To skip a dose, tap Skip and choose a reason — side effects, ran out, and so on.",
        ],
      },
      {
        heading: "Other days and inventory",
        body: "Use the week-day selector to move between dates; each dose shows whether it is taken, pending or skipped. Taking a dose reduces that medication's pill count, and you get a low-stock warning once it reaches your reorder threshold.",
      },
      {
        heading: "Titrations",
        body: "If a dose is being stepped up or down over time, a titration plan schedules those changes automatically so the schedule always shows the right amount. Manage plans in the titrations view on the Medications page.",
        callout: {
          tone: "tip",
          text: "Tapped Take or Skip by accident? An undo button appears in the toast straight after — use it before it disappears.",
        },
      },
    ],
  },
  {
    slug: "journal",
    title: "The medical journal",
    domain: "health",
    icon: NotebookPen,
    summary: "A written logbook of anything you notice, printed as a dated table for your doctor.",
    whereToFind: "Top bar → Journal",
    sections: [
      {
        heading: "What it is for",
        body: "Write down anything you notice about your body or your day, when you notice it: a headache, postnasal drip, pain in your knee, a strange sensation in your armpit, nausea, a bruise, or that you woke up late. Each entry keeps your own words.\n\nIt is a logbook, not a tracker. An entry has one time and nothing is marked \"ongoing\". If something comes back, write another entry; the printout shows the pattern.",
      },
      {
        heading: "Writing an entry",
        steps: [
          "Open Journal from the top bar.",
          "Under \"What did you notice?\", write it in your own words.",
          "Open Details to check what the app filled in: a short title (what a doctor reads first), the kind (Felt, Seen or Happened), the intensity and the body place. Anything you change stays as you set it.",
          "If it happened earlier, open \"When did this happen?\" and set the time.",
          "Tap Add to journal.",
        ],
      },
      {
        heading: "Only the details that apply",
        bullets: [
          "Intensity is 0 to 10: 0 is none, 10 is the worst imaginable. Tap or drag the slider to rate it; leave it unrated for things such as a bruise or waking up late. Clear takes a rating off again.",
          "Body place: search the list (\"knee\", \"armpit\"). Arms and legs take your own left or right. Pick more than one if it spreads; leave it empty for things like nausea.",
          "Kind: Felt is a sensation, Seen is something visible such as a bruise or a rash, Happened is an event.",
        ],
      },
      {
        heading: "By voice",
        body: "Hold to talk and say it, alongside anything else you are logging. Each thing you noticed becomes its own row in the review. If the app missed the intensity or heard the wrong place, fix it in the row before you approve. A knee or an arm heard without a side has to be given one before it can be saved.",
      },
      {
        heading: "Printing for your doctor",
        steps: [
          "Open the Printout tab.",
          "Pick the period (the last 7, 14, 30 or 90 days) and, if you like, only some titles — for example only \"Knee pain\" for an orthopaedist.",
          "Check the preview, then tap Save as PDF. Share or print it from your phone.",
        ],
        callout: {
          tone: "note",
          text: "The printout says the entries are self-recorded, not clinical findings, and that \"~\" marks an approximate time.",
        },
      },
      {
        heading: "Notices that need action",
        body: "A few entries show a notice before you save. A sudden or worst-ever headache, chest pain or pressure, sudden weakness or numbness on one side, trouble speaking or loss of vision, or blood in vomit, stool or urine says to call 112. Bruising while you take a blood thinner, new ankle or leg swelling, or a weight gain of more than 2 kg in 3 days says to tell your doctor or heart team. The notices never stop you saving and never name a cause.",
        callout: {
          tone: "warning",
          text: "The journal is a record, not a diagnosis. If you are worried, contact your doctor; in an emergency, call 112.",
        },
      },
      {
        heading: "Deleting and privacy",
        body: "Deleting an entry asks first, then erases its words, title, body places and intensity on this device and in your cloud copy. There is no undo, but a backup you exported before the deletion still holds the entry, and importing that backup brings it back.\n\nThe suggested details of a typed entry are worked out on your device, not by an AI service. Spoken entries are transcribed and interpreted like any other voice log. In the cloud copy the words and titles are encrypted. If you connect Claude and approve journal access, Claude can read your entries, typed or spoken, and add new ones; it can delete only entries it added. Journal entries are not included in AI insights.",
      },
    ],
  },
  {
    slug: "doctor-access",
    title: "Showing your logs to a doctor",
    domain: "health",
    icon: Stethoscope,
    summary: "Give a doctor timed access to the metrics and dates you pick. They need no account.",
    whereToFind: "Top bar → Care",
    sections: [
      {
        heading: "Giving access",
        body: "You need to be signed in with cloud sync on: the doctor reads the copy on the server.",
        steps: [
          "Open Care and tap Add a doctor.",
          "Enter the doctor or practice, their email, and a code. Make one gives you eight digits. The end date is optional, and so are your name, a subject line and a note, which go into the email they get.",
          "Set the period under Logs from and Logs to. Leave Logs to empty to keep new entries coming. A time is optional: with an end time of 12:00 they see what you logged before 12:00.",
          "Tap Filter, pick the metrics they can see, then Apply filter. The number on each is how many records it has.",
          "Tap Preview as doctor to see exactly what they get.",
          "Tap Give access. They get an email straight away with your subject, your note, their link and the code. For an inbox that others read too, turn off Put the code in the email and give them the code yourself.",
        ],
        bullets: [
          "If the email did not arrive, or you changed the note, open Link and code and tap Send the email again.",
          "They are emailed again by themselves only when you change their address, set a new code or give ended access again.",
        ],
        callout: {
          tone: "privacy",
          text: "Entries are shown as you logged them: food and drink names, medicines, and the text of the journal if you picked it. Notes are never shown.",
        },
      },
      {
        heading: "Letting Claude set it up",
        body: "If Claude is connected to this app, you can ask it to do all of this for you. For example: find my cardiologist's address in my email, give them my blood pressure and journal from 12 January, and write a short note. Claude should show you the address, the metrics, the dates and the note before it gives access.",
        bullets: [
          "Connected before this was added? Disconnect the app in Claude's settings, connect it again and approve doctor access.",
          "The doctor is emailed as soon as Claude gives access. The code is in the email. For a shared inbox, tell Claude to leave it out, and give it to them yourself.",
          "In Claude, keep the tools that add or change a doctor on Ask, so nothing is shared without your tap.",
        ],
      },
      {
        heading: "What the doctor does",
        body: "They get your email, open its link and enter their email address and the code. A second email brings a link that opens the record, which works once within 10 minutes. After that they can read for 3 hours, then sign in the same way again.\n\nThe log is in time order, and they can jump to a time, filter by metric and print. On a wider screen, Lanes puts the entries on a time axis. There they can open an EKG file from their own computer, drawn above your entries on the same time axis, and switch between heart rate, EKG and movement. The file is not uploaded.",
      },
      {
        heading: "If you wear a heart monitor",
        bullets: [
          "Log what you do and feel as it happens, with the right time. Your journal is what explains a fast heartbeat at 14:32.",
          "If the recorder has a button, press it when you notice something and write a journal entry for the same moment. The doctor can match the two if the recorder's clock is off.",
          "Ask the practice for the recording itself (EDF, ISHNE, MIT or DICOM), not only the PDF report.",
        ],
      },
      {
        heading: "Staying in control",
        bullets: [
          "Who looked lists every sign-in, visit and wrong code.",
          "Edit changes the metrics, the dates or the end. It takes effect at once.",
          "Revoke access ends it at once, also for a page that is open. It cannot undo what was already read or printed.",
          "After ten wrong tries the access locks. Set a new code to open it again.",
          "The code is not kept in a readable form. If you lose it, set a new one.",
        ],
      },
    ],
  },
  {
    slug: "voice-operator",
    title: "The voice operator",
    domain: "voice",
    icon: Mic,
    summary: "Log several things at once, hands-free, just by talking.",
    whereToFind: "Home screen → Voice log button",
    sections: [
      {
        heading: "What it does",
        body: "The voice operator lets you describe everything in one go — \"blood pressure 120 over 80, heart rate 65, a coffee and a glass of water\" — and the app sorts what you said into the right entries: vitals, drinks, food, weight and more. Anything else you noticed (\"my knee hurts, about a four\", \"I woke up late\") becomes a journal entry.",
      },
      {
        heading: "Using it",
        steps: [
          "Tap the Voice log button on the home screen.",
          "Tap record and describe your readings, drinks, food or weight — all in one take.",
          "Say when something happened if it was not just now — \"a beer yesterday at 8pm\", \"water an hour ago\". Each row shows its time, and you can change it.",
          "Stop recording. The app turns your speech into text and parses it into rows.",
          "Review each parsed row, correct anything that is wrong, then approve to save.",
        ],
      },
      {
        heading: "Nothing saves until you approve",
        body: "Parsed items are always shown for review first. You can edit any value or reject a row entirely — only the rows you approve become real entries.",
        callout: {
          tone: "note",
          text: "Voice needs a Groq key for transcription and an Anthropic key for parsing. See the AI features & API keys manual.",
        },
      },
      {
        heading: "What is sent",
        body: "Your recording is sent to a speech service to be turned into text, and that text is then parsed by an AI service. See the Privacy & your data manual for exactly what leaves your device.",
      },
    ],
  },
  {
    slug: "ai-features",
    title: "AI features & API keys",
    domain: "ai",
    icon: Sparkles,
    summary: "What the AI helpers do and how to switch them on with your own keys.",
    whereToFind: "Settings → AI features",
    sections: [
      {
        heading: "The app works without AI",
        body: "Every core feature — logging, schedules, editing, history and analytics — works with no AI at all. AI is an optional layer that mostly saves you typing and guesswork.",
      },
      {
        heading: "What the AI helpers do",
        bullets: [
          "Food & drink parsing — the sparkle button estimates sodium and water from a plain description.",
          "Beverage & substance lookup — fills in a drink's content so you do not have to.",
          "Medicine search — finds drug details while you add a medication.",
          "Voice operator — transcribes a spoken log and sorts it into entries.",
          "Interactions & insights — drug interaction checks and AI summaries on the Analytics page.",
        ],
      },
      {
        heading: "Turning AI on",
        steps: [
          "Go to Settings → AI features.",
          "Add an Anthropic API key — this powers parsing, lookup, medicine search and insights.",
          "Optionally add a Groq key — this powers voice transcription.",
          "Once a key is saved, the AI buttons such as the sparkle appear automatically across the app.",
        ],
      },
      {
        heading: "Whose keys, and the cost",
        body: "You can use your own API keys, or shared keys where they are made available. Usage on a key is billed by the provider that issued it, so a personal key means personal billing.",
        callout: {
          tone: "privacy",
          text: "Before any text is sent to an AI service, personal details such as emails, phone numbers and ID-like numbers are stripped out. See the Privacy & your data manual.",
        },
      },
    ],
  },
  {
    slug: "privacy",
    title: "Privacy & your data",
    domain: "ai",
    icon: ShieldCheck,
    summary: "Where your data lives, what leaves your device, and the controls you hold.",
    whereToFind: "Settings → Privacy",
    sections: [
      {
        heading: "Local first",
        body: "All of your health data is stored on your own device, in the browser's database. The app is fully usable offline, and core tracking never requires an account.",
      },
      {
        heading: "Cloud sync is optional",
        body: "If you sign in and turn on sync, your data is mirrored to a private cloud database so it survives a lost device and reaches your other devices. It remains yours alone — this is a single-user app — and sync is off until you choose to enable it. Nobody else can read it unless you give a doctor access in Care.",
      },
      {
        heading: "What is sent to AI services",
        body: "When you use an AI feature, only the text needed for that task is sent to the AI provider, and identifying details — emails, phone numbers, ID-like numbers — are removed first. Bug reports do the same with environment information and error logs.",
      },
      {
        heading: "Your journal",
        body: "Journal entries are stored on your device like everything else. In the cloud copy their words and titles are encrypted, and deleting an entry erases its content there too. The details of a typed entry are suggested on your device, not by an AI service; spoken ones are transcribed and parsed like any voice log. If you connect Claude and approve journal access, Claude can read every entry and add new ones. The journal is not included in AI insights.",
      },
      {
        heading: "Medical context consent",
        body: "AI insight features that would draw on your conditions or medications stay off until you opt in. Per-item toggles under Settings → Privacy — and on your Profile — control this, and a disclaimer is shown the first time you enable one.",
      },
      {
        heading: "Permissions",
        body: "Motion access (for shake-to-report), the microphone (for voice) and notifications are each requested only when you turn on the feature that needs them. Review what you have granted under Settings → Privacy.",
        callout: {
          tone: "tip",
          text: "You can export a full backup of your data at any time from Settings → Data & storage.",
        },
      },
    ],
  },
  {
    slug: "settings",
    title: "Settings & customization",
    domain: "system",
    icon: SlidersHorizontal,
    summary: "A tour of every settings group and what you can change.",
    whereToFind: "The gear at the top right",
    sections: [
      {
        heading: "How settings are organised",
        body: "The gear at the top right opens Settings over whatever you are doing: full screen on a phone, a panel on the right on a wider screen. It is a stack of collapsible groups; tap a group to expand it. Changes take effect as you make them — there is no save button.",
      },
      {
        heading: "The groups",
        bullets: [
          "Tracking — day and week start, each limit as a target plus a buffer, optional trackers, the +/- steps, bathroom defaults, and the Drink presets page.",
          "Appearance — theme, Bigger text and Reduce motion.",
          "Medications — medicine-search region, time format, dose reminders and the home timezone.",
          "AI features — API keys for the optional AI helpers.",
          "Data & storage — sync status, storage usage, deleting data, export, import and conflicts.",
          "Privacy — app permissions, medical-AI consent and Claude connections.",
          "System — checking for and applying app updates.",
          "Help & Manual — this manual.",
          "Feedback — reporting a bug, and the shake-to-report sensitivity.",
          "About — version and build, and Reset to Defaults.",
        ],
      },
      {
        heading: "Resetting",
        body: "Reset to Defaults, under About, asks for confirmation and then restores your preferences to their original values. It does not delete any of your logged data, and it keeps your drink presets, storage mode and dose reminders.",
        callout: {
          tone: "tip",
          text: "This manual is reachable from Settings → Help & Manual, and from the \"How does this work?\" link in the shake / bug-report dialog.",
        },
      },
    ],
  },
];

export function getManual(slug: string): Manual | undefined {
  return MANUALS.find((m) => m.slug === slug);
}

export function getManualsByDomain(): { domain: ManualDomain; manuals: Manual[] }[] {
  return MANUAL_DOMAINS.map((domain) => ({
    domain,
    manuals: MANUALS.filter((m) => m.domain === domain.id),
  })).filter((group) => group.manuals.length > 0);
}

export const HELP_INDEX_ICON = BookOpen;
