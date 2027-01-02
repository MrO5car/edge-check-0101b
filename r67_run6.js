// R67 v6: ZoomEye anonymous API (paced, fresh IP) + Common Crawl index lookups.
const fs = require('fs');
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67v6', run: RUN, ts: new Date().toISOString(), stage: 'init', zoomeye: [], cc: [] };
const SLEEP = ms => new Promise(r => setTimeout(r, ms));
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67v6_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
async function http(url, opts = {}) {
  const t0 = Date.now();
  try { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 35000) }); const text = await r.text(); return { status: r.status, text, ms: Date.now() - t0 }; }
  catch (e) { return { status: 0, text: 'ERR ' + String(e), ms: Date.now() - t0 }; }
}
(async () => {
  try {
    OUT.ipinfo = (await http('https://ipinfo.io/json', { headers: { 'User-Agent': UA } })).text.slice(0, 200);
    const zq = [
      'cert:"tazipay.com"',
      'cert:"secureapi.tazipay.com"',
      'cert:"manage.tazipay.com"',
      'cert:"systemcontrol.tazipay.com"',
      'cert:"betaapi.tazipay.com"',
      'hostname:"tazipay.com"',
      'cert:"systemc.tazipay.com"',
      'ssl_cert:"tazipay"',
    ];
    for (const q of zq) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const url = 'https://www.zoomeye.ai/api/search?q=' + encodeURIComponent(q) + '&page=1&t=v4%2Bv6%2Bweb';
        const r = await http(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://www.zoomeye.ai/searchResult?q=' + encodeURIComponent(q), 'Accept-Language': 'en-US,en;q=0.9' } });
        let j = null; try { j = JSON.parse(r.text); } catch (e) {}
        if (r.status === 429) { console.log('ZY 429', q, 'wait'); await SLEEP(12000); continue; }
        const matches = (j && j.matches) || [];
        OUT.zoomeye.push({ q, status: r.status, ms: r.ms, total: j && j.total, n: matches.length, body: r.text.slice(0, 4000) });
        console.log('ZY', q, '->', r.status, 'total=' + (j && j.total), 'n=' + matches.length, 'took=' + (j && j.took), matches.slice(0, 2).map(m => (m.ip || '') + ':' + (m.port || '') + ' ' + (m.portinfo && m.portinfo.host || '')).join(' | '));
        break;
      }
      save(); await SLEEP(7000);
    }
    const ccidx = ['CC-MAIN-2026-51', 'CC-MAIN-2026-49', 'CC-MAIN-2026-47'];
    for (const c of ccidx) {
      for (const u of ['tazipay.com/*', 'secureapi.tazipay.com/*', 'betaapi.tazipay.com/*']) {
        const url = `https://index.commoncrawl.org/${c}-index?url=${encodeURIComponent(u)}&output=json&limit=20`;
        const r = await http(url, { headers: { 'User-Agent': UA, 'Accept': '*/*' } });
        OUT.cc.push({ c, u, status: r.status, body: r.text.slice(0, 3000) });
        console.log('CC', c, u, '->', r.status, r.text.length, r.text.slice(0, 120).replace(/\n/g, ' '));
        save(); await SLEEP(500);
      }
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  save();
})();
