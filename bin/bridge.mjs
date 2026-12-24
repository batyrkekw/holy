#!/usr/bin/env node
import { bridgeStatus, installBridge, uninstallBridge } from '../src/bridge/install.mjs';
import { loadConfig } from '../src/config.mjs';

const config = loadConfig();
const action = process.argv[2];
try {
  if (action === 'install') {
    const { backup, original } = installBridge(config);
    console.log(`Bridge installed in ${config.claudeSettings}`);
    if (backup) console.log(`Previous settings saved to ${backup}`);
    console.log(original ? 'Your existing status line is kept and still shown.' : 'You had no status line; a short one is shown now.');
    console.log('Limits appear after the next response in an interactive Claude Code session.');
  } else if (action === 'uninstall') {
    const { removed, original } = uninstallBridge(config);
    console.log(!removed ? 'The bridge is not installed.' : original ? 'Bridge removed, your status line restored.' : 'Bridge removed.');
  } else if (action === 'status') {
    const { installed, error } = bridgeStatus(config);
    console.log(error ?? (installed ? 'Installed' : 'Not installed'));
  } else {
    console.error('Usage: node bin/bridge.mjs install | uninstall | status');
    process.exitCode = 2;
  }
} catch (err) {
  console.error(`Nothing was changed. ${config.claudeSettings}: ${err.message}`);
  process.exitCode = 1;
}
