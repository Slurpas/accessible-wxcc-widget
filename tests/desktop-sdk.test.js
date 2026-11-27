/**
 * Real adapter with a fake SDK module that reproduces SDK 3.0.1 behaviour:
 * config.cleanup() drops the AGENTX_SERVICE reference for good, after which
 * init() no longer hands the service to the other modules and calls such as
 * stateChangeV2 resolve to undefined ("SERVICE is not defined...").
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { STRINGS } from '../src/i18n/strings.js';
import { errorReason } from '../src/utils/logger.js';

const sdk = vi.hoisted(() => {
  const state = { service: null, initCalls: 0, cleanupCalls: 0 };
  const agentStateInfo = {
    latestData: {},
    stateChangeV2: vi.fn(async (payload) => (state.service ? { data: { ...payload } } : undefined)),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const Desktop = {
    config: {
      agentxSERVICE: undefined,
      init: vi.fn(async () => {
        state.initCalls += 1;
        state.service = Desktop.config.agentxSERVICE || null;
      }),
      cleanup: vi.fn(() => {
        state.cleanupCalls += 1;
        Desktop.config.agentxSERVICE = undefined;
        state.service = null;
      }),
    },
    agentStateInfo,
    agentContact: {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      vteamList: vi.fn(async () => undefined),
      vteamTransferV2: vi.fn(async () => ({ data: {} })),
    },
    dialer: { startOutdial: vi.fn(async () => ({ data: {} })), addEventListener: vi.fn(), removeEventListener: vi.fn() },
    actions: { acceptWebRtcCall: vi.fn() },
    logger: { createLogger: () => null },
  };
  return { Desktop, state };
});

vi.mock('@wxcc-desktop/sdk', () => ({ Desktop: sdk.Desktop }));

const { connectDesktop } = await import('../src/services/desktop-sdk.js');

describe('connectDesktop inside Desktop', () => {
  beforeAll(() => {
    globalThis.AGENTX_SERVICE = { isInited: true };
    sdk.Desktop.config.agentxSERVICE = globalThis.AGENTX_SERVICE;
  });

  it('keeps the SDK working after the widget unmounts and mounts again', async () => {
    const first = await connectDesktop();
    expect(await first.stateChangeV2({ state: 'Available' })).toBeTruthy();
    first.cleanup(); // agent switches to another page

    const second = await connectDesktop(); // agent comes back
    expect(await second.stateChangeV2({ state: 'Available' })).toMatchObject({ data: { state: 'Available' } });

    expect(sdk.state.cleanupCalls).toBe(0);
    expect(sdk.state.initCalls).toBe(1);
  });

  it('removes only its own listeners on cleanup', async () => {
    const adapter = await connectDesktop();
    const handler = () => {};
    adapter.onAgentStateEvent('eAgentChannelStateChanged', handler);
    adapter.cleanup();
    expect(sdk.Desktop.agentStateInfo.removeEventListener).toHaveBeenCalledWith('eAgentChannelStateChanged', handler);
    expect(sdk.Desktop.config.cleanup).not.toHaveBeenCalled();
  });

  it('passes outdial requests to Desktop.dialer.startOutdial in the documented shape', async () => {
    const adapter = await connectDesktop();
    const data = { entryPointId: 'ep', destination: '+4646123456', direction: 'OUTBOUND', attributes: {}, mediaType: 'telephony', outboundType: 'OUTDIAL' };
    await adapter.startOutdial(data);
    expect(sdk.Desktop.dialer.startOutdial).toHaveBeenCalledWith({ data });
    const onFail = () => {};
    adapter.onDialerEvent('eOutdialFailed', onFail);
    adapter.cleanup();
    expect(sdk.Desktop.dialer.removeEventListener).toHaveBeenCalledWith('eOutdialFailed', onFail);
  });

  it("ANSWER does what Desktop's own Answer button does for a browser call, and says so when Desktop cannot", async () => {
    const adapter = await connectDesktop();
    await adapter.answerCall('call-1');
    expect(sdk.Desktop.actions.acceptWebRtcCall).toHaveBeenCalledTimes(1);
    const saved = sdk.Desktop.actions;
    sdk.Desktop.actions = {};
    try {
      await expect(adapter.answerCall('call-1')).rejects.toThrow(STRINGS.answerUnavailable);
    } finally {
      sdk.Desktop.actions = saved;
      adapter.cleanup();
    }
  });

  describe('quick transfer to a queue, the way the team\'s v12 widget does it', () => {
    // All IDs here are made up.
    const PROFILE = 'aaaabbbb-cccc-4ddd-8eee-ffff000000a1';
    const SESSION = 'aaaabbbb-cccc-4ddd-8eee-ffff000000b1';
    const EVENT_SESSION = 'aaaabbbb-cccc-4ddd-8eee-ffff000000b2';
    const Q_WIN = 'aaaabbbb-cccc-4ddd-8eee-ffff00000001';
    const Q_LINUX = 'aaaabbbb-cccc-4ddd-8eee-ffff00000002';
    const WINDOWS = { label: 'Windows', queueId: Q_WIN };
    const LINUX = { label: 'Linux', queueId: Q_LINUX };
    const list = (...queues) => ({ data: { data: { vteamList: queues } } });
    const { vteamList, vteamTransferV2 } = sdk.Desktop.agentContact;
    let warn;
    let info;

    beforeEach(() => {
      vteamList.mockReset();
      vteamTransferV2.mockReset();
      vteamTransferV2.mockResolvedValue({ data: {} });
      sdk.Desktop.agentStateInfo.latestData = { agentProfileID: PROFILE, agentSessionId: SESSION };
      warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      info = vi.spyOn(console, 'info').mockImplementation(() => {});
    });

    afterEach(() => {
      sdk.Desktop.agentStateInfo.latestData = {};
      warn.mockRestore();
      info.mockRestore();
    });

    const logged = () => [...warn.mock.calls, ...info.mock.calls].flat().join('\n');

    it('looks the queue up with vteamList, then transfers to the ID Webex gave', async () => {
      vteamList.mockResolvedValue(list({ name: 'Windows', id: Q_WIN, dbId: 'db-1' }, { name: 'Linux', analyzerId: 'AXlinuxVTeam01', id: Q_LINUX }));
      const adapter = await connectDesktop();
      await adapter.transferToQueue('int-1', WINDOWS);
      expect(vteamList).toHaveBeenCalledWith({
        data: { agentProfileId: PROFILE, agentSessionId: SESSION, channelType: 'telephony', type: 'inboundqueue', trackingId: expect.any(String) },
      });
      expect(vteamTransferV2).toHaveBeenLastCalledWith({ interactionId: 'int-1', data: { to: Q_WIN, destinationType: 'queue' } });

      // Webex's vTeam ID (analyzerId) wins when the queue has one; the list is reused.
      await adapter.transferToQueue('int-2', LINUX);
      expect(vteamTransferV2).toHaveBeenLastCalledWith({ interactionId: 'int-2', data: { to: 'AXlinuxVTeam01', destinationType: 'queue' } });
      expect(vteamList).toHaveBeenCalledTimes(1);
      expect(logged()).not.toContain(SESSION);
    });

    it('finds the queue by name when its queueId is not in the list, and says so in the log', async () => {
      vteamList.mockResolvedValue(list({ name: 'WINDOWS', id: 'webex-own-id' }));
      const adapter = await connectDesktop();
      await adapter.transferToQueue('int-1', WINDOWS);
      expect(vteamTransferV2).toHaveBeenCalledWith({ interactionId: 'int-1', data: { to: 'webex-own-id', destinationType: 'queue' } });
      expect(logged()).toMatch(/Quick transfer "Windows": queueId is not in Webex's list; using the queue named "WINDOWS"/);
    });

    it('loads the list again once for a queue it does not have, then tells the agent and lists the queues for the admin', async () => {
      vteamList.mockResolvedValueOnce(list({ name: 'Windows', id: Q_WIN })).mockResolvedValueOnce(list({ name: 'Windows', id: Q_WIN }, { name: 'Linux', id: Q_LINUX }));
      const adapter = await connectDesktop();
      await adapter.transferToQueue('int-1', WINDOWS);
      await adapter.transferToQueue('int-2', LINUX); // added in Webex since the list was loaded
      expect(vteamList).toHaveBeenCalledTimes(2);
      expect(vteamTransferV2).toHaveBeenLastCalledWith({ interactionId: 'int-2', data: { to: Q_LINUX, destinationType: 'queue' } });

      vteamList.mockResolvedValue(list({ name: 'Windows', id: Q_WIN }));
      await expect(adapter.transferToQueue('int-3', { label: 'MAC', queueId: 'q-not-listed' })).rejects.toMatchObject({
        message: STRINGS.transferQueueNotListed,
        code: 'QUEUE_NOT_LISTED',
      });
      expect(vteamTransferV2).toHaveBeenCalledTimes(2); // nothing sent for MAC
      expect(logged()).toContain(`Quick transfer "MAC": the queue is not among the queues Webex lets this agent transfer to: "Windows" (id=${Q_WIN})`);
      expect(logged()).not.toContain(SESSION);
    });

    it('uses the session ID from a Desktop channel event when latestData has none, and keeps it in memory only', async () => {
      sdk.Desktop.agentStateInfo.latestData = { agentProfileID: PROFILE };
      vteamList.mockResolvedValue(list({ name: 'Windows', id: Q_WIN }));
      const adapter = await connectDesktop();
      await expect(adapter.transferToQueue('int-1', WINDOWS)).rejects.toMatchObject({ message: STRINGS.transferNoSession, code: 'NO_AGENT_SESSION' });
      expect(vteamList).not.toHaveBeenCalled();
      expect(vteamTransferV2).not.toHaveBeenCalled();

      // Desktop reports a channel state change; the event carries the session ID.
      const calls = sdk.Desktop.agentStateInfo.addEventListener.mock.calls.filter(([name]) => name === 'eAgentChannelStateChanged');
      const [, onChannelEvent] = calls[calls.length - 1];
      onChannelEvent({ data: { agentId: 'a-1', agentSessionId: EVENT_SESSION, channelType: 'telephony', type: 'AgentChannelStateChanged' } });

      await adapter.transferToQueue('int-1', WINDOWS);
      expect(vteamList).toHaveBeenCalledWith({ data: expect.objectContaining({ agentProfileId: PROFILE, agentSessionId: EVENT_SESSION }) });
      expect(vteamTransferV2).toHaveBeenCalledWith({ interactionId: 'int-1', data: { to: Q_WIN, destinationType: 'queue' } });

      // Still known after the widget is unmounted and mounted again (agent switched page).
      adapter.cleanup();
      const again = await connectDesktop();
      await again.transferToQueue('int-2', WINDOWS);
      expect(vteamList).toHaveBeenLastCalledWith({ data: expect.objectContaining({ agentSessionId: EVENT_SESSION }) });

      expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(EVENT_SESSION);
      expect(logged()).not.toContain(EVENT_SESSION);
    });

    it("reports Webex's reason when the queue list cannot be loaded, or comes back empty-handed", async () => {
      const refused = Object.assign(new Error(), { id: 'Service.reqs.generic.failure', details: { trackingId: 't-1', msg: { errorMessage: 'Session is not valid' } } });
      vteamList.mockRejectedValueOnce(refused).mockResolvedValueOnce(undefined);
      const adapter = await connectDesktop();
      const err = await adapter.transferToQueue('int-1', WINDOWS).catch((e) => e);
      expect(err).toBe(refused);
      expect(errorReason(err)).toBe('Session is not valid');
      expect(logged()).toMatch(/Loading the transfer queues \(vteamList\) failed\s+Error: Session is not valid/);
      await expect(adapter.transferToQueue('int-1', WINDOWS)).rejects.toThrow(STRINGS.transferNoQueueList);
      expect(vteamTransferV2).not.toHaveBeenCalled();
    });

    it('treats a "...Failed" answer or a rejected transfer as a failure', async () => {
      vteamList.mockResolvedValue(list({ name: 'Windows', id: Q_WIN }));
      const adapter = await connectDesktop();
      vteamTransferV2.mockResolvedValueOnce({ type: 'AgentVteamTransferFailed', reason: 'Queue not found' });
      await expect(adapter.transferToQueue('int-1', WINDOWS)).rejects.toThrow('Queue not found');
      vteamTransferV2.mockResolvedValueOnce({ data: { eventType: 'AgentVteamTransferFailedEvent' } });
      await expect(adapter.transferToQueue('int-1', WINDOWS)).rejects.toThrow(STRINGS.transferRefused);
      vteamTransferV2.mockRejectedValueOnce(new Error('network'));
      await expect(adapter.transferToQueue('int-1', WINDOWS)).rejects.toThrow('network');
    });

    it('has no phone-number transfer any more', async () => {
      const adapter = await connectDesktop();
      expect(adapter.transferToNumber).toBeUndefined();
    });
  });

  it("reads only the outdial fields from Desktop's agent profile", async () => {
    const adapter = await connectDesktop();
    globalThis.AGENTX_SERVICE.conf = { profile: { outDialEp: 'ep-1', isOutboundEnabledForAgent: true, isOutboundEnabledForTenant: true, agentName: 'Anna' } };
    expect(adapter.getOutdialSettings()).toEqual({ outDialEp: 'ep-1', isOutboundEnabledForAgent: true, isOutboundEnabledForTenant: true });
    delete globalThis.AGENTX_SERVICE.conf;
    expect(adapter.getOutdialSettings()).toEqual({});
  });

  it('reports a missing post-interaction API instead of crashing', async () => {
    const adapter = await connectDesktop();
    expect(() => adapter.fetchPostInteractionTasks({})).toThrow('not available');
  });
});
