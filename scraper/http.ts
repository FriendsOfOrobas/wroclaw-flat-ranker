const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
// OLX's CDN 403s Node's default 'accept: */*' (seen from GitHub runners); a browser-like accept passes.
const DELAY_MS = 1200; // be polite: ~1 req/s per process
let last = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function get(url: string, tries = 3): Promise<string> {
  for (let i = 0; ; i++) {
    const wait = last + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'pl-PL,pl;q=0.9', accept: 'application/json, text/html;q=0.9, */*;q=0.8' } });
      if (res.ok) return await res.text();
      if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status} ${url}`);
      if (i >= tries - 1) throw new Error(`HTTP ${res.status} ${url}`);
    } catch (e) {
      if (i >= tries - 1 || String(e).includes('HTTP 4')) throw e;
    }
    await sleep(2000 * 2 ** i);
  }
}
