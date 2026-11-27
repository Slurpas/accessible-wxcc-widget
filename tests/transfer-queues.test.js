import { describe, it, expect } from 'vitest';
import { parseTransferQueues, MAX_TRANSFER_QUEUES } from '../src/services/transfer-queues.js';

const UUID = '8f1e2d3c-4b5a-4c6d-8e7f-0a1b2c3d4e5f';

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
