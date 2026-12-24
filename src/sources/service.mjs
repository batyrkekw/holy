import { getJson } from './http.mjs';

const URL_SUMMARY = 'https://status.claude.com/api/v2/summary.json';
const WATCHED = [
  { key: 'api', match: /^Claude API/ },
  { key: 'code', match: /^Claude Code$/ },
  { key: 'web', match: /^claude\.ai$/ },
];

/** SOURCE: public service health from Anthropic's status page. */
export class ServiceSource {
  constructor({ fetchImpl } = {}) {
    this.fetchImpl = fetchImpl;
  }

  async refresh() {
    const summary = await getJson(URL_SUMMARY, { fetchImpl: this.fetchImpl });
    const components = WATCHED.flatMap(({ key, match }) => {
      const found = summary.components?.find((c) => match.test(c.name));
      return found ? [{ key, name: found.name, status: found.status }] : [];
    });
    return {
      status: 'ok',
      detail: summary.status?.description ?? 'Status page read',
      components,
      incidents: (summary.incidents ?? []).map(({ name, impact, status }) => ({ name, impact, status })),
    };
  }
}
