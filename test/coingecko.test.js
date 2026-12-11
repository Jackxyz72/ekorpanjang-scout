'use strict';
/*
 * Fixture shapes copied from live Analyst-plan responses verified
 * 2026-12-11 (field names/types only; values are the observed ones for
 * a trending Solana token, kept as a regression fixture).
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { parseAuthorityValue, parseTokenInfo, parseTopHolders } = require('../src/coingecko');
const { screenCandidate } = require('../src/screen');

test('authority strings: "no" is revoked, "yes" is live, "unknown" stays unknown', () => {
  assert.strictEqual(parseAuthorityValue('no'), false);
  assert.strictEqual(parseAuthorityValue('yes'), true);
  assert.strictEqual(parseAuthorityValue('unknown'), null);
  assert.strictEqual(parseAuthorityValue(null), null);
  assert.strictEqual(parseAuthorityValue(false), false);
  assert.strictEqual(parseAuthorityValue(true), true);
  assert.strictEqual(parseAuthorityValue('SomeAddress111'), 'SomeAddress111');
});

test('parseTokenInfo reads the live token-info shape', () => {
  const parsed = parseTokenInfo({
    name: 'TwoStrangers', symbol: 'TWO',
    mint_authority: 'no', freeze_authority: 'no',
    gt_score: 81.81818181818183, is_honeypot: 'unknown',
    holders: {
      count: 7480,
      distribution_percentage: { top_10: '19.9104', '11_20': '8.3384', '21_40': '10.5129', rest: '61.2383' },
      last_updated: '2026-12-11T07:17:16.670Z',
    },
  });
  assert.strictEqual(parsed.mintAuthority, false);
  assert.strictEqual(parsed.freezeAuthority, false);
  assert.strictEqual(parsed.gtScore, 81.8);
  assert.strictEqual(parsed.top10HolderPct, 19.9104);
  assert.strictEqual(parsed.symbol, 'TWO');
});

test('revoked authorities from live shape screen as pass, not hard reject', () => {
  const parsed = parseTokenInfo({ mint_authority: 'no', freeze_authority: 'no', gt_score: 81.8 });
  const c = {
    name: 'TWO / SOL', symbol: 'TWO', liquidityUsd: 90315, volume24hUsd: 200000,
    fdvUsd: 1291666, priceChange24hPct: 12, poolCreatedAt: new Date(Date.now() - 200 * 3600000).toISOString(),
    ...parsed, top10HolderPct: 19.9104,
  };
  const s = screenCandidate(c);
  const mint = s.rules.find((r) => r.id === 'mint_authority');
  assert.strictEqual(mint.status, 'pass');
  assert.strictEqual(s.unknowns, 0);
});

test('parseTopHolders reads data.attributes.holders with string percentages', () => {
  const payload = {
    data: {
      id: 'solana_Example', type: 'top_holder',
      attributes: {
        last_updated_at: '2026-12-11T07:17:16.670Z',
        holders: [
          { rank: 1, address: 'A', label: null, amount: '34502896.714552', percentage: '3.598', value: '46473.88' },
          { rank: 2, address: 'B', label: null, amount: '100', percentage: '2.402', value: '10' },
        ],
      },
    },
  };
  assert.strictEqual(parseTopHolders(payload), 6);
  assert.strictEqual(parseTopHolders({ data: [] }), null);
  assert.strictEqual(parseTopHolders(null), null);
});
