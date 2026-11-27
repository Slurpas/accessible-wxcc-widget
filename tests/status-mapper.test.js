import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapAgentState, mapBuddyState, toMillis, compareTeamMembers, DISPLAY, ICONS } from '../src/utils/status-mapper.js';
import { STRINGS } from '../src/i18n/strings.js';

describe('display keys', () => {
  const mainCss = readFileSync('src/styles/main.css', 'utf8');
  it.each(Object.values(DISPLAY))('%s has an icon, a label, help text and a colour rule', (key) => {
    expect(ICONS[key]).toBeTruthy();
    expect(STRINGS.status[key]).toBeTruthy();
    expect(STRINGS.statusHelp[key]).toBeTruthy();
    expect(mainCss).toContain(`[data-status='${key}']`);
  });
});

describe('mapAgentState', () => {
  it.each([
    ['Available', DISPLAY.READY],
    ['available', DISPLAY.READY],
    ['Idle', DISPLAY.NOT_READY],
    ['Reserved', DISPLAY.RINGING],
    ['Engaged', DISPLAY.BUSY],
    ['WrapUp', DISPLAY.WRAP_UP],
    ['wrap-up', DISPLAY.WRAP_UP],
    ['RONA', DISPLAY.RONA],
    ['LoggedOut', DISPLAY.OFFLINE],
  ])('%s -> %s', (input, expected) => {
    expect(mapAgentState(input)).toBe(expected);
  });

  it('never guesses unknown values', () => {
    expect(mapAgentState('SomethingNew')).toBe(DISPLAY.UNKNOWN);
    expect(mapAgentState('')).toBe(DISPLAY.UNKNOWN);
    expect(mapAgentState(undefined)).toBe(DISPLAY.UNKNOWN);
    expect(mapAgentState(42)).toBe(DISPLAY.UNKNOWN);
  });
});

describe('mapBuddyState', () => {
  it('uses the queried state when the entry has none', () => {
    expect(mapBuddyState(undefined, 'Available')).toBe(DISPLAY.READY);
    expect(mapBuddyState(undefined, 'Idle')).toBe(DISPLAY.NOT_READY);
  });
  it('only reports READY or NOT READY, never OFFLINE', () => {
    expect(mapBuddyState('LoggedOut', 'Idle')).toBe(DISPLAY.UNKNOWN);
  });
});

describe('toMillis', () => {
  it('converts STORE epoch seconds to milliseconds', () => {
    expect(toMillis(1757579405)).toBe(1757579405000);
  });
  it('keeps SDK epoch milliseconds', () => {
    expect(toMillis(1757579405000)).toBe(1757579405000);
  });
  it('rejects junk', () => {
    expect(toMillis(null)).toBe(0);
    expect(toMillis('abc')).toBe(0);
    expect(toMillis(-5)).toBe(0);
  });
});

describe('compareTeamMembers', () => {
  it('sorts READY first, then by name', () => {
    const rows = [
      { name: 'Erik', display: DISPLAY.NOT_READY },
      { name: 'maria', display: DISPLAY.READY },
      { name: 'Anna', display: DISPLAY.READY },
    ].sort(compareTeamMembers);
    expect(rows.map((r) => r.name)).toEqual(['Anna', 'maria', 'Erik']);
  });
  it('keeps RINGING and BUSY together, so answering does not move a row', () => {
    const rows = [
      { name: 'Cecilia', display: DISPLAY.BUSY },
      { name: 'Bo', display: DISPLAY.WRAP_UP },
      { name: 'Alva', display: DISPLAY.RINGING },
    ].sort(compareTeamMembers);
    expect(rows.map((r) => r.name)).toEqual(['Alva', 'Cecilia', 'Bo']);
  });
});
