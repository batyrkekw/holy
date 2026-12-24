import { appendFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MONTH_FILE = /^\d{4}-\d{2}\.jsonl$/;

/**
 * The archive's own permanent record: one line per Claude response, in a file per month.
 * Claude Code deletes transcripts after `cleanupPeriodDays` (30 by default); the ledger outlives them.
 *
 * Entry: { k: key, t: epoch ms, s: session id, p: project, m: model,
 *          i: uncached input, w: cache write, r: cache read, o: output }
 *
 * Files are append-only. A response seen again with a larger output count is appended again,
 * and the larger record wins on load.
 */
export class Ledger {
  constructor(dir) {
    this.dir = dir;
    this.entries = new Map();
    this.revision = 0;
    this.isNew = true;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const name of readdirSync(dir).filter((n) => MONTH_FILE.test(n)).sort()) {
      this.isNew = false;
      for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
        if (!line) continue;
        try {
          this.#merge(JSON.parse(line));
        } catch {
          // A torn final line after a crash: the transcript will supply it again.
        }
      }
    }
  }

  #merge(entry) {
    const known = this.entries.get(entry.k);
    if (known && known.o >= entry.o) return null;
    // A resumed or forked session repeats earlier responses; they stay with the session that made them.
    const merged = known ? { ...entry, t: known.t, s: known.s, p: known.p } : entry;
    this.entries.set(entry.k, merged);
    return merged;
  }

  /** Record entries; returns how many were new or changed. */
  add(entries) {
    const byMonth = new Map();
    let changed = 0;
    for (const entry of entries) {
      const merged = this.#merge(entry);
      if (!merged) continue;
      changed++;
      const month = new Date(merged.t).toISOString().slice(0, 7);
      if (!byMonth.has(month)) byMonth.set(month, []);
      byMonth.get(month).push(JSON.stringify(merged));
    }
    for (const [month, lines] of byMonth) {
      // The leading newline isolates a line torn by an earlier crash.
      appendFileSync(join(this.dir, `${month}.jsonl`), `\n${lines.join('\n')}\n`, { mode: 0o600 });
    }
    if (changed) this.revision++;
    return changed;
  }

  values() {
    return this.entries.values();
  }
}
