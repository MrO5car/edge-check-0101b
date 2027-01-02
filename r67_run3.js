// R67 v3: fresh-IP FOFA cert.sn calibration + 4 host cert serials (slow).
const fs = require('fs'); const crypto = require('crypto');
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67v3', run: RUN, ts: new Date().toISOString(), stage: 'init', fofa: [] };
const SLEEP = ms => new Promise(r => setTimeout(r, ms));
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67v3_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PEM = fs.readFileSync('fofa_apikey.pem', 'utf8');
const APP_ID = '9e9fb94330d97833acfbc041ee1a76793f1bc691';
function fofaSign(params) { const items = {}; for (const k of Object.keys(params)) { const v = String(params[k]); if (v) items[k] = v; } const data = Object.keys(items).sort().map(k => k + items[k]).join(''); const s = crypto.createSign('RSA-SHA256'); s.update(data); return s.sign(PEM, 'base64'); }
async function fofaCall(query, size = 20) {
  const params = { qbase64: Buffer.from(query, 'utf8').toString('base64'), page: 1, size, lang: 'zh-CN' };
  params.ts = String(Date.now()); params.sign = fofaSign(params); params.app_id = APP_ID;
  const qs = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
  const t0 = Date.now();
  try { const r = await fetch(`https://api.fofa.info/v1/search?${qs}`, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://fofa.info/', 'Origin': 'https://fofa.info', 'X-Fofa-Timezone': 'Asia/Shanghai', 'Accept-Language': 'zh-CN,zh;q=0.9' }, signal: AbortSignal.timeout(30000) }); return { status: r.status, text: await r.text(), ms: Date.now() - t0 }; }
  catch (e) { return { status: 0, text: 'ERR ' + e, ms: Date.now() - t0 }; }
}
(async () => {
  try {
    const ipinfo = await (await fetch('https://ipinfo.io/json', { headers: { 'User-Agent': UA } })).text().catch(e => String(e));
    OUT.ipinfo = ipinfo.slice(0, 400);
    const queries = [
      'cert.sn="277142663951773656012873554118017006301"',
      'cert.sn="500806910044485364852750124398893266735838"',
      'cert.sn="447473833990243219679168638635233872735075"',
      'cert.sn="568116452954925094483375845021275878616385"',
      'cert.sn="440014561792053009959518459149956840926850"',
    ];
    for (const q of queries) {
      let res, j = null, tries = 0;
      for (; tries < 3; tries++) { res = await fofaCall(q); try { j = JSON.parse(res.text); } catch (e) { j = null; } if (res.status === 429 || (j && j.code === 45012)) { await SLEEP(30000); continue; } break; }
      OUT.fofa.push({ query: q, status: res.status, ms: res.ms, code: j && j.code, message: j && (j.message || ''), body: res.text.slice(0, 12000) });
      console.log('FOFA', q, '->', res.status, 'code=' + (j && j.code), 'total=' + JSON.stringify(j && j.data && j.data.page && j.data.page.total), 'tries=' + tries, res.ms + 'ms');
      save();
      if (j && j.code === -3000) break;
      await SLEEP(9000);
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  save();
})();
