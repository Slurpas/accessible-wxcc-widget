/**
 * All user-facing text in one place so it can be translated or reworded
 * without touching the logic. Keep wording short and plain.
 */

/** A reason from Webex as a sentence of its own, so the next sentence does not run into it. */
export function sentence(text) {
  const s = String(text || '').trim();
  return !s || /[.!?…]$/.test(s) ? s : `${s}.`;
}

const sentences = (...parts) => parts.filter(Boolean).join(' ');

export const STRINGS = {
  widgetTitle: 'Accessible agent panel',

  clockZone: 'Swedish time',

  myStatus: 'My status',
  changeStatus: 'Change status',
  myCall: 'My current call',
  myTeam: 'My team',
  settings: 'Display settings',

  // Status labels (shown very large)
  status: {
    READY: 'READY',
    NOT_READY: 'NOT READY',
    RINGING: 'RINGING',
    BUSY: 'BUSY',
    WRAP_UP: 'WRAP-UP',
    RONA: 'MISSED CALL',
    OFFLINE: 'OFFLINE',
    UNKNOWN: 'UNKNOWN',
    LOADING: 'CONNECTING…',
    ERROR: 'STATUS NOT VERIFIED',
  },

  // Plain-language explanations under the big status
  statusHelp: {
    READY: 'You can receive calls.',
    NOT_READY: 'You will not receive calls.',
    RINGING: 'A call is ringing for you. Answer it to take the call.',
    BUSY: 'You are handling a call.',
    WRAP_UP: 'Call finished. Complete wrap-up to continue.',
    RONA: 'A call was not answered in time. You will not receive calls until you choose READY.',
    OFFLINE: 'You are not logged in to the telephony channel.',
    UNKNOWN: 'Webex reported a status this panel does not recognise.',
    LOADING: 'Reading your status from Webex…',
    ERROR: 'Your status could not be read from Webex. Use the normal Webex status menu if needed.',
  },

  readyButton: 'READY',
  notReadyFallback: 'NOT READY',
  requesting: (label) => `Requesting ${label}…`,
  requestFailed: (label, reason) => sentences(`Could not change to ${label}.`, sentence(reason)),
  requestNotConfirmed: (label) =>
    `Webex has not confirmed ${label} yet. Check your status before taking calls.`,
  statusAnnounce: (label, reason) => (reason ? `Your status is now ${label}, ${reason}` : `Your status is now ${label}`),
  auxCodesUnavailable: 'Not Ready reasons could not be loaded. Only READY is available.',
  noAgentId: 'Agent identity not available from Webex. Status buttons are disabled.',
  since: (time) => `Since ${time}`,

  // Call panel
  noCall: 'No active call',
  customerNumber: 'Customer number',
  queue: 'Queue',
  callStatus: 'Status',
  direction: 'Direction',
  inbound: 'INBOUND',
  outbound: 'OUTBOUND',
  unknownNumber: 'Number withheld',
  unknownQueue: 'Not available',
  otherInteractions: (n) => (n === 1 ? '1 other interaction in progress' : `${n} other interactions in progress`),
  callState: {
    RINGING: 'RINGING',
    CONNECTED: 'CONNECTED',
    ON_HOLD: 'ON HOLD',
    CONSULTING: 'CONSULTING',
    CONFERENCE: 'CONFERENCE',
    WRAP_UP: 'WRAP-UP',
    ENDED: 'ENDED',
    UNKNOWN: 'IN PROGRESS',
  },
  callAnnounceNew: (number, queue) => `Incoming call from ${number}${queue ? `, queue ${queue}` : ''}`,
  callAnnounceOutbound: (number) => `Outgoing call to ${number}`,
  callAnnounceState: (state) => `Call status ${state}`,
  callAnnounceEnded: 'Call ended',
  callInfoUnavailable: 'Call information is not available right now.',
  answer: 'ANSWER',
  answerPending: 'Answering…',
  answering: 'Answering the call…',
  answerNotConfirmed: 'The call is still ringing. If you take calls on a phone, answer it there.',
  answerFailed: (reason) => sentences('The call could not be answered.', sentence(reason)),
  answerUnavailable: 'This Desktop cannot answer calls for the widget. Use Desktop’s own Answer button.',
  endCall: 'END CALL',
  endCallQuestion: 'End this call?',
  endCallYes: 'Yes, end call',
  endCallPending: 'Ending call…',
  endCallCancelled: 'Call not ended',
  endCallFailed: (reason) => sentences('The call could not be ended.', sentence(reason)),

  // Quick transfer to a queue (buttons set in the Desktop layout)
  transferTitle: 'Transfer to queue',
  transferTo: (label) => `Transfer to ${label}`,
  transferPending: 'Transferring…',
  transferring: (label) => `Transferring the call to ${label}…`,
  transferred: (label) => `Call transferred to ${label}.`,
  transferFailed: (label, reason) =>
    sentences(`The call could not be transferred to ${label}.`, sentence(reason), 'The call is still with you.'),
  transferNotConfirmed: (label) => `Webex has not confirmed the transfer to ${label}. Check the call in Desktop.`,
  // Reasons a transfer could not start (each is read out inside transferFailed)
  transferNoSession: 'The widget does not know your Webex session yet. Change your status once, then try again.',
  transferNoQueueList: 'Webex did not send the list of queues you can transfer to.',
  transferQueueNotListed: 'This queue is not on your transfer list in Webex. Ask your administrator.',
  transferRefused: 'Webex did not accept the transfer.',

  // Team panel
  teamDisabled: 'The team list is turned off in this layout.',
  teamUnavailable: 'The team list is not available.',
  teamLoading: 'Loading team…',
  teamEmpty: 'No colleagues to show right now.',
  teamCounts: (ready, shown) => `${ready} ready · ${shown} logged in and listed`,
  teamStale: (time) => `Information may be out of date. Last updated ${time}.`,
  teamError: (time) =>
    time ? `CONNECTION ERROR. Showing last known list from ${time}.` : 'CONNECTION ERROR. Team list could not be loaded.',
  teamCountsLive: (ready, shown) => `${ready} ready · ${shown} logged in`,
  teamUpdated: (time, seconds) => `Updates automatically every ${seconds} seconds. Last updated ${time}.`,
  refresh: 'Refresh now',

  // Recent calls panel
  recentCalls: 'Recent calls',
  historyEmpty: 'No calls yet in this session.',
  historyIn: 'IN',
  historyOut: 'OUT',
  historyMissed: 'MISSED',
  historyActive: 'NOW',
  historyDirection: { IN: 'Incoming call', OUT: 'Outgoing call', MISSED: 'Missed call', NOW: 'Call in progress' },
  historyRowLabel: (kind, spoken, time, duration) => `${kind}, ${spoken}, at ${time}${duration ? `, ${duration}` : ''}`,
  duration: (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(s / 60);
    return m ? `${m} min ${s % 60} s` : `${s} s`;
  },
  callBack: 'Call',
  callBackLabel: (spoken) => `Call ${spoken}`,
  confirmDial: (number) => `Call ${number} now?`,
  callNow: 'Call now',
  cancel: 'Cancel',
  dialBusy: 'You can call a number when you have no active call.',
  dialNoEntryPoint: 'Calling from this list is not available: Webex did not provide the outdial entry point.',
  dialAgentOff: 'Calling from this list is not available: outdial is not enabled for you in Webex.',
  dialPending: 'Calling…',
  dialing: (spoken) => `Calling ${spoken}`,
  dialFailed: (reason) => sentences('The call could not be started.', sentence(reason)),
  dialCancelled: 'Call cancelled',

  // Settings
  themeDark: 'Dark theme',
  themeLight: 'Light theme',
  textSize: 'Text size',
  textSizes: { 100: 'Normal', 125: 'Large', 150: 'Extra large' },
  soundOn: 'Sounds on',
  soundOff: 'Sounds off',

  // Connection
  conn: {
    loading: 'Connecting to Webex…',
    connected: 'Connected to Webex',
    disconnected: 'CONNECTION LOST. Information shown may be out of date.',
    error: 'Webex connection error',
    mock: 'DEMO MODE: mock data. Nothing is sent to Webex.',
    notInDesktop:
      'This panel only works inside Webex Contact Center Desktop. It could not find the Desktop connection, so nothing is shown.',
  },
};
