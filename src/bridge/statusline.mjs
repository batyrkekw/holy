#!/usr/bin/env node
/**
 * Status line bridge. Claude Code runs this with session data on stdin.
 * It keeps the usage limits for the archive, then runs the status line the user had before.
 * It must never break the status line, so every failure of its own is swallowed.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from '../config.mjs';
import { readJson, writeAtomic } from '../fsutil.mjs';

const attempt = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

/**
 * What to store for a session. Claude Code re-runs the command without new data too (a mode
 * change, a timer), so `observedAt` moves only when an API response has happened since: an
 * idle session must not make its old percentages look fresh.
 */
export function nextReading(previous, data, now) {
  const rateLimits = data.rate_limits ?? null;
  const signature = JSON.stringify([rateLimits, data.cost?.total_api_duration_ms ?? null]);
  const unchanged = previous?.signature === signature;
  return {
    sessionId: data.session_id,
    model: data.model ? { id: data.model.id, name: data.model.display_name } : null,
    seenAt: now,
    observedAt: unchanged ? previous.observedAt : now,
    signature,
    rateLimits,
  };
}

function main() {
  const input = readFileSync(0, 'utf8');
  const config = loadConfig();
  const data = attempt(() => JSON.parse(input));

  if (data?.session_id) {
    attempt(() => {
      const path = join(config.limitsDir, `${String(data.session_id).replace(/[^\w-]/g, '_')}.json`);
      const previous = attempt(() => readJson(path));
      writeAtomic(path, JSON.stringify(nextReading(previous, data, Date.now())));
    });
  }

  const original = attempt(() => readJson(config.bridgeConfig))?.original?.command;
  if (original) {
    const shell = process.platform === 'win32' ? process.env.CLAUDE_CODE_GIT_BASH_PATH || 'bash' : true;
    const run = spawnSync(original, { input, shell, stdio: ['pipe', 'inherit', 'inherit'] });
    process.exitCode = run.status ?? 0;
    return;
  }
  const limits = data?.rate_limits ?? {};
  const parts = [data?.model?.display_name];
  if (limits.five_hour) parts.push(`5h ${Math.round(limits.five_hour.used_percentage)}%`);
  if (limits.seven_day) parts.push(`7d ${Math.round(limits.seven_day.used_percentage)}%`);
  console.log(parts.filter(Boolean).join(' · '));
}

if (process.argv[1]?.endsWith('statusline.mjs')) main();
