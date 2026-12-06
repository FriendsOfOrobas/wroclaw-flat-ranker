const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const DELAY_MS = 1200; // be polite: ~1 req/s per process
let last = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// OLX's CDN 403s GitHub runners unless `accept` is exactly what its own frontend sends (probed 2026-12-06).
export async function get(url: string, accept = 'text/html,application/xhtml+xml', tries = 3): Promise<string> {
  for (let i = 0; ; i++) {
    const wait = last + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'pl-PL,pl;q=0.9', accept } });
      if (res.ok) return await res.text();
      if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status} ${url}`);
      if (i >= tries - 1) throw new Error(`HTTP ${res.status} ${url}`);
    } catch (e) {
      if (i >= tries - 1 || String(e).includes('HTTP 4')) throw e;
    }
    await sleep(2000 * 2 ** i);
  }
}
