// R67 v5 (ubuntu runner, Azure): ZoomEye anonymous API multi-query + Wayback CDX + CommonCrawl + misc history.
const fs = require('fs');
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67v5', run: RUN, ts: new Date().toISOString(), stage: 'init', zoomeye: [], hist: [] };
const SLEEP = ms => new Promise(r => setTimeout(r, ms));
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67v5_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
async function http(url, opts = {}) {
  const t0 = Date.now();
  try { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 35000) }); const text = await r.text(); return { status: r.status, text, ms: Date.now() - t0 }; }
  catch (e) { return { status: 0, text: 'ERR ' + String(e), ms: Date.now() - t0 }; }
}
(async () => {
  try {
    OUT.ipinfo = (await http('https://ipinfo.io/json', { headers: { 'User-Agent': UA } })).text.slice(0, 300);
    // ---- ZoomEye anonymous API ----
    const zq = [
      ['site:tazipay.com', 'v4+v6+web'],
      ['cert:"tazipay.com"', 'v4+v6+web'],
      ['cert:"secureapi.tazipay.com"', 'v4+v6+web'],
      ['cert:"manage.tazipay.com"', 'v4+v6+web'],
      ['cert:"systemc.tazipay.com"', 'v4+v6+web'],
      ['cert:"systemcontrol.tazipay.com"', 'v4+v6+web'],
      ['cert:"betaapi.tazipay.com"', 'v4+v6+web'],
      ['hostname:"tazipay.com"', 'v4+v6+web'],
      ['ip:"172.67.129.114"', 'v4+v6+web'],
      ['ssl_cert:"tazipay"', 'v4+v6+web'],
    ];
    for (const [q, t] of zq) {
      const url = 'https://www.zoomeye.ai/api/search?q=' + encodeURIComponent(q) + '&page=1&t=' + encodeURIComponent(t);
      const r = await http(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://www.zoomeye.ai/searchResult?q=' + encodeURIComponent(q), 'Accept-Language': 'en-US,en;q=0.9' } });
      let j = null; try { j = JSON.parse(r.text); } catch (e) {}
      const matches = (j && j.matches) || [];
      OUT.zoomeye.push({ q, status: r.status, ms: r.ms, total: j && j.total, msg: j && j.msg, n: matches.length, body: r.text.slice(0, 5000) });
      console.log('ZY', q, '->', r.status, 'total=' + (j && j.total), 'n=' + matches.length, r.text.slice(0, 160).replace(/\n/g, ' '));
      save(); await SLEEP(1500);
    }
    // ---- historical DNS / archive ----
    const hist = [
      ['wayback_secureapi', 'https://web.archive.org/cdx/search/cdx?url=secureapi.tazipay.com*&output=json&limit=40&collapse=urlkey'],
      ['wayback_tazipay_early', 'https://web.archive.org/cdx/search/cdx?url=tazipay.com&output=json&limit=10&from=2022&to=2026&filter=statuscode:200'],
      ['wayback_betaapi', 'https://web.archive.org/cdx/search/cdx?url=betaapi.tazipay.com*&output=json&limit=20'],
      ['cc_collinfo', 'https://index.commoncrawl.org/collinfo.json'],
      ['threatminer_pdns', 'https://api.threatminer.org/v2/domain.php?q=tazipay.com&rt=2'],
      ['viewdns_iphistory', 'https://viewdns.info/iphistory/?domain=tazipay.com'],
      ['securitytrails_history_a', 'https://securitytrails.com/domain/tazipay.com/history/a'],
      ['dnslytics', 'https://dnslytics.com/domain/tazipay.com'],
      ['completedns', 'https://completedns.com/dns-history/?domain=tazipay.com'],
      ['otx_web_api', 'https://otx.alienvault.com/api/v1/indicators/domain/tazipay.com/general'],
      ['urlscan_dom_all', 'https://urlscan.io/api/v1/search/?q=domain%3Atazipay.com'],
      ['crtsh_json', 'https://crt.sh/?q=%25.tazipay.com&output=json'],
    ];
    for (const [name, url] of hist) {
      const r = await http(url, { headers: { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9' } });
      OUT.hist.push({ name, url, status: r.status, ms: r.ms, body: r.text.slice(0, 8000) });
      console.log('HIST', name, '->', r.status, r.text.length, r.text.slice(0, 140).replace(/\n/g, ' '));
      save(); await SLEEP(700);
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  save();
})();
