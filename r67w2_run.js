// R67w2: Windows headed Chrome -> Shodan (stronger CF handling) + ViewDNS/SecurityTrails/DNSlytics/CompletedNS history.
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67w2', run: RUN, ts: new Date().toISOString(), stage: 'init', targets: [] };
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67w2_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
function findBrowser() {
  return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(x => fs.existsSync(x));
}
const TARGETS = [
  { name: 'shodan_home', url: 'https://www.shodan.io/', wait: 55, shodan: true },
  { name: 'shodan_secureapi', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('secureapi.tazipay.com'), wait: 55, shodan: true },
  { name: 'shodan_tazipay', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('tazipay.com'), wait: 40, shodan: true },
  { name: 'shodan_tazipay_kw', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('tazipay'), wait: 40, shodan: true },
  { name: 'shodan_systemc', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('systemc.tazipay.com'), wait: 40, shodan: true },
  { name: 'viewdns_iphistory', url: 'https://viewdns.info/iphistory/?domain=tazipay.com', wait: 25 },
  { name: 'viewdns_iphistory_secureapi', url: 'https://viewdns.info/iphistory/?domain=secureapi.tazipay.com', wait: 20 },
  { name: 'securitytrails_history_a', url: 'https://securitytrails.com/domain/tazipay.com/history/a', wait: 25 },
  { name: 'dnslytics', url: 'https://dnslytics.com/domain/tazipay.com', wait: 20 },
  { name: 'completedns', url: 'https://completedns.com/dns-history/?domain=tazipay.com', wait: 20 },
];
async function wiggle(page, ms) {
  try { const vp = page.viewport() || { width: 1366, height: 900 }; for (let i = 0; i < Math.floor(ms / 1500); i++) { await page.mouse.move(200 + Math.random() * (vp.width - 400), 150 + Math.random() * (vp.height - 300), { steps: 5 }); await sleep(300); } } catch (e) {}
}
async function poke(page) {
  try {
    const ifrs = await page.$$('iframe[src*="challenges.cloudflare.com"], iframe[src*="challenge-platform"]');
    for (const el of ifrs) {
      const b = await el.boundingBox();
      if (b && b.width > 12) {
        for (const fx of [0.3, 0.5]) {
          const x = b.x + Math.min(b.width * fx, 30), y = b.y + b.height / 2;
          await page.mouse.move(x - 30, y - 10, { steps: 4 }); await page.mouse.move(x, y, { steps: 8 });
          await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(400);
        }
      }
    }
  } catch (e) {}
  // generic: click center-ish area if a checkbox-like element exists
  try { const cb = await page.$('input[type=checkbox], [role=checkbox]'); if (cb) { const b = await cb.boundingBox(); if (b) { await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); } } } catch (e) {}
}
(async () => {
  let browser;
  try {
    const puppeteer = require('puppeteer-core');
    const exe = findBrowser();
    console.log('BROWSER', exe);
    browser = await puppeteer.launch({ executablePath: exe, headless: false, defaultViewport: null, protocolTimeout: 300000,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage', '--window-size=1366,900', '--lang=en-US', '--no-first-run', '--no-default-browser-check', '--disable-features=IsolateOrigins,site-per-process'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 900 }).catch(() => {});
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36');
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); window.chrome = window.chrome || { runtime: {} }; } catch (e) {} });
    for (const t of TARGETS) {
      const rec = { name: t.name, url: t.url, ts: new Date().toISOString() };
      try {
        const resp = await page.goto(t.url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => { rec.gotoErr = String(e).slice(0, 200); return null; });
        rec.status = resp && resp.status();
        const t0 = Date.now(); let lastPoke = 0;
        while (Date.now() - t0 < t.wait * 1000) {
          await sleep(1500);
          const title = await page.title().catch(() => '');
          const txt = await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '');
          if (/just a moment|attention required|performing security verification/i.test(title + ' ' + txt)) {
            await wiggle(page, 2500);
            if (Date.now() - lastPoke > 9000) { await poke(page); lastPoke = Date.now(); }
            continue;
          }
          if (txt.length > 150) { await sleep(3000); break; }
        }
        rec.title = await page.title().catch(() => '');
        rec.final_url = page.url();
        rec.text = (await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '')).slice(0, 15000);
        rec.ips = Array.from(new Set((rec.text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || []).filter(ip => !/^(?:0|10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(ip)))).slice(0, 80);
        console.log('TARGET', t.name, 'status=' + rec.status, 'title=' + rec.title, 'len=' + rec.text.length, 'ips=' + JSON.stringify(rec.ips.slice(0, 15)));
      } catch (e) { rec.err = String(e && e.stack || e).slice(0, 400); console.log('ERR', t.name, rec.err); }
      OUT.targets.push(rec); save();
      await sleep(1500);
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  try { if (browser) await browser.close(); } catch (e) {}
  save();
})();
