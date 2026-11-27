# Desktop Layout integration

`example-layout.json` is a **fragment**, not a complete layout. Do not import it
on its own and do not replace your production layout with it. Merge the single
navigation entry into a copy of the layout your agents already use.

Schema reference: Cisco "Create custom desktop layout"
(https://help.webex.com/en-us/article/ng08gqeb) and "Widget Data and Desktop Layout"
(https://developer.webex.com/webex-contact-center/docs/desktop-widget-data-layout).

## Steps (Control Hub)

1. Control Hub → Contact Center → Desktop Layouts → open the layout assigned to
   the pilot team → **download** the current JSON. Keep this file as your rollback copy.
2. Make a copy, and in the copy's agent section add the navigation entry from
   `example-layout.json` to the existing `"navigation": [ ... ]` array of the
   `area` object. Leave everything else unchanged.
   Optional: also add the `headless` block (see "Recent calls" below). If the
   layout already has a `headless` area, add only the `accessible-recorder`
   widget to its `widgets` and to its `layout.areas`.
3. The `script` URL already points to the GitHub Pages build. If you host the bundle
   elsewhere, change it to that URL (see DEPLOYMENT.md).
4. If another page is already `"isDefaultLandingPage": true`, decide which one
   should open first. For the visually impaired agent, making this page the
   landing page is recommended.
5. Validate the JSON (Control Hub validates on upload), upload it as a **new**
   layout, e.g. "Accessible pilot", and assign it **only to the pilot team**.
6. The agent signs out of Desktop and back in (layouts load at sign-in).

Rollback: assign the team back to the original layout.

## What each binding does

| Property | STORE path | Used for |
|---|---|---|
| `agentId` | `$STORE.agent.agentId` | Required by `stateChangeV2`. Without it the status buttons are disabled. |
| `teamId` | `$STORE.agent.teamId` | Filters the team list to the agent's own team (live list and buddy-list fallback). |
| `channelsStatesMap` | `$STORE.agent.channelsStatesMap` | Current status (granular state model). Required for the status display. |
| `taskMap` | `$STORE.agentContact.taskMap` | Restores the call panel if the page opens during a call. |
| `isOutboundEnabledForAgent` | `$STORE.agent.isOutboundEnabledForAgent` | "Call" is hidden when outdial is off for the agent. |
| `isOutboundEnabledForTenant` | `$STORE.agent.isOutboundEnabledForTenant` | Same, for the tenant. |
| `outDialEp` | `$STORE.agent.outDialEp` | Outdial entry point used by "Call" in Recent calls. |
| `transferQueues` | (not a STORE path: a list you write) | Quick transfer buttons, see [Quick transfer](#quick-transfer). |

The three outdial bindings are optional. Without them the widget reads the same
values from Desktop's own agent profile (read-only). If no entry point is found,
the panel says so and `await accessibleWxccProbe()` shows where it looked
(`outdial` in the report).

| Attribute | Values | Default |
|---|---|---|
| `team-dashboard` | `"true"` / `"false"` | `"true"` |
| `team-refresh-seconds` | number ≥ 15, only for the buddy-list fallback (the live list needs no polling) | `30` |
| `call-history` | `"true"` / `"false"` | `"true"` |
| `mode` | `"recorder"` (headless area only) | — |
| `theme` | `"dark"` / `"light"` | `"dark"` (agent can change in the widget) |
| `text-size` | `"100"` / `"125"` / `"150"` | `"100"` (agent can change in the widget) |

## Recent calls

The "Recent calls" panel lists the agent's calls in this Desktop session (up to
25, newest first): a large number, IN (teal) / OUT (purple) / MISSED (red) /
NOW (green), time and talk time. Queue and entry point names are not shown.

"Call" is an ordinary outdial from the agent to that number (not a queued
Webex Callback). It is
kept in memory only. It is not saved in the browser and is gone when Desktop is
reloaded or the agent signs out.

"Call" starts a normal Desktop outdial (`Desktop.dialer.startOutdial`) with
the agent's own outdial entry point, after a second "Call now" press. It is
disabled during a call and hidden when outdial is not enabled for the agent.
Desktop applies the same rules as its own dial pad.

The visible widget only sees calls while its page is open. The optional
`headless` block runs a hidden copy (`mode="recorder"`) that records calls while
the agent is on other Desktop pages. It shows nothing and changes nothing.

## Quick transfer

Big buttons in "My current call", for example Windows, Linux and MAC. One
press makes a blind transfer of the current call straight into a queue. There
is no second question.

It works the way the team's quick-transfer widget (dynamic v12) does it:

1. The widget asks Webex which queues this agent may transfer to
   (`Desktop.agentContact.vteamList`).
2. It finds the button's queue in that list: by `queueId`, otherwise by name
   (`queueName`, or else the button's `label`), ignoring upper and lower case.
3. It transfers the call to that queue with the ID Webex gave in the list
   (`Desktop.agentContact.vteamTransferV2` with `destinationType: "queue"`).

The agent hears "Transferring the call to Linux…" and then "Call transferred
to Linux.", and Desktop moves the agent to wrap-up. If Webex refuses, the
reason is read out at once and the call stays with the agent.

The buttons show only while a phone call is connected (not while ringing, on
hold or in wrap-up). END CALL stays below them.

**Where to set the buttons:** in the Desktop layout, in the visible widget's
`properties` (the `accessible-widget` block in
[example-layout.json](example-layout.json), which has queue ID
placeholders). Give each button a `label` and a `queueId`, for example:

```json
"transferQueues": [
  { "label": "Windows", "queueId": "PASTE THE WINDOWS QUEUE ID HERE" },
  { "label": "Linux", "queueId": "PASTE THE LINUX QUEUE ID HERE" },
  { "label": "MAC", "queueId": "PASTE THE MAC QUEUE ID HERE", "queueName": "MAC" }
]
```

- `label` is the text on the button (and what the agent hears: "Transfer to
  Windows").
- `queueId` is the queue's own ID in Control Hub (Contact Center > Queues),
  not the ID of an entry point or channel with the same name.
- `queueName` (optional) is the queue's name as Webex shows it (upper and
  lower case do not matter). It is used when the `queueId` is not in Webex's
  list, or instead of a `queueId`. Without it, the `label` is tried as the
  name.
- Each button needs a `queueId` or a `queueName`. Order in the list = order
  on screen. Up to 6 buttons.
- A button appears only when it is filled in: the placeholder text gives no
  button, so a half-finished setup shows nothing broken. The browser console
  says which entry is incomplete (by its label).
- If Control Hub refuses a list in `properties`, give the same list as text:
  `"transferQueues": "[{\"label\":\"Windows\",\"queueId\":\"...\"}]"`.
- Queue IDs live only in your layout, never in the published widget code.
  Changing them needs no new widget version: save the layout, and agents get
  the new buttons after reloading Desktop.
- Put `transferQueues` only on the visible widget. The headless recorder does
  not need it.

**The agent's session:** Webex needs the agent's Desktop session ID for the
list of transfer queues. Desktop tells the widget when the agent signs in,
changes status or Desktop reconnects. The widget keeps it in memory only and
never stores, logs or shows it. If the widget was opened after that and the
status has not changed since, the agent hears "The widget does not know your
Webex session yet. Change your status once, then try again."

**If a transfer fails:** the agent hears the reason: "The call could not be
transferred to MAC. *reason*. The call is still with you." The browser
console has the line "Transfer to queue failed" with the same reason and
Webex's `trackingId`, which Cisco support can look up. Check, in this order:

1. Can the agent transfer a call to that queue with Desktop's own Transfer
   button? If Desktop refuses too, fix that first in Control Hub (the agent's
   desktop profile or the queue's settings). The widget cannot do more than
   Desktop allows.
2. "This queue is not on your transfer list in Webex": the console line
   `Quick transfer "MAC": the queue is not among the queues Webex lets this
   agent transfer to: …` lists the queues Webex offered, with their names and
   IDs. Copy that queue's `id` into the button's `queueId`, or its name into
   `queueName`. Which queues an agent may transfer to is set in the agent's
   desktop profile in Control Hub.
3. Each transfer also logs `Quick transfer "MAC": queue "…" found by id;
   sending its analyzerId` (or `id`). If Webex still refuses that queue, give
   Cisco support the `trackingId` from the failure line.

## Answer

While a call rings for the agent, "My current call" shows one big ANSWER button,
where the transfer buttons and END CALL appear once the call is connected. It
does what Desktop's own Answer button does for a call that rings in the browser
(`Desktop.actions.acceptWebRtcCall()`); there is nothing to set in the layout.
Desktop sends no reply, so the widget watches the call connect. For an agent who
takes calls on a desk or mobile phone, ANSWER cannot pick up the phone: after
about 6 seconds the widget says "The call is still ringing. If you take calls on
a phone, answer it there."

## End call

"END CALL" appears in "My current call" while a call is connected. It needs a
second "Yes, end call" press (Escape or Cancel backs out) and then ends the call
with `Desktop.agentContact.end`, the same as Desktop's own End button. It is
hidden when the desktop profile does not allow agents to end calls
(`isEndCallEnabled` false), while ringing, on hold and in wrap-up.

## Placement notes

- Size: the panels come in three groups: what is happening now (My status, My
  current call), what to do between calls (Change status, with Recent calls under
  it) and My team. On a full Desktop page (from about 1150 px wide at normal text
  size) each group is a column; from about 760 px there are two columns (status and
  call on the left, the rest on the right); narrower, one column. The widths grow
  with the widget's own text size (Large, Extra large), so bigger text gets fewer,
  wider columns. Give the page as much height as possible: each column scrolls on
  its own when it does not fit, and the top bar shows the clock (Swedish time) and
  the display settings.
- Cisco: widgets receive events only while mounted. A navigation page unmounts
  when the agent switches page. When the agent returns, the widget re-reads the
  status from `channelsStatesMap` and the active call from `taskMap`/`getTaskMap()`,
  so the display is correct again within a second.
- Keep the script URL stable. Cisco advises not to change a component's script
  URL; publish new versions to the same URL (see DEPLOYMENT.md).
- Navigation icon: see below.

## Navigation icon

The page's icon in Desktop's left menu is our own image, published with the
widget on GitHub Pages:

```json
"icon": "https://slurpas.github.io/accessible-wxcc-widget/accessible-wxcc-widget/nav-icon.png",
"iconType": "other"
```

`"iconType": "other"` tells Desktop that `icon` is an image URL. Desktop draws
custom images as they are (it does not recolour them for the light or dark
theme), so the icon has a thin white outline: visible on the dark menu bar,
invisible on the light one.

To change it: replace the artwork, run `python scripts/make-nav-icon.py
path/to/new.png` (needs Pillow), commit `public/nav-icon.png` and deploy. Keep
the file name: the URL in the layout stays the same, and agents see the new
icon after reloading Desktop. The build refuses icons over 50 KB.

Alternative without an image: one of Cisco's own icons, which follow Desktop's
theme, e.g. `"icon": "headset", "iconType": "momentumDesign"` (names:
https://momentum-design.github.io/momentum-design/en/tokens/icons/). Not tested
in our tenant: the earlier `stored-info` showed no icon there.
