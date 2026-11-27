/**
 * UI tests in jsdom. The Desktop SDK adapter is replaced by the mock
 * adapter, so these tests never touch the Cisco SDK.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMockAdapter } from '../src/mock/mock-desktop.js';
import { sessionHistory } from '../src/services/call-history.js';

let currentAdapter;
vi.mock('../src/services/desktop-sdk.js', () => ({
  isInsideDesktop: () => true,
  connectDesktop: async () => currentAdapter,
}));

await import('../src/index.js');

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
let el;
const q = (s) => el.shadowRoot.querySelector(s);
const qa = (s) => [...el.shadowRoot.querySelectorAll(s)];

async function mount(attrs = {}, props = {}) {
  el = document.createElement('accessible-wxcc-widget');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  Object.assign(el, props);
  document.body.append(el);
  await wait(60);
  return el;
}

beforeEach(() => {
  localStorage.clear();
  sessionHistory.clear();
  currentAdapter = createMockAdapter({ latencyMs: 5 });
});

afterEach(() => {
  el && el.remove();
  document.body.innerHTML = '';
});

describe('<accessible-wxcc-widget>', () => {
  it('registers the custom element with an open shadow root', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    expect(customElements.get('accessible-wxcc-widget')).toBeTruthy();
    expect(el.shadowRoot).toBeTruthy();
  });

  it('renders status, tenant aux-code buttons and headings', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    expect(q('.status-label').textContent).toBe('NOT READY');
    const labels = qa('.state-btn .btn-label').map((b) => b.textContent);
    expect(labels).toEqual(['READY', 'NOT READY', 'LUNCH', 'BREAK', 'ADMIN']); // RONA (system) excluded
    // Reading order: status, call, buttons, team (call info is never pushed below a long button list).
    expect(qa('h2').map((h) => h.textContent)).toEqual(['My status', 'My current call', 'Change status', 'Recent calls', 'My team']);
    expect(q('.state-buttons').dataset.density).toBe('few');
    expect(q('.state-btn').classList.contains('state-btn-ready')).toBe(true);
  });

  it('switches to a dense button grid for tenants with many idle codes', async () => {
    currentAdapter = createMockAdapter({ latencyMs: 5, manyCodes: true });
    await mount({}, { agentId: currentAdapter.agentId });
    expect(qa('.state-btn').length).toBe(18); // READY + 17 non-system codes
    expect(q('.state-buttons').dataset.density).toBe('many');
    expect(qa('.state-btn .btn-label').map((b) => b.textContent)).toContain('SYSTEM DOWNTIME - WAITING FOR IT SUPPORT');
  });

  it("shows a colleague's Not Ready reason when Webex provides it", async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    const erik = qa('.team-row').find((r) => r.textContent.includes('Demo Erik'));
    expect(erik.querySelector('.team-reason').textContent).toBe('Lunch');
    const johan = qa('.team-row').find((r) => r.textContent.includes('Demo Johan'));
    expect(johan.querySelector('.team-reason')).toBeNull();
    expect(johan.querySelector('.team-state').textContent).toBe('NOT READY');
  });

  it('team list is live: exact status, reasons and log-outs appear without refreshing', async () => {
    await mount({}, { agentId: currentAdapter.agentId, teamId: currentAdapter.teamId });
    expect(q('.team-status').hidden).toBe(true); // live: no explanation needed
    expect(q('.team-refresh').hidden).toBe(true);
    expect(q('.panel-team').textContent).not.toMatch(/Webex lists|Team filter/);
    const row = (name) => qa('.team-row').find((r) => r.textContent.includes(name));
    currentAdapter.controls.setColleague('m-2', 'Idle', 'Meeting');
    await wait();
    expect(row('Demo Anna').querySelector('.team-state').textContent).toBe('NOT READYMeeting');
    currentAdapter.controls.colleagueCall('m-4');
    await wait();
    expect(row('Demo Maria').dataset.status).toBe('BUSY');
    currentAdapter.controls.colleagueCall('m-4', 'wrapup');
    await wait();
    expect(row('Demo Maria').dataset.status).toBe('WRAP_UP');
    currentAdapter.controls.setColleague('m-5', 'LoggedOut');
    await wait();
    expect(row('Demo Johan')).toBeUndefined();
    expect(q('.team-summary').textContent).toBe('0 ready · 3 logged in');
  });

  it('falls back to the buddy list (polled every 30 s) without real-time data', async () => {
    currentAdapter = createMockAdapter({ latencyMs: 5, realtime: false });
    await mount({}, { agentId: currentAdapter.agentId, teamId: currentAdapter.teamId });
    await wait(60);
    expect(q('.team-status').textContent).toMatch(/^Updates automatically every 30 seconds\. Last updated /);
    expect(q('.team-refresh').textContent).toBe('Refresh now');
    expect(q('.team-summary').textContent).toBe('2 ready · 4 logged in and listed');
  });

  it('marks the current state with aria-pressed and visible text', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    const current = qa('.state-btn').filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain('CURRENT');
  });

  it('shows pending, then the confirmed state, and announces it', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    q('[data-key="ready"]').click();
    await wait(1);
    expect(q('.status-label').textContent).toBe('NOT READY');
    expect(q('.status-request').textContent).toContain('Requesting READY');
    await wait(80);
    expect(q('.status-label').textContent).toBe('READY');
    expect(q('.status-request').hidden).toBe(true);
    expect(q('[role="status"]').textContent).toContain('Your status is now READY');
  });

  it('keeps focus on the clicked button (no focus stealing)', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    const btn = q('[data-key="ready"]');
    btn.focus();
    btn.click();
    await wait(80);
    expect(el.shadowRoot.activeElement).toBe(btn);
  });

  it('announces a failed change assertively and keeps the real state', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.failNextStateChange();
    q('[data-key="ready"]').click();
    await wait(80);
    expect(q('.status-label').textContent).toBe('NOT READY');
    expect(q('.status-request').dataset.kind).toBe('error');
    expect(q('[role="alert"]').textContent).toContain('Could not change to READY');
  });

  it('disables buttons (aria-disabled) and explains when no agent id is known', async () => {
    currentAdapter.agentId = '';
    await mount();
    expect(q('[data-key="ready"]').getAttribute('aria-disabled')).toBe('true');
    expect(q('.buttons-note').textContent).toContain('Agent identity');
  });

  it('follows external state changes', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.setExternalState('Idle', currentAdapter.controls.idleCodes[1].id);
    await wait();
    expect(q('.status-label').textContent).toBe('NOT READY');
    expect(q('.status-reason').textContent).toBe('Lunch');
  });

  it('shows and clears call information through the call lifecycle', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall({ ani: '+46 46 123 456', queue: 'Technical Support EMEA' });
    await wait();
    expect(q('.call-number').textContent).toBe('+46 46 123 456');
    expect(q('.call-number').getAttribute('aria-label')).toBe('plus 4 6, 4 6, 1 2 3, 4 5 6');
    expect(q('.call-queue').textContent).toBe('Technical Support EMEA');
    expect(q('.panel-call').textContent).not.toMatch(/Caller number|Dialled number/);
    expect(q('.badge-state').textContent).toBe('RINGING');
    currentAdapter.controls.answer();
    await wait();
    expect(q('.badge-state').textContent).toBe('CONNECTED');
    expect(q('.status-label').textContent).toBe('BUSY');
    currentAdapter.controls.endCall();
    await wait();
    expect(q('.badge-state').textContent).toBe('WRAP-UP');
    currentAdapter.controls.wrapUp();
    await wait();
    expect(q('.call-active').hidden).toBe(true);
    expect(q('.call-empty').hidden).toBe(false);
  });

  it('status shows RINGING while a call rings (Webex "Reserved"), and only the call is announced', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall({ ani: '+46 70 174 06 42', queue: 'Support' });
    await wait(80);
    expect(q('.status-card').dataset.status).toBe('RINGING');
    expect(q('.status-label').textContent).toBe('RINGING');
    expect(q('.status-icon').textContent).toBe('☏');
    expect(q('.status-help').textContent).toBe('A call is ringing for you. Answer it to take the call.');
    // The status change must not replace the caller's number in the announcement.
    expect(q('[role="status"]').textContent).toBe('Incoming call from +46 70 174 06 42, queue Support');
    currentAdapter.controls.answer();
    await wait(80);
    expect(q('.status-label').textContent).toBe('BUSY');
  });

  it('announces RINGING when Webex reserves the agent before the call is shown', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.setExternalState('Reserved');
    await wait(80);
    expect(q('.status-label').textContent).toBe('RINGING');
    expect(q('[role="status"]').textContent).toBe('Your status is now RINGING');
  });

  it('team list: filtered to own team, counts shown', async () => {
    await mount({}, { agentId: currentAdapter.agentId, teamId: currentAdapter.teamId });
    await wait(80);
    const names = qa('.team-name').map((n) => n.textContent);
    expect(names).not.toContain('Other Team Agent (mock)');
    expect(names[0]).toMatch(/Anna|Maria/);
    expect(q('.team-summary').textContent).toBe('2 ready · 4 logged in');
  });

  it('team list can be turned off by attribute', async () => {
    await mount({ 'team-dashboard': 'false' }, { agentId: currentAdapter.agentId });
    expect(q('.panel-team').hidden).toBe(true);
    expect(currentAdapter.controls).toBeTruthy();
  });

  it('team failure does not affect status buttons', async () => {
    currentAdapter = createMockAdapter({ latencyMs: 5, realtime: false });
    currentAdapter.buddyAgentsV2 = async () => {
      throw new Error('denied');
    };
    await mount({}, { agentId: currentAdapter.agentId });
    await wait(50);
    expect(q('.team-status').textContent).toContain('CONNECTION ERROR');
    q('[data-key="ready"]').click();
    await wait(80);
    expect(q('.status-label').textContent).toBe('READY');
  });

  it('marks status as not verified while the browser is offline', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    window.dispatchEvent(new Event('offline'));
    await wait();
    expect(q('.status-label').textContent).toBe('STATUS NOT VERIFIED');
    expect(q('.status-reason').textContent).toBe('Last known: NOT READY');
    expect(q('.conn-banner').textContent).toContain('CONNECTION LOST');
    window.dispatchEvent(new Event('online'));
    await wait();
    expect(q('.status-label').textContent).toBe('NOT READY');
  });

  it('switches theme and text size and stores only those preferences', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    expect(el.getAttribute('theme')).toBe('dark');
    const [themeBtn, sizeBtn] = qa('.awx-settings .small-btn');
    themeBtn.click();
    sizeBtn.click();
    expect(el.getAttribute('theme')).toBe('light');
    expect(el.getAttribute('text-size')).toBe('125');
    expect(Object.keys(localStorage)).toEqual(['accessible-wxcc-widget.prefs']);
    expect(JSON.parse(localStorage.getItem('accessible-wxcc-widget.prefs'))).toEqual({ theme: 'light', textSize: '125' });
  });

  it('cleans up all SDK listeners on unmount and can remount', async () => {
    const cleanup = vi.spyOn(currentAdapter, 'cleanup');
    await mount({}, { agentId: currentAdapter.agentId });
    el.remove();
    expect(cleanup).toHaveBeenCalledTimes(1);
    currentAdapter = createMockAdapter({ latencyMs: 5 });
    document.body.append(el);
    await wait(60);
    expect(q('.status-label').textContent).toBe('NOT READY');
  });

  it('lists finished calls under Recent calls, newest first', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    expect(q('.history-empty').textContent).toContain('No calls yet');
    expect(q('.panel-history').textContent).not.toContain('Cleared when Desktop');
    currentAdapter.controls.incomingCall({ ani: '+46 46 123 456' });
    await wait();
    expect(q('.history-kind').textContent).toBe('NOW');
    expect(q('.history-back')).toBeNull(); // no call back for the call in progress
    currentAdapter.controls.answer();
    currentAdapter.controls.endCall();
    currentAdapter.controls.wrapUp();
    await wait();
    currentAdapter.controls.incomingCall({ ani: '+46 70 000 11 22' });
    await wait();
    currentAdapter.controls.endCall();
    currentAdapter.controls.wrapUp();
    await wait();
    expect(qa('.history-number').map((n) => n.textContent)).toEqual(['+46 70 000 11 22', '+46 46 123 456']);
    expect(qa('.history-kind').map((n) => n.textContent)).toEqual(['MISSED', 'IN']);
    expect(q('.history-info').getAttribute('aria-label')).toMatch(/^Missed call, plus 4 6, 7 0/);
  });

  it('keeps recent calls when Desktop switches pages (remount)', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall({ ani: '+46 46 123 456' });
    currentAdapter.controls.answer();
    currentAdapter.controls.endCall();
    currentAdapter.controls.wrapUp();
    await wait();
    el.remove();
    currentAdapter = createMockAdapter({ latencyMs: 5 });
    document.body.append(el);
    await wait(60);
    expect(qa('.history-number').map((n) => n.textContent)).toEqual(['+46 46 123 456']);
  });

  async function finishedCall(ani = '+46 46 123 456') {
    currentAdapter.controls.incomingCall({ ani });
    currentAdapter.controls.answer();
    currentAdapter.controls.endCall();
    currentAdapter.controls.wrapUp();
    await wait();
  }

  it('call back asks first, then dials with the documented outdial payload', async () => {
    const dial = vi.spyOn(currentAdapter, 'startOutdial');
    await mount({}, { agentId: currentAdapter.agentId });
    await finishedCall();
    const back = q('.history-back');
    expect(back.textContent).toBe('Call');
    expect(back.getAttribute('aria-label')).toBe('Call plus 4 6, 4 6, 1 2 3, 4 5 6');
    back.focus();
    back.click();
    expect(dial).not.toHaveBeenCalled();
    expect(q('.history-question').textContent).toBe('Call +46 46 123 456 now?');
    expect(el.shadowRoot.activeElement).toBe(q('.history-call-now'));
    q('.history-call-now').click();
    expect(dial).toHaveBeenCalledTimes(1);
    expect(dial.mock.calls[0][0]).toEqual({
      entryPointId: currentAdapter.getOutdialSettings().outDialEp, // from Desktop's agent profile
      destination: '+4646123456',
      direction: 'OUTBOUND',
      attributes: {},
      mediaType: 'telephony',
      outboundType: 'OUTDIAL',
    });
    await wait(80);
    expect(q('.call-number').textContent).toBe('+4646123456');
    expect(q('.history-kind').textContent).toBe('NOW');
  });

  it('Cancel and Escape back out without dialling and return focus', async () => {
    const dial = vi.spyOn(currentAdapter, 'startOutdial');
    await mount({}, { agentId: currentAdapter.agentId });
    await finishedCall();
    q('.history-back').click();
    q('.history-cancel').click();
    expect(q('.history-confirm')).toBeNull();
    expect(el.shadowRoot.activeElement).toBe(q('.history-back'));
    q('.history-back').click();
    q('.history-call-now').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(q('.history-confirm')).toBeNull();
    expect(dial).not.toHaveBeenCalled();
  });

  it('call back is disabled during a call and hidden when outdial is not allowed', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    await finishedCall();
    currentAdapter.controls.incomingCall({ ani: '+46 70 000 11 22' });
    await wait();
    expect(qa('.history-back').every((b) => b.disabled)).toBe(true);
    expect(q('.history-status').textContent).toContain('no active call');
    el.isOutboundEnabledForAgent = false;
    expect(q('.history-back')).toBeNull();
  });

  it('announces a failed outdial assertively and allows a new try', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    await finishedCall();
    currentAdapter.controls.failNextOutdial();
    q('.history-back').click();
    q('.history-call-now').click();
    await wait(80);
    expect(q('[role="alert"]').textContent).toContain('The call could not be started');
    expect(q('.history-back').disabled).toBe(false);
  });

  it('can turn recent calls off, and a recorder instance shows nothing', async () => {
    await mount({ 'call-history': 'false' }, { agentId: currentAdapter.agentId });
    expect(q('.panel-history').hidden).toBe(true);
    el.remove();
    await mount({ mode: 'recorder' });
    expect(el.shadowRoot.childNodes.length).toBe(0);
    currentAdapter.controls.incomingCall({ ani: '+46 46 123 456' });
    await wait();
    expect(sessionHistory.list()).toHaveLength(1);
  });

  it('END CALL asks first, then ends the call through Desktop', async () => {
    const end = vi.spyOn(currentAdapter, 'endCall');
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall({ ani: '+46 46 123 456' });
    await wait();
    expect(q('.call-actions').hidden).toBe(true); // ringing: nothing to end yet
    currentAdapter.controls.answer();
    await wait();
    expect(q('.call-actions').hidden).toBe(false);
    q('.call-end-btn').click();
    expect(end).not.toHaveBeenCalled();
    expect(q('.call-end-confirm').hidden).toBe(false);
    expect(el.shadowRoot.activeElement).toBe(q('.call-end-yes'));
    q('.call-end-confirm').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(q('.call-end-confirm').hidden).toBe(true);
    expect(el.shadowRoot.activeElement).toBe(q('.call-end-btn'));
    q('.call-end-btn').click();
    q('.call-end-yes').click();
    expect(end).toHaveBeenCalledWith(expect.stringMatching(/^mock-call-/));
    await wait(60);
    expect(q('.badge-state').textContent).toBe('WRAP-UP');
    expect(q('.call-actions').hidden).toBe(true);
  });

  it('announces a failed END CALL assertively and keeps the button', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall();
    currentAdapter.controls.answer();
    await wait();
    currentAdapter.controls.failNextEndCall();
    q('.call-end-btn').click();
    q('.call-end-yes').click();
    await wait(120);
    expect(q('[role="alert"]').textContent).toContain('The call could not be ended');
    expect(q('.badge-state').textContent).toBe('CONNECTED');
    expect(q('.call-end-btn').disabled).toBe(false);
  });

  const QUEUES = [
    { label: 'Windows', queueId: 'q-windows' },
    { label: 'Linux', queueId: 'q-linux' },
    { label: 'MAC', queueId: 'q-mac' },
  ];

  it('quick transfer: one press transfers the call to that queue', async () => {
    const xfer = vi.spyOn(currentAdapter, 'transferToQueue');
    await mount({}, { agentId: currentAdapter.agentId, transferQueues: QUEUES });
    currentAdapter.controls.incomingCall();
    await wait();
    expect(q('.call-xfer').hidden).toBe(true); // ringing: nothing to transfer yet
    currentAdapter.controls.answer();
    await wait();
    expect(q('.call-xfer').hidden).toBe(false);
    const btns = qa('.call-xfer-btn');
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Transfer to Windows', 'Transfer to Linux', 'Transfer to MAC']);
    expect(btns.map((b) => b.querySelector('.call-xfer-label').textContent)).toEqual(['Windows', 'Linux', 'MAC']);

    btns[1].focus();
    btns[1].click(); // no second question
    expect(xfer).toHaveBeenCalledTimes(1);
    expect(xfer).toHaveBeenCalledWith(expect.stringMatching(/^mock-call-/), { label: 'Linux', queueId: 'q-linux' });
    expect(btns[1].querySelector('.call-xfer-label').textContent).toBe('Transferring…');
    expect(btns.every((b) => b.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(q('.call-end-btn').disabled).toBe(true);
    btns[0].click(); // ignored while the first transfer is under way
    expect(xfer).toHaveBeenCalledTimes(1);

    await wait(120);
    expect(q('.badge-state').textContent).toBe('WRAP-UP');
    expect(q('.call-xfer').hidden).toBe(true);
    expect(q('.call-xfer-note').dataset.kind).toBe('done');
    expect(q('.call-xfer-note').textContent).toBe('Call transferred to Linux.');
    expect(q('.sr-only[role="status"]').textContent).toBe('Call transferred to Linux.');
    expect(el.shadowRoot.activeElement).toBe(q('.call-xfer-note')); // focus not lost
    currentAdapter.controls.wrapUp();
    await wait();
    expect(q('.call-xfer-note').hidden).toBe(true);
  });

  it('quick transfer: a failure is announced at once with Webex\'s reason, and the call stays with the agent', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await mount({}, { agentId: currentAdapter.agentId, transferQueues: QUEUES });
    currentAdapter.controls.incomingCall();
    currentAdapter.controls.answer();
    await wait();
    currentAdapter.controls.failNextTransfer(); // rejects like Desktop: empty message, reason in details.msg
    qa('.call-xfer-btn')[0].click();
    await wait(120);
    const said = 'The call could not be transferred to Windows. Mock: the queue did not accept the call. The call is still with you.';
    expect(q('.sr-only[role="alert"]').textContent).toBe(said);
    expect(q('.call-xfer-note').textContent).toBe(said);
    expect(warn).toHaveBeenCalledWith(
      expect.anything(),
      'Transfer to queue failed',
      expect.stringMatching(/^Error: Mock: the queue did not accept the call\. \[id=Service\.reqs\.generic\.failure, reasonCode=1000, trackingId=mock_/),
    );
    warn.mockRestore();
    expect(q('.call-xfer-note').dataset.kind).toBe('failed');
    expect(q('.badge-state').textContent).toBe('CONNECTED');
    expect(qa('.call-xfer-btn').every((b) => b.getAttribute('aria-disabled') === 'false')).toBe(true);
    expect(q('.call-end-btn').disabled).toBe(false);
  });

  it('quick transfer: a button can name its queue instead of giving its ID; phone numbers get no button', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const xfer = vi.spyOn(currentAdapter, 'transferToQueue');
    const entries = [
      { label: 'Linux', queueName: 'Linux support' },
      { label: 'MAC', dialNumber: '+46 70 174 06 99' }, // fictional number
    ];
    await mount({}, { agentId: currentAdapter.agentId, transferQueues: entries });
    currentAdapter.controls.incomingCall();
    currentAdapter.controls.answer();
    await wait();
    const btns = qa('.call-xfer-btn');
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Transfer to Linux']);
    expect(warn).toHaveBeenCalledWith(expect.anything(), 'Quick transfer setup: transferQueues[1] (MAC): needs a "queueId" (or a "queueName").');
    expect(JSON.stringify(warn.mock.calls) + el.shadowRoot.innerHTML).not.toMatch(/1740699|174 06 99/); // the number is never shown or logged
    warn.mockRestore();
    btns[0].click();
    expect(xfer).toHaveBeenCalledWith(expect.stringMatching(/^mock-call-/), { label: 'Linux', queueName: 'Linux support' });
    expect(btns[0].classList.contains('is-pending')).toBe(true);
    await wait(120);
    expect(q('.badge-state').textContent).toBe('WRAP-UP');
    expect(q('.call-xfer-note').textContent).toBe('Call transferred to Linux.');
  });

  it('quick transfer: buttons only for valid layout entries, also given as JSON text', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const text = JSON.stringify([
      { label: 'Windows', queueId: 'PASTE THE WINDOWS QUEUE ID HERE' },
      { label: 'Linux', queueId: 'q-linux' },
    ]);
    await mount({}, { agentId: currentAdapter.agentId, transferQueues: text });
    currentAdapter.controls.incomingCall();
    currentAdapter.controls.answer();
    await wait();
    expect(qa('.call-xfer-btn').map((b) => b.getAttribute('aria-label'))).toEqual(['Transfer to Linux']);
    expect(warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('transferQueues[0] (Windows)'));
    el.transferQueues = [];
    expect(q('.call-xfer').hidden).toBe(true);
    warn.mockRestore();
  });

  it('quick transfer: no buttons without queues, before answering or on hold', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall();
    currentAdapter.controls.answer();
    await wait();
    expect(q('.call-xfer').hidden).toBe(true);
    el.transferQueues = QUEUES; // the layout can set them at any time
    expect(q('.call-xfer').hidden).toBe(false);
    currentAdapter.controls.hold();
    await wait();
    expect(q('.call-xfer').hidden).toBe(true);
    currentAdapter.controls.unhold();
    await wait();
    expect(q('.call-xfer').hidden).toBe(false);
  });

  it('quick transfer: queues set before the element is upgraded are kept', async () => {
    const pre = document.createElement('div');
    pre.innerHTML = '<accessible-wxcc-widget></accessible-wxcc-widget>';
    el = pre.firstElementChild;
    el.agentId = currentAdapter.agentId;
    el.transferQueues = QUEUES;
    document.body.append(pre);
    await wait(60);
    currentAdapter.controls.incomingCall();
    currentAdapter.controls.answer();
    await wait();
    expect(qa('.call-xfer-btn')).toHaveLength(3);
  });

  it('ANSWER: one big button while the call rings; after answering the keyboard lands on the number', async () => {
    const answer = vi.spyOn(currentAdapter, 'answerCall');
    await mount({}, { agentId: currentAdapter.agentId, transferQueues: QUEUES });
    expect(q('.call-answer-btn').hidden).toBe(true); // no call
    currentAdapter.controls.incomingCall();
    await wait();
    const btn = q('.call-answer-btn');
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toContain('ANSWER');
    expect(q('.call-xfer').hidden).toBe(true); // nothing else to do while it rings
    expect(q('.call-actions').hidden).toBe(true);

    btn.focus();
    btn.click();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith(expect.stringMatching(/^mock-call-/));
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(btn.textContent).toContain('Answering…');
    btn.click(); // ignored while answering
    expect(answer).toHaveBeenCalledTimes(1);

    await wait(80);
    expect(q('.badge-state').textContent).toBe('CONNECTED');
    expect(btn.hidden).toBe(true);
    expect(q('.call-answer-note').hidden).toBe(true);
    // Not a transfer button: a second Enter must never transfer the call.
    expect(el.shadowRoot.activeElement).toBe(q('.call-number'));
    expect(q('.call-xfer').hidden).toBe(false);
  });

  it('ANSWER: a call still ringing after a few seconds (desk phone) tells the agent to answer on the phone', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall();
    await wait();
    const btn = q('.call-answer-btn');
    const said = 'The call is still ringing. If you take calls on a phone, answer it there.';
    vi.useFakeTimers();
    try {
      currentAdapter.controls.ignoreNextAnswer(); // Desktop does nothing, as for a call to a desk phone
      btn.click();
      await vi.advanceTimersByTimeAsync(1000);
      expect(q('.sr-only[role="status"]').textContent).toBe('Answering the call…');
      expect(btn.getAttribute('aria-disabled')).toBe('true'); // still waiting for the call to connect
      expect(q('.call-answer-note').hidden).toBe(true);
      await vi.advanceTimersByTimeAsync(5200);
      expect(q('.sr-only[role="alert"]').textContent).toBe(said);
      expect(q('.call-answer-note').hidden).toBe(false);
      expect(q('.call-answer-note').textContent).toBe(said);
      expect(q('.badge-state').textContent).toBe('RINGING');
      expect(btn.getAttribute('aria-disabled')).toBe('false'); // can be pressed again
      expect(btn.textContent).toContain('ANSWER');
    } finally {
      vi.useRealTimers();
    }
    currentAdapter.controls.answer(); // answered on the phone: the note goes with the ringing
    await wait();
    expect(q('.call-answer-note').hidden).toBe(true);
    expect(btn.hidden).toBe(true);
  });

  it('ANSWER: a refusal from Desktop is announced at once, and the button can be pressed again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    currentAdapter.answerCall = vi.fn(async () => {
      throw new Error('Mock: browser calling is not set up');
    });
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall();
    await wait();
    q('.call-answer-btn').click();
    await wait(80);
    const said = 'The call could not be answered. Mock: browser calling is not set up.';
    expect(q('.sr-only[role="alert"]').textContent).toBe(said);
    expect(q('.call-answer-note').dataset.kind).toBe('failed');
    expect(q('.call-answer-note').textContent).toBe(said);
    expect(q('.call-answer-btn').getAttribute('aria-disabled')).toBe('false');
    expect(warn).toHaveBeenCalledWith(expect.anything(), 'Answer failed', expect.anything());
    warn.mockRestore();
  });

  it('ANSWER: no button when Desktop cannot answer for the widget', async () => {
    delete currentAdapter.answerCall;
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall();
    await wait();
    expect(q('.badge-state').textContent).toBe('RINGING');
    expect(q('.call-answer-btn').hidden).toBe(true);
  });

  it('groups the panels: now (status, call), between calls (change status, recent calls), the team; the clock on top', async () => {
    await mount({}, { agentId: currentAdapter.agentId });
    const titles = (sel) => [...q(sel).querySelectorAll('h2')].map((h) => h.textContent);
    expect(titles('.awx-col-now')).toEqual(['My status', 'My current call']);
    expect(titles('.awx-col-change')).toEqual(['Change status', 'Recent calls']);
    expect(titles('.awx-col-team')).toEqual(['My team']);
    expect(q('.awx-header .clock-time').textContent).toMatch(/^\d\d:\d\d$/);
    expect(q('.awx-header .clock-zone').textContent).toBe('Swedish time');
    expect(q('.awx-header .conn-banner')).not.toBeNull(); // between clock and settings when wide
    expect(q('.status-since').textContent).toMatch(/^Since \d\d:\d\d$/); // same 24-hour Swedish time as the clock
  });

  it('hides END CALL when the desktop profile does not allow ending calls', async () => {
    const latest = currentAdapter.getLatestData;
    currentAdapter.getLatestData = () => ({ ...latest(), isEndCallEnabled: false });
    await mount({}, { agentId: currentAdapter.agentId });
    currentAdapter.controls.incomingCall();
    currentAdapter.controls.answer();
    await wait();
    expect(q('.call-actions').hidden).toBe(true);
  });

  it('recent calls: no queue or entry point shown, and says why calling is missing', async () => {
    currentAdapter.controls.setProfileOutdialEp(undefined);
    await mount({}, { agentId: currentAdapter.agentId });
    await finishedCall();
    expect(q('.history-meta').textContent).not.toContain('Technical Support');
    expect(q('.history-info').getAttribute('aria-label')).not.toContain('queue');
    expect(q('.history-back')).toBeNull();
    expect(q('.history-status').textContent).toContain('did not provide the outdial entry point');
    el.outDialEp = '00000000-0000-4000-8000-0000000000e1';
    expect(q('.history-back')).not.toBeNull();
    expect(q('.history-status').hidden).toBe(true);
  });

  it('accepts properties assigned before the element is upgraded', async () => {
    const pre = document.createElement('div');
    pre.innerHTML = '<accessible-wxcc-widget></accessible-wxcc-widget>';
    el = pre.firstElementChild;
    expect(el.agentId).toBe('');
    el.agentId = currentAdapter.agentId;
    document.body.append(pre);
    await wait(60);
    expect(q('[data-key="ready"]').getAttribute('aria-disabled')).toBe('false');
  });
});
