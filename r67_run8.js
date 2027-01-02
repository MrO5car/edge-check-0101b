// R67 v7: ZoomEye anonymous calibration.
const fs = require('fs');
const RUN = process.env.GITHUB_RUN_ID || String(Date.now());
const OUT = { k: 'r67v7', run: RUN, ts: new Date().toISOString(), stage: 'init', zoomeye: [] };
const SLEEP = ms => new Promise(r => setTimeout(r, ms));
function save() { fs.mkdirSync('results', { recursive: true }); fs.writeFileSync(`results/r67v8_${RUN}.json`, JSON.stringify(OUT, null, 1)); }
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
async function http(url, opts = {}) { const t0 = Date.now(); try { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 30000) }); return { status: r.status, text: await r.text(), ms: Date.now() - t0 }; } catch (e) { return { status: 0, text: 'ERR ' + e, ms: Date.now() - t0 }; } }
(async () => {
  try {
    const zq = ['cert="tazipay.com"', 'cert="secureapi.tazipay.com"', 'cert.subject:"tazipay.com"', 'ssl.cert.subject.cn:"tazipay.com"', 'cert:"Let\'s Encrypt"', 'cert="example.com"'];
    for (const q of zq) {
      for (let a = 0; a < 3; a++) {
        const r = await http('https://www.zoomeye.ai/api/search?q=' + encodeURIComponent(q) + '&page=1&t=v4%2Bv6%2Bweb', { headers: { 'User-Agent': UA, 'Accept': 'application/json', 'Referer': 'https://www.zoomeye.ai/searchResult?q=' + encodeURIComponent(q) } });
        let j = null; try { j = JSON.parse(r.text); } catch (e) {}
        if (r.status === 429) { await SLEEP(12000); continue; }
        const matches = (j && j.matches) || [];
        OUT.zoomeye.push({ q, status: r.status, total: j && j.total, n: matches.length, body: r.text.slice(0, 1500) });
        console.log('ZY', q, '->', r.status, 'total=' + (j && j.total), 'n=' + matches.length, matches.slice(0, 2).map(m => (m.ip || '') + ':' + (m.port || '')).join(' '));
        break;
      }
      save(); await SLEEP(7000);
    }
    OUT.stage = 'done';
  } catch (e) { OUT.err = String(e && e.stack || e); console.log('ERR', OUT.err); }
  save();
})();
