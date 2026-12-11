import { Agent, ProxyAgent, fetch as undiciFetch } from 'undici';
export class Failure extends Error {
  constructor(message: string, public status = 400, public code = 'validation') { super(message); }
}
type Query = Record<string, string | number>;
const liveHost = 'menswearwarehouse.com.au';
const loopback = (hostname: string) => hostname === 'localhost' || hostname === '[::1]' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname);
// Loopback stores always connect directly. A remote store uses STORE_PROXY_URL when set, otherwise a direct connection.
export function storeRoute(base: string, env: NodeJS.ProcessEnv): {route: 'direct' | 'proxy'; proxy?: string} {
  const proxy = env.STORE_PROXY_URL?.trim();
  if (!base || !proxy || loopback(new URL(base).hostname)) return {route: 'direct'};
  return {route: 'proxy', proxy};
}
// Only fixed, uppercase network or TLS error identifiers are shown. Messages and URLs are never included.
export function requestErrorCode(error: unknown) {
  const value = error as {name?: unknown; code?: unknown; cause?: {code?: unknown; name?: unknown}};
  if (value?.name === 'TimeoutError' || value?.cause?.name === 'TimeoutError') return 'TIMEOUT';
  const code = value?.cause?.code ?? value?.code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : 'UNKNOWN';
}
function storeUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Configure an HTTPS WordPress installation URL without credentials or query parameters.');
  }
  return url.href.replace(/\/+$/, '');
}

export class Woo {
  public readonly base: string;
  public readonly canWrite: boolean;
  private lastRead = 0;
  private rateLimitedUntil = 0;
  public readonly route: 'direct' | 'proxy';
  private request: typeof fetch;
  constructor(private env: NodeJS.ProcessEnv, request?: typeof fetch) {
    this.base = env.WOPRO_STORE_URL ? storeUrl(env.WOPRO_STORE_URL) : '';
    const route = storeRoute(this.base, env);
    this.route = route.route;
    const dispatcher = route.proxy ? new ProxyAgent(route.proxy) : new Agent();
    this.request = request ?? (((input: URL, init: RequestInit) => undiciFetch(input, {...init, dispatcher} as never)) as unknown as typeof fetch);
    const hostname = this.base ? new URL(this.base).hostname.replace(/\.$/, '') : '';
    this.canWrite = Boolean(this.base && env.WOPRO_WRITE_URL && this.base === storeUrl(env.WOPRO_WRITE_URL)
      && hostname !== liveHost && hostname !== 'www.' + liveHost);
  }
  async call<T>(path: string, query: Query = {}, method = 'GET', body?: unknown, media?: {data: Buffer; filename: string; mime: string}) {
    if (Date.now() < this.rateLimitedUntil) throw new Failure('Store rate limit reached. Try again later.',429,'rate_limited');
    if (!this.base || !this.env.WOPRO_WC_KEY || !this.env.WOPRO_WC_SECRET) {
      throw new Failure('Configure a store URL and WooCommerce credentials in the backend.', 503, 'configuration');
    }
    if (method !== 'GET' && (!this.canWrite || !this.lastRead || Date.now() - this.lastRead > 3600000)) {
      throw new Failure('Enable the exact staging URL and complete a read connection test first.', 403, 'write_disabled');
    }
    const user = media ? this.env.WOPRO_WP_USER : this.env.WOPRO_WC_KEY;
    const secret = media ? this.env.WOPRO_WP_APP_PASSWORD : this.env.WOPRO_WC_SECRET;
    if (!user || !secret) throw new Failure('Configure a WordPress media account and application password.', 503, 'configuration');
    const url = new URL(this.base + '/wp-json/' + (media ? 'wp/v2/' : 'wc/v3/') + path);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
    const headers = new Headers({Authorization: 'Basic ' + Buffer.from(user + ':' + secret).toString('base64')});
    if (media) {
      headers.set('Content-Type', media.mime);
      headers.set('Content-Disposition', 'attachment; filename="' + media.filename + '"');
    } else if (body !== undefined) headers.set('Content-Type', 'application/json');
    let response: Response;
    try {
      response = await this.request(url, {
        method, headers, redirect: 'error', signal: AbortSignal.timeout(25000),
        body: media ? new Uint8Array(media.data) : JSON.stringify(body),
      });
    } catch (error) {
      throw new Failure(`Store request failed (${this.route}, ${requestErrorCode(error)}). Check HTTPS and connectivity.`, 502, 'temporary');
    }
    if (!response.ok) {
      const status = response.status;
      if (status === 401 || status === 403) throw new Failure('The store rejected these credentials or permissions.', status, 'permission');
      if (status === 404) throw new Failure('The store resource is unavailable.', 404, 'not_found');
      if (status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        if (retryAfter) {
          const seconds = Number(retryAfter);
          const delay = Number.isFinite(seconds) ? seconds*1000 : Date.parse(retryAfter)-Date.now();
          if (Number.isFinite(delay)) this.rateLimitedUntil = Date.now() + Math.min(3600000,Math.max(0,delay));
        }
        throw new Failure('Store rate limit reached. Try again later.',429,'rate_limited');
      }
      if (status === 400 || status === 409) throw new Failure('WooCommerce rejected the data. Review SKUs, prices, and store mappings.', status, 'woo_validation');
      throw new Failure('The store returned an unexpected error.', 502, 'temporary');
    }
    try {
      return {data: await response.json() as T, pages: Number(response.headers.get('X-WP-TotalPages') ?? 1)};
    } catch {
      throw new Failure('The store response was not valid JSON.', 502, 'temporary');
    }
  }
  async test() {
    await this.call('products', {per_page: 1});
    this.lastRead = Date.now();
    return {store: this.base, read: true, writesConfigured: this.canWrite, checkedAt: new Date().toISOString()};
  }
  async all<T>(path: string, query: Query = {}) {
    const result: T[] = [];
    for (let page = 1; page <= 100; page++) {
      const response = await this.call<T[]>(path, {...query, per_page: 100, page});
      if (!Array.isArray(response.data)) throw new Failure('Unexpected catalog response.', 502, 'temporary');
      result.push(...response.data);
      if (page >= response.pages) return result;
    }
    throw new Failure('Catalog response exceeded the supported page limit.', 502, 'temporary');
  }
  async bySku(sku: string) {
    return this.all<{id: number; sku: string; parent_id?: number; meta_data?: {key: string; value: string}[]}>('products', {sku, status: 'any'});
  }
}

