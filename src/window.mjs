import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

/** A Chromium-family browser on this machine, or null. */
export function findBrowser(override, env = process.env, platform = process.platform) {
  if (override) return override;
  let candidates;
  if (platform === 'darwin') {
    candidates = ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium', 'Vivaldi']
      .flatMap((n) => ['/Applications', join(env.HOME ?? '', 'Applications')].map((d) => `${d}/${n}.app/Contents/MacOS/${n}`));
  } else if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    candidates = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe']
      .flatMap((p) => roots.map((r) => join(r, p)));
  } else {
    candidates = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']
      .flatMap((n) => (env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, n)));
  }
  return candidates.find((c) => existsSync(c)) ?? null;
}

/** Open the archive in its own window, without tabs or address bar. Its profile is separate from the user's. */
export function openWindow(browser, url, { profile, compact, detached = false }) {
  const child = spawn(browser, [
    `--app=${url}`,
    `--user-data-dir=${profile}`,
    `--window-size=${compact ? '430,860' : '1120,900'}`,
    '--no-first-run',
    '--no-default-browser-check',
  ], { stdio: 'ignore', detached });
  if (detached) child.unref();
  return child;
}

/** Fallback without a Chromium-family browser: an ordinary tab in the default browser. */
export function openDefault(url) {
  const [command, args] = {
    darwin: ['open', [url]],
    win32: ['rundll32', ['url.dll,FileProtocolHandler', url]],
  }[process.platform] ?? ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log(`Open ${url} in a browser.`));
  child.unref();
}
