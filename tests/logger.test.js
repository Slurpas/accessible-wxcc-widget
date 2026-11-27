/**
 * Errors from Webex Desktop: the agent hears Webex's own reason, and the log
 * gets one safe line (reason, IDs for Cisco support, never the payload).
 * All IDs here are made up.
 */
import { describe, it, expect } from 'vitest';
import { errorReason, describeError, sanitize } from '../src/utils/logger.js';
import { STRINGS, sentence } from '../src/i18n/strings.js';

const FAKE_UUID = 'aaaabbbb-cccc-4ddd-8eee-ffff00001111';

/** How Desktop rejects a refused REST call (Err.Details): empty message, Webex's answer in details.msg. */
function desktopHttpError(msg, trackingId = 'wxcc_test-1') {
  return Object.assign(new Error(), { id: 'Service.reqs.generic.failure', details: { trackingId, msg } });
}

describe('errorReason: what the agent hears', () => {
  it("reads Webex's answer to a refused REST call, although the message is empty", () => {
    const err = desktopHttpError({ errorType: 'Bad Request', errorMessage: 'Destination is not valid', reasonCode: 1234 });
    expect(err.message).toBe('');
    expect(errorReason(err)).toBe('Destination is not valid');
  });

  it('reads the reason of a "...Failed" event', () => {
    const err = Object.assign(new Error(), {
      id: 'Service.aqm.task.AgentVteamTransferFailed',
      details: { type: 'AgentVteamTransferFailed', trackingId: 't-1', data: { reason: 'Queue is not available', reasonCode: 22 } },
    });
    expect(errorReason(err)).toBe('Queue is not available');
  });

  it('reads the API gateway error format', () => {
    const err = desktopHttpError({ error: { key: '400', reason: 'Bad Request', message: [{ description: 'to must be a queue ID' }] } });
    expect(errorReason(err)).toBe('to must be a queue ID');
  });

  it('falls back to the error type, then the code, then "Unknown error"', () => {
    expect(errorReason(desktopHttpError({ errorType: 'Bad Request' }))).toBe('Bad Request');
    expect(errorReason(desktopHttpError({ reasonCode: 1234 }))).toBe('Webex error code 1234');
    expect(errorReason(Object.assign(new Error(), { details: { status: 400 } }))).toBe('Webex error code 400');
    expect(errorReason(desktopHttpError(undefined))).toBe('Unknown error');
    expect(errorReason(new Error())).toBe('Unknown error');
    expect(errorReason(undefined)).toBe('Unknown error');
  });

  it('keeps plain errors, strings and response objects working', () => {
    expect(errorReason(new Error('network'))).toBe('network');
    expect(errorReason('Mock: offline')).toBe('Mock: offline');
    expect(errorReason({ type: 'AgentChannelStateChangeFailed', data: { reason: 'Not allowed' } })).toBe('Not allowed');
    expect(errorReason({ reason: 'Busy' })).toBe('Busy');
  });

  it('leaves IDs out (a screen reader would spell them) and stays short', () => {
    expect(errorReason(desktopHttpError({ errorMessage: `Queue ${FAKE_UUID} not found` }))).toBe('Queue (ID) not found');
    const long = errorReason(desktopHttpError({ errorMessage: 'word '.repeat(100) }));
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('describeError: one safe log line', () => {
  it('has the reason and the IDs support needs, never the payload', () => {
    const err = desktopHttpError(
      {
        errorType: 'Bad Request',
        errorMessage: 'Destination is not valid',
        reasonCode: 1234,
        errorData: { ani: '+46461234567', agentEmail: 'agent@example.com' },
      },
      'wxcc_test-123',
    );
    const line = describeError(err);
    expect(line).toBe('Error: Destination is not valid [id=Service.reqs.generic.failure, reasonCode=1234, trackingId=wxcc_test-123]');
    expect(sanitize(['Transfer to queue failed', err])).toEqual(['Transfer to queue failed', line]);
    expect(line).not.toContain('4646');
    expect(line).not.toContain('example.com');
  });

  it('masks phone numbers in the reason, but not IDs', () => {
    // A number from the range Sweden reserves for fiction.
    const line = describeError(desktopHttpError({ errorMessage: `Could not dial +46 70 174 06 98 for ${FAKE_UUID}` }));
    expect(line).toContain('Could not dial [number] for');
    expect(line).not.toContain('174 06 98');
    expect(line).toContain(FAKE_UUID);
  });

  it('says so when Webex gave no reason', () => {
    expect(describeError(new Error())).toBe('Error: (no reason given)');
    expect(describeError(new Error('boom'))).toBe('Error: boom');
  });
});

describe('failure sentences', () => {
  it('a reason is a sentence of its own, so the next one does not run into it', () => {
    expect(STRINGS.transferFailed('MAC', 'Unknown error')).toBe(
      'The call could not be transferred to MAC. Unknown error. The call is still with you.',
    );
    expect(STRINGS.transferFailed('MAC', 'Queue not found.')).toBe(
      'The call could not be transferred to MAC. Queue not found. The call is still with you.',
    );
    expect(STRINGS.transferFailed('MAC', '')).toBe('The call could not be transferred to MAC. The call is still with you.');
    expect(STRINGS.endCallFailed('Webex error code 400')).toBe('The call could not be ended. Webex error code 400.');
    expect(STRINGS.dialFailed('Busy')).toBe('The call could not be started. Busy.');
    expect(STRINGS.requestFailed('READY', '')).toBe('Could not change to READY.');
  });

  it('sentence() adds a full stop only when one is missing', () => {
    expect(sentence('  Busy  ')).toBe('Busy.');
    expect(sentence('Busy!')).toBe('Busy!');
    expect(sentence('Busy…')).toBe('Busy…');
    expect(sentence('')).toBe('');
    expect(sentence(undefined)).toBe('');
  });
});
