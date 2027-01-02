// R67 (2027-01-02): query internet scan indexes from GitHub Actions runner (Azure egress) for tazipay origin IP.
// Result -> results/r67_<RUN>.json ; logs to stdout.
const fs = require('fs');
const crypto = require('crypto');
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67', run: RUN, ts: new Date().toISOString(), stage: 'init', fofa: [], shodan: [], urlscan: [], misc: [] };
const SLEEP = ms => new Promise(r => setTimeout(r, ms));
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PEM = fs.existsSync('fofa_apikey.pem') ? fs.readFileSync('fofa_apikey.pem', 'utf8') : '';
const APP_ID = '9e9fb94330d97833acfbc041ee1a76793f1bc691';

function fofaSign(params) {
  const items = {};
  for (const k of Object.keys(params)) { const v = String(params[k]); if (v) items[k] = v; }
  const data = Object.keys(items).sort().map(k => k + items[k]).join('');
  const s = crypto.createSign('RSA-SHA256');
  s.update(data);
  return s.sign(PEM, 'base64');
}
async function http(url, opts = {}) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 30000) });
    const text = await r.text();
    return { status: r.status, text, ms: Date.now() - t0, headers: Object.fromEntries(r.headers.entries()) };
  } catch (e) { return { status: 0, text: 'ERR ' + String(e), ms: Date.now() - t0, headers: {} }; }
}
async function fofaCall(host, query, size = 20) {
  const params = { qbase64: Buffer.from(query, 'utf8').toString('base64'), page: 1, size, lang: 'zh-CN' };
  params.ts = String(Date.now());
  params.sign = fofaSign(params);
  params.app_id = APP_ID;
  const qs = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
  const url = `https://${host}/v1/search?${qs}`;
  const r = await http(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://fofa.info/', 'Origin': 'https://fofa.info', 'X-Fofa-Timezone': 'Asia/Shanghai', 'Accept-Language': 'zh-CN,zh;q=0.9' } });
  let j = null; try { j = JSON.parse(r.text); } catch (e) {}
  return { host, query, status: r.status, ms: r.ms, code: j && j.code, message: j && (j.message || j.msg), error: j && j.error, size: j && j.size, total: j && j.total, page: j && j.page, body: r.text.slice(0, 6000) };
}

(async () => {
  try {
    // ---------- FOFA ----------
    const queries = [
      'cert.sn="440014561792053009959518459149956840926850"',
      'cert="secureapi.tazipay.com"',
      'cert="manage.tazipay.com"',
      'cert="tazipay.com"',
      'cert="systemc.tazipay.com"',
      'cert="systemcontrol.tazipay.com"',
      'cert="betaapi.tazipay.com"',
      'cert.domain="tazipay.com"',
      'cert.subject="tazipay.com"',
      'host="secureapi.tazipay.com"',
      'host="tazipay.com"',
      'host="systemc.tazipay.com"',
      'host="betaapi.tazipay.com"',
      'domain="tazipay.com"',
    ];
    for (const host of ['api.fofa.info', 'apibeta2.fofa.info']) {
      let blocked = false;
      for (const q of queries) {
        if (blocked) break;
        const res = await fofaCall(host, q);
        OUT.fofa.push(res);
        console.log('FOFA', host, q, '->', res.status, 'code=' + res.code, 'size=' + res.size, 'total=' + res.total, 'msg=' + (res.message || '').slice(0, 80), (res.ms + 'ms'));
        save();
        if (res.code === -3000 || res.code === 401 || res.code === 402 || res.status === 0 || res.status === 403 || res.status === 429) blocked = true;
        await SLEEP(1200);
      }
    }

    // ---------- Shodan web (anonymous) ----------
    for (const q of ['secureapi.tazipay.com', 'tazipay.com', 'systemc.tazipay.com', 'ssl.cert.fingerprint:eda1bb5f5b0317c1e84143819ecd5c0e900c51aa', '"tazipay"']) {
      const url = 'https://www.shodan.io/search?query=' + encodeURIComponent(q);
      const r = await http(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' } });
      OUT.shodan.push({ q, status: r.status, ms: r.ms, loc: r.headers.location || '', body: r.text.slice(0, 12000) });
      console.log('SHODAN', q, r.status, r.text.length, r.headers.location || '');
      save(); await SLEEP(1500);
    }

    // ---------- urlscan ----------
    for (const q of ['cert.fingerprint:eda1bb5f5b0317c1e84143819ecd5c0e900c51aa', 'domain:tazipay.com', 'page.domain:tazipay.com', 'task.url:secureapi.tazipay.com', 'filename:tazipay']) {
      const r = await http('https://urlscan.io/api/v1/search/?q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
      OUT.urlscan.push({ q, status: r.status, ms: r.ms, body: r.text.slice(0, 4000) });
      console.log('URLSCAN', q, r.status, r.text.length);
      save(); await SLEEP(1200);
    }

    // ---------- misc no-auth APIs ----------
    const misc = [
      ['ipinfo', 'https://ipinfo.io/json'],
      ['fofa_web_search', 'https://fofa.info/result?qbase64=' + Buffer.from('cert="tazipay.com"').toString('base64')],
      ['censys_api_anon', 'https://search.censys.io/api/v2/hosts/search?q=services.cert.fingerprint%3Deda1bb5f5b0317c1e84143819ecd5c0e900c51aa'],
      ['netlas_api_nokey', 'https://app.netlas.io/api/domains/?q=domain%3A%2A.tazipay.com'],
      ['zoomeye_api_nokey', 'https://api.zoomeye.org/web/search?query=hostname%3A%22tazipay.com%22'],
      ['hunter_api_nokey', 'https://api.hunter.how/search?api-key=&query=ip%3D%221.1.1.1%22'],
      ['quake_api_nokey', 'https://quake.360.net/api/v3/search/quake_service'],
      ['shodan_internetdb_104', 'https://internetdb.shodan.io/104.21.1.152'],
      ['hackertarget_hostsearch', 'https://api.hackertarget.com/hostsearch/?q=tazipay.com'],
      ['rapiddns', 'https://rapiddns.io/subdomain/tazipay.com?full=1'],
      ['mnemonic_pdns', 'https://api.mnemonic.no/pdns/v3/tazipay.com?limit=200'],
      ['threatminer_pdns', 'https://api.threatminer.org/v2/domain.php?q=tazipay.com&rt=2'],
    ];
    for (const [name, url] of misc) {
      const r = await http(url, { headers: { 'User-Agent': UA, 'Accept': '*/*' } });
      OUT.misc.push({ name, url, status: r.status, ms: r.ms, body: r.text.slice(0, 3000) });
      console.log('MISC', name, r.status, r.text.length);
      save(); await SLEEP(600);
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  save();
})();
