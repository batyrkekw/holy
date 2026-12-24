import { readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { bridgeStatus } from '../bridge/install.mjs';

const RETAIN = 8 * 24 * 3_600_000; // One day longer than the weekly window.
export const WINDOWS = ['five_hour', 'seven_day', 'spend_limit'];

/**
 * SOURCE: subscription usage limits.
 * Claude Code hands `rate_limits` to its status line command, the documented way to read them.
 * The bridge (src/bridge/statusline.mjs) saves what it is handed, one file per session; this
 * picks the most recent observation of each window.
 */
export class LimitsSource {
  constructor(config) {
    this.config = config;
  }

  async refresh(now = Date.now()) {
    const bridge = bridgeStatus(this.config);
    const readings = this.#readings(now);
    const windows = pickWindows(readings, now);
    const latest = readings.reduce((a, b) => (!a || b.seenAt > a.seenAt ? b : a), null);
    const model = latest?.model ?? null;

    if (Object.values(windows).some(Boolean)) {
      const observedAt = Math.max(...Object.values(windows).filter(Boolean).map((w) => w.observedAt));
      const live = Object.values(windows).some((w) => w && !w.elapsed);
      return {
        status: live ? 'ok' : 'waiting',
        detail: live ? 'Reported by Claude Code' : 'Every recorded window has reset. Awaiting the next Claude Code response',
        bridge, windows, model, observedAt,
      };
    }
    if (bridge.error) return { status: 'error', detail: bridge.error, bridge, windows, model };
    if (!bridge.installed) {
      return { status: 'unconfigured', detail: 'Bridge not installed. Run: npm run bridge:install', bridge, windows, model };
    }
    return {
      status: 'waiting',
      detail: latest
        ? 'Claude Code reported no limits: no response yet, or not a Pro, Max or Ultra sign-in'
        : 'Awaiting the first interactive Claude Code session',
      bridge, windows, model,
    };
  }

  #readings(now) {
    const readings = [];
    let names;
    try {
      names = readdirSync(this.config.limitsDir);
    } catch (err) {
      if (err.code === 'ENOENT') return readings;
      throw err;
    }
    for (const name of names.filter((n) => n.endsWith('.json'))) {
      const path = join(this.config.limitsDir, name);
      try {
        if (now - statSync(path).mtimeMs > RETAIN) unlinkSync(path);
        else readings.push(JSON.parse(readFileSync(path, 'utf8')));
      } catch (err) {
        if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err;
      }
    }
    return readings;
  }
}

/** The newest observation of each window. A window past its reset has no known usage. */
export function pickWindows(readings, now) {
  const windows = {};
  for (const name of WINDOWS) {
    windows[name] = null;
    for (const reading of readings) {
      const raw = reading.rateLimits?.[name];
      if (!Number.isFinite(raw?.used_percentage) || !Number.isFinite(raw?.resets_at)) continue;
      if (windows[name] && windows[name].observedAt >= reading.observedAt) continue;
      const resetsAt = raw.resets_at * 1000;
      const elapsed = resetsAt <= now;
      windows[name] = {
        elapsed,
        resetsAt,
        observedAt: reading.observedAt,
        usedPercent: elapsed ? null : raw.used_percentage,
        remainingPercent: elapsed ? null : Math.max(0, 100 - raw.used_percentage),
        usedUsd: elapsed ? null : raw.used_usd ?? null,
        limitUsd: raw.limit_usd ?? null,
        period: raw.period ?? null,
      };
    }
  }
  return windows;
}
