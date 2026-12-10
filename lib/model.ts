// Token Launch Radar model: one sealed DefiLlama snapshot in, one ranked board out.
//
// Universe. The board is every watchlist slug (the floor, never a ceiling) plus every
// protocol below the floor that passes the same screen the house applied above it:
// records no token (mcap, gecko_id and symbol all null), category is not Bridge,
// Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX, the name
// carries no version marker and no whole word wrapped/staked/staking, and it does not
// begin with an exchange's name. Above-floor protocols the house left off the watchlist
// stay off: the screen that removed them (a parent protocol DefiLlama records) is not
// in the snapshot's ten fields, so re-adding them would rank other protocols' products.
// Protocols whose token already trades are never ranked; they calibrate the model and
// are shown separately as the market's own values.
//
// Implied value, calibrated on the snapshot itself (no hardcoded names, no outside data):
//
//   comps     = live protocols (mcap recorded) in the same category, ratio mcap/TVL
//               winsorized to [0.01, 2.5]; category median shrunk toward the global
//               median in log space with weight n/(n+6), clamped to [0.03, 1.20]
//   implied   = TVL x category_multiple
//             x (1 + 0.40 x clamp(change_7d, -40, 60) / 100)      momentum, damped
//             x (0.70 + 0.30 x (1 - exp(-age_days / 540)))          maturity, saturating
//             x min(1.12, 1 + 0.03 x log2(chain_count))             distribution breadth
//
// Unknown age counts as 270 days and unknown change as 0; both widen the uncertainty
// band instead of pretending to knowledge. The band and a confidence grade travel with
// every row, and a 0-100 farm-priority signal (value density, momentum, dilution,
// pre-token window, breadth) is scored separately from value: rank answers "what
// would the token be worth", signal answers "where is farming least crowded".

export interface SnapshotProtocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: SnapshotProtocol[]; watchlist: string[];
}

export const MODEL_VERSION = 'comps-radar-2';
export const PARAMS = {
  winsor_lo: 0.01, winsor_hi: 2.5, shrink_k: 6, mult_lo: 0.03, mult_hi: 1.2,
  growth_weight: 0.4, growth_floor: -40, growth_cap: 60,
  maturity_floor: 0.7, maturity_range: 0.3, maturity_tau_days: 540, unknown_age_days: 270,
  breadth_step: 0.03, breadth_cap: 1.12,
};

const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

export const recordsNoToken = (p: SnapshotProtocol): boolean =>
  p.mcap_usd === null && p.gecko_id === null && p.symbol === null;

/** The house screen, applied at every size: pre-token and not another token's product. */
export function passesScreen(p: SnapshotProtocol): boolean {
  return recordsNoToken(p)
    && !(p.category !== null && EXCLUDED_CATEGORIES.has(p.category))
    && !VERSIONED.test(p.name) && !WRAPPED_WORD.test(p.name) && !EXCHANGE_PREFIX.test(p.name);
}

const DAY_MS = 86_400_000;
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`), b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const round = (n: number, d: number): number => { const f = 10 ** d; return Math.round(n * f) / f; };
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export interface CategoryCal { category: string; comps_n: number; comps_median: number | null; multiple: number; }

/** Category multiples calibrated from live-token comparables in the same snapshot. */
export function calibrate(snapshot: Snapshot): { global_median: number; comps_total: number; byCategory: Map<string, CategoryCal> } {
  const ratiosByCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) continue; // wrappers/CEX price the parent, not a launch
    const r = clamp(p.mcap_usd / p.tvl_usd, PARAMS.winsor_lo, PARAMS.winsor_hi);
    all.push(r);
    const cat = p.category ?? 'Other';
    if (!ratiosByCat.has(cat)) ratiosByCat.set(cat, []);
    ratiosByCat.get(cat)!.push(r);
  }
  const globalMedian = all.length ? median(all) : 0.2;
  const byCategory = new Map<string, CategoryCal>();
  const cats = new Set(snapshot.protocols.map((p) => p.category ?? 'Other'));
  for (const cat of [...cats].sort()) {
    const rs = ratiosByCat.get(cat) ?? [];
    const med = rs.length ? median(rs) : null;
    // Log-space shrinkage: a category with one wild comparable barely moves off the global median.
    const w = rs.length / (rs.length + PARAMS.shrink_k);
    const blended = med === null ? globalMedian : Math.exp(w * Math.log(med) + (1 - w) * Math.log(globalMedian));
    byCategory.set(cat, {
      category: cat, comps_n: rs.length,
      comps_median: med === null ? null : round(med, 4),
      multiple: round(clamp(blended, PARAMS.mult_lo, PARAMS.mult_hi), 4),
    });
  }
  return { global_median: round(globalMedian, 4), comps_total: all.length, byCategory };
}

export interface Scored {
  implied: number; multiple: number; comps_n: number; comps_median: number | null;
  growth_mult: number; maturity_mult: number; breadth_mult: number;
  age_days: number | null; band_lo: number; band_hi: number; confidence: 'A' | 'B' | 'C'; signal: number;
}

export function score(p: SnapshotProtocol, asOf: string, cal: CategoryCal): Scored {
  const age = ageDays(asOf, p.listed_at);
  const growth = clamp(p.change_7d ?? 0, PARAMS.growth_floor, PARAMS.growth_cap);
  const growthMult = 1 + (growth / 100) * PARAMS.growth_weight;
  const maturityMult = PARAMS.maturity_floor
    + PARAMS.maturity_range * (1 - Math.exp(-(age ?? PARAMS.unknown_age_days) / PARAMS.maturity_tau_days));
  const breadthMult = Math.min(PARAMS.breadth_cap, 1 + PARAMS.breadth_step * Math.log2(Math.max(1, p.chains.length)));
  // Multipliers are rounded to 4dp before multiplying, so the dashboard's in-page
  // recomputation from the stored row reproduces the board value exactly.
  const implied = Math.max(1, Math.round(p.tvl_usd * cal.multiple
    * round(growthMult, 4) * round(maturityMult, 4) * round(breadthMult, 4)));
  const bandFactor = 1.3 + (cal.comps_n < 3 ? 0.45 : cal.comps_n < 6 ? 0.25 : 0.1)
    + (age === null ? 0.2 : 0) + (p.change_7d === null ? 0.15 : 0);
  const confidence: Scored['confidence'] =
    cal.comps_n >= 6 && age !== null && p.change_7d !== null ? 'A'
    : cal.comps_n >= 2 && age !== null ? 'B' : 'C';
  // Farm priority, deliberately not value: cheap implied value per TVL dollar, momentum,
  // low dilution (small TVL), a still-open pre-token window, and chain breadth.
  const density = clamp((cal.multiple - 0.03) / 0.6, 0, 1);
  const momentum = clamp(0.5 + growth / 60, 0, 1);
  const dilution = clamp(1 - (Math.log10(Math.max(p.tvl_usd, 1e6)) - 6.7) / 2.8, 0, 1);
  const windowOpen = age === null ? 0.45 : clamp(1 - age / 1600, 0.1, 1);
  const breadth = clamp(Math.log2(Math.max(1, p.chains.length)) / 4, 0, 1);
  const signal = Math.round(100 * (0.3 * density + 0.2 * momentum + 0.25 * dilution + 0.15 * windowOpen + 0.1 * breadth));
  return {
    implied, multiple: cal.multiple, comps_n: cal.comps_n, comps_median: cal.comps_median,
    growth_mult: round(growthMult, 4), maturity_mult: round(maturityMult, 4), breadth_mult: round(breadthMult, 4),
    age_days: age, band_lo: Math.max(1, Math.round(implied / bandFactor)),
    band_hi: Math.round(implied * bandFactor), confidence, signal,
  };
}

// ---------------------------------------------------------------- farm plans
export interface FarmStep { text: string; cost: string; time: string; }

/** Cheapest sensible chain the protocol already runs on, so gas does not eat the farm. */
const CHEAP_CHAINS = ['Base', 'Arbitrum', 'Optimism', 'Solana', 'Polygon', 'Binance', 'Avalanche', 'Monad', 'Ink', 'Plasma', 'Sui', 'Stellar', 'Flare'];
export function farmChain(p: SnapshotProtocol): string {
  for (const c of CHEAP_CHAINS) if (p.chains.includes(c)) return c;
  return p.chains[0] ?? 'its main chain';
}
export const capitalFor = (tvl: number): number =>
  tvl >= 1e9 ? 300 : tvl >= 2.5e8 ? 200 : tvl >= 5e7 ? 150 : tvl >= 1.5e7 ? 100 : 60;
export const holdDaysFor = (age: number | null): number =>
  age === null ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30;

interface Playbook { primary: string; repeat: string; risk: string; }
function playbook(p: SnapshotProtocol, capital: number, chain: string): Playbook {
  const c = (p.category ?? '').toLowerCase(), n = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('liquidity manager'))
    return { primary: `Deposit $${capital} of USDC into ${n}'s largest ${chain} vault and keep the vault shares in the farming wallet`, repeat: `top up or rotate $${Math.max(25, capital / 4)} between two ${n} vaults so the wallet shows allocator activity, not one static deposit`, risk: `Vault risk is curator risk: check what the ${n} vault actually holds and its withdrawal queue before sizing up; a vault share is not a stablecoin.` };
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('uncollateralized'))
    return { primary: `Supply $${capital} of USDC to ${n} on ${chain}, then borrow about 30% back against it and repay within the week`, repeat: `supply, borrow and repay a small amount so both sides of the ${n} market count the wallet`, risk: `Keep the borrow under 40% of collateral: a liquidation on ${n} costs more than any points are worth, and rates can spike without warning.` };
  if (c.includes('dex') || c.includes('farm') || c.includes('leveraged'))
    return { primary: `Add $${capital} to ${n}'s deepest stablecoin pool on ${chain} (USDC pair first, volatile pair only if you accept impermanent loss)`, repeat: `swap about $${Math.max(20, capital / 5)} through ${n} and re-add the proceeds to the pool`, risk: `Impermanent loss and pool-token depegs are the cost here: prefer ${n}'s stable pairs and check the pool's own TVL trend before adding.` };
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options') || c.includes('synthetic') || c.includes('basis'))
    return { primary: `Deposit $${capital} of USDC as margin on ${n} (${chain}) and open one small delta-neutral hedge, then close it after a day`, repeat: `open and close one minimum-size hedge so ${n} records recurring volume, never directional size`, risk: `Funding and liquidation risk dominate: keep leverage at 1-2x on ${n}, set alerts, and treat margin as money that can go to zero.` };
  if (c.includes('rwa') || c.includes('anchor') || c.includes('decentralized btc'))
    return { primary: `Mint or buy $${capital} of ${n}'s yield asset on ${chain} and hold it in the farming wallet, not on an exchange`, repeat: `add $${Math.max(25, capital / 4)} or redeem and re-mint a slice so ${n} sees a second dated action`, risk: `Redemption terms are the risk: read ${n}'s lock-up, KYC and issuer terms first; an RWA token you cannot redeem is a donation.` };
  if (c.includes('stable') || c.includes('wrapper'))
    return { primary: `Mint $${capital} of ${n}'s stable asset on ${chain} through the protocol itself, then use it in one partner pool`, repeat: `mint or redeem $${Math.max(25, capital / 4)} so ${n} records primary-market activity, not just holding`, risk: `Depeg risk is real: watch ${n}'s peg and reserve disclosures weekly and exit to USDC if it trades under $0.99 for a day.` };
  if (c.includes('yield'))
    return { primary: `Deposit $${capital} of USDC into ${n}'s main ${chain} strategy and leave the receipt token unstaked-but-held in the wallet`, repeat: `compound or move $${Math.max(25, capital / 4)} to a second ${n} strategy`, risk: `Yield is rented, not owned: if ${n}'s APY collapses or TVL halves in a week, withdraw first and ask questions after.` };
  if (c.includes('prediction'))
    return { primary: `Fund $${capital} on ${n} (${chain}) and place small positions in three unrelated markets instead of one big bet`, repeat: `settle or add one small position so ${n} shows activity across separate weeks`, risk: `This is a market, not a deposit: cap total exposure at the $${capital} and never chase a losing position to farm volume.` };
  if (c.includes('insurance'))
    return { primary: `Buy $${capital} of cover through ${n} on ${chain} for a protocol you actually use, and keep the policy token`, repeat: `renew or extend the ${n} policy for a second period`, risk: `Cover only pays on its exact terms: read ${n}'s exclusions before buying, and do not insure a position smaller than the premium.` };
  if (c.includes('chain') || c.includes('payments') || c.includes('card'))
    return { primary: `Bridge $${capital} of USDC to ${chain} and make three real transactions in ${n}'s ecosystem (swap, lend, pay) in the first week`, repeat: `make two or three genuine ${chain} transactions through ${n} apps`, risk: `Bridge and ecosystem risk: use ${n}'s official bridge link only, and keep the bridged amount at farm size until withdrawals are proven.` };
  if (c.includes('restak') || c.includes('staking pool'))
    return { primary: `Stake $${capital} of the native asset through ${n} on ${chain} and keep the receipt in the farming wallet`, repeat: `stake or restake a further $${Math.max(25, capital / 4)} so ${n} records a second epoch`, risk: `Slashing and lock-up risk: check ${n}'s unbonding period before staking; you may not be able to exit when you want to.` };
  return { primary: `Deposit $${capital} of USDC into ${n} on ${chain} through its own app and keep the position open`, repeat: `make one more genuine ${n} transaction (deposit, swap or vote)`, risk: `Smart-contract risk applies to every row: farm size only, revoke stale approvals monthly, and never sign a permit you cannot read.` };
}

/** Six concrete steps derived from the protocol's own record: category, chains, TVL, age. */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = farmChain(p), capital = capitalFor(p.tvl_usd), hold = holdDaysFor(age);
  const play = playbook(p, capital, chain);
  const gas = chain === 'Ethereum' ? '$6-15' : '$0.10-2';
  const multi = p.chains.length > 1
    ? ` Repeat the first deposit on a second chain ${p.name} runs on (${p.chains.find((c) => c !== chain) ?? chain}) with $25 if gas is cheap there.`
    : '';
  return [
    { text: `Use a fresh wallet holding only farm funds, fund it on ${chain}, and verify you are on ${p.name}'s official app from its own site or docs before connecting.`, cost: `${gas} of gas to fund and approve`, time: '10 minutes' },
    { text: `${play.primary}.${multi}`, cost: `$${capital} of capital plus ${gas} of gas`, time: '15 minutes to set up' },
    { text: `Every week, ${play.repeat}. Spread actions across at least 4 separate weeks; one burst of transactions reads as a sybil, not a user.`, cost: `about ${gas} of gas a week`, time: '10 minutes a week' },
    { text: `Hold the position at least ${hold} days${age !== null && age < 180 ? ' (this protocol is young, so the qualifying window is likely still open and long)' : ''} and check TVL weekly; exit early if TVL falls 40% from entry.`, cost: `the $${capital} stays deployed; budget a 5-10% drawdown`, time: `${hold} days` },
    { text: play.risk, cost: 'nothing to check; the cost of skipping it is the position', time: '10 minutes of reading' },
    { text: `Log wallet, dates, amounts and transaction hashes; when ${p.name} publishes points or a claim, use only the link it publishes and never pay to claim.`, cost: 'no fee to check or claim', time: '5 minutes, then 10 at claim time' },
  ];
}
export function stepText(s: FarmStep): string {
  let t = `${s.text} Cost: ${s.cost}. Time: ${s.time}.`;
  if (t.length > 600) t = `${t.slice(0, 596)}...`;
  return t;
}

// ---------------------------------------------------------------- board
export interface BoardRow {
  rank: number; slug: string; name: string; category: string | null; chains: string[];
  tier: 'watchlist' | 'early'; tvl_usd: number; change_7d: number | null;
  listed_at: string | null; age_days: number | null; implied_value_usd: number;
  band_lo_usd: number; band_hi_usd: number; confidence: string; signal: number;
  model: { multiple: number; comps_n: number; comps_median: number | null;
    growth_multiplier: number; maturity_multiplier: number; breadth_multiplier: number };
  farm_capital_usd: number; farm_chain: string; farm_hold_days: number; farm_steps: string[];
}
export interface LiveRow { slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; mcap_usd: number; ratio: number; change_7d: number | null; }
export interface RadarData {
  as_of: string; source: string; floor_usd: number; model_version: string;
  params: typeof PARAMS; global_median: number; comps_total: number;
  universe: number; watchlist_size: number; board_size: number; early_size: number;
  screened: { records_token: number; wrapped_or_exchange: number; above_floor_house_screened: number };
  calibration: CategoryCal[]; rows: BoardRow[]; live: LiveRow[];
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const cal = calibrate(snapshot);
  const watch = new Set(snapshot.watchlist);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) { const p = bySlug.get(slug); if (p) chosen.set(slug, p); }
  for (const p of snapshot.protocols)
    if (!chosen.has(p.slug) && p.tvl_usd < snapshot.floor_usd && passesScreen(p)) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({
    p, s: score(p, snapshot.as_of, cal.byCategory.get(p.category ?? 'Other')!),
  }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : 1));
  const board: BoardRow[] = scored.map(({ p, s }, i) => ({
    rank: i + 1, slug: p.slug, name: p.name, category: p.category, chains: p.chains,
    tier: watch.has(p.slug) ? 'watchlist' : 'early',
    tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at, age_days: s.age_days,
    implied_value_usd: s.implied, band_lo_usd: s.band_lo, band_hi_usd: s.band_hi,
    confidence: s.confidence, signal: s.signal,
    model: { multiple: s.multiple, comps_n: s.comps_n, comps_median: s.comps_median,
      growth_multiplier: s.growth_mult, maturity_multiplier: s.maturity_mult, breadth_multiplier: s.breadth_mult },
    farm_capital_usd: capitalFor(p.tvl_usd), farm_chain: farmChain(p),
    farm_hold_days: holdDaysFor(s.age_days),
    farm_steps: farmSteps(p, s.age_days).map(stepText),
  }));

  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && !(p.category && EXCLUDED_CATEGORIES.has(p.category)))
    .sort((a, b) => (b.mcap_usd! - a.mcap_usd!) || (a.slug < b.slug ? -1 : 1))
    .slice(0, 24)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, ratio: round(p.mcap_usd! / Math.max(1, p.tvl_usd), 3),
      change_7d: p.change_7d }));

  const screened = {
    records_token: snapshot.protocols.filter((p) => !recordsNoToken(p)).length,
    wrapped_or_exchange: snapshot.protocols.filter((p) => recordsNoToken(p) && !passesScreen(p)).length,
    above_floor_house_screened: snapshot.protocols.filter((p) =>
      passesScreen(p) && p.tvl_usd >= snapshot.floor_usd && !watch.has(p.slug)).length,
  };
  const usedCats = new Set(board.map((r) => r.category ?? 'Other'));
  const radar: RadarData = {
    as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION, params: PARAMS,
    global_median: cal.global_median, comps_total: cal.comps_total,
    universe: snapshot.protocols.length, watchlist_size: snapshot.watchlist.length,
    board_size: board.length, early_size: board.filter((r) => r.tier === 'early').length,
    screened,
    calibration: [...cal.byCategory.values()].filter((c) => usedCats.has(c.category))
      .sort((a, b) => b.multiple - a.multiple),
    rows: board, live,
  };
  return { board, radar };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'duplicate slug on the board';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length) return `board misses watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `board has ${board.length} rows, under 100`;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `rank ${i + 1} is ${r.rank}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} implied value invalid`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} farm step count`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} farm step length ${s.length}`;
  }
  if (board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'all implied values equal';
  return null;
}

export function parseSnapshot(text: string): Snapshot {
  const o = JSON.parse(text) as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !Array.isArray(o.protocols) || !Array.isArray(o.watchlist)
    || typeof o.floor_usd !== 'number' || typeof o.source !== 'string')
    throw new Error('snapshot.json is not the sealed shape');
  const protocols = (o.protocols as Record<string, unknown>[]).map((p) => ({
    slug: String(p.slug), name: String(p.name),
    category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: Number(p.tvl_usd),
    change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
    mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
    listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
    gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
    symbol: typeof p.symbol === 'string' ? p.symbol : null,
  }));
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Dashboard data: farm steps are regenerated in the page by the same derivation (app.js),
 *  so they are stripped here; board.json carries the authoritative strings. */
export function dataScript(radar: RadarData): string {
  const slim = { ...radar, rows: radar.rows.map(({ farm_steps: _steps, ...row }) => row) };
  return `window.RADAR=${JSON.stringify(slim)};\n`;
}
