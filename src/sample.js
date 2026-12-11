'use strict';
/*
 * Clearly-labeled SAMPLE data for demo mode (no API key / offline judging).
 * These are synthetic fixtures shaped like CoinGecko onchain responses;
 * they are NOT live market data and the UI badges them as sample.
 * Timestamps are generated relative to "now" so pool-age rules behave.
 */
function hoursAgo(h) { return new Date(Date.now() - h * 3600000).toISOString(); }

function sampleCandidates() {
  return [
    { name: 'Contoh Sehat / SOL', symbol: 'SEHAT', tokenAddress: 'SampleSehat1111111111111111111111111111111',
      poolAddress: 'SamplePoolSehat111111111111111111111111111', dex: 'raydium',
      priceUsd: 0.0421, priceChange24hPct: 12.4, liquidityUsd: 412000, volume24hUsd: 388000,
      fdvUsd: 3900000, poolCreatedAt: hoursAgo(24 * 21), mintAuthority: false, freezeAuthority: false,
      top10HolderPct: 21.5, gtScore: 82 },
    { name: 'Contoh Pantau / SOL', symbol: 'PANTAU', tokenAddress: 'SamplePantau111111111111111111111111111111',
      poolAddress: 'SamplePoolPantau11111111111111111111111111', dex: 'orca',
      priceUsd: 0.00317, priceChange24hPct: 68.9, liquidityUsd: 36500, volume24hUsd: 142000,
      fdvUsd: 2100000, poolCreatedAt: hoursAgo(30), mintAuthority: false, freezeAuthority: true,
      top10HolderPct: 44.2, gtScore: 55 },
    { name: 'Contoh Rug / SOL', symbol: 'RUGX', tokenAddress: 'SampleRug111111111111111111111111111111111',
      poolAddress: 'SamplePoolRug11111111111111111111111111111', dex: 'pumpfun',
      priceUsd: 0.00000812, priceChange24hPct: 412.0, liquidityUsd: 4200, volume24hUsd: 96000,
      fdvUsd: 810000, poolCreatedAt: hoursAgo(1.5), mintAuthority: true, freezeAuthority: true,
      top10HolderPct: 71.8, gtScore: 18 },
    { name: 'Contoh Wash / SOL', symbol: 'WASH', tokenAddress: 'SampleWash11111111111111111111111111111111',
      poolAddress: 'SamplePoolWash1111111111111111111111111111', dex: 'meteora',
      priceUsd: 0.118, priceChange24hPct: -8.2, liquidityUsd: 58000, volume24hUsd: 1740000,
      fdvUsd: 9600000, poolCreatedAt: hoursAgo(24 * 9), mintAuthority: false, freezeAuthority: false,
      top10HolderPct: 38.0, gtScore: 47 },
    { name: 'Contoh Sepi / SOL', symbol: 'SEPI', tokenAddress: 'SampleSepi11111111111111111111111111111111',
      poolAddress: 'SamplePoolSepi1111111111111111111111111111', dex: 'raydium',
      priceUsd: 0.00754, priceChange24hPct: -22.6, liquidityUsd: 18900, volume24hUsd: 210,
      fdvUsd: 640000, poolCreatedAt: hoursAgo(24 * 40), mintAuthority: false, freezeAuthority: false,
      top10HolderPct: 27.9, gtScore: 61 },
    { name: 'Contoh Baru / SOL', symbol: 'BARU', tokenAddress: 'SampleBaru11111111111111111111111111111111',
      poolAddress: 'SamplePoolBaru1111111111111111111111111111', dex: 'pumpswap',
      priceUsd: 0.000421, priceChange24hPct: 96.3, liquidityUsd: 27400, volume24hUsd: 88000,
      fdvUsd: 420000, poolCreatedAt: hoursAgo(4), mintAuthority: null, freezeAuthority: null,
      top10HolderPct: null, gtScore: null },
  ];
}

module.exports = { sampleCandidates };
