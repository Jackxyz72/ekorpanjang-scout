'use strict';
/*
 * Deterministic risk screening for long-tail Solana pools/tokens.
 * Every rule reports the actual number it judged, the threshold it used,
 * and a status: pass | watch | reject | unknown.
 * Scores and verdicts are EkorPanjang Scout's own computation, not
 * CoinGecko fields. Input is a normalized candidate (see coingecko.js);
 * any field may be null when the API did not provide it.
 */

const RULES = {
  liquidityUsd: { pass: 50000, watch: 10000 },
  poolAgeHours: { pass: 72, watch: 6 },
  volLiqRatio: { passMax: 5, watchMax: 10, watchMin: 0.02 },
  priceChange24hAbs: { pass: 50, watch: 150 },
  fdvLiqRatio: { pass: 20, watch: 100 },
  top10HolderPct: { pass: 30, watch: 50 },
  gtScore: { pass: 70, watch: 40 },
};

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function rule(id, label, value, unit, status, detail, weight) {
  return { id, label, value, unit, status, detail, weight };
}

function fmtUsd(n) {
  if (n === null) return 'n/a';
  if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'k';
  return '$' + n.toFixed(2);
}

function screenCandidate(c, nowMs) {
  const now = nowMs || Date.now();
  const rules = [];
  const liq = num(c.liquidityUsd);
  const vol24 = num(c.volume24hUsd);
  const fdv = num(c.fdvUsd);
  const pc24 = num(c.priceChange24hPct);

  // 1. Liquidity floor — can you actually exit?
  if (liq === null) {
    rules.push(rule('liquidity', 'Likuiditas pool', null, 'USD', 'unknown',
      'CoinGecko tidak memberi reserve_in_usd untuk pool ini.', 3));
  } else if (liq >= RULES.liquidityUsd.pass) {
    rules.push(rule('liquidity', 'Likuiditas pool', liq, 'USD', 'pass',
      `${fmtUsd(liq)} ≥ lantai aman ${fmtUsd(RULES.liquidityUsd.pass)}.`, 3));
  } else if (liq >= RULES.liquidityUsd.watch) {
    rules.push(rule('liquidity', 'Likuiditas pool', liq, 'USD', 'watch',
      `${fmtUsd(liq)} di bawah lantai aman ${fmtUsd(RULES.liquidityUsd.pass)}; keluar posisi bisa kena slippage besar.`, 3));
  } else {
    rules.push(rule('liquidity', 'Likuiditas pool', liq, 'USD', 'reject',
      `${fmtUsd(liq)} < ${fmtUsd(RULES.liquidityUsd.watch)}; terlalu tipis untuk retail.`, 3));
  }

  // 2. Pool age — brand-new pools are where rugs live.
  let ageH = null;
  if (c.poolCreatedAt) {
    const t = Date.parse(c.poolCreatedAt);
    if (Number.isFinite(t)) ageH = Math.max(0, (now - t) / 3600000);
  }
  if (ageH === null) {
    rules.push(rule('age', 'Umur pool', null, 'jam', 'unknown',
      'Tanggal pembuatan pool tidak tersedia.', 2));
  } else if (ageH >= RULES.poolAgeHours.pass) {
    rules.push(rule('age', 'Umur pool', +ageH.toFixed(1), 'jam', 'pass',
      `${ageH.toFixed(1)} jam ≥ ${RULES.poolAgeHours.pass} jam.`, 2));
  } else if (ageH >= RULES.poolAgeHours.watch) {
    rules.push(rule('age', 'Umur pool', +ageH.toFixed(1), 'jam', 'watch',
      `Baru ${ageH.toFixed(1)} jam; pola rug biasanya muncul di jam-jam pertama.`, 2));
  } else {
    rules.push(rule('age', 'Umur pool', +ageH.toFixed(1), 'jam', 'reject',
      `Baru ${ageH.toFixed(1)} jam (< ${RULES.poolAgeHours.watch} jam); terlalu dini untuk dinilai.`, 2));
  }

  // 3. Volume / liquidity — wash-trading smell.
  if (liq === null || vol24 === null || liq <= 0) {
    rules.push(rule('vol_liq', 'Volume 24j / likuiditas', null, 'x', 'unknown',
      'Volume atau likuiditas tidak tersedia.', 2));
  } else {
    const r = vol24 / liq;
    if (r > RULES.volLiqRatio.watchMax) {
      rules.push(rule('vol_liq', 'Volume 24j / likuiditas', +r.toFixed(2), 'x', 'reject',
        `${r.toFixed(2)}x likuiditas dalam 24 jam; indikasi wash trading.`, 2));
    } else if (r > RULES.volLiqRatio.passMax || r < RULES.volLiqRatio.watchMin) {
      rules.push(rule('vol_liq', 'Volume 24j / likuiditas', +r.toFixed(2), 'x', 'watch',
        `${r.toFixed(2)}x; di luar rentang sehat ${RULES.volLiqRatio.watchMin}–${RULES.volLiqRatio.passMax}x.`, 2));
    } else {
      rules.push(rule('vol_liq', 'Volume 24j / likuiditas', +r.toFixed(2), 'x', 'pass',
        `${r.toFixed(2)}x; aktivitas wajar terhadap likuiditas.`, 2));
    }
  }

  // 4. 24h price-change sanity.
  if (pc24 === null) {
    rules.push(rule('pc24', 'Perubahan harga 24j', null, '%', 'unknown',
      'price_change_percentage.h24 tidak tersedia.', 1));
  } else if (Math.abs(pc24) <= RULES.priceChange24hAbs.pass) {
    rules.push(rule('pc24', 'Perubahan harga 24j', pc24, '%', 'pass',
      `${pc24.toFixed(1)}% dalam 24 jam; masih masuk akal.`, 1));
  } else if (Math.abs(pc24) <= RULES.priceChange24hAbs.watch) {
    rules.push(rule('pc24', 'Perubahan harga 24j', pc24, '%', 'watch',
      `${pc24.toFixed(1)}% dalam 24 jam; sudah lari jauh, risiko beli di puncak.`, 1));
  } else {
    rules.push(rule('pc24', 'Perubahan harga 24j', pc24, '%', 'reject',
      `${pc24.toFixed(1)}% dalam 24 jam; gerakan ekstrem, jangan kejar.`, 1));
  }

  // 5. FDV / liquidity — how much air is in the valuation?
  if (fdv === null || liq === null || liq <= 0) {
    rules.push(rule('fdv_liq', 'FDV / likuiditas', null, 'x', 'unknown',
      'FDV atau likuiditas tidak tersedia.', 2));
  } else {
    const r = fdv / liq;
    if (r <= RULES.fdvLiqRatio.pass) {
      rules.push(rule('fdv_liq', 'FDV / likuiditas', +r.toFixed(1), 'x', 'pass',
        `FDV ${fmtUsd(fdv)} = ${r.toFixed(1)}x likuiditas.`, 2));
    } else if (r <= RULES.fdvLiqRatio.watch) {
      rules.push(rule('fdv_liq', 'FDV / likuiditas', +r.toFixed(1), 'x', 'watch',
        `FDV ${fmtUsd(fdv)} = ${r.toFixed(1)}x likuiditas; valuasi banyak anginnya.`, 2));
    } else {
      rules.push(rule('fdv_liq', 'FDV / likuiditas', +r.toFixed(1), 'x', 'reject',
        `FDV ${fmtUsd(fdv)} = ${r.toFixed(1)}x likuiditas; satu dompet besar bisa mengosongkan pool.`, 2));
    }
  }

  // 6/7. Mint & freeze authority (token-info enrichment; needs API key).
  for (const [id, label, val, hard] of [
    ['mint_authority', 'Mint authority', c.mintAuthority, true],
    ['freeze_authority', 'Freeze authority', c.freezeAuthority, false],
  ]) {
    if (val === null || val === undefined) {
      rules.push(rule(id, label, null, '', 'unknown',
        'Belum dicek (butuh token-info CoinGecko / API key).', hard ? 3 : 1));
    } else if (val === true || (typeof val === 'string' && val.length > 0)) {
      rules.push(rule(id, label, String(val), '', hard ? 'reject' : 'watch',
        hard
          ? 'Mint authority masih hidup; supply bisa dicetak sepihak.'
          : 'Freeze authority masih hidup; token bisa dibekukan sepihak.', hard ? 3 : 1));
    } else {
      rules.push(rule(id, label, 'dicabut', '', 'pass',
        `${label} sudah dicabut.`, hard ? 3 : 1));
    }
  }

  // 8. Holder concentration (top-holders enrichment; Analyst+).
  const top10 = num(c.top10HolderPct);
  if (top10 === null) {
    rules.push(rule('holders', 'Konsentrasi 10 holder teratas', null, '%', 'unknown',
      'Belum dicek (butuh top-holders CoinGecko / plan Analyst).', 2));
  } else if (top10 <= RULES.top10HolderPct.pass) {
    rules.push(rule('holders', 'Konsentrasi 10 holder teratas', top10, '%', 'pass',
      `10 holder teratas pegang ${top10.toFixed(1)}% supply.`, 2));
  } else if (top10 <= RULES.top10HolderPct.watch) {
    rules.push(rule('holders', 'Konsentrasi 10 holder teratas', top10, '%', 'watch',
      `10 holder teratas pegang ${top10.toFixed(1)}% supply; dump satu dompet terasa.`, 2));
  } else {
    rules.push(rule('holders', 'Konsentrasi 10 holder teratas', top10, '%', 'reject',
      `10 holder teratas pegang ${top10.toFixed(1)}% supply; terlalu terkonsentrasi.`, 2));
  }

  // 9. GT Score when CoinGecko provides it.
  const gt = num(c.gtScore);
  if (gt !== null) {
    const st = gt >= RULES.gtScore.pass ? 'pass' : gt >= RULES.gtScore.watch ? 'watch' : 'reject';
    rules.push(rule('gt_score', 'GT Score (CoinGecko)', gt, '', st,
      `GT Score ${gt} dari token-info CoinGecko.`, 1));
  }

  // Weighted score over known rules only; unknown rules neither help nor hurt,
  // but they cap the verdict at WATCH (never PASS on missing safety data).
  const pts = { pass: 1, watch: 0.45, reject: 0 };
  let earned = 0, possible = 0, unknowns = 0, hardReject = false;
  for (const r of rules) {
    if (r.status === 'unknown') { unknowns++; continue; }
    earned += pts[r.status] * r.weight;
    possible += r.weight;
    if (r.status === 'reject' && ['mint_authority', 'liquidity', 'vol_liq', 'holders'].includes(r.id)) hardReject = true;
  }
  const score = possible > 0 ? Math.round((earned / possible) * 100) : 0;
  let verdict;
  if (possible === 0) verdict = 'WATCH'; // no data at all: neither pass nor reject
  else if (hardReject || score < 45) verdict = 'REJECT';
  else if (score >= 70 && unknowns === 0) verdict = 'PASS';
  else verdict = 'WATCH';

  const reasons = rules
    .filter((r) => r.status === 'reject' || r.status === 'watch')
    .map((r) => r.detail);
  return { score, verdict, rules, reasons, unknowns };
}

module.exports = { screenCandidate, RULES, fmtUsd, num };
