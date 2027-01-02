// R68w2: Windows runner headed Chrome -> Dune TazipayWeb-Application dashboard + public query pages.
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r68w2', run: RUN, ts: new Date().toISOString(), stage: 'init', targets: [] };
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r68w2_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
function findBrowser() {
  return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(x => fs.existsSync(x));
}
const TARGETS = [
  { name: 'dune_webapp_dash', url: 'https://dune.com/ouvinte5685/tazipayweb-application', wait: 70 },
  { name: 'q_recent_tx', url: 'https://dune.com/queries/8286955', wait: 35 },
  { name: 'q_volume_chain', url: 'https://dune.com/queries/8265954', wait: 25 },
  { name: 'q_volume_token', url: 'https://dune.com/queries/8280172', wait: 25 },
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
      const onResp = async r => { try { const u = r.url(); const ct = r.headers()['content-type'] || ''; if (/json/.test(ct) && xhr.length < 50 && /dune\.com\/public\/graphql|dune\.com\/api/i.test(u)) { let b = ''; try { b = (await r.text()).slice(0, 20000); } catch (e) {} xhr.push({ s: r.status(), u: u.slice(0, 200), b: b.slice(0, 16000) }); } } catch (e) {} };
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
        rec.text = (await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '')).slice(0, 60000);
        const html = await page.content().catch(() => '');
        rec.addrs = Array.from(new Set(html.match(/0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}|T[A-Za-z0-9]{33}|G[A-Z2-7]{55}/g) || [])).slice(0, 200);
        rec.xhr = xhr.slice(0, 30);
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
