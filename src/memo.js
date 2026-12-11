'use strict';
/* Template-based risk memo. Every figure comes from the candidate object
 * (which came from a CoinGecko API field) or from the screening rules.
 * Nothing is invented: missing fields are stated as missing. */
const { fmtUsd, num } = require('./screen');

function pct(n) { return n === null ? 'n/a' : (n >= 0 ? '+' : '') + n.toFixed(1) + '%'; }

function buildMemo(c, screen, meta) {
  const lang = meta && meta.lang === 'en' ? 'en' : 'id';
  const name = c.name || c.symbol || c.tokenAddress || 'token';
  const liq = num(c.liquidityUsd), vol = num(c.volume24hUsd), fdv = num(c.fdvUsd);
  const pc = num(c.priceChange24hPct), price = num(c.priceUsd);
  const when = (meta && meta.fetchedAt) || new Date().toISOString();
  const source = meta && meta.sample
    ? (lang === 'id' ? 'DATA CONTOH (sample), bukan data live' : 'SAMPLE DATA, not live')
    : 'CoinGecko API';

  const facts = [];
  if (price !== null) facts.push(lang === 'id' ? `harga ${price < 0.01 ? price.toExponential(2) : '$' + price.toFixed(4)}` : `price ${price < 0.01 ? price.toExponential(2) : '$' + price.toFixed(4)}`);
  if (pc !== null) facts.push(lang === 'id' ? `bergerak ${pct(pc)} dalam 24 jam` : `moved ${pct(pc)} in 24h`);
  if (liq !== null) facts.push(lang === 'id' ? `likuiditas pool ${fmtUsd(liq)}` : `pool liquidity ${fmtUsd(liq)}`);
  if (vol !== null) facts.push(lang === 'id' ? `volume 24 jam ${fmtUsd(vol)}` : `24h volume ${fmtUsd(vol)}`);
  if (fdv !== null) facts.push(`FDV ${fmtUsd(fdv)}`);

  const verdictLine = {
    PASS: lang === 'id' ? 'lolos saringan awal' : 'passes the first screen',
    WATCH: lang === 'id' ? 'masuk daftar pantau, belum layak dikejar' : 'watchlist only, not worth chasing yet',
    REJECT: lang === 'id' ? 'ditolak saringan' : 'rejected by the screen',
  }[screen.verdict];

  const lines = [];
  lines.push(lang === 'id'
    ? `${name} ${verdictLine} (skor ${screen.score}/100, hitungan EkorPanjang Scout).`
    : `${name} ${verdictLine} (score ${screen.score}/100, computed by EkorPanjang Scout).`);
  if (facts.length) lines.push((lang === 'id' ? 'Angka dari data: ' : 'Numbers from the data: ') + facts.join(', ') + '.');
  if (screen.reasons.length) {
    lines.push((lang === 'id' ? 'Yang perlu diwaspadai: ' : 'Watch out: ') + screen.reasons.join(' '));
  } else {
    lines.push(lang === 'id' ? 'Tidak ada aturan yang terpicu pada data yang tersedia.' : 'No rule triggered on the available data.');
  }
  if (screen.unknowns > 0) {
    lines.push(lang === 'id'
      ? `${screen.unknowns} cek keamanan belum ada datanya, jadi vonis dibatasi maksimal PANTAU.`
      : `${screen.unknowns} safety check(s) have no data yet, so the verdict is capped at WATCH.`);
  }
  lines.push(lang === 'id'
    ? `Sumber: ${source}, diambil ${when}. Ini saringan risiko, bukan saran keuangan.`
    : `Source: ${source}, fetched ${when}. This is a risk screen, not financial advice.`);
  return lines.join(' ');
}

module.exports = { buildMemo };
