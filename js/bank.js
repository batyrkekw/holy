// Bank access lives behind this one interface. The app never talks to a bank any other way.
//
// To add a bank once it opens an official API for personal accounts, implement an adapter:
//
//   {
//     id: 'kaspi', name: 'Kaspi',
//     official: true,                       // documented, bank-approved API only
//     async verify() -> boolean,            // a live, authorised round trip, not a stored flag
//     async authorise(),                    // the bank's own consent page (OAuth); never a password form here
//     async fetchOperations({ since }) -> [{ date:'YYYY-MM-DD', amount: signedTiyn, title, op, note }]
//   }
//
// fetchOperations returns the same row shape as js/import.js, so rows go through the same
// classification, duplicate check, preview and undo as a file. Tokens must stay on a small
// server of your own (see README): a browser app cannot keep a client secret.
//
// Never add: login or password fields, SMS codes, card data, or reading the bank's web cabinet.

const kaspi = {
  id: 'kaspi',
  name: 'Kaspi',
  official: false,
  reason: 'No public Kaspi API for reading a personal account was known when this version was built, so there is nothing to connect to yet.',
  async verify() { return false; },
};

export const adapters = { kaspi };

/**
 * connected: an official adapter answered a live check in this session.
 * manual:    operations were typed in or imported from files.
 * none:      no real data yet. Sample data does not count.
 */
export async function connectionStatus(state, adapter = adapters.kaspi) {
  if (adapter.official) { try { if (await adapter.verify()) return 'connected'; } catch { /* treated as not connected */ } }
  return offlineStatus(state);
}
export const offlineStatus = state => (state.tx.some(t => t.source !== 'sample') ? 'manual' : 'none');
export const STATUS = {
  connected: { label: 'Connected', text: 'Live through the bank’s official API.' },
  manual: { label: 'Manual Import', text: 'Operations come from you: typed in or read from files.' },
  none: { label: 'Not Connected', text: 'No operations yet. Add one or import a statement.' },
};
