'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { screenCandidate } = require('../src/screen');
const { buildMemo } = require('../src/memo');
const { sampleCandidates } = require('../src/sample');
const { normalizePool } = require('../src/coingecko');

const bySymbol = Object.fromEntries(sampleCandidates().map((c) => [c.symbol, c]));

test('healthy sample passes with full safety data', () => {
  const s = screenCandidate(bySymbol.SEHAT);
  assert.strictEqual(s.verdict, 'PASS');
  assert.ok(s.score >= 70, 'score ' + s.score);
  assert.strictEqual(s.unknowns, 0);
});

test('live mint authority + thin liquidity is a hard reject', () => {
  const s = screenCandidate(bySymbol.RUGX);
  assert.strictEqual(s.verdict, 'REJECT');
  assert.ok(s.reasons.some((r) => /Mint authority/.test(r)));
});

test('missing safety data caps verdict at WATCH, never PASS', () => {
  const c = { ...bySymbol.SEHAT, mintAuthority: null, freezeAuthority: null, top10HolderPct: null, gtScore: null };
  const s = screenCandidate(c);
  assert.strictEqual(s.verdict, 'WATCH');
  assert.strictEqual(s.unknowns, 3);
});

test('wash-trading volume/liquidity triggers reject rule', () => {
  const s = screenCandidate(bySymbol.WASH);
  const r = s.rules.find((x) => x.id === 'vol_liq');
  assert.strictEqual(r.status, 'reject');
  assert.ok(r.value > 10);
});

test('every rule reports its number or states it is unknown', () => {
  for (const c of sampleCandidates()) {
    for (const r of screenCandidate(c).rules) {
      assert.ok(r.detail.length > 0);
      if (r.status !== 'unknown') assert.notStrictEqual(r.value, null, r.id);
    }
  }
});

test('memo contains only traceable figures and labels sample data', () => {
  const c = bySymbol.PANTAU;
  const memo = buildMemo(c, screenCandidate(c), { sample: true, fetchedAt: '2026-12-11T00:00:00Z' });
  assert.match(memo, /DATA CONTOH/);
  assert.match(memo, /\$36\.5k/); // liquidity 36500 from fixture
  assert.match(memo, /bukan saran keuangan/);
});

test('normalizePool maps a CoinGecko-shaped pool defensively', () => {
  const pool = { attributes: { name: 'ABC / SOL', address: 'PoolAddr',
      base_token_price_usd: '0.5', reserve_in_usd: '123456.7', fdv_usd: '999999',
      price_change_percentage: { h24: '-3.2' }, volume_usd: { h24: '54321' },
      pool_created_at: '2026-12-01T00:00:00Z' },
    relationships: { base_token: { data: { id: 'solana_TokenAddr' } }, dex: { data: { id: 'raydium' } } } };
  const c = normalizePool(pool, [{ id: 'solana_TokenAddr', attributes: { symbol: 'ABC' } }]);
  assert.strictEqual(c.tokenAddress, 'TokenAddr');
  assert.strictEqual(c.symbol, 'ABC');
  assert.strictEqual(c.liquidityUsd, 123456.7);
  assert.strictEqual(c.priceChange24hPct, -3.2);
  assert.strictEqual(c.mintAuthority, null); // unknown until enrichment
});

test('normalizePool survives an empty/garbage pool object', () => {
  const c = normalizePool({}, null);
  assert.strictEqual(c.liquidityUsd, null);
  assert.strictEqual(screenCandidate(c).verdict, 'WATCH'); // no data, no pass
});
