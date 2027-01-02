// R67 v2: slow-paced FOFA + passive DNS + Netlas + jina-shodan from GH runner (Azure egress).
const fs = require('fs');
const crypto = require('crypto');
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67v2', run: RUN, ts: new Date().toISOString(), stage: 'init', fofa: [], pdns: [], misc: [] };
const SLEEP = ms => new Promise(r => setTimeout(r, ms));
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67v2_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PEM = fs.existsSync('fofa_apikey.pem') ? fs.readFileSync('fofa_apikey.pem', 'utf8') : '';
const APP_ID = '9e9fb94330d97833acfbc041ee1a76793f1bc691';
function fofaSign(params) {
  const items = {};
  for (const k of Object.keys(params)) { const v = String(params[k]); if (v) items[k] = v; }
  const data = Object.keys(items).sort().map(k => k + items[k]).join('');
  const s = crypto.createSign('RSA-SHA256'); s.update(data); return s.sign(PEM, 'base64');
}
async function http(url, opts = {}) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 35000) });
    const text = await r.text();
    return { status: r.status, text, ms: Date.now() - t0 };
  } catch (e) { return { status: 0, text: 'ERR ' + String(e), ms: Date.now() - t0 }; }
}
async function fofaCall(query, size = 20) {
  const params = { qbase64: Buffer.from(query, 'utf8').toString('base64'), page: 1, size, lang: 'zh-CN' };
  params.ts = String(Date.now());
  params.sign = fofaSign(params);
  params.app_id = APP_ID;
  const qs = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
  const url = `https://api.fofa.info/v1/search?${qs}`;
  return await http(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://fofa.info/', 'Origin': 'https://fofa.info', 'X-Fofa-Timezone': 'Asia/Shanghai', 'Accept-Language': 'zh-CN,zh;q=0.9' } });
}
(async () => {
  try {
    const queries = [
      'host="secureapi.tazipay.com"',
      'domain="tazipay.com"',
      'host="tazipay.com"',
      'cert.domain="tazipay.com"',
      'cert.subject="tazipay.com"',
      'cert.sn="440014561792053009959518459149956840926850"',
      'cert.sn="500806910044485364852750124398893266735838"',
      'cert.sn="447473833990243219679168638635233872735075"',
      'cert.sn="568116452954925094483375845021275878616385"',
      'ip="104.21.1.152"',
      'host="example.com"',
    ];
    for (const q of queries) {
      let res, j = null, tries = 0;
      for (; tries < 4; tries++) {
        res = await fofaCall(q);
        try { j = JSON.parse(res.text); } catch (e) { j = null; }
        if (res.status === 429 || (j && j.code === 45012)) { console.log('FOFA 429, backoff', q); await SLEEP(25000); continue; }
        break;
      }
      OUT.fofa.push({ query: q, status: res.status, ms: res.ms, code: j && j.code, message: j && (j.message || ''), body: res.text.slice(0, 20000) });
      console.log('FOFA', q, '->', res.status, 'code=' + (j && j.code), 'len=' + res.text.length, 'tries=' + tries, res.ms + 'ms');
      save();
      await SLEEP(7000);
    }

    // ---- passive DNS / history probes from Azure IP ----
    const pdns = [
      ['otx_pdns', 'https://otx.alienvault.com/api/v1/indicators/domain/tazipay.com/passive_dns'],
      ['otx_secureapi_pdns', 'https://otx.alienvault.com/api/v1/indicators/hostname/secureapi.tazipay.com/passive_dns'],
      ['otx_url_list', 'https://otx.alienvault.com/api/v1/indicators/domain/tazipay.com/url_list?limit=500'],
      ['viewdns_iphistory', 'https://viewdns.info/iphistory/?domain=tazipay.com'],
      ['viewdns_subdomains', 'https://viewdns.info/subdomain/?domain=tazipay.com'],
      ['threatminer_pdns', 'https://api.threatminer.org/v2/domain.php?q=tazipay.com&rt=2'],
      ['mnemonic_secureapi', 'https://api.mnemonic.no/pdns/v3/secureapi.tazipay.com?limit=200'],
      ['crt_local', 'https://crt.sh/?q=tazipay.com&output=json'],
      ['bufferover', 'https://dns.bufferover.run/dns?q=.tazipay.com'],
      ['vt_ui_subdomains', 'https://www.virustotal.com/ui/domains/tazipay.com/subdomains?limit=40'],
      ['vt_ui_resolutions', 'https://www.virustotal.com/ui/domains/tazipay.com/resolutions?limit=40'],
      ['hackertarget_hostsearch', 'https://api.hackertarget.com/hostsearch/?q=tazipay.com'],
      ['netlas_cert_sha256', 'https://app.netlas.io/api/responses/?q=certificate.sha256%3A%2271b03b95428cabe1b366de896a86cf624b529eb647335b78ebebb02bf5668f3b%22&size=20'],
      ['netlas_cert_sn', 'https://app.netlas.io/api/responses/?q=certificate.serial_number%3A%22050D162A0D5B4AD7883CC7CA8FAC5ADBAE82%22&size=20'],
      ['netlas_domain', 'https://app.netlas.io/api/responses/?q=domain%3A%22secureapi.tazipay.com%22&size=20'],
      ['netlas_domains_sub', 'https://app.netlas.io/api/domains/?q=domain%3A%2A.tazipay.com&size=50'],
      ['zoomeye_ai_web', 'https://www.zoomeye.ai/searchResult?q=secureapi.tazipay.com'],
      ['shodan_via_jina_1', 'https://r.jina.ai/https://www.shodan.io/search?query=secureapi.tazipay.com'],
      ['shodan_via_jina_2', 'https://r.jina.ai/https://www.shodan.io/search?query=tazipay.com'],
      ['shodan_via_jina_3', 'https://r.jina.ai/https://www.shodan.io/search?query=systemc.tazipay.com'],
    ];
    for (const [name, url] of pdns) {
      const h = { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9' };
      if (name.startsWith('vt_ui')) h['X-Tool'] = 'vt-ui-main';
      const r = await http(url, { headers: h, timeout: 45000 });
      OUT.pdns.push({ name, url, status: r.status, ms: r.ms, body: r.text.slice(0, 6000) });
      console.log('PDNS', name, r.status, r.text.length, r.ms + 'ms');
      save();
      await SLEEP(800);
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  save();
})();
