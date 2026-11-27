import { describe, it, expect } from 'vitest';
import { parseTransferQueues, transferTarget, resolveQueue, vteamListFrom, MAX_TRANSFER_QUEUES } from '../src/services/transfer-queues.js';

// All IDs and names here are made up.
const UUID = '8f1e2d3c-4b5a-4c6d-8e7f-0a1b2c3d4e5f';
const UUID_W = 'aaaabbbb-cccc-4ddd-8eee-ffff00000001';
const UUID_L = 'aaaabbbb-cccc-4ddd-8eee-ffff00000002';
const UUID_M = 'aaaabbbb-cccc-4ddd-8eee-ffff00000003';

describe('parseTransferQueues', () => {
  it('accepts a list or the same list as JSON text', () => {
    const list = [
      { label: 'Windows', queueId: UUID },
      { label: ' Linux ', queueId: ` ${UUID} ` },
    ];
    const expected = [
      { label: 'Windows', queueId: UUID },
      { label: 'Linux', queueId: UUID },
    ];
    expect(parseTransferQueues(list)).toEqual({ list: expected, problems: [] });
    expect(parseTransferQueues(JSON.stringify(list))).toEqual({ list: expected, problems: [] });
  });

  it('is empty, without problems, when nothing is set', () => {
    for (const v of [undefined, null, '']) expect(parseTransferQueues(v)).toEqual({ list: [], problems: [] });
  });

  it('gives no button for placeholders, missing labels or IDs with spaces', () => {
    const { list, problems } = parseTransferQueues([
      { label: 'Windows', queueId: 'PASTE THE WINDOWS QUEUE ID HERE' },
      { label: '', queueId: UUID },
      { queueId: UUID },
      { label: 'MAC' },
      null,
      { label: 'Linux', queueId: 'q-linux' },
    ]);
    expect(list).toEqual([{ label: 'Linux', queueId: 'q-linux' }]);
    expect(problems).toHaveLength(5);
    expect(problems[0]).toContain('transferQueues[0] (Windows)');
    expect(problems[3]).toBe('transferQueues[3] (MAC): needs a "queueId" (or a "queueName").');
  });

  it('accepts the queue name in Webex as well as, or instead of, the queue ID', () => {
    const { list, problems } = parseTransferQueues([
      { label: 'Windows', queueId: UUID, queueName: 'Windows support' },
      { label: 'Linux', queueName: ' Linux support ' },
    ]);
    expect(problems).toEqual([]);
    expect(list).toEqual([
      { label: 'Windows', queueId: UUID, queueName: 'Windows support' },
      { label: 'Linux', queueName: 'Linux support' },
    ]);
    expect(list.map(transferTarget)).toEqual([`queue:${UUID}|Windows support`, 'queue:|Linux support']);
  });

  it('no longer takes phone numbers: the buttons transfer to queues only', () => {
    const { list, problems } = parseTransferQueues([{ label: 'MAC', dialNumber: '+46 70 174 06 99' }]);
    expect(list).toEqual([]);
    expect(problems).toEqual(['transferQueues[0] (MAC): needs a "queueId" (or a "queueName").']);
  });

  it('reports text that is not a JSON list', () => {
    expect(parseTransferQueues('{not json').problems[0]).toMatch(/not valid JSON/);
    expect(parseTransferQueues({ label: 'Windows', queueId: UUID }).problems[0]).toMatch(/must be a list/);
  });

  it(`keeps at most ${MAX_TRANSFER_QUEUES} buttons`, () => {
    const many = Array.from({ length: MAX_TRANSFER_QUEUES + 2 }, (_, i) => ({ label: `Q${i}`, queueId: `q-${i}` }));
    const { list, problems } = parseTransferQueues(many);
    expect(list).toHaveLength(MAX_TRANSFER_QUEUES);
    expect(problems).toHaveLength(2);
  });
});

describe("resolveQueue: a button's queue in Webex's transfer list (like the team's v12 widget)", () => {
  // The shape vteamList gives: some tenants have analyzerId, others only id/dbId.
  const vteams = [
    { name: 'Windows', id: UUID_W, dbId: 'db-1', type: 'inboundqueue' },
    { name: 'Linux', analyzerId: 'AXlinuxVTeam01', id: UUID_L, type: 'inboundqueue' },
    { name: 'Mac Support', id: UUID_M, type: 'inboundqueue' },
  ];

  it('finds the queue by its ID and sends the ID Webex gave', () => {
    expect(resolveQueue(vteams, { label: 'Windows', queueId: UUID_W })).toEqual({ to: UUID_W, name: 'Windows', matchedBy: 'id', idField: 'id' });
    expect(resolveQueue(vteams, { label: 'W', queueId: 'db-1' })).toMatchObject({ to: UUID_W, matchedBy: 'id' });
  });

  it("sends Webex's vTeam ID (analyzerId) when the queue has one, whatever ID the button has", () => {
    expect(resolveQueue(vteams, { label: 'Linux', queueId: UUID_L })).toEqual({ to: 'AXlinuxVTeam01', name: 'Linux', matchedBy: 'id', idField: 'analyzerId' });
    expect(resolveQueue(vteams, { label: 'Linux', queueId: 'AXlinuxVTeam01' })).toMatchObject({ to: 'AXlinuxVTeam01' });
  });

  it('finds the queue by queueName, else by the label, without regard to case', () => {
    expect(resolveQueue(vteams, { label: 'MAC', queueName: 'mac SUPPORT' })).toEqual({ to: UUID_M, name: 'Mac Support', matchedBy: 'name', idField: 'id' });
    // The button's queueId is not in the list (for example copied from the wrong place): the label still finds it.
    expect(resolveQueue(vteams, { label: 'windows', queueId: UUID })).toMatchObject({ to: UUID_W, matchedBy: 'name' });
  });

  it('finds nothing for a queue Webex did not list, or a list without IDs', () => {
    expect(resolveQueue(vteams, { label: 'Solaris', queueId: UUID })).toBeNull();
    expect(resolveQueue([null, 'x', {}, { name: 'Solaris' }], { label: 'Solaris' })).toBeNull();
    expect(resolveQueue(undefined, { label: 'Windows', queueId: UUID_W })).toBeNull();
  });
});

describe('vteamListFrom', () => {
  it('reads the queue list from each answer shape Desktop versions use', () => {
    const q = [{ name: 'Windows', id: UUID_W }];
    expect(vteamListFrom({ data: { data: { vteamList: q } } })).toBe(q);
    expect(vteamListFrom({ data: { vteamList: q } })).toBe(q);
    expect(vteamListFrom({ data: { data: { data: { vteamList: q } } } })).toBe(q);
    expect(vteamListFrom({ vteamList: q })).toBe(q);
  });

  it('is null when the answer has no list', () => {
    for (const res of [undefined, null, {}, { data: {} }, { data: { vteamList: 'none' } }]) expect(vteamListFrom(res)).toBeNull();
  });
});
