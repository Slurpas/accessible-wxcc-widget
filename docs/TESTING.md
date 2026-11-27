# Testing

## 1. Automated tests (no Webex needed)

```bash
npm test          # all unit/UI tests
npm run check     # tests + production build + bundle verification
```

### Results: 27 Nov 2026, Node 24.13, Vitest 5.1, jsdom 30.1

**17 test files, 261 tests, all passed.** Added since 3 Nov (180 tests): quick transfer,
ANSWER, the Swedish clock, the grouped layout and the RINGING status (Webex's `Reserved`,
which showed as "? UNKNOWN" in the pilot). New and changed files:

| File | Tests | Covers |
|---|---|---|
| `widget.test.js` | 44 | As below, plus **quick transfer** (one press, failure with Webex's reason, queue by name, no phone-number buttons, valid layout entries only) and **ANSWER** (only while ringing; "Answering…"; focus on the number after answering, never on a transfer button; "still ringing" note after 6 s; Desktop's refusal announced; no button when Desktop cannot answer), the panel groups and the clock in the top bar; **RINGING** while a call rings, with only "Incoming call from …" announced (checked to fail without the fix), and "Your status is now RINGING" when no ringing call is shown yet |
| `status-mapper.test.js` | 27 | As below, plus `Reserved` → RINGING, RINGING sorted with BUSY, and every status has an icon, a label, help text and a colour rule |
| `team-realtime.test.js` | 8 | As below; a colleague whose call rings (`Reserved`) shows as RINGING, not UNKNOWN |
| `current-call.test.js` | 3 | Call panel: ANSWER only for an inbound telephony call that rings (not outdials, chat or connected calls); direction and status beside the title; transfer buttons labelled by queue |
| `clock.test.js` | 5 | Swedish time (Europe/Stockholm) with summer and winter time, 24-hour, the date after midnight; "Since" and other times match the clock; wakes just after each minute; not a live region |
| `transfer-queues.test.js` | 13 | Layout `transferQueues` parsing (label, queueId or queueName, limits, phone numbers refused), queue lookup in Webex's list by ID then name |
| `desktop-sdk.test.js` | 13 | As below, plus the transfer lookup (`vteamList` then `vteamTransferV2`, reload once, session ID from events kept in memory only, failures) and ANSWER through `Desktop.actions.acceptWebRtcCall()` |
| `contrast.test.js` | 46 | As below, plus the transfer and ANSWER buttons against the panel and their busy borders, the clock label on the page background, and every status colour rule uses a checked text/background pair |

Earlier results (3 Nov 2026, 13 files, 180 tests):

| File | Tests | Covers |
|---|---|---|
| `status-mapper.test.js` | 15 | Webex state → display mapping, unknown values never guessed, seconds/ms timestamps, team sort order |
| `auxiliary-codes.test.js` | 13 | Aux-code mapping (system codes excluded, default first, real IDs kept), colour rules, pagination with the documented payload, fallback, never-reject |
| `agent-state.test.js` | 18 | Loading → error timeout, STORE map, OFFLINE, external changes, other channel/agent ignored, stale updates ignored, exact `stateChangeV2` payloads, **requested state not shown before confirmation**, rejection, `undefined` response, unconfirmed timeout, no agentId, double-click guard, listener cleanup |
| `contact-events.test.js` | 17 | ANI/DNIS/queue extraction, outdial customer number, CAD fallback, hold, full lifecycle offer → connected → ANI update → hold → wrap-up → cleared, RONA, restore from task map (incl. Map-like observable; unknown shapes never blank the panel), multiple interactions, memory cleared on stop |
| `team-dashboard.test.js` | 10 | Team filter, self excluded, unfiltered case (logged, not shown), Available + Idle requests, no request without a UUID profile, **failure keeps last list and never marks OFFLINE**, failure response type, refresh limits (default 30 s, min 15 s), refresh on return to the tab, stale flag, timer cleanup |
| `widget.test.js` | 31 | Whole Web Component with the mock adapter: rendering, headings in reading order (status, call, buttons, recent calls, team), **recent calls** (newest first, MISSED, kept across remount, call back asks first and sends the documented outdial payload, Cancel/Escape, disabled during a call, hidden without outdial with the reason shown, no queue/entry point shown, failure announced, panel off, recorder mode shows nothing), **END CALL** (only while connected, asks first, Escape returns focus, ends through Desktop, failure announced, hidden when the profile forbids it), dense grid for many idle codes, "updates automatically" text, aria-pressed, pending → confirmed + live announcement, **focus not stolen**, failure announced assertively, disabled without agentId, external change, call lifecycle and spoken number, team filter/counts, team off by attribute, **team failure does not affect status buttons**, offline → "STATUS NOT VERIFIED", theme/text-size preferences (only prefs stored), unmount cleanup + remount, properties set before upgrade |
| `team-realtime.test.js` | 8 | Live team list: own team, self excluded, exact state and reason (name or idle-code id), delete/log-out removes, other channels ignored, BUSY/WRAP-UP from the contact feed, unknown states kept visible, malformed updates ignored; fallback to the buddy list on error, refusal or silence; subscriptions closed on stop |
| `call-history.test.js` | 8 | Session history: one entry per call, talk time, missed, max entries, telephony only, no duplicate entries from two recorders, page switch does not end live calls |
| `desktop-sdk.test.js` | 5 | Real adapter with a fake SDK: unmount + remount keeps `stateChangeV2` working, `Desktop.config.cleanup()` never called, only own listeners removed, outdial payload passed through, missing post-interaction API reported |
| `team-probe.test.js` | 13 | Read-only team probe: buddy counts, real-time dataset results and data shapes, post-interaction history check, where the outdial entry point is; **no names, e-mail, numbers, IDs or tokens in the report**; every subscription closed; no state change; works without Desktop |
| `outside-desktop.test.js` | 3 | Real adapter: outside Desktop shows a diagnostic, buttons disabled, mock **not** used even with `mock="true"` |
| `contrast.test.js` | 30 | WCAG contrast of every colour pair in both themes: chips ≥ 4.5:1, body text ≥ 7:1, borders/focus ≥ 3:1 |
| `security.test.js` | 7 | No secrets, no direct network calls, no token access, storage only for prefs, no innerHTML/eval, no third-party URLs, logger strips payloads |

Bundle verification (`scripts/verify-bundle.mjs`) passed: 350 KiB on 3 Nov, 395 KiB on
27 Nov; no mock/demo code, no secret patterns, styles inlined. A smoke test that loads the **production bundle** in a page
without Desktop confirmed it registers the element and shows the "only works inside Webex
Contact Center Desktop" message without throwing.

### Visual checks done in the demo harness

- Narrow (320 px), medium (600 px), two-column (900 px) and three-column (1400 px) containers, also with 17 long idle-code names (`dev/?codes=many`); dark and light themes; text
  size 100 % and 150 %. No horizontal scrolling at 320 px with Extra large text.
- Pending/confirmed/failed status flows, call lifecycle, offline/online, unmount/remount.
- 27 Nov 2026, layout by groups (frame 760 px high): one column below 38 em (760 px at
  normal text size); two columns from 38 em (status and call left; Change status, Recent
  calls and My team right); three columns from 57.5 em (1150 px). At 1400 px Recent
  calls sits under Change status and END CALL is in view during a call; at 900 px the
  demo banner pushes END CALL about 20 px below the fold (no banner in a real Desktop
  session). With 17 idle codes Change status scrolls inside its panel and Recent calls stays
  in view. Text size 150 % moves to fewer columns (the breakpoints are in em). ANSWER
  while ringing, "Answering…", focus on the number after answering, and the "still
  ringing" note (harness button "Widget ANSWER does nothing").

## 2. Manual tests in a Webex Contact Center tenant (pilot)

Prerequisites: layout assigned to a **test agent** first, then the pilot agent; a test
queue and entry point you can call; a second agent for team tests; NVDA or JAWS on the PC.

Record results in the table (Pass/Fail + notes). Never put real customer numbers in notes.

| # | Test | Steps | Expected | Result |
|---|---|---|---|---|
| T1 | Widget loads | Sign in to Desktop, open "My Status" page | No error banner. Status appears within ~2 s. | |
| T2 | Status read correctly | Compare with the Desktop header state selector | Same state; NOT READY shows the reason name. | |
| T3 | READY button | Press READY | "Requesting READY…" then big green READY; header selector also Ready; screen reader says "Your status is now READY". | |
| T4 | NOT READY buttons | Press each reason button | Red NOT READY + correct reason; header matches. | |
| T5 | Aux codes mapped | Compare buttons with the desktop profile's idle codes | One button per non-system code, exact names. | |
| T6 | External change | Change state from the Desktop header (and have a supervisor change it) | Widget updates by itself within ~1 s. | |
| T7 | Incoming call | Call the test entry point while READY | Panel shows RINGING, then CONNECTED, number, INBOUND, queue name. My status shows ☏ RINGING (amber) while it rings, never "? UNKNOWN", then BUSY. The screen reader says "Incoming call from …, queue …", not "Your status is now …". | |
| T8 | Outbound call | Make an outdial | OUTBOUND; customer number = dialled number; queue/outdial queue shown. | |
| T9 | Hold / ANI / consult | Hold, unhold; if available, transfer/consult | ON HOLD then CONNECTED; consult shows CONSULTING. | |
| T10 | Call ends | Customer hangs up; complete wrap-up | WRAP-UP while wrapping; panel clears to "No active call" after wrap-up. | |
| T11 | Mid-call reload | During a call, switch page away and back, or reload Desktop | Call panel and status restored. | |
| T12 | Disconnect | Unplug network / disable Wi-Fi for 30 s, then reconnect | Banner "CONNECTION LOST", status "STATUS NOT VERIFIED", then back to normal. | |
| T13 | Team list | Second agent in same team: Ready, each Not Ready reason, take a call, wrap up, sign out | Row updates within a few seconds with the exact status and reason (panel says "Live: …"); BUSY on a call, WRAP-UP after; gone after sign-out. Agents of other teams not shown. Repeat signed in as an ordinary agent (not supervisor): if the panel says "Updates automatically every 30 seconds" instead, the fallback is in use. | |
| T14 | Keyboard | Tab through all controls; Enter/Space activate | Visible yellow focus ring; logical order; focus stays on the button after a state change. | |
| T15 | Screen reader | NVDA/JAWS: browse headings (H key), activate buttons, take a call | Headings in this order: "My status", "My current call", "Change status", "Recent calls", "My team"; button names and "pressed" state read; status and call changes announced once; team refreshes and the clock are silent. | |
| T16 | Failure handling | Temporarily remove an idle code from the profile, sign in again | Remaining codes shown; READY always works. | |
| T17 | Widget reload safety | Upload a new bundle version to the same URL, reload Desktop | New version loads (check `build-info.json`), nothing breaks. | |
| T18 | Recent calls | Take an inbound call, let one ring out, make an outdial; switch pages in between | All three listed, newest first, as IN / MISSED / OUT; still listed after switching pages. | |
| T19 | Call | Press "Call" on a test number, then "Call now"; also try Cancel and Escape | Outdial starts only after "Call now"; the call panel shows OUTBOUND. Cancel/Escape dial nothing. Button disabled during a call. | |
| T20 | End call | During a connected test call press END CALL, then Escape; press again and "Yes, end call" | Escape keeps the call. "Yes, end call" ends it, panel shows WRAP-UP; Desktop's own panel agrees. | |
| T21 | Navigation icon | Sign in; look at Desktop's left menu in the light and the dark theme; hover the icon | Headset icon visible in both themes; hovering or tabbing to it says "My Status"; clicking opens the widget page. | |
| T22 | Quick transfer | Fill in the queue IDs in `transferQueues` (desktop-layout/README.md, "Quick transfer"). During a connected test call press one queue button (e.g. Windows) | Buttons only while connected (not ringing, on hold or wrap-up). One press: "Transferring the call to Windows…", then "Call transferred to Windows." and WRAP-UP. The call arrives in that queue (check with a second agent or in Desktop). The console says `Quick transfer "Windows": queue "…" found by id; sending its …`. | |
| T23 | Quick transfer refused | Give one button a `queueId` and `label` that match no queue the agent may transfer to (for example a deleted queue), press it during a test call | Red message "… This queue is not on your transfer list in Webex. Ask your administrator. The call is still with you.", read out at once; the call stays connected with the agent; the buttons work again. The console lists the queues Webex offered (names and IDs). | |
| T24 | Quick transfer by name | Replace one button's `queueId` with `queueName` (the queue's name in Webex), press it during a test call | Same as T22; the console says "found by name". | |
| T25 | Quick transfer right after opening | Reload Desktop and open the widget page without changing status; take a test call and press a queue button | Either the transfer works as in T22, or the agent hears "The widget does not know your Webex session yet. Change your status once, then try again." In the second case, change status once and press again: the transfer works. Note which one happened. | |
| T26 | ANSWER, browser calling | Agent set up to take calls in the browser (Desktop's own Answer button answers in the browser). Call the test entry point; press the widget's big ANSWER button | ANSWER only while it rings. "Answering…", then CONNECTED within a second or two; the customer can be heard. Desktop's own panel agrees. The keyboard is on the customer number, not on a transfer button. | |
| T27 | ANSWER, desk or mobile phone | Agent set up to take calls on a desk or mobile phone. Call the test entry point; press ANSWER in the widget | After about 6 s: "The call is still ringing. If you take calls on a phone, answer it there." (read out at once). Answering on the phone connects the call and the note goes away. Note what happened, so we know whether this agent should use ANSWER. | |
| T28 | Clock | Compare the big clock with a Swedish clock; if possible also on a PC set to another time zone | Same hours and minutes as Swedish time (24-hour), with the day and date; it turns over on the minute. "Since" and Recent calls times use the same clock. The screen reader reads the clock only when the agent goes to it. | |
| T29 | Layout at the agent's screen | On the pilot PC, at the agent's usual zoom and text size: look at each panel when idle, while a call rings and while connected | Status and the current call on the left; Change status with Recent calls under it; My team to the right (or under them on a narrower screen). ANSWER and END CALL visible without scrolling, or note how far down they are. | |

If T1 fails with "STATUS NOT VERIFIED" after ~6 s, check that the layout binds
`$STORE.agent.channelsStatesMap` (desktop-layout/README.md) and that the tenant uses
granular state.
