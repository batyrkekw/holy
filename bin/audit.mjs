#!/usr/bin/env node
/** Consult every source once and print what it can and cannot give on this machine. */
import { isArchive } from '../src/server.mjs';
import { Collector } from '../src/collector.mjs';
import { loadConfig } from '../src/config.mjs';

const config = loadConfig();
let state;
if (await isArchive(config.port)) {
  state = await (await fetch(`http://127.0.0.1:${config.port}/api/state`)).json(); // The running archive owns the ledger.
} else {
  state = await new Collector(config).refresh();
}
const number = (n) => (n == null ? 'N/A' : n.toLocaleString('en-US'));
const percent = (w) => (w?.usedPercent == null ? 'N/A' : `${w.usedPercent}% used, resets ${new Date(w.resetsAt).toLocaleString()}`);

const titles = {
  local: 'Local transcripts',
  limits: 'Subscription limits',
  organization: 'API organization',
  service: 'Service status',
};
for (const [key, title] of Object.entries(titles)) console.log(`${title.padEnd(20)} ${state[key].status.padEnd(13)} ${state[key].detail}`);

console.log();
for (const span of ['session', 'today', 'week', 'month', 'all']) {
  const t = state.local.stats?.spans[span].totals;
  console.log(`${span.padEnd(8)} input ${number(t?.input).padStart(14)}  output ${number(t?.output).padStart(12)}  requests ${number(t?.requests).padStart(7)}`);
}
console.log(`\n5-hour window  ${percent(state.limits.windows?.five_hour)}\n7-day window   ${percent(state.limits.windows?.seven_day)}`);
process.exit(0);
