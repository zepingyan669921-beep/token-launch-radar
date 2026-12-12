'use strict';
// Pre-Token Radar page. Data arrives as compact arrays in z-data.js, written
// by main.ts from the same board as board.json:
// [rank, slug, name, category, chains, tvl, change7d, ageDays, implied,
//  multiple, confidence, tags, watchlist, growthF, ageF, reachF, scaleF,
//  farmCost, farmWeeks]
const D = window.RADAR;
const F = { rank:0, slug:1, name:2, cat:3, chains:4, tvl:5, ch7:6, age:7,
  implied:8, mult:9, conf:10, tags:11, watch:12, gf:13, af:14, rf:15, sf:16,
  cost:17, weeks:18 };
const rows = D.rows;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));

function money(n) {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'k';
  return '$' + n;
}
function ageText(days) {
  if (days === null) return '—';
  if (days < 60) return days + 'd';
  if (days < 730) return (days / 30.4).toFixed(0) + ' mo';
  return (days / 365).toFixed(1) + ' yr';
}
function ch7Html(v) {
  if (v === null) return '<span class="na">n/r</span>';
  const cls = v > 0.05 ? 'pos' : v < -0.05 ? 'neg' : 'na';
  return `<span class="${cls}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
}
function shortChains(chains) {
  const list = chains.split(', ');
  return list.length > 4 ? list.slice(0, 4).join(', ') + ` +${list.length - 4} more` : chains;
}
function tagHtml(r) {
  if (!r[F.tags]) return '';
  return r[F.tags].split('|').map((t) => {
    const cls = t === 'Watchlist' ? 'tag watch'
      : t === 'Momentum' || t === 'Attention debt' ? 'tag hot'
      : t === 'Cooling' ? 'tag cold' : 'tag';
    return `<span class="${cls}">${esc(t)}</span>`;
  }).join('');
}

// Header stats and the comparables strip come straight from the model meta,
// so the page can never claim coverage the board does not have.
const m = D.meta;
$('stats').innerHTML = [
  [m.protocols_scanned, 'protocols scanned'],
  [rows.length, 'pre-token ranked'],
  [`${m.watchlist_covered}/${m.watchlist_total}`, 'watchlist covered'],
  ['×' + m.global_median_multiple, 'median traded multiple'],
].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
$('comps').innerHTML = D.comps.filter((c) => c.peers >= 2).slice(0, 12).map((c) =>
  `<span class="comp">${esc(c.category)} <b>×${c.multiple.toFixed(2)}</b> · ${c.peers} traded peers</span>`
).join('');
$('foot').textContent =
  `Snapshot as of ${m.as_of} · ${m.source} · watchlist floor ${money(m.floor_usd)} TVL · ` +
  `model: ${m.model}.`;

function fillSelect(id, values, allLabel) {
  $(id).innerHTML = `<option value="">${allLabel}</option>` +
    values.map((v) => `<option>${esc(v)}</option>`).join('');
}
fillSelect('cat', [...new Set(rows.map((r) => r[F.cat]))].sort(), 'All categories');
fillSelect('chain', [...new Set(rows.flatMap((r) => r[F.chains].split(', ')))].sort(), 'All chains');
fillSelect('tag', [...new Set(rows.flatMap((r) => r[F.tags] ? r[F.tags].split('|') : []))].sort(), 'All signals');

const SORTERS = {
  rank: (a, b) => a[F.rank] - b[F.rank],
  tvl: (a, b) => b[F.tvl] - a[F.tvl],
  growth: (a, b) => (b[F.ch7] ?? -999) - (a[F.ch7] ?? -999),
  age: (a, b) => (b[F.age] ?? -1) - (a[F.age] ?? -1),
  conf: (a, b) => b[F.conf] - a[F.conf] || a[F.rank] - b[F.rank],
};

function visible() {
  const q = $('q').value.trim().toLowerCase();
  const cat = $('cat').value, chain = $('chain').value, tag = $('tag').value;
  const watchOnly = $('watchOnly').checked;
  return rows.filter((r) =>
    (!q || (r[F.name] + ' ' + r[F.cat] + ' ' + r[F.chains]).toLowerCase().includes(q)) &&
    (!cat || r[F.cat] === cat) &&
    (!chain || r[F.chains].split(', ').includes(chain)) &&
    (!tag || (r[F.tags] && r[F.tags].split('|').includes(tag))) &&
    (!watchOnly || r[F.watch] === 1),
  ).sort(SORTERS[$('sort').value]);
}

function render() {
  const list = visible();
  $('count').textContent = `${list.length} of ${rows.length} protocols`;
  $('empty').hidden = list.length > 0;
  $('rows').innerHTML = list.map((r) => `
    <tr data-slug="${esc(r[F.slug])}" class="${r[F.rank] <= 3 ? 'top3' : ''}" tabindex="0">
      <td class="r rank">${r[F.rank]}</td>
      <td class="name">${esc(r[F.name])}<small>${esc(shortChains(r[F.chains]))}</small></td>
      <td class="cat">${esc(r[F.cat])}</td>
      <td class="r">${money(r[F.tvl])}</td>
      <td class="r">${ch7Html(r[F.ch7])}</td>
      <td class="r">${ageText(r[F.age])}</td>
      <td class="r">×${r[F.mult].toFixed(2)}</td>
      <td class="r implied">${money(r[F.implied])}</td>
      <td><span class="conf"><span class="bar"><i style="width:${r[F.conf]}%"></i></span>${r[F.conf]}</span></td>
      <td>${tagHtml(r)}</td>
    </tr>`).join('');
  for (const tr of document.querySelectorAll('#rows tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openDetail(tr.dataset.slug); });
  }
}
for (const id of ['q', 'cat', 'chain', 'tag', 'sort', 'watchOnly']) {
  $(id).addEventListener('input', render);
  $(id).addEventListener('change', render);
}

// Farm playbooks mirror lib/model.ts: same category actions, same sizing by
// TVL tier, so the detail view and board.json tell the reader the same plan.
const PLAYBOOKS = {
  'Risk Curators': ['deposit into its curated vaults', 'the vault UI', 'spread across two vaults with different underlying markets so one bad allocation cannot zero the position'],
  'Onchain Capital Allocator': ['allocate to its strategy vaults', 'the allocator app', 'pick the strategy with the longest track record, not the highest headline APY'],
  'Dexs': ['provide liquidity and route swaps', 'the exchange UI', 'add liquidity to one volatile pair and one stable pair, then rebalance weekly'],
  'Lending': ['supply and borrow against collateral', 'the lending market', 'keep health factor above 1.8 and loop only once, so a 20% dip cannot liquidate you'],
  'RWA': ['buy into its tokenised-asset pools', 'the issuer portal', 'complete any KYC early; RWA allocations are often capped per verified wallet'],
  'Yield': ['stake into its yield strategies', 'the strategy page', 'prefer strategies whose yield comes from fees or basis, not from emissions of another token'],
  'Yield Aggregator': ['deposit into its auto-compounding vaults', 'the vault page', 'harvest and redeposit monthly; compounding cadence is a common points multiplier'],
  'Derivatives': ['trade perps and provide margin liquidity', 'the trading terminal', 'run small delta-neutral hedges; volume from hedged flow counts the same as directional flow'],
  'CDP': ['mint its stablecoin against collateral', 'the mint page', 'hold the minted stablecoin in its own savings module instead of selling it immediately'],
  'Basis Trading': ['fund its delta-neutral basis vault', 'the vault page', 'size for the funding-rate winter: assume carry halves for a month and check you still stay'],
  'Chain': ['bridge in and use its native apps weekly', 'the official bridge', 'touch three different native apps; single-app wallets are the classic sybil filter'],
  'Restaking': ['restake through its operator set', 'the restaking dashboard', 'delegate to an operator outside the top three; decentralisation bonuses reward it'],
  'Staking Pool': ['stake into its pools', 'the staking page', 'lock for the longest term you can afford; lock duration is usually weighted'],
  'Liquidity Manager': ['deposit into its managed LP vaults', 'the vault page', 'choose vaults on pairs you would hold anyway, so impermanent loss is a cost you already accepted'],
  'Leveraged Farming': ['open a leveraged farm position', 'the farming UI', 'cap leverage at 2x and set a price alert 15% above liquidation'],
};
function farmSteps(r) {
  const book = PLAYBOOKS[r[F.cat]] ||
    ['use its core product with real size', 'the official app', 'use every shipped feature once; breadth of usage is what snapshot criteria usually measure'];
  const chains = r[F.chains].split(', ');
  const tier = r[F.tvl] >= 5e8 ? 3 : r[F.tvl] >= 1e8 ? 2 : r[F.tvl] >= 25e6 ? 1 : 0;
  const size = [250, 750, 2000, 5000][tier];
  const weeks = r[F.weeks];
  const gas = chains.length > 3 ? 40 : 15;
  return [
    `Set up one clean wallet on ${chains[0]} and fund it with $${size + gas} (about $${gas} of that is gas headroom); one wallet, used consistently, beats five dust wallets.`,
    `On ${book[1]}, ${book[0]} with $${size}; screenshot the position and note the date, so you can prove duration if a snapshot asks.`,
    `In week one, ${book[2]}.`,
    `Stay for ${weeks} weeks minimum and touch the position weekly (top up, claim, or rebalance for 10 minutes); duration and repeat activity are the two signals every points programme weights.`,
    chains.length > 1
      ? `Repeat a smaller $${Math.round(size / 4)} position on a second chain (${chains[1]}); multi-chain usage is cheap insurance against a single-chain snapshot.`
      : `Join its Discord and governance forum and make two substantive posts over the ${weeks} weeks; community roles have decided allocations before.`,
    'Track any points or season announcements weekly, and if a token is announced, claim in the first week and sell half into the listing spike; keep the rest only if the FDV is under the implied value on this board.',
  ];
}

function openDetail(slug) {
  const r = rows.find((x) => x[F.slug] === slug);
  if (!r) return;
  const comp = D.comps.find((c) => c.category === r[F.cat]);
  const steps = farmSteps(r);
  $('detail').innerHTML = `
    <div class="head">
      <div>
        <h2>#${r[F.rank]} ${esc(r[F.name])}</h2>
        <p class="meta">${esc(r[F.cat])} · ${esc(r[F.chains])} · records no token on DefiLlama
        ${r[F.watch] ? '· on the $50M+ watchlist' : '· below the watchlist floor, found early'}</p>
        <p>${tagHtml(r)}</p>
      </div>
      <button class="close" id="closeDetail">Close ✕</button>
    </div>
    <div class="price">
      <div class="stat"><b>${money(r[F.implied])}</b><span>implied launch value</span></div>
      <div class="stat"><b>${money(r[F.tvl])}</b><span>TVL in snapshot</span></div>
      <div class="stat"><b>$${r[F.cost].toLocaleString('en-US')}</b><span>farm budget</span></div>
      <div class="stat"><b>${r[F.weeks]} weeks</b><span>minimum stay</span></div>
      <div class="stat"><b>${r[F.conf]}/100</b><span>model confidence</span></div>
    </div>
    <h3>Valuation, with the working shown</h3>
    <table class="breakdown">
      <tr><td>TVL</td><td>${money(r[F.tvl])}</td></tr>
      <tr><td>× ${esc(r[F.cat])} multiple (median mcap/TVL of ${comp ? comp.peers : 0} traded peers, shrunk to global ×${m.global_median_multiple})</td><td>×${r[F.mult].toFixed(3)}</td></tr>
      <tr><td>× growth (7-day TVL ${r[F.ch7] === null ? 'unreported' : (r[F.ch7] > 0 ? '+' : '') + r[F.ch7].toFixed(1) + '%'}, damped)</td><td>×${r[F.gf].toFixed(3)}</td></tr>
      <tr><td>× age (${ageText(r[F.age])} running with no token recorded)</td><td>×${r[F.af].toFixed(3)}</td></tr>
      <tr><td>× reach (${r[F.chains].split(', ').length} chain${r[F.chains].includes(',') ? 's' : ''})</td><td>×${r[F.rf].toFixed(3)}</td></tr>
      <tr><td>× scale (multiples compress as TVL grows)</td><td>×${r[F.sf].toFixed(3)}</td></tr>
      <tr><td><strong>Implied value if it launched at this record</strong></td><td><strong>${money(r[F.implied])}</strong></td></tr>
    </table>
    <h3>Farm plan — $${r[F.cost].toLocaleString('en-US')} over ${r[F.weeks]} weeks, ~10 minutes a week</h3>
    <ol class="plan">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <p class="risk">Risk: no token may ever launch, points may never convert, and the position itself
    can lose money. The budget above is sized so a zero allocation hurts but does not wound; never
    farm with money you need back on a date.</p>`;
  $('scrim').hidden = false;
  $('closeDetail').addEventListener('click', closeDetail);
  $('closeDetail').focus();
}
function closeDetail() { $('scrim').hidden = true; }
$('scrim').addEventListener('click', (e) => { if (e.target === $('scrim')) closeDetail(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetail(); });

$('traded').innerHTML = D.traded.slice(0, 12).map((p) => `
  <div class="peer"><b>${esc(p.name)}</b>
  <span>${esc(p.category)} · TVL ${money(p.tvl_usd)} · mcap ${money(p.mcap_usd)} ·
  <span class="mult">×${p.multiple.toFixed(2)}</span></span></div>`).join('');

render();
// Deep links for screenshots and sharing: #detail=<slug>, #cat=<category>.
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('cat')) { $('cat').value = hash.get('cat'); render(); }
if (hash.get('detail')) openDetail(hash.get('detail'));
