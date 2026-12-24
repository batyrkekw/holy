import { APP_VERSION, INTERVALS } from './config.mjs';
import { Ledger } from './ledger.mjs';
import { computeLocalStats } from './stats.mjs';
import { LimitsSource } from './sources/limits.mjs';
import { OrganizationSource } from './sources/organization.mjs';
import { ServiceSource } from './sources/service.mjs';
import { TranscriptSource } from './sources/transcripts.mjs';

/**
 * Consults each source on its own schedule and holds the latest state.
 * A failing source keeps its last good reading, marked `error`, and never affects the others.
 */
export class Collector {
  constructor(config, { fetchImpl } = {}) {
    this.ledger = new Ledger(config.ledgerDir);
    this.sources = {
      local: { reader: new TranscriptSource(config, this.ledger), every: INTERVALS.local, floor: 0 },
      limits: { reader: new LimitsSource(config), every: INTERVALS.limits, floor: 0 },
      service: { reader: new ServiceSource({ fetchImpl }), every: INTERVALS.service, floor: INTERVALS.serviceFloor },
      organization: { reader: new OrganizationSource(config, { fetchImpl }), every: INTERVALS.api, floor: INTERVALS.apiFloor },
    };
    for (const source of Object.values(this.sources)) {
      Object.assign(source, { state: { status: 'pending', detail: 'Not consulted yet', readAt: null }, triedAt: 0, running: null });
    }
    this.statsKey = null;
    this.stats = null;
  }

  start() {
    this.refresh();
    this.timer = setInterval(() => {
      const now = Date.now();
      for (const [name, s] of Object.entries(this.sources)) if (now - s.triedAt >= s.every) this.#consult(name);
    }, 1_000);
  }

  stop() {
    clearInterval(this.timer);
  }

  /** Consult every source now, except one asked more recently than its own minimum spacing. */
  async refresh() {
    const now = Date.now();
    await Promise.all(Object.entries(this.sources)
      .filter(([, s]) => s.state.status === 'unconfigured' || now - s.triedAt >= s.floor)
      .map(([name]) => this.#consult(name)));
    return this.snapshot();
  }

  #consult(name) {
    const source = this.sources[name];
    source.triedAt = Date.now();
    source.running ??= source.reader.refresh()
      .then((state) => { source.state = { ...state, readAt: Date.now() }; })
      .catch((err) => { source.state = { ...source.state, status: 'error', detail: err.message }; })
      .finally(() => { source.running = null; });
    return source.running;
  }

  snapshot(now = Date.now()) {
    // Spans move with the clock, so the statistics also expire every minute.
    const key = `${this.ledger.revision}:${Math.floor(now / 60_000)}`;
    if (key !== this.statsKey) {
      this.stats = computeLocalStats(this.ledger.values(), now);
      this.statsKey = key;
    }
    const states = Object.fromEntries(Object.entries(this.sources).map(([name, s]) => [name, s.state]));
    return { version: APP_VERSION, now, ...states, local: { ...states.local, stats: this.stats } };
  }
}
