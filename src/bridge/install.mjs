import { existsSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, writeAtomic } from '../fsutil.mjs';

const SCRIPT = fileURLToPath(new URL('./statusline.mjs', import.meta.url));
const MARK = 'bridge/statusline.mjs';
const posix = (path) => path.replaceAll('\\', '/'); // Claude Code uses Git Bash on Windows.

const isBridge = (statusLine) => posix(statusLine?.command ?? '').includes(MARK);

export function bridgeStatus({ claudeSettings }) {
  try {
    return { installed: isBridge(readJson(claudeSettings)?.statusLine), error: null };
  } catch (err) {
    return { installed: false, error: `Cannot read ${claudeSettings}: ${err.message}` };
  }
}

/** Write settings back through a symlink if there is one, keeping a copy of the previous text. */
function saveSettings(config, settings) {
  let target = config.claudeSettings;
  let backup = null;
  if (existsSync(target)) {
    target = realpathSync(target);
    backup = join(config.dataDir, `settings.backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeAtomic(backup, readFileSync(target, 'utf8'));
  }
  writeAtomic(target, `${JSON.stringify(settings, null, 2)}\n`);
  return backup;
}

/** Point Claude Code's status line at the bridge. Any existing status line is kept and still shown. */
export function installBridge(config) {
  const settings = readJson(config.claudeSettings) ?? {};
  const original = isBridge(settings.statusLine) ? readJson(config.bridgeConfig)?.original ?? null : settings.statusLine ?? null;
  writeAtomic(config.bridgeConfig, `${JSON.stringify({ original }, null, 2)}\n`);
  settings.statusLine = {
    ...original,
    type: 'command',
    command: `"${posix(process.execPath)}" "${posix(SCRIPT)}"`,
  };
  return { backup: saveSettings(config, settings), original };
}

/** Restore the status line that was there before. */
export function uninstallBridge(config) {
  const settings = readJson(config.claudeSettings);
  if (!isBridge(settings?.statusLine)) return { removed: false };
  const original = readJson(config.bridgeConfig)?.original ?? null;
  if (original) settings.statusLine = original;
  else delete settings.statusLine;
  const backup = saveSettings(config, settings);
  rmSync(config.bridgeConfig, { force: true });
  return { removed: true, backup, original };
}
