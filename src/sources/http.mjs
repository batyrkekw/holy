import { APP_ID, APP_VERSION } from '../config.mjs';

/** GET JSON, turning every failure into one readable sentence. */
export async function getJson(url, { headers = {}, fetchImpl = fetch } = {}) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: 'application/json', 'user-agent': `${APP_ID}/${APP_VERSION}`, ...headers },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const { host } = new URL(url);
    if (err.name === 'TimeoutError') throw new Error(`${host} did not answer within 15 s`);
    throw new Error(`Cannot reach ${host} (${err.cause?.code ?? err.message})`);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const error = new Error(`HTTP ${response.status}${body?.error?.message ? `: ${body.error.message}` : ''}`);
    error.status = response.status;
    throw error;
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${new URL(url).host} sent an unreadable answer`);
  }
}
