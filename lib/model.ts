// Capital-efficiency launch radar — model.
//
// Intended model: rank pre-token protocols by annualized fees produced per
// TVL dollar, blended with absolute scale. The sealed snapshot, however,
// carries exactly ten fields per protocol (slug, name, category, chains,
// tvl_usd, change_7d, mcap_usd, listed_at, gecko_id, symbol) and NO fee or
// revenue field at all: fee-data coverage is 0 of 758 protocols. Inventing
// fees would be fabrication, so the documented fallback runs instead:
//
//   efficiency proxy = how hard the capital already inside a protocol is
//   working, measured only from snapshot fields:
//     35% inflow efficiency   change_7d mapped from [-10%, +20%] to [0, 1]
//     30% scale efficiency    log10(tvl_usd) mapped from [6.7, 9.5] to [0, 1]
//     20% footprint spread    log2(1 + chains) capped at 12 chains
//     15% durability          days tracked (listed_at -> as_of), cap 3 years
//   score = 100 * weighted sum, so 0..100.
//   implied_value_usd = 16,000,000 * (tvl_usd / 1e8)^0.62 * (0.35 + score/55)
//   The 0.62 exponent keeps a giant, stagnant pool from burying a smaller,
//   fast-compounding one; the score term is the efficiency adjustment.
//
// Tiers: Tier A rows report change_7d and are ranked by implied value.
// Tier B rows report no change_7d ("unmeasured inflow"): they are flagged,
// ranked after every Tier A row by TVL then chain spread, and their implied
// value is capped at the last Tier A value so rank order stays honest.
//
// Exclusion rules (applied to every protocol, in this order):
//   1. records a token (gecko_id or symbol present) — launch already happened
//   2. category Bridge / Canonical Bridge / Liquid Staking / Liquid
//      Restaking / Restaked BTC / CEX — wrapped, staked, bridged or exchange
//      product of value that already trades
//   3. name carries whole word wrapped / staked / staking
//   4. name ends in a version marker (V2, v3, 2.0 ...) — a later version of
//      a protocol whose token question was already settled
//   5. name begins with an exchange name (Binance, Coinbase, Bybit, Kraken,
//      Bitget, OKX, Bitfinex, Gemini)
// Everything surviving is boarded, watchlist or not: the $50M floor is a
// floor, never a ceiling. "Records no token" is DefiLlama's record, not
// proof that no token exists, and the dashboard says so.

export interface Protocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: Protocol[]; watchlist: string[];
}

const BLOCKED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot lacks protocols/watchlist arrays');
  }
  return raw;
}

/** Why a protocol is kept off the board, or null when it belongs on it. */
export function exclusionReason(p: Protocol): string | null {
  if (p.gecko_id !== null || p.symbol !== null) return 'records a token';
  if (p.category !== null && BLOCKED_CATEGORIES.has(p.category)) {
    return `wrapped/staked/bridge/CEX category (${p.category})`;
  }
  if (WRAPPED_WORD.test(p.name)) return 'name says wrapped/staked/staking';
  if (VERSION_TAIL.test(p.name)) return 'versioned name';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange product';
  return null;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export interface Components { inflow: number; scale: number; spread: number; durability: number }

export function efficiencyComponents(p: Protocol, asOf: string): Components {
  const inflow = p.change_7d === null ? 0.35 : clamp01((p.change_7d + 10) / 30);
  const scale = clamp01((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.8);
  const spread = clamp01(Math.log2(1 + p.chains.length) / Math.log2(13));
  let durability = 0.3; // unreported listed_at: neutral-low, flagged in UI
  if (p.listed_at !== null) {
    const days = (Date.parse(asOf) - Date.parse(p.listed_at)) / 86_400_000;
    durability = clamp01(days / 1095);
  }
  return { inflow, scale, spread, durability };
}

export function efficiencyScore(c: Components): number {
  return 100 * (0.35 * c.inflow + 0.30 * c.scale + 0.20 * c.spread + 0.15 * c.durability);
}

export function impliedValue(p: Protocol, score: number): number {
  const raw = 16_000_000 * Math.pow(p.tvl_usd / 1e8, 0.62) * (0.35 + score / 55);
  // Guard: non-finite input (NaN TVL or score) must floor at $1, never
  // propagate NaN into the board sort or the dossier.
  return Number.isFinite(raw) ? Math.max(1, Math.round(raw)) : 1;
}

// Farm plans: concrete, category-shaped, honest about cost and time. No
// points program or airdrop is claimed for any protocol — the snapshot
// records none — so every plan starts by verifying what actually exists.
const CATEGORY_MOVES: Record<string, string> = {
  'Risk Curators': 'Deposit a small test amount into one curated vault and note the vault share token you receive',
  'Onchain Capital Allocator': 'Allocate a small test amount through one vault strategy and record the position token',
  'RWA': 'Complete any identity check the issuer requires, then buy or deposit the smallest eligible RWA position',
  'Lending': 'Supply a small amount of a major asset, then borrow a fraction against it and repay within the week',
  'Dexs': 'Make two or three real swaps, then add a small liquidity position you can afford to leave for a month',
  'Yield': 'Deposit into the flagship yield pool with an amount whose lockup you can tolerate for 30 days',
  'Yield Aggregator': 'Deposit into one auto-compounding vault and leave it untouched through at least one harvest cycle',
  'Derivatives': 'Open one small, fully-collateralised position, close it the same day, and keep the fee receipt',
  'CDP': 'Mint a small amount of the stablecoin against over-collateral, then unwind it after a few days',
  'Restaking': 'Restake a small amount through the native route only, after reading the slashing terms end to end',
  'Prediction Market': 'Place one small, genuine prediction you understand, and let it settle rather than trading in and out',
  'Basis Trading': 'Enter the smallest basis position the interface allows and hold it through one funding interval',
};
const DEFAULT_MOVE = 'Use the core product once with a small amount you can afford to leave in place for 30 days';

export function farmSteps(p: Protocol, tier: string): string[] {
  const chains = p.chains.slice(0, 3).join(', ') || 'its home chain';
  const move = CATEGORY_MOVES[p.category ?? ''] ?? DEFAULT_MOVE;
  const steps = [
    `Verify first (15 min, $0): confirm on ${p.name}'s own site and docs whether any points, season or token program exists today; this radar records none, so treat any third-party airdrop claim as unproven.`,
    `Set up on ${chains} (30-60 min, gas only): use a fresh wallet, fund it with roughly $50-$250 plus gas, and bridge only what the first position needs.`,
    `Core position (under 1 hour): ${move}; screenshot the position, date and amount so your history is provable later.`,
    'Stay real for 4-8 weeks (about 10 min a week): keep the position through normal market moves, claim any rewards the protocol itself offers, and do one genuine extra action each week instead of wash volume.',
    'Exit discipline (15 min): if a token launches, re-read the claim terms before signing anything, claim only from the official domain, and never pay a claim fee or share a seed phrase.',
  ];
  if (tier === 'B') {
    steps[0] = `Verify first (15 min, $0): ${p.name} reports no 7-day TVL change in the snapshot, so check its live TVL trend yourself before committing; no points or token program is recorded here.`;
  }
  return steps;
}

export interface Row {
  slug: string; name: string; rank: number; implied_value_usd: number;
  farm_steps: string[]; category: string; chains: string[]; tvl_usd: number;
  change_7d: number | null; listed_at: string | null; watchlist: boolean;
  tier: string; score: number; components: Components;
}

export function buildBoard(snap: Snapshot): { rows: Row[]; meta: Record<string, unknown> } {
  const watch = new Set(snap.watchlist);
  const excluded: Record<string, number> = {};
  const kept: Protocol[] = [];
  for (const p of snap.protocols) {
    const reason = exclusionReason(p);
    if (reason === null) kept.push(p);
    else excluded[reason] = (excluded[reason] ?? 0) + 1;
  }
  const scored = kept.map((p) => {
    const components = efficiencyComponents(p, snap.as_of);
    const score = efficiencyScore(components);
    return { p, components, score, implied: impliedValue(p, score), tier: p.change_7d === null ? 'B' : 'A' };
  });
  const tierA = scored.filter((s) => s.tier === 'A')
    .sort((a, b) => b.implied - a.implied || b.score - a.score || a.p.slug.localeCompare(b.p.slug));
  const tierB = scored.filter((s) => s.tier === 'B')
    .sort((a, b) => b.p.tvl_usd - a.p.tvl_usd || b.p.chains.length - a.p.chains.length || a.p.slug.localeCompare(b.p.slug));
  const capB = tierA.length ? tierA[tierA.length - 1]!.implied : Number.MAX_SAFE_INTEGER;
  const ordered = [...tierA, ...tierB];
  const rows: Row[] = ordered.map((s, i) => ({
    slug: s.p.slug,
    name: s.p.name,
    rank: i + 1,
    implied_value_usd: s.tier === 'B' ? Math.min(s.implied, capB) : s.implied,
    farm_steps: farmSteps(s.p, s.tier),
    category: s.p.category ?? 'Uncategorised',
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    watchlist: watch.has(s.p.slug),
    tier: s.tier,
    score: Math.round(s.score * 10) / 10,
    components: {
      inflow: Math.round(s.components.inflow * 1000) / 1000,
      scale: Math.round(s.components.scale * 1000) / 1000,
      spread: Math.round(s.components.spread * 1000) / 1000,
      durability: Math.round(s.components.durability * 1000) / 1000,
    },
  }));
  const meta = {
    title: 'Capital-efficiency launch radar',
    as_of: snap.as_of,
    source: snap.source,
    floor_usd: snap.floor_usd,
    protocols_total: snap.protocols.length,
    watchlist_total: snap.watchlist.length,
    board_rows: rows.length,
    tier_a: tierA.length,
    tier_b: tierB.length,
    fee_fields_present: 0,
    fee_coverage: `0/${snap.protocols.length}`,
    excluded,
  };
  return { rows, meta };
}

export function dataScript(rows: Row[], meta: Record<string, unknown>): string {
  return `window.RADAR = ${JSON.stringify({ meta, rows })};\n`;
}
