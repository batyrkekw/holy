#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { Collector } from '../src/collector.mjs';
import { loadConfig } from '../src/config.mjs';
import { createArchiveServer, isArchive, listen } from '../src/server.mjs';
import { findBrowser, openDefault, openWindow } from '../src/window.mjs';

const { values: options } = parseArgs({
  options: { 'no-window': { type: 'boolean' }, compact: { type: 'boolean' } },
});
const config = loadConfig();
const browser = options['no-window'] ? null : findBrowser(config.browser);
const windowOptions = { profile: config.windowProfile, compact: options.compact };

let silentTicks = 0;
let port;
let server;
for (let candidate = config.port; ; candidate++) {
  if (await isArchive(candidate)) {
    // One archive is enough: show the one that is running.
    const url = `http://127.0.0.1:${candidate}/`;
    console.log(`The archive is already open at ${url}`);
    if (browser) openWindow(browser, url, { ...windowOptions, detached: true });
    else if (!options['no-window']) openDefault(url);
    process.exit(0);
  }
  try {
    // The collector is created only by the process that owns the port, so the ledger has one writer.
    server = createArchiveServer({ snapshot: () => collector.snapshot(), refresh: () => collector.refresh() }, {
      onRequest: () => { silentTicks = 0; },
    });
    port = await listen(server, candidate);
    break;
  } catch (err) {
    if (err.code !== 'EADDRINUSE' || candidate >= config.port + 10) throw err;
  }
}
const collector = new Collector(config);
collector.start();

const url = `http://127.0.0.1:${port}/`;
console.log(`The Forbidden Archive: ${url}`);

let child = null;
function close() {
  collector.stop();
  child?.kill();
  process.exit(0);
}
process.on('SIGINT', close);
process.on('SIGTERM', close);

if (browser) {
  child = openWindow(browser, url, windowOptions);
  child.on('error', (err) => {
    console.error(`Cannot start ${browser}: ${err.message}`);
    openDefault(url);
  });
  child.on('exit', (code) => {
    if (code) {
      console.error(`The window closed with code ${code}. Still serving ${url} (Ctrl+C to stop).`);
      return;
    }
    close();
  });
  // On macOS the browser outlives its last window, so silence from the page also ends the archive.
  // Counted in ticks, not clock time: waking from sleep must not look like minutes of silence.
  setInterval(() => { if (++silentTicks >= 10) close(); }, 30_000);
} else if (!options['no-window']) {
  console.log('No Chrome, Edge, Brave or Chromium found: opening the default browser. Ctrl+C to stop.');
  openDefault(url);
}
