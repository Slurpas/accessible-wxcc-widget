/**
 * Thin adapter around the official Cisco Webex Contact Center Desktop SDK
 * (@wxcc-desktop/sdk). Every Cisco call the widget makes goes through this
 * file, so the rest of the code never touches the SDK directly and can be
 * tested with a fake adapter.
 *
 * Why the SDK is loaded lazily:
 * the SDK reads the global AGENTX_SERVICE object (provided by Desktop) as
 * soon as it is evaluated. Outside Desktop that global does not exist and
 * importing the SDK throws a ReferenceError. We therefore check for the
 * global first and only then import the SDK, so the widget can show a clear
 * diagnostic message instead of crashing.
 */
import { log, setLogSink } from '../utils/logger.js';
import { STRINGS } from '../i18n/strings.js';
import { resolveQueue, vteamListFrom } from './transfer-queues.js';

const WIDGET_NAME = 'accessible-wxcc-widget';
const WIDGET_PROVIDER = 'accessible-wxcc-widget';
const OUTDIAL_EP_FIELDS = ['outDialEp', 'outdialEp', 'outDialEntryPointId', 'outdialEntryPointId'];
// Desktop events (Desktop.agentStateInfo) that can carry the agent's session ID.
const SESSION_EVENTS = ['eAgentChannelStateChanged', 'eAgentReloginSuccess', 'eAgentChannelReloginSuccess'];
const MAX_QUEUES_LOGGED = 25;

/**
 * The agent's Desktop session ID, which the list of transfer queues
 * (vteamList) needs. The SDK only learns it from sign-in and status events
 * (latestData.agentSessionId), so, like the team's quick-transfer widget (v12),
 * the adapter also remembers the last one Desktop's channel events carried.
 * It is kept per SDK instance for as long as the Desktop page is open, so it
 * survives the widget being unmounted and mounted again. Memory only: never
 * stored, logged or shown (v12 also keeps a copy in browser storage; this
 * widget deliberately does not).
 */
const sessionIds = new WeakMap();

function sessionIdIn(msg) {
  const m = msg && typeof msg === 'object' ? msg : {};
  const d = m.data && typeof m.data === 'object' ? m.data : {};
  const dd = d.data && typeof d.data === 'object' ? d.data : {};
  const id = [dd.agentSessionId, d.agentSessionId, m.agentSessionId].find((v) => typeof v === 'string' && v.trim());
  return id ? id.trim() : '';
}

const codedError = (message, code) => Object.assign(new Error(message), { code });

function newTrackingId() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  } catch {
    /* fall back below */
  }
  return String(Date.now());
}

/** The queues Webex offered, for the admin when a button's queue is not among them. Names and queue IDs only. */
function queuesForLog(list) {
  const shown = list.slice(0, MAX_QUEUES_LOGGED).map((q) => {
    const ids = ['analyzerId', 'id']
      .filter((f) => q && q[f] !== undefined && q[f] !== null && q[f] !== '')
      .map((f) => `${f}=${String(q[f]).slice(0, 64)}`);
    return `"${String((q && q.name) || '?').slice(0, 60)}"${ids.length ? ` (${ids.join(', ')})` : ''}`;
  });
  const more = list.length > MAX_QUEUES_LOGGED ? `; and ${list.length - MAX_QUEUES_LOGGED} more` : '';
  return shown.length ? `${shown.join('; ')}${more}` : 'none';
}

/** True when the page is Webex Contact Center Desktop (or a Desktop-hosted frame). */
export function isInsideDesktop(win = globalThis) {
  try {
    return typeof win.AGENTX_SERVICE === 'object' && win.AGENTX_SERVICE !== null;
  } catch {
    return false;
  }
}

// The SDK module is a singleton inside this bundle and is initialised once
// for the lifetime of the Desktop page. All widget instances (and remounts
// after the agent switches page) share it.
//
// Desktop.config.cleanup() is deliberately never called: in SDK 3.0.1 it
// clears the config module's reference to AGENTX_SERVICE for good, so any
// later init() only logs "SERVICE is not defined..." and every call (e.g.
// stateChangeV2) silently does nothing. Unmounting therefore removes only
// this widget's own listeners.
let sdkPromise = null;

async function loadAndInitSdk() {
  let Desktop;
  try {
    ({ Desktop } = await import('@wxcc-desktop/sdk'));
    await Desktop.config.init({ widgetName: WIDGET_NAME, widgetProvider: WIDGET_PROVIDER });
  } catch (err) {
    const e = new Error(`Desktop SDK could not start: ${err && err.message ? err.message : err}`);
    e.code = 'SDK_INIT_FAILED';
    throw e;
  }
  try {
    const sdkLogger = Desktop.logger.createLogger(WIDGET_NAME);
    if (sdkLogger) setLogSink(sdkLogger);
  } catch {
    /* fall back to console logging */
  }
  return Desktop;
}

/**
 * Load and initialise the SDK. Resolves to an adapter object; rejects with
 * an Error whose `code` is NOT_IN_DESKTOP or SDK_INIT_FAILED.
 */
export async function connectDesktop(win = globalThis) {
  if (!isInsideDesktop(win)) {
    const e = new Error('Webex Contact Center Desktop was not detected');
    e.code = 'NOT_IN_DESKTOP';
    throw e;
  }
  if (!sdkPromise) {
    sdkPromise = loadAndInitSdk();
    sdkPromise.catch(() => {
      sdkPromise = null;
    });
  }
  const Desktop = await sdkPromise;
  return createDesktopAdapter(Desktop);
}

/**
 * Webex may answer a refused transfer with a "...Failed" event instead of an
 * error, so that counts as a failure too.
 */
function transferAnswer(res) {
  const d = (res && res.data) || {};
  const type = String((res && res.type) || d.type || d.eventType || '');
  if (/failed/i.test(type)) throw codedError((res && res.reason) || d.reason || STRINGS.transferRefused, type);
  return res;
}

/**
 * Wrap the Desktop SDK object in the adapter interface used by services.
 * Exported for tests; production code uses connectDesktop().
 */
export function createDesktopAdapter(Desktop) {
  const subscriptions = new Set();

  function subscribe(module, eventName, handler) {
    module.addEventListener(eventName, handler);
    const off = () => {
      try {
        module.removeEventListener(eventName, handler);
      } catch {
        /* SDK may already be cleaned up */
      }
      subscriptions.delete(off);
    };
    subscriptions.add(off);
    return off;
  }

  // Remember the session ID Desktop's events carry (see sessionIds).
  for (const name of SESSION_EVENTS) {
    try {
      subscribe(Desktop.agentStateInfo, name, (msg) => {
        const id = sessionIdIn(msg);
        if (id) sessionIds.set(Desktop, id);
      });
    } catch {
      /* no events: latestData is still used */
    }
  }

  let vteamCache = null; // {sessionId, list}: the queues this agent may transfer to

  function agentSession() {
    const latest = Desktop.agentStateInfo.latestData || {};
    const agentProfileId = String(latest.agentProfileID || latest.agentProfileId || '');
    const agentSessionId = String(latest.agentSessionId || sessionIds.get(Desktop) || '');
    if (!agentProfileId || !agentSessionId) throw codedError(STRINGS.transferNoSession, 'NO_AGENT_SESSION');
    return { agentProfileId, agentSessionId };
  }

  /** Documented: Desktop.agentContact.vteamList({data:{agentProfileId, agentSessionId, channelType, type, trackingId}}). */
  async function loadTransferQueues(session) {
    let res;
    try {
      res = await Desktop.agentContact.vteamList({
        data: { ...session, channelType: 'telephony', type: 'inboundqueue', trackingId: newTrackingId() },
      });
    } catch (err) {
      log.warn('Loading the transfer queues (vteamList) failed', err);
      throw err;
    }
    const list = vteamListFrom(res);
    if (!list) throw codedError(STRINGS.transferNoQueueList, 'NO_QUEUE_LIST');
    vteamCache = { sessionId: session.agentSessionId, list };
    return list;
  }

  /** A button's queue in Webex's list; the list is loaded again once if the queue is not in the copy at hand. */
  async function findQueue(entry) {
    const session = agentSession();
    if (vteamCache && vteamCache.sessionId === session.agentSessionId) {
      const queue = resolveQueue(vteamCache.list, entry);
      if (queue) return queue;
    }
    const list = await loadTransferQueues(session);
    const queue = resolveQueue(list, entry);
    if (queue) return queue;
    log.warn(`Quick transfer "${entry.label}": the queue is not among the queues Webex lets this agent transfer to: ${queuesForLog(list)}`);
    throw codedError(STRINGS.transferQueueNotListed, 'QUEUE_NOT_LISTED');
  }

  return {
    mode: 'desktop',

    /** Data the SDK fetched from the agent profile (agentProfileID, teamId, idleCodes, ...). */
    getLatestData() {
      return Desktop.agentStateInfo.latestData || {};
    },

    /** Documented: Desktop.agentStateInfo.stateChangeV2({channelType, state, auxCodeId, reason, agentId}). */
    stateChangeV2(payload) {
      return Desktop.agentStateInfo.stateChangeV2(payload);
    },

    /** Documented: Desktop.agentConfigJsApi.fetchPaginatedAuxCodes({workType, page, pageSize}). */
    fetchPaginatedAuxCodes(payload) {
      return Desktop.agentConfigJsApi.fetchPaginatedAuxCodes(payload);
    },

    /** Documented: Desktop.agentContact.buddyAgentsV2({data}). Uses the agent's own Desktop session. */
    buddyAgentsV2(data) {
      return Desktop.agentContact.buddyAgentsV2({ data });
    },

    /** Documented: Desktop.actions.getTaskMap(). Used to restore a call that was active before mount. */
    getTaskMap() {
      return Desktop.actions.getTaskMap();
    },

    /**
     * Outdial settings from Desktop's own agent profile (AGENTX_SERVICE.conf.profile,
     * the object the SDK builds latestData from). The SDK reads the profile but
     * leaves the outdial entry point out of latestData, so it is read here.
     * Read-only, and only these three fields are copied.
     */
    getOutdialSettings() {
      let profile = null;
      try {
        const svc = globalThis.AGENTX_SERVICE;
        profile = svc && svc.conf && svc.conf.profile;
      } catch {
        /* not available */
      }
      if (!profile || typeof profile !== 'object') return {};
      const ep = OUTDIAL_EP_FIELDS.map((f) => profile[f]).find((v) => v !== undefined && v !== null && v !== '');
      return {
        outDialEp: ep,
        isOutboundEnabledForAgent: profile.isOutboundEnabledForAgent,
        isOutboundEnabledForTenant: profile.isOutboundEnabledForTenant,
      };
    },

    /**
     * ANSWER for a call that rings in the browser: SDK 3.0.1
     * Desktop.actions.acceptWebRtcCall(), which does the same as Desktop's
     * own Answer button for a browser (WebRTC) call. Desktop sends no reply,
     * so the widget watches the call connect. A call to a desk or mobile
     * phone is answered on that phone; then nothing happens here.
     */
    async answerCall() {
      const actions = Desktop.actions;
      if (!actions || typeof actions.acceptWebRtcCall !== 'function') throw codedError(STRINGS.answerUnavailable, 'NO_ANSWER');
      actions.acceptWebRtcCall();
    },

    /** Documented: Desktop.agentContact.end({interactionId}). Same as Desktop's own End button. */
    endCall(interactionId) {
      return Desktop.agentContact.end({ interactionId });
    },

    /**
     * Blind transfer of a call to a queue, the way the team's quick-transfer
     * widget (dynamic v12) does it: find the button's queue (by queueId, else
     * by name) in the queues Webex lets this agent transfer to
     * (Desktop.agentContact.vteamList), then send Webex's own ID for that
     * queue with SDK 3.0.1
     * Desktop.agentContact.vteamTransferV2({interactionId, data:{to, destinationType:'queue'}}).
     *
     * @param {string} interactionId
     * @param {{label: string, queueId?: string, queueName?: string}} entry one button from transferQueues
     */
    async transferToQueue(interactionId, entry) {
      const queue = await findQueue(entry);
      if (queue.matchedBy === 'name' && entry.queueId) {
        log.warn(`Quick transfer "${entry.label}": queueId is not in Webex's list; using the queue named "${queue.name}". Check the layout.`);
      }
      log.info(`Quick transfer "${entry.label}": queue "${queue.name}" found by ${queue.matchedBy}; sending its ${queue.idField}.`);
      return transferAnswer(await Desktop.agentContact.vteamTransferV2({ interactionId, data: { to: queue.to, destinationType: 'queue' } }));
    },

    /**
     * Documented: Desktop.dialer.startOutdial({data:{entryPointId, destination,
     * direction, attributes, mediaType, outboundType}}). Desktop checks the
     * agent's own outdial permission; the widget never dials without a confirm.
     */
    startOutdial(data) {
      return Desktop.dialer.startOutdial({ data });
    },

    /** Dialer events, for example eOutdialFailed. */
    onDialerEvent(eventName, handler) {
      return subscribe(Desktop.dialer, eventName, handler);
    },

    /**
     * Not documented for widgets (used by Desktop's own post-interaction
     * views). Only the read-only probe calls it, to learn whether a history
     * can be loaded from Webex.
     */
    fetchPostInteractionTasks(payload) {
      const api = Desktop.postInteractions;
      if (!api || typeof api.fetchTasks !== 'function') throw new Error('postInteractions.fetchTasks not available');
      return api.fetchTasks(payload);
    },

    /**
     * Desktop's real-time data channel (Desktop.rtdwc, also window.wxcc.rtdwc).
     * In the official SDK but not documented for widgets; used for the live
     * team list, with buddyAgentsV2 as the fallback. Returns the subscription.
     */
    subscribeRealtime({ datasetName, update, error }) {
      const rt = Desktop.rtdwc || (globalThis.wxcc && globalThis.wxcc.rtdwc);
      if (!rt || typeof rt.subscribe !== 'function') throw new Error('Real-time data not available');
      return rt.subscribe({ datasetName, update, error });
    },

    onAgentStateEvent(eventName, handler) {
      return subscribe(Desktop.agentStateInfo, eventName, handler);
    },

    onContactEvent(eventName, handler) {
      return subscribe(Desktop.agentContact, eventName, handler);
    },

    /** Remove only our own listeners. The shared SDK stays initialised (see above). */
    cleanup() {
      for (const off of [...subscriptions]) off();
    },
  };
}
