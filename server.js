'use strict';
/* EkorPanjang Scout server — zero dependencies, Node >= 18.
 * Proxies CoinGecko API calls so the key stays server-side, runs the
 * deterministic screen + memo, persists watchlist/decision-log locally,
 * and re-scans the watchlist on an interval (the autonomous agent loop). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Tiny .env loader (KEY=value lines), no dependency.
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (_) { /* no .env: public mode */ }

const { screenCandidate } = require('./src/screen');
const { buildMemo } = require('./src/memo');
const cg = require('./src/coingecko');
const { sampleCandidates } = require('./src/sample');

const PORT = Number(process.env.PORT || 4173);
const DEMO = process.env.DEMO === '1';
const STATE_FILE = path.join(__dirname, 'data', 'state.json');

let state = { watchlist: [], log: [], snapshots: {} };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }; } catch (_) {}
function save() {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}
function logEvent(kind, message, extra) {
  state.log.unshift({ at: new Date().toISOString(), kind, message, ...(extra || {}) });
  state.log = state.log.slice(0, 500);
  save();
}

function present(candidate, meta) {
  const screen = screenCandidate(candidate);
  return { ...candidate, screen, memo: buildMemo(candidate, screen, meta),
           memoEn: buildMemo(candidate, screen, { ...meta, lang: 'en' }) };
}

async function scan(source, sample) {
  const fetchedAt = new Date().toISOString();
  if (sample) {
    const items = sampleCandidates().map((c) => present(c, { sample: true, fetchedAt }));
    return { mode: 'sample', source, fetchedAt, items };
  }
  let candidates = await cg.scanPools(source);
  // Enrich the most liquid few with safety data when a key is available.
  if (cg.client().hasKey) {
    candidates = [...candidates].sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0));
    const head = await Promise.all(candidates.slice(0, 8).map((c) => cg.enrichToken(c)));
    candidates = head.concat(candidates.slice(8));
  }
  const items = candidates.map((c) => present(c, { sample: false, fetchedAt }));
  const counts = { PASS: 0, WATCH: 0, REJECT: 0 };
  items.forEach((i) => counts[i.screen.verdict]++);
  logEvent('scan', `Scan ${source}: ${items.length} pool Solana — ${counts.PASS} lolos, ${counts.WATCH} pantau, ${counts.REJECT} tolak.`);
  return { mode: cg.client().hasKey ? 'live-pro' : 'live-public', source, fetchedAt, items };
}

async function rescanWatchlist(sample) {
  const fetchedAt = new Date().toISOString();
  const results = [];
  for (const w of state.watchlist) {
    try {
      let candidate;
      if (sample) {
        candidate = sampleCandidates().find((c) => c.tokenAddress === w.tokenAddress)
          || { name: w.name, tokenAddress: w.tokenAddress, mintAuthority: null, freezeAuthority: null, top10HolderPct: null, gtScore: null };
      } else {
        candidate = await cg.lookupToken(w.tokenAddress);
      }
      const item = present(candidate, { sample: !!sample, fetchedAt });
      const prev = state.snapshots[w.tokenAddress];
      const alerts = [];
      if (prev) {
        if (prev.liquidityUsd && item.liquidityUsd !== null &&
            item.liquidityUsd < prev.liquidityUsd * 0.8) {
          alerts.push(`likuiditas turun dari $${Math.round(prev.liquidityUsd)} ke $${Math.round(item.liquidityUsd)} (>20%)`);
        }
        if (prev.verdict !== item.screen.verdict) {
          alerts.push(`vonis berubah ${prev.verdict} → ${item.screen.verdict}`);
        }
        if (String(prev.mintAuthority) !== String(item.mintAuthority) && item.mintAuthority !== null) {
          alerts.push(`mint authority berubah: ${prev.mintAuthority} → ${item.mintAuthority}`);
        }
      }
      state.snapshots[w.tokenAddress] = {
        liquidityUsd: item.liquidityUsd, verdict: item.screen.verdict,
        score: item.screen.score, mintAuthority: item.mintAuthority, at: fetchedAt,
      };
      if (alerts.length) logEvent('alert', `⚠ ${item.name || w.tokenAddress}: ${alerts.join('; ')}.`);
      results.push({ ...item, alerts });
    } catch (e) {
      logEvent('error', `Re-scan ${w.name || w.tokenAddress} gagal: ${e.message}`);
      results.push({ tokenAddress: w.tokenAddress, name: w.name, error: e.message, alerts: [] });
    }
  }
  save();
  return results;
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (ch) => { data += ch; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (_) { resolve({}); } });
  });
}
const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/' || p === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
    }
    if (p === '/api/status') {
      return json(res, 200, { demo: DEMO, hasKey: cg.client().hasKey,
        mode: DEMO ? 'sample' : cg.client().hasKey ? 'live-pro' : 'live-public',
        network: 'solana', attribution: 'Data: CoinGecko API' });
    }
    if (p === '/api/scan') {
      const sample = DEMO || url.searchParams.get('sample') === '1';
      return json(res, 200, await scan(url.searchParams.get('source') || 'trending', sample));
    }
    if (p.startsWith('/api/token/')) {
      const address = decodeURIComponent(p.slice('/api/token/'.length));
      const sample = DEMO || url.searchParams.get('sample') === '1';
      const fetchedAt = new Date().toISOString();
      if (sample) {
        const c = sampleCandidates().find((x) => x.tokenAddress === address);
        if (!c) return json(res, 404, { error: 'Alamat contoh tidak ditemukan di data sample.' });
        return json(res, 200, { mode: 'sample', fetchedAt, item: present(c, { sample: true, fetchedAt }) });
      }
      if (!SOLANA_ADDR.test(address)) return json(res, 400, { error: 'Alamat token Solana tidak valid (base58, 32–44 karakter).' });
      const candidate = await cg.lookupToken(address);
      const item = present(candidate, { sample: false, fetchedAt });
      logEvent('lookup', `Due diligence ${item.name || address}: ${item.screen.verdict} (skor ${item.screen.score}).`);
      return json(res, 200, { mode: cg.client().hasKey ? 'live-pro' : 'live-public', fetchedAt, item });
    }
    if (p === '/api/watchlist' && req.method === 'GET') return json(res, 200, { watchlist: state.watchlist });
    if (p === '/api/watchlist' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.tokenAddress) return json(res, 400, { error: 'tokenAddress wajib.' });
      if (!state.watchlist.some((w) => w.tokenAddress === body.tokenAddress)) {
        state.watchlist.push({ tokenAddress: body.tokenAddress, name: body.name || body.tokenAddress,
                               addedAt: new Date().toISOString() });
        logEvent('watch', `Ditambah ke watchlist: ${body.name || body.tokenAddress}.`);
      }
      save();
      return json(res, 200, { watchlist: state.watchlist });
    }
    if (p === '/api/watchlist' && req.method === 'DELETE') {
      const body = await readBody(req);
      state.watchlist = state.watchlist.filter((w) => w.tokenAddress !== body.tokenAddress);
      delete state.snapshots[body.tokenAddress];
      save();
      return json(res, 200, { watchlist: state.watchlist });
    }
    if (p === '/api/watchlist/rescan' && req.method === 'POST') {
      const sample = DEMO || url.searchParams.get('sample') === '1';
      return json(res, 200, { results: await rescanWatchlist(sample) });
    }
    if (p === '/api/log') return json(res, 200, { log: state.log.slice(0, 100) });
    return json(res, 404, { error: 'Tidak ditemukan.' });
  } catch (e) {
    return json(res, e.status === 401 ? 401 : 502, {
      error: e.message,
      hint: e.status === 401
        ? 'Endpoint ini butuh API key CoinGecko. Isi COINGECKO_API_KEY di .env, atau pakai mode sample.'
        : 'Coba lagi sebentar (rate limit publik) atau pakai mode sample.',
    });
  }
});

const rescanMin = Number(process.env.RESCAN_MINUTES === undefined ? 15 : process.env.RESCAN_MINUTES);
if (rescanMin > 0) {
  setInterval(() => { if (state.watchlist.length) rescanWatchlist(DEMO).catch(() => {}); },
              rescanMin * 60000).unref();
}

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`EkorPanjang Scout: http://localhost:${PORT}  mode=${DEMO ? 'sample' : cg.client().hasKey ? 'live-pro' : 'live-public (no key)'}`);
  });
}
module.exports = { server, scan, rescanWatchlist };
