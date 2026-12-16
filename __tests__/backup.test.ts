import { parseBackup, summarizeBackup } from '@/utils/backup';

const valid = {
  format: 'healthfull-backup',
  version: 1,
  exportedAt: '2026-12-01T10:00:00.000Z',
  data: {
    food_entries: [{ timestamp: Date.parse('2026-11-01') }, { timestamp: Date.parse('2026-11-02') }],
    weight_history: [{ weight: '80', timestamp: Date.parse('2026-10-15') }],
    recipes: [{}],
  },
};

describe('backup', () => {
  it('parses a valid backup and summarises it', () => {
    const b = parseBackup(JSON.stringify(valid));
    const s = summarizeBackup(b.data);
    expect(s).toMatchObject({ foodEntries: 2, weighIns: 1, workouts: 0, recipes: 1 });
    expect(s.firstDate).toBe(new Date(Date.parse('2026-10-15')).toLocaleDateString());
  });

  it('rejects non-JSON, foreign JSON and newer versions', () => {
    expect(() => parseBackup('nope')).toThrow(/not valid JSON/);
    expect(() => parseBackup('{"hello":1}')).toThrow(/not a HealthFull backup/);
    expect(() => parseBackup(JSON.stringify({ ...valid, version: 99 }))).toThrow(/newer version/);
  });
});
