// R49: Google sign-in (headed Chrome) -> Gmail atom -> DigitalOcean login device_verification OTP -> read droplets.
// env: EMAIL, PW (| separated google pw candidates), DPW, GITHUB_RUN_ID
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LOG = [];
function L(s) { LOG.push(String(s)); try { console.log(String(s)); } catch (e) {} }
const EMAIL = process.env.EMAIL || 'Joshuaken6@gmail.com';
const PWS = (process.env.PW || '').split('|').filter(Boolean);
const DPW = process.env.DPW || '';
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
function findBrowsers() { return ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(x => fs.existsSync(x)); }
const six = t => { const m = String(t).match(/\b(\d{6})\b/); return m ? m[1] : ''; };
(async () => {
  const out = { k: 'r49g', run: RUN, ts: new Date().toISOString(), email: EMAIL, stage: 'init', google: { tries: [] }, gmail: {}, do: {}, console_err: [] };
  let browser;
  try {
    const puppeteer = require('puppeteer-core');
    const exes = findBrowsers();
    L('ENV platform=' + process.platform + ' browsers=' + JSON.stringify(exes) + ' pws=' + PWS.length + ' dpwlen=' + DPW.length);
    browser = await puppeteer.launch({ executablePath: exes[0], headless: false, defaultViewport: null, protocolTimeout: 240000,
      args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage', '--window-size=1366,900', '--lang=en-US', '--no-first-run', '--no-default-browser-check'] });
    const page = await browser.newPage();
    try { await page.setViewport({ width: 1366, height: 900 }); } catch (e) {}
    await page.evaluateOnNewDocument(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch (e) {} });
    page.on('console', m => { try { if (m.type() === 'error' && out.console_err.length < 20) out.console_err.push(m.text().slice(0, 160)); } catch (e) {} });
    const txt = async (p) => { try { return await p.evaluate(() => document.body.innerText.slice(0, 1500)); } catch (e) { return ''; } };

    // ---- A. Google sign-in ----
    out.stage = 'google';
    await page.goto('https://accounts.google.com/signin/v2/identifier?hl=en&flowName=GlifWebSignIn&flowEntry=ServiceLogin', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(3500);
    let emailSel = 'input[type=email]';
    try { await page.waitForSelector(emailSel, { timeout: 20000 }); } catch (e) { emailSel = 'input[name=identifier]'; await page.waitForSelector(emailSel, { timeout: 10000 }); }
    await page.type(emailSel, EMAIL, { delay: 35 });
    await sleep(300);
    await page.click('#identifierNext').catch(async () => { await page.keyboard.press('Enter'); });
    await sleep(4500);
    out.google.after_email_url = page.url(); out.google.after_email_text = (await txt(page)).slice(0, 500);
    L('G after_email ' + page.url().slice(0, 120) + ' text=' + out.google.after_email_text.replace(/\n+/g, ' | ').slice(0, 160));
    for (let i = 0; i < PWS.length; i++) {
      const pw = PWS[i]; const at = { i, pwlen: pw.length };
      try {
        await page.waitForSelector('input[type=password]', { timeout: 15000 });
        await page.type('input[type=password]', pw, { delay: 35 });
        await sleep(250);
        await page.click('#passwordNext').catch(async () => { await page.keyboard.press('Enter'); });
        await sleep(7000);
        at.url = page.url(); at.text = (await txt(page)).slice(0, 1200);
        const t = at.text.toLowerCase();
        at.wrong = /wrong password|password was changed|couldn.t find your google account|didn.t match|try again/.test(t) && /enter your password|challenge\/pwd/.test(t + at.url);
        at.twofa = /2-step|verify it.s you|check your phone|get a verification code|security code|tap yes|passkey|authenticator|verify your identity|text message|enter the code|challenge\/(ipp|totp|az|dp|skip|iap|idv)/.test(t + ' ' + at.url);
        at.notsecure = /browser or app may not be secure/.test(t);
        out.google.tries.push(at);
        L('G try ' + i + ' len=' + pw.length + ' url=' + at.url.slice(0, 110) + ' wrong=' + at.wrong + ' 2fa=' + at.twofa + ' notsecure=' + at.notsecure + ' text=' + at.text.replace(/\n+/g, ' | ').slice(0, 200));
        if (at.notsecure) break;
        if (!at.wrong) break;
        // retry: clear field
        try { await page.click('input[type=password]', { clickCount: 3 }); await page.keyboard.press('Backspace'); } catch (e) {}
      } catch (e) { at.err = e.message.slice(0, 160); out.google.tries.push(at); L('G try err ' + at.err); break; }
    }
    const last = out.google.tries[out.google.tries.length - 1] || {};
    out.google.ok = !!(last.url && !/accounts\.google\.com\/(v3\/signin\/(identifier|rejected|challenge)|signin)/.test(last.url) && !last.wrong);
    L('G ok=' + out.google.ok + ' url=' + (last.url || '').slice(0, 120));
    if (!out.google.ok) { out.stage = 'google_stop'; }
    else {
      // ---- B. Gmail atom feed ----
      out.stage = 'gmail_atom';
      const gp = await browser.newPage();
      await gp.goto('https://mail.google.com/mail/feed/atom/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(e => out.gmail.atom_err = e.message.slice(0, 120));
      await sleep(4000);
      out.gmail.atom_url = gp.url();
      out.gmail.atom_text = (await txt(gp)).slice(0, 3000);
      out.gmail.atom_code = six(out.gmail.atom_text);
      L('GMAIL atom url=' + gp.url().slice(0, 120) + ' code=' + out.gmail.atom_code + ' text=' + out.gmail.atom_text.replace(/\n+/g, ' | ').slice(0, 300));
      // ---- C. DO login -> pending -> read gmail -> enter code ----
      out.stage = 'do';
      const dp = await browser.newPage();
      let loginBody = '';
      dp.on('response', async r => { if (/graphql\/public\/login|verifyDevice/.test(r.url())) { try { const t = await r.text(); if (/loginAccount/.test(t) || /loginAccount/.test(r.request().postData() || '')) loginBody = t; if (/verifyDevice/.test(r.request().postData() || '')) out.do.verifyBody = t.slice(0, 1200); } catch (e) {} } });
      await dp.goto('https://cloud.digitalocean.com/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await dp.waitForSelector('#email', { timeout: 45000 });
      await sleep(1500);
      for (const sel of ['#truste-consent-button']) { try { const b = await dp.$(sel); if (b) { await b.click({ timeout: 1500 }); await sleep(400); } } catch (e) {} }
      await dp.type('#email', EMAIL, { delay: 20 }); await dp.type('#password', DPW, { delay: 20 });
      await dp.click('button[type=submit]').catch(async () => { await dp.keyboard.press('Enter'); });
      try { await dp.waitForResponse(r => /graphql\/public\/login/.test(r.url()), { timeout: 25000 }); } catch (e) {}
      await sleep(2500);
      try { const j = JSON.parse(loginBody); out.do.login = { status: j.data.loginAccount.status, next: j.data.loginAccount.required_next_step }; } catch (e) { out.do.login = { raw: loginBody.slice(0, 300) }; }
      out.do.after_login_text = (await txt(dp)).slice(0, 500);
      L('DO login ' + JSON.stringify(out.do.login) + ' text=' + out.do.after_login_text.replace(/\n+/g, ' | ').slice(0, 160));
      if (out.do.login && out.do.login.status === 'pending') {
        // wait for email, poll atom
        let code = '';
        for (let k = 0; k < 8 && !code; k++) {
          await sleep(4000);
          await gp.goto('https://mail.google.com/mail/feed/atom/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
          await sleep(1200);
          const t = await txt(gp);
          if (/digitalocean/i.test(t) || /verification/i.test(t)) { out.gmail.atom_text2 = t.slice(0, 4000); code = six(t); }
        }
        out.do.code_from_atom = code;
        if (!code) {
          // Gmail web UI search fallback
          try {
            await gp.goto('https://mail.google.com/mail/u/0/#search/digitalocean', { waitUntil: 'domcontentloaded', timeout: 45000 });
            await sleep(9000);
            out.gmail.web_text = (await txt(gp)).slice(0, 2000);
            code = six(out.gmail.web_text);
            // try opening first row
            if (!code) {
              await gp.evaluate(() => { const r = document.querySelector('tr.zA, tr[role=row]'); if (r) r.click(); }).catch(() => {});
              await sleep(5000);
              out.gmail.web_open_text = (await txt(gp)).slice(0, 2500);
              code = six(out.gmail.web_open_text);
            }
          } catch (e) { out.gmail.web_err = e.message.slice(0, 120); }
        }
        out.do.code = code;
        L('DO code=' + code);
        if (code) {
          try {
            await dp.waitForSelector('input[name=code], input[autocomplete=one-time-code]', { timeout: 15000 });
            await dp.type('input[name=code], input[autocomplete=one-time-code]', code, { delay: 30 });
            await sleep(300);
            await dp.click('button[type=submit]').catch(async () => { await dp.keyboard.press('Enter'); });
            await sleep(9000);
            out.do.verify_page_url = dp.url();
            out.do.verify_page_text = (await txt(dp)).slice(0, 500);
            let parsed = null; try { parsed = JSON.parse(out.do.verifyBody || 'null'); } catch (e) {}
            out.do.verify_status = parsed && parsed.data && parsed.data.verifyDevice ? parsed.data.verifyDevice.status : '';
            L('DO verify status=' + out.do.verify_status + ' url=' + dp.url().slice(0, 100) + ' text=' + out.do.verify_page_text.replace(/\n+/g, ' | ').slice(0, 160));
            // if granted, collect read-only resources
            const api = async (u) => { try { return await dp.evaluate(async (url) => { const r = await fetch(url, { credentials: 'include', headers: { 'Accept': 'application/json' } }); const t = await r.text(); return { s: r.status, b: t.slice(0, 6000) }; }, u); } catch (e) { return { s: 0, b: String(e).slice(0, 120) }; } };
            out.do.res = {};
            for (const [k, u] of [['account', 'https://cloud.digitalocean.com/api/v2/account'], ['droplets', 'https://cloud.digitalocean.com/api/v2/droplets?per_page=200'], ['domains', 'https://cloud.digitalocean.com/api/v2/domains?per_page=200'], ['spaces', 'https://cloud.digitalocean.com/api/v2/spaces'], ['regions', 'https://cloud.digitalocean.com/api/v2/regions']]) {
              const r = await api(u); out.do.res[k] = { s: r.s, b: r.b.slice(0, 3000) };
              L('DO api ' + k + ' ' + r.s + ' ' + r.b.slice(0, 180).replace(/\n/g, ' '));
            }
          } catch (e) { out.do.code_err = e.message.slice(0, 160); L('DO code err ' + out.do.code_err); }
        }
      }
      out.stage = 'done';
    }
  } catch (e) { out.err = String(e && e.stack || e).slice(0, 500); L('ERR ' + out.err); }
  try { if (browser) await browser.close(); } catch (e) {}
  out.log = LOG;
  try { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync('results/r49g_' + RUN + '.json', JSON.stringify(out, null, 1)); } catch (e) {}
  console.log('===R49G===' + JSON.stringify({ stage: out.stage, google_ok: out.google.ok, code: out.do.code, verify: out.do.verify_status, droplets: (out.do.res && out.do.res.droplets && out.do.res.droplets.b || '').slice(0, 500) }));
})();
