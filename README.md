# EkorPanjang Scout

**An autonomous long-tail Solana token scout agent for Indonesian retail traders.**
It scans Solana pools, screens them with 9 transparent risk rules, writes a
grounded risk memo in Indonesian (English toggle included), and keeps watching
your pinned tokens on its own — rejecting rug-shaped tokens before you become
their exit liquidity.

Built for **Long Tail — a CoinGecko API × Superteam hackathon on Solana**
(AI Agents track), December 2026.

- **Repository:** https://github.com/Jackxyz72/ekorpanjang-scout
- **Demo video (≤3 min):** link to be added after upload — a local recording
  is kept at `docs/demo.mp4` in the project folder (not committed if large).

![Live scan results (CoinGecko API, Solana)](docs/screenshots/04-scan-live.png)

## The mechanic

1. **Scan** — fetch trending or newly-created Solana pools.
2. **Screen** — 9 deterministic rules, each showing the actual number and the
   threshold it was judged against: liquidity floor, pool age,
   volume/liquidity (wash-trading smell), 24h price-change sanity,
   FDV/liquidity, mint authority, freeze authority, top-10 holder
   concentration, GT Score. Hard rejects: live mint authority, liquidity
   under $10k, wash-level volume, extreme holder concentration.
   Missing safety data caps the verdict at **WATCH** — never PASS on unknowns.
3. **Memo** — a short Indonesian risk memo generated from the fetched fields
   only. Every figure is traceable; nothing is invented.
4. **Watch** — pin tokens to a watchlist; the agent re-scans on an interval
   and logs alerts when liquidity drops >20%, the verdict flips, or mint
   authority changes. Every scan/decision lands in an append-only decision log.
5. **Due diligence** — paste any Solana token address for the same treatment.

Scores and verdicts are EkorPanjang Scout's own computation, not CoinGecko
fields. This is a risk screen, not financial advice.

## Run it (one command)

Requires Node.js ≥ 18. Zero dependencies, no build step.

```bash
npm start          # http://localhost:4173
npm run demo       # same, but forced clearly-labeled sample data
npm test           # 12 unit tests: screening / memo / normalization / live-shape parsing
```

### API key

Copy `.env.example` to `.env` and set `COINGECKO_API_KEY` (the Analyst-plan
key from the hackathon access form). The key stays server-side; the browser
only talks to this app's own `/api/*` routes.

- **With a key** (`live-pro`): pro-api base, token-info + top-holders
  enrichment fills the mint/freeze/holder/GT-Score checks.
- **Without a key** (`live-public`): pool scans still work on CoinGecko's
  public rate-limited endpoints; enrichment endpoints return 401, so those
  checks honestly show as `unknown` and verdicts cap at WATCH.
- **Sample mode**: synthetic fixtures, badged `DATA SAMPLE` everywhere —
  never presented as live data.

## How CoinGecko API is used

CoinGecko onchain data is the product's core input — every number on screen
comes from these endpoints (network id `solana`), proxied server-side with
the `x-cg-pro-api-key` header when a key is configured:

| Endpoint | What it drives |
| --- | --- |
| `GET /onchain/networks/solana/trending_pools` | Trending-pool scan (price, 24h change, volume, reserve/liquidity, FDV, pool age) |
| `GET /onchain/networks/solana/new_pools` | New-pool scan — where rugs are born |
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Paste-an-address due diligence; deepest pool wins |
| `GET /onchain/networks/solana/tokens/{address}/info` | Mint/freeze authority, GT Score, holder distribution |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Top-10 holder concentration (Analyst+) |

Data attribution ("Data: CoinGecko API") is shown in the UI footer and in
every memo, with the fetch timestamp.

Verified live against the pro API on 11 Dec 2026 with the hackathon Analyst
key: all five endpoints above returned 200; enrichment populated
mint/freeze authority, GT Score and top-10 holder concentration on the
scan (e.g. a trending token screened with 0 unknown checks, top-10 holders
19.91% — cross-checked identical between token-info distribution and the
top-holders list). Note the live shapes: authority fields are the strings
`"yes"`/`"no"`, and top-holders rows live under
`data.attributes.holders` with string percentages; the parser handles both
and regression tests pin them.

## How Solana is used

The agent works entirely on **Solana onchain data**: every pool, token,
liquidity reserve, authority flag and holder figure is a Solana (SPL) token
or DEX pool fetched through CoinGecko's `solana` network endpoints. Token
addresses are validated as Solana base58 addresses, and the watchlist tracks
Solana tokens over time. No wallet connection or transaction signing is
required — the agent is read-only by design, so it can run unattended.

## Screenshots

Live mode (Analyst key, real Solana pools, 11 Dec 2026):

| Scan + watchlist + decision log (live) | 9 rules & memo detail (live) | Mobile (live) |
| --- | --- | --- |
| ![scan live](docs/screenshots/04-scan-live.png) | ![rules live](docs/screenshots/05-rules-memo-live.png) | ![mobile live](docs/screenshots/06-mobile-live.png) |

Sample mode (labeled synthetic fixtures, no key needed):

| Scan (sample) | Rules & memo (sample) | Mobile (sample) |
| --- | --- | --- |
| ![scan](docs/screenshots/01-scan-sample.png) | ![rules](docs/screenshots/02-rules-memo.png) | ![mobile](docs/screenshots/03-mobile.png) |

## Project layout

```
server.js            zero-dep Node server: API proxy, watchlist loop, decision log
src/coingecko.js     CoinGecko client + defensive normalization
src/screen.js        9-rule deterministic risk screen (pure, tested)
src/memo.js          template memo from fetched fields only (ID/EN)
src/sample.js        labeled synthetic fixtures for demo mode
public/index.html    single-page UI, no build step
test/*.test.js       node:test unit tests (incl. live-response-shape fixtures)
data/state.json      watchlist + log (gitignored, created at runtime)
```

## Built during the hackathon

Written from scratch during the Long Tail build window (1–15 Dec 2026).
The Builder Kit was read only for endpoint shapes; no kit/recipe code is used.
