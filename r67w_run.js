// R67w: Windows runner headed Chrome -> Shodan / Censys Platform / ZoomEye / Netlas / FOFA web from Azure egress.
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67w', run: RUN, ts: new Date().toISOString(), stage: 'init', targets: [] };
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67w_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
function findBrowser() {
  return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(x => fs.existsSync(x));
}
const TARGETS = [
  { name: 'shodan_secureapi', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('secureapi.tazipay.com'), wait: 40 },
  { name: 'shodan_tazipay', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('tazipay.com'), wait: 30 },
  { name: 'shodan_systemc', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('systemc.tazipay.com'), wait: 30 },
  { name: 'shodan_tazipay_kw', url: 'https://www.shodan.io/search?query=' + encodeURIComponent('tazipay'), wait: 30 },
  { name: 'censys_host_fp', url: 'https://platform.censys.io/search?q=' + encodeURIComponent('host.services.cert.fingerprint_sha256="71b03b95428cabe1b366de896a86cf624b529eb647335b78ebebb02bf5668f3b"'), wait: 30 },
  { name: 'censys_live_fp', url: 'https://platform.censys.io/search?q=' + encodeURIComponent('services.tls.certificates.leaf_data.fingerprint_sha256:71b03b95428cabe1b366de896a86cf624b529eb647335b78ebebb02bf5668f3b'), wait: 30 },
  { name: 'zoomeye_secureapi', url: 'https://www.zoomeye.ai/searchResult?q=' + encodeURIComponent('secureapi.tazipay.com'), wait: 20 },
  { name: 'zoomeye_cert', url: 'https://www.zoomeye.ai/searchResult?q=' + encodeURIComponent('cert:"tazipay.com"'), wait: 20 },
  { name: 'netlas_cert', url: 'https://app.netlas.io/responses/?q=' + encodeURIComponent('certificate.sha256:"71b03b95428cabe1b366de896a86cf624b529eb647335b78ebebb02bf5668f3b"') + '&indices=', wait: 25 },
  { name: 'fofa_web_certdom', url: 'https://fofa.info/result?qbase64=' + Buffer.from('cert.domain="tazipay.com"').toString('base64'), wait: 25 },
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
      const onResp = async r => { try { const u = r.url(); const ct = r.headers()['content-type'] || ''; if (/json|javascript/.test(ct) && xhr.length < 40 && /shodan|censys|zoomeye|netlas|fofa/i.test(u)) { if (/search|query|result|api|host/i.test(u)) { let b = ''; try { b = (await r.text()).slice(0, 4000); } catch (e) {} xhr.push({ s: r.status(), u: u.slice(0, 200), b: b.slice(0, 1200) }); } } } catch (e) {} };
      page.on('response', onResp);
      try {
        const resp = await page.goto(t.url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => { rec.gotoErr = String(e).slice(0, 200); return null; });
        rec.status = resp && resp.status();
        const t0 = Date.now();
        while (Date.now() - t0 < t.wait * 1000) {
          await sleep(2000);
          const title = await page.title().catch(() => '');
          if (/just a moment|attention required/i.test(title)) { await poke(page); continue; }
          const txt = await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '');
          if (txt && txt.length > 200 && !/performing security verification/i.test(txt)) { if (Date.now() - t0 > 8000) break; }
        }
        await sleep(2500);
        rec.title = await page.title().catch(() => '');
        rec.final_url = page.url();
        rec.text = (await page.evaluate(() => document.body ? document.body.innerText : '').catch(() => '')).slice(0, 12000);
        rec.ips = Array.from(new Set((rec.text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || []).filter(ip => !/^(?:0|10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(ip)))).slice(0, 60);
        rec.xhr = xhr.slice(0, 15);
        console.log('TARGET', t.name, 'status=' + rec.status, 'title=' + rec.title, 'len=' + rec.text.length, 'ips=' + JSON.stringify(rec.ips.slice(0, 12)));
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
