'use strict';
/*
 * CoinGecko API client (server-side only; the key never reaches the browser).
 * With COINGECKO_API_KEY: pro-api base + x-cg-pro-api-key header (Analyst plan
 * from the Long Tail hackathon). Without: public rate-limited base, where
 * pool scans work but token-info/top-holders return 401 — surfaced honestly
 * as "unknown" checks instead of invented values.
 *
 * Endpoints used (network id "solana"):
 *   GET /onchain/networks/solana/trending_pools
 *   GET /onchain/networks/solana/new_pools
 *   GET /onchain/networks/solana/tokens/{address}?include=top_pools
 *   GET /onchain/networks/solana/tokens/{address}/info
 *   GET /onchain/networks/solana/tokens/{address}/top_holders   (Analyst+)
 *   GET /onchain/simple/networks/solana/token_price/{addresses}
 */
const { num } = require('./screen');

const NETWORK = 'solana';

function client() {
  const key = (process.env.COINGECKO_API_KEY || '').trim();
  return {
    hasKey: key.length > 0,
    base: key ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3',
    headers: key ? { 'x-cg-pro-api-key': key, accept: 'application/json' }
                 : { accept: 'application/json' },
  };
}

async function cgGet(path) {
  const c = client();
  const res = await fetch(c.base + path, { headers: c.headers });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { /* non-JSON error body */ }
  if (!res.ok) {
    const msg = (json && json.status && json.status.error_message) || text.slice(0, 200);
    const err = new Error(`CoinGecko ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

/* Normalize one pool object from trending/new/top_pools into a candidate. */
function normalizePool(pool, included) {
  const a = (pool && pool.attributes) || {};
  const rel = (pool && pool.relationships) || {};
  const baseId = rel.base_token && rel.base_token.data && rel.base_token.data.id;
  const dexId = rel.dex && rel.dex.data && rel.dex.data.id;
  let symbol = null;
  if (Array.isArray(included) && baseId) {
    const tok = included.find((i) => i.id === baseId);
    if (tok && tok.attributes) symbol = tok.attributes.symbol || null;
  }
  if (!symbol && a.name && a.name.includes('/')) symbol = a.name.split('/')[0].trim();
  const tokenAddress = baseId ? String(baseId).replace(/^solana_/, '') : null;
  return {
    name: a.name || symbol || tokenAddress,
    symbol,
    tokenAddress,
    poolAddress: a.address || null,
    dex: dexId || null,
    priceUsd: num(a.base_token_price_usd),
    priceChange24hPct: num(a.price_change_percentage && a.price_change_percentage.h24),
    liquidityUsd: num(a.reserve_in_usd),
    volume24hUsd: num(a.volume_usd && a.volume_usd.h24),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    poolCreatedAt: a.pool_created_at || null,
    mintAuthority: null, freezeAuthority: null, top10HolderPct: null, gtScore: null,
  };
}

async function scanPools(source) {
  const kind = source === 'new' ? 'new_pools' : 'trending_pools';
  // Note: ?include=... returns 401 on the public base; relationships in the
  // plain response already carry base_token/dex ids, which is all we need.
  const json = await cgGet(`/onchain/networks/${NETWORK}/${kind}?page=1`);
  const pools = Array.isArray(json.data) ? json.data : [];
  return pools.map((p) => normalizePool(p, json.included));
}

/*
 * Authority fields, verified live 2026-12-11 on the Analyst plan:
 * token-info returns mint_authority / freeze_authority as the strings
 * "yes" (still live) or "no" (revoked) — NOT booleans or addresses.
 * "unknown" also occurs (e.g. is_honeypot) and must stay unknown.
 * Older/other shapes (boolean, address string, null) are handled too.
 */
function parseAuthorityValue(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v === false) return false;
  if (v === true) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'no' || s === 'false' || s === 'revoked' || s === 'none') return false;
    if (s === 'yes' || s === 'true') return true;
    if (s === 'unknown') return null;
    return v; // an address string: authority still live
  }
  return null;
}

function pickAuthority(attrs, names) {
  for (const n of names) {
    if (attrs && Object.prototype.hasOwnProperty.call(attrs, n)) {
      return parseAuthorityValue(attrs[n]);
    }
  }
  return null; // not provided
}

/* Parse token-info attributes into safety fields (shape verified live). */
function parseTokenInfo(attrs) {
  const a = attrs || {};
  const out = {
    mintAuthority: pickAuthority(a, ['mint_authority', 'mintAuthority']),
    freezeAuthority: pickAuthority(a, ['freeze_authority', 'freezeAuthority']),
    gtScore: null,
    top10HolderPct: null,
    symbol: a.symbol || null,
  };
  const gt = num(a.gt_score !== undefined ? a.gt_score : a.gtScore);
  if (gt !== null) out.gtScore = +gt.toFixed(1);
  const holders = a.holders || {};
  const dist = holders.distribution_percentage || a.holder_distribution || null;
  if (dist) {
    const top10 = num(dist.top_10 !== undefined ? dist.top_10 : dist.top10);
    if (top10 !== null) out.top10HolderPct = top10;
  }
  return out;
}

/*
 * Parse top_holders payload. Verified live shape:
 * data.attributes.holders = [{rank, address, label, amount, percentage, value}]
 * with percentage as a string. An array-shaped data is also accepted.
 */
function parseTopHolders(payload) {
  const data = payload && payload.data;
  let rows = [];
  if (Array.isArray(data)) rows = data;
  else if (data && data.attributes && Array.isArray(data.attributes.holders)) {
    rows = data.attributes.holders;
  }
  let sum = 0, seen = 0;
  for (const r of rows.slice(0, 10)) {
    const src = (r && r.attributes) || r || {};
    const pct = num(src.percentage !== undefined ? src.percentage : src.holding_percentage);
    if (pct !== null) { sum += pct; seen++; }
  }
  return seen > 0 ? +sum.toFixed(2) : null;
}

async function enrichToken(candidate) {
  if (!candidate.tokenAddress) return candidate;
  const out = { ...candidate };
  try {
    const info = await cgGet(`/onchain/networks/${NETWORK}/tokens/${candidate.tokenAddress}/info`);
    const parsed = parseTokenInfo((info.data && info.data.attributes) || {});
    out.mintAuthority = parsed.mintAuthority;
    out.freezeAuthority = parsed.freezeAuthority;
    out.gtScore = parsed.gtScore;
    out.top10HolderPct = parsed.top10HolderPct;
    if (!out.symbol && parsed.symbol) out.symbol = parsed.symbol;
  } catch (_) { /* 401 without key: leave unknowns, never invent */ }
  if (out.top10HolderPct === null) {
    try {
      const th = await cgGet(`/onchain/networks/${NETWORK}/tokens/${candidate.tokenAddress}/top_holders`);
      out.top10HolderPct = parseTopHolders(th);
    } catch (_) { /* Analyst+ endpoint; unknown stays unknown */ }
  }
  return out;
}

async function lookupToken(address) {
  // Token + top pools gives price/liquidity/volume; info adds safety fields.
  const json = await cgGet(
    `/onchain/networks/${NETWORK}/tokens/${address}?include=top_pools`);
  const included = Array.isArray(json.included) ? json.included : [];
  const pools = included.filter((i) => i.type === 'pool');
  let candidate;
  if (pools.length) {
    pools.sort((x, y) => (num(y.attributes.reserve_in_usd) || 0) - (num(x.attributes.reserve_in_usd) || 0));
    candidate = normalizePool(pools[0], included);
    candidate.tokenAddress = address;
  } else {
    const a = (json.data && json.data.attributes) || {};
    candidate = {
      name: a.name || a.symbol || address, symbol: a.symbol || null,
      tokenAddress: address, poolAddress: null, dex: null,
      priceUsd: num(a.price_usd), priceChange24hPct: num(a.price_change_percentage && a.price_change_percentage.h24),
      liquidityUsd: num(a.total_reserve_in_usd), volume24hUsd: num(a.volume_usd && a.volume_usd.h24),
      fdvUsd: num(a.fdv_usd), marketCapUsd: num(a.market_cap_usd), poolCreatedAt: null,
      mintAuthority: null, freezeAuthority: null, top10HolderPct: null, gtScore: null,
    };
  }
  return enrichToken(candidate);
}

module.exports = {
  client, cgGet, scanPools, enrichToken, lookupToken, normalizePool, NETWORK,
  parseAuthorityValue, parseTokenInfo, parseTopHolders,
};
