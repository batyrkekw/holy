import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_ID = 'the-forbidden-archive';
export const APP_VERSION = '1.0.0';
export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Every path and credential the archive uses, resolved from the environment in one place. */
export function loadConfig(env = process.env) {
  const claudeDir = resolve(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'));
  const dataDir = resolve(env.FORBIDDEN_ARCHIVE_HOME || join(homedir(), '.forbidden-archive'));
  return {
    claudeDir,
    projectsDir: join(claudeDir, 'projects'),
    claudeSettings: join(claudeDir, 'settings.json'),
    dataDir,
    ledgerDir: join(dataDir, 'ledger'),
    limitsDir: join(dataDir, 'limits'),
    bridgeConfig: join(dataDir, 'bridge.json'),
    windowProfile: join(dataDir, 'window'),
    port: Number(env.FORBIDDEN_ARCHIVE_PORT) || 4666,
    browser: env.FORBIDDEN_ARCHIVE_BROWSER || null,
    // Read from the environment only: never written to disk, logged, or sent to the interface.
    adminKey: env.ANTHROPIC_ADMIN_KEY || null,
  };
}

/** How often each source is consulted, in milliseconds. */
export const INTERVALS = {
  local: 5_000,
  limits: 5_000,
  service: 120_000,
  api: 300_000,
  // Anthropic documents once per minute as the sustained polling ceiling for these reports.
  apiFloor: 60_000,
  serviceFloor: 10_000,
};
