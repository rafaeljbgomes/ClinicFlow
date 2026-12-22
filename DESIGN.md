# ClinicFlow design

Decisions for ClinicFlow's interface. The code (`frontend/src/app/globals.css` and `frontend/src/components/ui/`)
is the source of truth for values; this file records what was chosen and why. It replaces the earlier
"Aetheris Clinical" document, which described Manrope and glassmorphism the code never used.

Status: approved 2026-12-21 and built for every `/dashboard` page (Today first, the others on 2026-12-22). The
sign-in and registration pages (and the Keycloak login
theme's layout) still use Instrument Serif for their display line until their own pass; the Keycloak theme's
colours already follow these tokens (`scripts/ci/tests/keycloak-theme.test.cjs`).

## Mode
Product / technical, in the spirit of Linear: dense, plain rows, clear actions, few boxes. A working tool for a
psychologist running a clinical day. Light and dark both supported.

Departures from Rafael's taste defaults:
- Denser than "airy": working screens need to show a day's sessions without scrolling.
- No imagery: the data is synthetic, and there is no real photography for a clinical tool.

## Type
- One family: **Instrument Sans** (already loaded). Instrument Serif is removed: a serif display title on a
  tool screen read as decoration, not hierarchy.
- Scale (px / line height / weight):

  | Role | Size | Line height | Weight |
  | --- | --- | --- | --- |
  | Page title | 24 | 1.25 | 600 |
  | Lead (next session time) | 30 | 1.1 | 600, tabular |
  | Section title | 15 | 1.4 | 600 |
  | Body | 15 | 1.5 | 400 |
  | Secondary | 13 | 1.45 | 400 |
  | Small (badges, captions) | 12 | 1.35 | 500 |

- Weights 400, 500 and 600 only. Sentence case everywhere; no uppercase tracked labels.
- Tabular numbers for times, dates and counts.

## Colour
Neutrals carry the screen; colour only marks state, and status always has a text label too.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#ffffff` | `#0f0f10` | Page |
| `surface-subtle` | `#fafafa` | `#161618` | Sidebar, hover rows |
| `muted` | `#f4f4f5` | `#1f1f22` | Quiet fills |
| `border` | `#e4e4e7` | `#2a2a2e` | Hairlines, panel edges |
| `foreground` | `#18181b` | `#fafafa` | Text |
| `muted-foreground` | `#52525b` | `#a1a1aa` | Secondary text |
| `primary` | `#18181b` | `#fafafa` | Primary action (the active nav item uses `muted` fill and full-strength text) |
| `ring` | `#18181b` | `#fafafa` | Focus outline |

Status pairs (foreground on background, used in badges and attention items):

| Tone | Light fg / bg | Dark fg / bg |
| --- | --- | --- |
| Danger | `#b42318` / `#fef3f2` | `#fda29b` / `#3a1714` |
| Warning | `#93370d` / `#fffaeb` | `#fec84b` / `#36260b` |
| Info | `#175cd3` / `#eff8ff` | `#84caff` / `#102a4c` |
| Success | `#067647` / `#ecfdf3` | `#75e0a7` / `#0d2b1d` |

Every pair must reach 4.5:1 for text; check during the build and adjust values, not the rule.
The forest green (`#174b3a`), cream ground (`#f4f3ee`) and the misnamed `clinical-blue` token are retired.

## Spacing
4 px base: 4, 8, 12, 16, 24, 32, 48. Page padding 24 (16 below 640 px); 32 between page sections; 12–16
inside rows. Related items sit closer than unrelated ones.

Page width: the content column is at most 1440 px, padding included, and centred in the space beside the sidebar,
so a wide display shares the spare space between both sides. Inside it everything stays left-aligned. Prose stops
at 75 characters and settings forms at 40 rem, whatever the page width.

## Shape (radius by role)
- Controls (button, input, select): 8 px. Controls are 36 px high (32 px for `sm`, 40 px for `lg`), so forms
  align and controls stay quiet next to the content. Inputs keep 16 px text below 768 px so iOS does not zoom.
- Empty, loading and error states are one line of muted text under the section's hairline, not a padded box with a
  button; only the next-session slot keeps its panel.
- Badges: 6 px.
- Panels: 12 px.
- Overlays (menu, popover, dialog, sheet): 12 px.
- Avatars: full circle (account menu only).

## Elevation
Panels use a 1 px border and no shadow. Shadows only for real elevation: menus, popovers, dialogs and sheets.
No tinted shadows on buttons or nav items.

## Motion
120–160 ms ease-out for hover, press, focus and state changes. No entrance or scroll animation.
`prefers-reduced-motion` stays respected.

## Key components
- **Button:** primary is near-black on white (inverted in dark); outline and ghost for the rest. Icons only on
  icon-only buttons and where they help scanning (navigation), not on every labelled button.
- **List row:** minimum 44 px high, hairline dividers, no per-row avatar or icon tile; the whole row is the link
  when it opens one thing.
- **Status badge:** 12 px text, 6 px radius, tinted pair from the status table. Shown only when the state is not
  the normal one (e.g. "Rescheduled", "Pending", "Failed"; not "Scheduled" on an upcoming list).
- **Status in a table:** under a column heading the normal state is plain muted text ("Granted", "Signed") and only
  the others get a badge, so a column is never blank and colour still marks the exception (`StatusText`).
- **Section, empty, error and loading states:** shared in `frontend/src/components/section.tsx`. A failed load says so
  with "Try again"; it never shows the empty message.
- **Panel:** one style (border, 12 px radius, no shadow). No nested panels; no "tones".

## Dashboard (`/dashboard`, psychologist "Today")
Single most important element: **the next session**.

- **Header:** "Today" and the date ("Monday 21 December") on the left; "Schedule session" (primary) and "New
  patient" (outline) on the right. One quiet line of counts under it: patients and new this month, sessions in
  the next 7 days, active cases and those in intake, messages needing attention.
- **Main column:** a lead block for the next session (time at lead size, patient, session type, "in 25 min",
  "Open calendar"), then the remaining sessions grouped by day ("Later today", "Tomorrow", then weekday dates) as
  plain rows: time, patient, type, badge only when not normal.
- **Side column (20 rem from 1280 px):** "Needs attention": consent pending or revoked, intake to complete and
  failed or pending messages, in one list with a text label for each tone. Below it, the three most recent
  messages as a compact list.
- **Below 1280 px:** one column in the order next session, needs attention, rest of the schedule, messages.
- **States:** each section loads, fails and empties on its own. Loading uses skeletons shaped like that section;
  an error shows inline in the section with a retry, and a count that failed shows "–", never `0`. The next
  session block always shows the next open session, labelled "in 25 min", "Tomorrow" or its date; with none it
  says "No upcoming sessions", and the header's "Schedule session" stays the page's only schedule action.
- **Links:** rows open the calendar, messages and patient lists; the pages have no deep link to one appointment
  yet, so the dashboard does not pretend to have one.
- **Order:** the DOM follows the desktop columns (next session, coming up, then needs attention, messages);
  below 1280 px CSS `order` shows needs attention second.
- **Copy:** no descriptive subtitles under section titles; labels say what the thing is.

## Other workspace pages
All start with the page title, a count or name under it when there is one, and the page's action on the right.
Filters sit in one row above the list, and lists sit on the page without a panel.

- **Patients:** one table; the name opens the clinical history. Below 768 px the contact folds under the name and
  only unusual consent or status is shown.
- **Calendar:** sessions grouped by day like "Coming up". The normal state is "Scheduled" in the upcoming view and
  "Completed" in the past view, so a past session nobody closed stands out.
- **Clinical:** the selected case is the page's one panel (patient, concern, status, care-plan summary); overview,
  session records and care plan are tabs under it.
- **Clinical history:** cases and session records in the main column, care plans in the side column.
- **Messages and Event history:** rows for psychologists, a table for administrators.
- **Settings:** section title on the left and its content on the right from 1024 px.
- **System and patient access:** the same sections and rows.
