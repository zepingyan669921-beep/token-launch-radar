// Pre-Token Radar model.
//
// The snapshot lists every protocol DefiLlama tracks at $5M+ TVL. Some record
// a token that already trades (gecko_id / symbol / mcap_usd); the rest record
// no token. This model prices the second group against the first:
//
//   implied value = TVL x category multiple x growth x age x reach x scale
//
// - category multiple: the median mcap/TVL of traded protocols in the same
//   category (TVL >= $20M), winsorised to [0.02, 3] and shrunk toward the
//   global median by n/(n+4), so a category with two traded peers cannot
//   swing the board on its own.
// - growth: seven-day TVL change, damped (a +10% week is worth x1.15, not
//   x1.10 forever) and clamped to [0.55, 1.60]. Unreported growth is x0.92:
//   silence is a small discount, never a bonus.
// - age: how long the protocol has run with no token recorded. Under a
//   quarter it is unproven (x0.70); the factor ramps to x1.15 at two years,
//   because a protocol that kept its users for years without paying them in
//   a token has built up attention debt a launch would have to honour.
// - reach: +2% per extra chain, capped at ten extra chains. Distribution is
//   worth something; it is not worth everything.
// - scale: (TVL / $100M)^-0.08 clamped to [0.60, 1.25]. Traded multiples
//   compress as TVL grows, so a $3B protocol is not priced like a $30M one
//   scaled a hundred times.
//
// Eligibility mirrors the house watchlist rule at every size: no token
// recorded, not a bridge / liquid-staking / restaked / CEX product, no
// wrapped/staked/staking in the name, no version suffix, no exchange prefix.
// The watchlist (the same rule at $50M+) is a floor the board must cover;
// this board ranks every eligible protocol the snapshot holds.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface CompStat {
  category: string;
  peers: number;
  raw_median: number;
  multiple: number;
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  multiple: number;
  confidence: number;
  tags: string[];
  watchlist: boolean;
  factors: { growth: number; age: number; reach: number; scale: number };
  farm_cost_usd: number;
  farm_weeks: number;
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot must carry protocols[] and watchlist[]');
  }
  return raw;
}

export function recordsNoToken(p: Protocol): boolean {
  return !p.gecko_id && !p.symbol;
}

export function isEligible(p: Protocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (/\s(v\d+(\.\d+)?|\d+\.0)$/i.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function compStats(snapshot: Snapshot): { global: number; byCategory: Map<string, CompStat> } {
  const traded = snapshot.protocols.filter(
    (p) => p.mcap_usd && p.mcap_usd > 0 && p.tvl_usd >= 20_000_000 && !recordsNoToken(p),
  );
  const winsor = (m: number) => clamp(m, 0.02, 3);
  const global = median(traded.map((p) => winsor(p.mcap_usd! / p.tvl_usd)));
  const groups = new Map<string, number[]>();
  for (const p of traded) {
    const cat = p.category ?? 'Other';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat)!.push(winsor(p.mcap_usd! / p.tvl_usd));
  }
  const byCategory = new Map<string, CompStat>();
  for (const [category, ms] of groups) {
    const raw = median(ms);
    const w = ms.length / (ms.length + 4);
    byCategory.set(category, {
      category,
      peers: ms.length,
      raw_median: raw,
      multiple: raw * w + global * (1 - w),
    });
  }
  return { global, byCategory };
}

export function growthFactor(change7d: number | null): number {
  if (change7d === null) return 0.92;
  return clamp(1 + (change7d / 100) * 1.5, 0.55, 1.6);
}

export function ageDays(p: Protocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const days = Math.floor((Date.parse(asOf) - Date.parse(p.listed_at)) / 86_400_000);
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

export function ageFactor(days: number | null): number {
  if (days === null) return 0.85;
  const years = days / 365;
  if (years < 0.25) return 0.7 + years * 0.4;
  return clamp(0.8 + (years - 0.25) * 0.2, 0.8, 1.15);
}

export function reachFactor(chains: number): number {
  return 1 + Math.min(Math.max(chains - 1, 0), 10) * 0.02;
}

export function scaleFactor(tvl: number): number {
  return clamp(Math.pow(tvl / 100_000_000, -0.08), 0.6, 1.25);
}

function confidence(p: Protocol, peers: number, days: number | null): number {
  let score = 35;
  if (p.change_7d !== null) score += 15;
  if (days !== null) score += 15;
  if (days !== null && days > 365) score += 10;
  score += Math.min(peers, 8) * 2;
  if (p.chains.length > 1) score += 5;
  if (p.tvl_usd >= 50_000_000) score += 4;
  return clamp(Math.round(score), 5, 98);
}

function tags(p: Protocol, days: number | null, watch: boolean): string[] {
  const out: string[] = [];
  if (watch) out.push('Watchlist');
  if (p.change_7d !== null && p.change_7d >= 5) out.push('Momentum');
  if (p.change_7d !== null && p.change_7d <= -8) out.push('Cooling');
  if (days !== null && days >= 730) out.push('Attention debt');
  if (days !== null && days < 120) out.push('New');
  if (p.chains.length >= 8) out.push('Multi-chain');
  if (p.tvl_usd >= 500_000_000) out.push('Heavyweight');
  return out;
}

// Farm plans: one playbook per category family, sized by TVL tier. Every
// step names an action, a dollar size, and a cadence; the last step is the
// exit discipline. The dashboard renders the same playbooks from compact
// row data, so board.json and the page agree.
interface Playbook { action: string; venue: string; extra: string }
const PLAYBOOKS: Record<string, Playbook> = {
  'Risk Curators': { action: 'deposit into its curated vaults', venue: 'the vault UI', extra: 'spread across two vaults with different underlying markets so one bad allocation cannot zero the position' },
  'Onchain Capital Allocator': { action: 'allocate to its strategy vaults', venue: 'the allocator app', extra: 'pick the strategy with the longest track record, not the highest headline APY' },
  'Dexs': { action: 'provide liquidity and route swaps', venue: 'the exchange UI', extra: 'add liquidity to one volatile pair and one stable pair, then rebalance weekly' },
  'Lending': { action: 'supply and borrow against collateral', venue: 'the lending market', extra: 'keep health factor above 1.8 and loop only once, so a 20% dip cannot liquidate you' },
  'RWA': { action: 'buy into its tokenised-asset pools', venue: 'the issuer portal', extra: 'complete any KYC early; RWA allocations are often capped per verified wallet' },
  'Yield': { action: 'stake into its yield strategies', venue: 'the strategy page', extra: 'prefer strategies whose yield comes from fees or basis, not from emissions of another token' },
  'Yield Aggregator': { action: 'deposit into its auto-compounding vaults', venue: 'the vault page', extra: 'harvest and redeposit monthly; compounding cadence is a common points multiplier' },
  'Derivatives': { action: 'trade perps and provide margin liquidity', venue: 'the trading terminal', extra: 'run small delta-neutral hedges; volume from hedged flow counts the same as directional flow' },
  'CDP': { action: 'mint its stablecoin against collateral', venue: 'the mint page', extra: 'hold the minted stablecoin in its own savings module instead of selling it immediately' },
  'Basis Trading': { action: 'fund its delta-neutral basis vault', venue: 'the vault page', extra: 'size for the funding-rate winter: assume carry halves for a month and check you still stay' },
  'Chain': { action: 'bridge in and use its native apps weekly', venue: 'the official bridge', extra: 'touch three different native apps; single-app wallets are the classic sybil filter' },
  'Restaking': { action: 'restake through its operator set', venue: 'the restaking dashboard', extra: 'delegate to an operator outside the top three; decentralisation bonuses reward it' },
  'Staking Pool': { action: 'stake into its pools', venue: 'the staking page', extra: 'lock for the longest term you can afford; lock duration is usually weighted' },
  'Liquidity Manager': { action: 'deposit into its managed LP vaults', venue: 'the vault page', extra: 'choose vaults on pairs you would hold anyway, so impermanent loss is a cost you already accepted' },
  'Leveraged Farming': { action: 'open a leveraged farm position', venue: 'the farming UI', extra: 'cap leverage at 2x and set a price alert 15% above liquidation' },
};
const DEFAULT_PLAYBOOK: Playbook = { action: 'use its core product with real size', venue: 'the official app', extra: 'use every shipped feature once; breadth of usage is what snapshot criteria usually measure' };

export function farmPlan(p: Protocol): { steps: string[]; costUsd: number; weeks: number } {
  const book = PLAYBOOKS[p.category ?? ''] ?? DEFAULT_PLAYBOOK;
  const chain = p.chains[0] ?? 'its home chain';
  const tier = p.tvl_usd >= 500_000_000 ? 3 : p.tvl_usd >= 100_000_000 ? 2 : p.tvl_usd >= 25_000_000 ? 1 : 0;
  const size = [250, 750, 2000, 5000][tier]!;
  const weeks = [6, 8, 10, 12][tier]!;
  const gas = p.chains.length > 3 ? 40 : 15;
  const steps = [
    `Set up one clean wallet on ${chain} and fund it with $${size + gas} (about $${gas} of that is gas headroom); one wallet, used consistently, beats five dust wallets.`,
    `On ${book.venue}, ${book.action} with $${size}; screenshot the position and note the date, so you can prove duration if a snapshot asks.`,
    `In week one, ${book.extra}.`,
    `Stay for ${weeks} weeks minimum and touch the position weekly (top up, claim, or rebalance for 10 minutes); duration and repeat activity are the two signals every points programme weights.`,
    p.chains.length > 1
      ? `Repeat a smaller $${Math.round(size / 4)} position on a second chain (${p.chains[1]}); multi-chain usage is cheap insurance against a single-chain snapshot.`
      : `Join its Discord and governance forum and make two substantive posts over the ${weeks} weeks; community roles have decided allocations before.`,
    `Track any points or season announcements weekly, and if a token is announced, claim in the first week and sell half into the listing spike; keep the rest only if the FDV is under the implied value on this board.`,
  ];
  return { steps, costUsd: size + gas, weeks };
}

export interface Board {
  rows: Row[];
  meta: Record<string, unknown>;
  comps: CompStat[];
  traded: { slug: string; name: string; category: string; tvl_usd: number; mcap_usd: number; multiple: number }[];
}

export function buildBoard(snapshot: Snapshot): Board {
  const watch = new Set(snapshot.watchlist);
  const { global, byCategory } = compStats(snapshot);
  const eligible = snapshot.protocols.filter(isEligible);
  const scored = eligible.map((p) => {
    const cat = p.category ?? 'Other';
    const comp = byCategory.get(cat);
    const multiple = comp ? comp.multiple : global;
    const days = ageDays(p, snapshot.as_of);
    const factors = {
      growth: growthFactor(p.change_7d),
      age: ageFactor(days),
      reach: reachFactor(p.chains.length),
      scale: scaleFactor(p.tvl_usd),
    };
    const implied = Math.max(
      1,
      Math.round(p.tvl_usd * multiple * factors.growth * factors.age * factors.reach * factors.scale),
    );
    const plan = farmPlan(p);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: implied,
      farm_steps: plan.steps,
      category: cat,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: days,
      multiple: Math.round(multiple * 1000) / 1000,
      confidence: confidence(p, comp ? comp.peers : 0, days),
      tags: tags(p, days, watch.has(p.slug)),
      watchlist: watch.has(p.slug),
      factors: {
        growth: Math.round(factors.growth * 1000) / 1000,
        age: Math.round(factors.age * 1000) / 1000,
        reach: Math.round(factors.reach * 1000) / 1000,
        scale: Math.round(factors.scale * 1000) / 1000,
      },
      farm_cost_usd: plan.costUsd,
      farm_weeks: plan.weeks,
    } satisfies Row;
  });
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || a.slug.localeCompare(b.slug));
  scored.forEach((r, i) => (r.rank = i + 1));
  const traded = snapshot.protocols
    .filter((p) => p.mcap_usd && p.mcap_usd > 0 && !recordsNoToken(p))
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, 40)
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category ?? 'Other',
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!,
      multiple: Math.round((p.mcap_usd! / p.tvl_usd) * 1000) / 1000,
    }));
  return {
    rows: scored,
    comps: [...byCategory.values()].sort((a, b) => b.peers - a.peers),
    traded,
    meta: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      protocols_scanned: snapshot.protocols.length,
      eligible: eligible.length,
      watchlist_total: snapshot.watchlist.length,
      watchlist_covered: scored.filter((r) => r.watchlist).length,
      global_median_multiple: Math.round(global * 1000) / 1000,
      model: 'implied = TVL x category median mcap/TVL (shrunk to global) x growth x age x reach x scale',
    },
  };
}

// Compact rows for the dashboard: arrays, not objects, so 197 protocols fit
// beside the page source inside the dossier's 64 KB text budget.
// [rank, slug, name, category, chains, tvl, change7d, ageDays, implied,
//  multiple, confidence, tags, watchlist, growthF, ageF, reachF, scaleF,
//  farmCost, farmWeeks]
export function dataScript(board: Board): string {
  const rows = board.rows.map((r) => [
    r.rank, r.slug, r.name, r.category, r.chains.join(', '), r.tvl_usd,
    r.change_7d, r.age_days, r.implied_value_usd, r.multiple, r.confidence,
    r.tags.join('|'), r.watchlist ? 1 : 0, r.factors.growth, r.factors.age,
    r.factors.reach, r.factors.scale, r.farm_cost_usd, r.farm_weeks,
  ]);
  // The page renders with no network and the gate refuses URLs in script
  // specifiers; keep the data file free of addresses altogether.
  const meta = { ...board.meta, source: 'DefiLlama protocols endpoint, sealed snapshot' };
  const payload = { meta, rows, comps: board.comps, traded: board.traded };
  return `window.RADAR=${JSON.stringify(payload)};\n`;
}
