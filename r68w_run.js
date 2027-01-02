// R68w: Windows runner headed Chrome -> Dune public dashboard for TaziPay (referenced by SCF submission).
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r68w', run: RUN, ts: new Date().toISOString(), stage: 'init', targets: [] };
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r68w_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
function findBrowser() {
  return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(x => fs.existsSync(x));
}
const TARGETS = [
  { name: 'dune_dash', url: 'https://dune.com/ouvinte5685/tazipay', wait: 80 },
  { name: 'dune_profile', url: 'https://dune.com/ouvinte5685', wait: 30 },
];
async function poke(page) {
  try {
    const ifrs = await page.$$('iframe[src*="challenges.cloudflare.com"]');
    for (const el of ifrs) {
      const b = await el.boundingBox();
      if (b && b.width > 20) {
        const x = b.x + Math.min(b.width * 0.3, 30), y = b.y + b.height / 2;
        await page.mouse.move(x - 25, y - 8, { steps: 3 }); await page.mouse.move(x, y, { steps: 6 });
        await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(400);
      }
    }
  } catch (e) {}
}
(async () => {
  let browser;
  try {
    const puppeteer = require('puppeteer-core');
    const exe = findBrowser();
    console.log('BROWSER', exe);
    browser = await puppeteer.launch({ executablePath: exe, headless: false, defaultViewport: null, protocolTimeout: 300000,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage', '--window-size=1366,900', '--lang=en-US', '--no-first-run', '--no-default-browser-check'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 900 }).catch(() => {});
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch (e) {} });
    for (const t of TARGETS) {
      const rec = { name: t.name, url: t.url, ts: new Date().toISOString() };
      const xhr = [];
      const onResp = async r => { try { const u = r.url(); const ct = r.headers()['content-type'] || ''; if (/json/.test(ct) && xhr.length < 40 && /dune\.com|core\.dune|api/i.test(u)) { if (/api|query|dashboard|result|chart/i.test(u)) { let b = ''; try { b = (await r.text()).slice(0, 8000); } catch (e) {} xhr.push({ s: r.status(), u: u.slice(0, 220), b: b.slice(0, 5000) }); } } } catch (e) {} };
      page.on('response', onResp);
      try {
        const resp = await page.goto(t.url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => { rec.gotoErr = String(e).slice(0, 200); return null; });
        rec.status = resp && resp.status();
        const t0 = Date.now();
        while (Date.now() - t0 < t.wait * 1000) {
          await sleep(2000);
          const title = await page.title().catch(() => '');
          if (/just a moment|attention required|performing security/i.test(title)) { await poke(page); continue; }
          const txt = await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '');
          if (txt && txt.length > 300 && !/performing security verification/i.test(txt)) { await sleep(6000); break; }
        }
        await sleep(3000);
        rec.title = await page.title().catch(() => '');
        rec.final_url = page.url();
        rec.text = (await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '')).slice(0, 30000);
        const html = await page.content().catch(() => '');
        rec.addrs = Array.from(new Set(html.match(/0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}|T[A-Za-z0-9]{33}|G[A-Z2-7]{55}/g) || [])).slice(0, 80);
        rec.xhr = xhr.slice(0, 25);
        console.log('TARGET', t.name, 'status=' + rec.status, 'title=' + rec.title, 'len=' + rec.text.length, 'addr=' + rec.addrs.length, 'xhr=' + xhr.length);
      } catch (e) { rec.err = String(e && e.stack || e).slice(0, 400); console.log('ERR', t.name, rec.err); }
      page.off('response', onResp);
      OUT.targets.push(rec); save();
      await sleep(1500);
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  try { if (browser) await browser.close(); } catch (e) {}
  save();
})();
