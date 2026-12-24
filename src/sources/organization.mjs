import { getJson } from './http.mjs';

const BASE = 'https://api.anthropic.com/v1/organizations';
const API_VERSION = '2026-10-21';
const DAY = 86_400_000;
const MAX_PAGES = 20;

/**
 * SOURCE: API usage, cost and configured rate limits of a Claude Console organization.
 * Admin API over plain HTTP: the usage and cost reports have no SDK binding.
 * `usage_report` is used rather than the newer analytics endpoint because it lags by about
 * 30 minutes instead of 4 to 24 hours. Buckets are UTC and appear only once they have ended.
 */
export class OrganizationSource {
  constructor({ adminKey }, { fetchImpl } = {}) {
    this.adminKey = adminKey;
    this.fetchImpl = fetchImpl;
  }

  async refresh(now = Date.now()) {
    if (!this.adminKey) {
      return { status: 'unconfigured', detail: 'Set ANTHROPIC_ADMIN_KEY (sk-ant-admin...) to read organization usage' };
    }
    const midnight = Math.floor(now / DAY) * DAY;
    const monthAgo = new Date(midnight - 30 * DAY).toISOString();
    // Sequential, so that a rejected key costs one request rather than four.
    const daily = await this.#pages('/usage_report/messages', { starting_at: monthAgo, bucket_width: '1d', limit: 31 });
    const hourly = await this.#pages('/usage_report/messages', {
      starting_at: new Date(midnight).toISOString(), bucket_width: '1h', limit: 24,
    });
    const costs = await this.#optional(() => this.#pages('/cost_report', { starting_at: monthAgo, bucket_width: '1d', limit: 31 }));
    const limits = await this.#optional(() => this.#pages('/rate_limits', {}));

    const days = daily.map((b) => ({ start: Date.parse(b.starting_at), ...sumUsage(b.results) }));
    const failed = [costs.error && `cost: ${costs.error}`, limits.error && `rate limits: ${limits.error}`].filter(Boolean);
    return {
      status: failed.length ? 'partial' : 'ok',
      detail: failed.length ? `Not available (${failed.join('; ')})` : 'Organization reports read',
      today: hourly.length ? { ...addUsage(hourly.map((b) => sumUsage(b.results))), through: lastEnd(hourly) } : null,
      month: { ...addUsage(days), through: daily.length ? lastEnd(daily) : null },
      days,
      // Amounts are decimal strings in cents.
      costUsd: costs.data
        ? costs.data.flatMap((b) => b.results).reduce((sum, r) => sum + Number(r.amount), 0) / 100
        : null,
      rateLimits: limits.data
        ? limits.data.filter((l) => l.group?.type === 'model_group').map((l) => ({
            name: l.group.display_name ?? l.models?.[0] ?? 'Unknown',
            limits: Object.fromEntries(l.limits.map(({ type, value }) => [type, value])),
          }))
        : null,
    };
  }

  async #optional(read) {
    try {
      return { data: await read() };
    } catch (err) {
      return { data: null, error: err.message };
    }
  }

  async #pages(path, params) {
    const rows = [];
    let page = null;
    for (let n = 0; n < MAX_PAGES; n++) {
      const query = new URLSearchParams(params);
      if (page) query.set('page', page);
      const body = await getJson(`${BASE}${path}?${query}`, {
        headers: { 'x-api-key': this.adminKey, 'anthropic-version': API_VERSION },
        fetchImpl: this.fetchImpl,
      });
      rows.push(...body.data);
      page = body.next_page;
      if (!page) return rows;
    }
    throw new Error(`${path} returned more than ${MAX_PAGES} pages`);
  }
}

const lastEnd = (buckets) => Math.max(...buckets.map((b) => Date.parse(b.ending_at)));

function sumUsage(results) {
  let input = 0;
  let output = 0;
  for (const r of results) {
    input += r.uncached_input_tokens + r.cache_read_input_tokens
      + r.cache_creation.ephemeral_1h_input_tokens + r.cache_creation.ephemeral_5m_input_tokens;
    output += r.output_tokens;
  }
  return { input, output, total: input + output };
}

const addUsage = (parts) => parts.reduce(
  (sum, p) => ({ input: sum.input + p.input, output: sum.output + p.output, total: sum.total + p.total }),
  { input: 0, output: 0, total: 0 },
);
