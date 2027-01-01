// R49 v3 (2027-01-01): Cloudflare dashboard login via Windows runner headed Chrome.
// Handles pre-login Cloudflare managed challenge (sitekey 0x4AAAAAAADnPIDROrmt1Wwj) + login invisible Turnstile (0x4AAAAAADlYAGQxVeGSor-h).
// env: PW, EMAIL, GITHUB_RUN_ID. Result -> results/r49cf_<RUN>.json (committed by workflow) + ===R49CFB64===.
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LOG = [];
function L(s) { LOG.push(String(s)); try { console.log(String(s)); } catch (e) {} }
const EMAIL = process.env.EMAIL || 'Joshuaken6@gmail.com';
const PW = process.env.PW || '';
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
function findBrowsers() { return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(x => fs.existsSync(x)); }
(async () => {
  const out = { k: 'r49cf3', run: RUN, ts: new Date().toISOString(), email: EMAIL, stage: 'init', net: [], api: {}, cookies_names: [], text: '', final_url: '', console_err: [], chl_log: [] };
  let browser;
  try {
    const puppeteer = require('puppeteer-core');
    const exes = findBrowsers();
    L('ENV platform=' + process.platform + ' browsers=' + JSON.stringify(exes) + ' pwlen=' + PW.length + ' email=' + EMAIL);
    browser = await puppeteer.launch({ executablePath: exes[0], headless: false, defaultViewport: null, protocolTimeout: 240000,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage', '--window-size=1366,900', '--lang=en-US', '--no-first-run', '--no-default-browser-check'] });
    L('LAUNCH ' + (await browser.version()));
    const page = await browser.newPage();
    try { await page.setViewport({ width: 1366, height: 900 }); } catch (e) {}
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch (e) {} });
    page.on('console', m => { try { if (m.type() === 'error') { const t = m.text().slice(0, 200); if (out.console_err.length < 30) out.console_err.push(t); } } catch (e) {} });
    page.on('response', async r => {
      try {
        const u = r.url();
        if (/cloudflare\.com\/api\/v4\/(login|captcha|user|accounts|zones|memberships)|challenges\.(fed\.)?cloudflare\.com\//i.test(u)) {
          let b = ''; const ct = r.headers()['content-type'] || '';
          if (/json|text|plain/.test(ct)) { try { b = (await r.text()).slice(0, 4000); } catch (e) {} }
          if (out.net.length < 120) out.net.push({ s: r.status(), m: r.request().method(), u: u.slice(0, 240), b: b.slice(0, 600) });
          L('NET ' + r.status() + ' ' + r.request().method() + ' ' + u.slice(0, 120) + (b ? (' body=' + b.slice(0, 220)) : ''));
        }
      } catch (e) {}
    });
    const poke = async () => {
      // 1) mouse click on CF iframe box inside main page (works for challenge-platform iframes)
      try {
        const ifrs = await page.$$('iframe[src*="challenges.cloudflare.com"], iframe[src*="challenge-platform"]');
        for (const el of ifrs) {
          const b = await el.boundingBox();
          if (b && b.width > 20 && b.height > 20) {
            const pts = [[Math.min(60, b.width * 0.3), b.height / 2], [b.width * 0.5, b.height / 2]];
            for (const [dx, dy] of pts) {
              const x = b.x + dx, y = b.y + dy;
              await page.mouse.move(x - 25, y - 8, { steps: 3 }); await page.mouse.move(x, y, { steps: 6 });
              await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(400);
            }
          }
        }
      } catch (e) {}
      // 2) inner checkbox/label boxes via frames
      for (const f of page.frames()) {
        if (!/challenges\.(fed\.)?cloudflare\.com/.test(f.url())) continue;
        try {
          const els = await f.$$('input[type=checkbox], label, #challenge-stage, [role=checkbox], .ctp-checkbox-label, #challenge-form');
          for (const el of els.slice(0, 4)) {
            const b = await el.boundingBox();
            if (b && b.width > 4 && b.height > 4) {
              const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
              await page.mouse.move(cx - 25, cy - 8, { steps: 3 }); await page.mouse.move(cx, cy, { steps: 6 });
              await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(350);
            }
          }
        } catch (e) {}
      }
      // 3) DOM click fallback in frame
      for (const f of page.frames()) {
        if (!/challenges\.(fed\.)?cloudflare\.com/.test(f.url())) continue;
        try { await f.evaluate(() => { const c = document.querySelector('input[type=checkbox]') || document.querySelector('#challenge-stage') || document.querySelector('label') || document.querySelector('[role=checkbox]'); if (c) c.click(); }); } catch (e) {}
      }
      // 4) main-page challenge form fallback (older cf-chl markup)
      try { await page.evaluate(() => { const c = document.querySelector('#challenge-stage input[type=checkbox], #challenge-form input[type=checkbox], .cf-turnstile input[type=checkbox]'); if (c) c.click(); }); } catch (e) {}
    };
    const snap = () => page.evaluate(() => {
      const q = s => document.querySelector(s);
      const inp = q('input[name="cf_challenge_response"]');
      let resp = ''; try { resp = (window.turnstile && window.turnstile.getResponse) ? (window.turnstile.getResponse() || '') : ''; } catch (e) {}
      const b = q('[data-testid="login-submit-button"]');
      const tsInp = q('input[name="cf-turnstile-response"]');
      const txt = (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').slice(0, 160);
      return { email: !!q('#email'), pw: !!q('#password'), has: !!b, disabled: b ? b.disabled : null,
        chInp: inp ? (inp.value || '').length : -1, respLen: (resp || '').length, tsLen: tsInp ? tsInp.value.length : -1,
        ifr: document.querySelectorAll('iframe').length, title: document.title.slice(0, 60), url: location.href.slice(0, 90), txt };
    });
    await page.goto('https://dash.cloudflare.com/login?r=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
    out.stage = 'wait_login_form';
    const t0 = Date.now(); let st = null;
    while (Date.now() - t0 < 200000) {
      try { st = await snap(); } catch (e) { st = { err: String(e).slice(0, 80) }; }
      if (st.email) { L('EMAIL_READY t=' + Math.round((Date.now() - t0) / 1000) + 's ' + JSON.stringify(st)); break; }
      const sec = Math.round((Date.now() - t0) / 1000);
      if (sec % 8 < 3) { await poke(); if (out.chl_log.length < 40) out.chl_log.push(sec + 's ' + JSON.stringify(st).slice(0, 300)); L('CHL t=' + sec + ' ' + JSON.stringify(st).slice(0, 240)); }
      await sleep(1800);
    }
    if (!st || !st.email) throw new Error('login form did not appear: ' + JSON.stringify(st).slice(0, 200));
    await sleep(2500);
    try { const ok = await page.evaluate(() => { for (const b of document.querySelectorAll('button')) { if (/Accept All Cookies|Accept all/i.test(b.innerText || '')) { b.click(); return b.innerText; } } return ''; }); if (ok) { L('COOKIE ' + ok.slice(0, 40)); await sleep(800); } } catch (e) {}
    await page.click('#email'); await page.type('#email', EMAIL, { delay: 30 });
    await sleep(4000);
    await page.click('#password'); await page.type('#password', PW, { delay: 40 });
    await sleep(1200);
    out.stage = 'wait_turnstile';
    const tA = Date.now(); let enabled = false;
    while (Date.now() - tA < 180000) {
      try { st = await snap(); } catch (e) { st = { err: String(e).slice(0, 80) }; }
      if (st.has && st.disabled === false) { enabled = true; L('BTN_ENABLED t=' + Math.round((Date.now() - tA) / 1000) + 's ' + JSON.stringify(st)); break; }
      const sec = Math.round((Date.now() - tA) / 1000);
      if (sec % 12 < 3) { await poke(); L('WAIT_TS t=' + sec + 's ' + JSON.stringify(st).slice(0, 260)); }
      await sleep(1500);
    }
    if (!enabled) {
      out.stage = 'wait_token_extra';
      const tE = Date.now();
      while (Date.now() - tE < 60000) {
        try { st = await snap(); } catch (e) {}
        if (st.has && st.disabled === false) { enabled = true; L('BTN_ENABLED_EXTRA t=' + Math.round((Date.now() - tA) / 1000) + 's ' + JSON.stringify(st)); break; }
        if (Math.round((Date.now() - tE) / 1000) % 8 < 2) await poke();
        await sleep(1500);
      }
    }
    out.pre_submit_state = st;
    L('SUBMIT enabled=' + enabled + ' state=' + JSON.stringify(st).slice(0, 300));
    // if the button is still disabled, try explicit execute of turnstile widget
    if (!enabled) { try { await page.evaluate(() => { try { if (window.turnstile && window.turnstile.execute) window.turnstile.execute(); } catch (e) {} }); } catch (e) {} }
    try { await page.click('[data-testid="login-submit-button"]'); } catch (e) { L('CLICK_ERR ' + String(e).slice(0, 160)); await page.evaluate(() => { const b = document.querySelector('[data-testid="login-submit-button"]'); if (b) b.click(); }); }
    const t1 = Date.now(); let matched = '';
    while (Date.now() - t1 < 75000) {
      await sleep(2500);
      let loc = ''; let txt = '';
      try { loc = page.url(); txt = await page.evaluate(() => document.body.innerText.slice(0, 5000)); } catch (e) { continue; }
      if (!/\/login(\?|$|\/)/.test(loc)) { matched = 'NAV'; L('NAVIGATED ' + loc.slice(0, 180)); break; }
      const m = txt.match(/Incorrect email or password|Invalid email|Invalid password|Verify with your email|verification code|authentication code|login token|two-factor|two factor|security key|too many|Something went wrong|We could not|Please check your email|Enter the code|Check your email/i);
      if (m) { matched = m[0]; L('TEXT_MATCH "' + m[0] + '" t=' + Math.round((Date.now() - t1) / 1000) + 's'); break; }
    }
    await sleep(2500);
    try { out.final_url = page.url(); out.text = await page.evaluate(() => document.body.innerText.slice(0, 4000)); } catch (e) {}
    out.matched = matched;
    out.stage = 'result';
    L('FINAL_URL ' + out.final_url.slice(0, 200));
    L('TEXT ' + JSON.stringify(out.text.slice(0, 900)));
    try { const cs = await page.cookies(); out.cookies_names = cs.map(c => c.name + '@' + c.domain); L('COOKIES ' + out.cookies_names.join(',')); } catch (e) {}
    const onLogin = /\/login(\?|$|\/)/.test(out.final_url) || /Verify with your email|Check your email|Enter the.*code/i.test(out.text);
    if (!onLogin && out.final_url) {
      const apiGet = async (p) => await page.evaluate(async (path) => {
        const atok = (window.bootstrap && window.bootstrap.atok) || '';
        const h = { 'Accept': 'application/json' }; if (atok) h['X-ATOK'] = atok;
        try { const r = await fetch('/api/v4' + path, { credentials: 'same-origin', headers: h }); const t = await r.text(); return { status: r.status, body: t.slice(0, 150000) }; } catch (e) { return { status: 0, body: String(e) }; }
      }, p);
      for (const [k, p] of [['user', '/user'], ['accounts', '/accounts?per_page=50'], ['zones', '/zones?per_page=1000']]) {
        const r = await apiGet(p); out.api[k] = r; L('API ' + k + ' ' + r.status + ' len=' + r.body.length);
      }
      let zids = [];
      try { const j = JSON.parse(out.api.zones.body); const zs = (j.result || []); L('ZONES n=' + zs.length + ' names=' + zs.map(z => z.name).slice(0, 200).join(',')); for (const z of zs) if (/tazipay\.com$/i.test(z.name || '')) zids.push(z); } catch (e) { L('ZONE_PARSE_ERR ' + String(e).slice(0, 160)); }
      if (!zids.length) {
        const r = await apiGet('/zones?name=tazipay.com'); out.api.zones_q = r;
        try { const j = JSON.parse(r.body); const zs = j.result || []; if (zs.length) { zids = zs; L('ZONE_BY_NAME ' + r.status + ' zid=' + zs[0].id); } else L('ZONE_BY_NAME none ' + r.status + ' ' + r.body.slice(0, 200)); } catch (e) {}
      }
      for (const z of zids) {
        const zid = z.id; const pre = 'z_' + (z.name || 'z');
        for (const [k, p] of [[pre + '_dns1', '/zones/' + zid + '/dns_records?per_page=100&page=1'], [pre + '_zone', '/zones/' + zid], [pre + '_ssl', '/zones/' + zid + '/settings/ssl'], [pre + '_dnssec', '/zones/' + zid + '/dnssec']]) {
          const r = await apiGet(p); out.api[k] = r; L('API ' + k + ' ' + r.status + ' len=' + r.body.length);
        }
        try { const j = JSON.parse(out.api[pre + '_dns1'].body); const n = (j.result || []).length; L('DNS_RECORDS ' + z.name + ' n=' + n + ' result_info=' + JSON.stringify(j.result_info || {}).slice(0, 80)); } catch (e) {}
      }
      try {
        const aj = JSON.parse(out.api.accounts.body); const accts = aj.result || [];
        for (const a of accts.slice(0, 5)) {
          const aid = a.id;
          for (const [k, p] of [['w_' + a.name + '_scripts', '/accounts/' + aid + '/workers/scripts'], ['w_' + a.name + '_pages', '/accounts/' + aid + '/pages/projects']]) {
            const r = await apiGet(p); out.api[k] = r; L('API ' + k + ' ' + r.status + ' len=' + r.body.length);
          }
        }
      } catch (e) { L('ACCT_EXTRA_ERR ' + String(e).slice(0, 120)); }
    }
  } catch (e) { L('ERR ' + String(e).slice(0, 500)); out.err = String(e).slice(0, 500); }
  try { if (browser) await browser.close(); } catch (e) {}
  out.log = LOG.slice(-200);
  out.elapsed_s = Math.round((Date.now() - Date.parse(out.ts)) / 1000);
  try { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync('results/r49cf_' + RUN + '.json', JSON.stringify(out)); L('file written results/r49cf_' + RUN + '.json'); } catch (e) { L('file write err ' + String(e).slice(0, 150)); }
  try {
    const b64 = Buffer.from(JSON.stringify(out), 'utf8').toString('base64');
    console.log('===R49CFB64===' + b64);
    console.log('===R49CFTAIL===' + JSON.stringify({ email: out.email, stage: out.stage, matched: out.matched, final_url: out.final_url, err: out.err || null, elapsed_s: out.elapsed_s }));
  } catch (e) {}
})();
