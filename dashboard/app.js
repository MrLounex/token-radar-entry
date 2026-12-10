// Token Launch Radar dashboard. Reads window.RADAR (data.js, written by main.ts beside
// dashboard/) and renders the ranked pre-token board, filters, a per-protocol detail
// view, the live-token comparables that calibrate the model, and the calibration table.
// No network, no framework: every number shown is recomputed or read from data.js.
(function () {
  'use strict';

  // ---- farm plan derivation: the same function main.ts writes into board.json ----
  var CHEAP = ['Base', 'Arbitrum', 'Optimism', 'Solana', 'Polygon', 'Binance', 'Avalanche', 'Monad', 'Ink', 'Plasma', 'Sui', 'Stellar', 'Flare'];
  function farmChain(p) {
    for (var i = 0; i < CHEAP.length; i++) if (p.chains.indexOf(CHEAP[i]) >= 0) return CHEAP[i];
    return p.chains[0] || 'its main chain';
  }
  function capitalFor(tvl) { return tvl >= 1e9 ? 300 : tvl >= 2.5e8 ? 200 : tvl >= 5e7 ? 150 : tvl >= 1.5e7 ? 100 : 60; }
  function holdDaysFor(age) { return age === null || age === undefined ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30; }
  function playbook(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), n = p.name, q = Math.max(25, capital / 4);
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('liquidity manager') >= 0)
      return { primary: "Deposit $" + capital + " of USDC into " + n + "'s largest " + chain + " vault and keep the vault shares in the farming wallet", repeat: "top up or rotate $" + q + " between two " + n + " vaults so the wallet shows allocator activity, not one static deposit", risk: "Vault risk is curator risk: check what the " + n + " vault actually holds and its withdrawal queue before sizing up; a vault share is not a stablecoin." };
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('uncollateralized') >= 0)
      return { primary: "Supply $" + capital + " of USDC to " + n + " on " + chain + ", then borrow about 30% back against it and repay within the week", repeat: "supply, borrow and repay a small amount so both sides of the " + n + " market count the wallet", risk: "Keep the borrow under 40% of collateral: a liquidation on " + n + " costs more than any points are worth, and rates can spike without warning." };
    if (c.indexOf('dex') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('leveraged') >= 0)
      return { primary: "Add $" + capital + " to " + n + "'s deepest stablecoin pool on " + chain + " (USDC pair first, volatile pair only if you accept impermanent loss)", repeat: "swap about $" + Math.max(20, capital / 5) + " through " + n + " and re-add the proceeds to the pool", risk: "Impermanent loss and pool-token depegs are the cost here: prefer " + n + "'s stable pairs and check the pool's own TVL trend before adding." };
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('options') >= 0 || c.indexOf('synthetic') >= 0 || c.indexOf('basis') >= 0)
      return { primary: "Deposit $" + capital + " of USDC as margin on " + n + " (" + chain + ") and open one small delta-neutral hedge, then close it after a day", repeat: "open and close one minimum-size hedge so " + n + " records recurring volume, never directional size", risk: "Funding and liquidation risk dominate: keep leverage at 1-2x on " + n + ", set alerts, and treat margin as money that can go to zero." };
    if (c.indexOf('rwa') >= 0 || c.indexOf('anchor') >= 0 || c.indexOf('decentralized btc') >= 0)
      return { primary: "Mint or buy $" + capital + " of " + n + "'s yield asset on " + chain + " and hold it in the farming wallet, not on an exchange", repeat: "add $" + q + " or redeem and re-mint a slice so " + n + " sees a second dated action", risk: "Redemption terms are the risk: read " + n + "'s lock-up, KYC and issuer terms first; an RWA token you cannot redeem is a donation." };
    if (c.indexOf('stable') >= 0 || c.indexOf('wrapper') >= 0)
      return { primary: "Mint $" + capital + " of " + n + "'s stable asset on " + chain + " through the protocol itself, then use it in one partner pool", repeat: "mint or redeem $" + q + " so " + n + " records primary-market activity, not just holding", risk: "Depeg risk is real: watch " + n + "'s peg and reserve disclosures weekly and exit to USDC if it trades under $0.99 for a day." };
    if (c.indexOf('yield') >= 0)
      return { primary: "Deposit $" + capital + " of USDC into " + n + "'s main " + chain + " strategy and leave the receipt token unstaked-but-held in the wallet", repeat: "compound or move $" + q + " to a second " + n + " strategy", risk: "Yield is rented, not owned: if " + n + "'s APY collapses or TVL halves in a week, withdraw first and ask questions after." };
    if (c.indexOf('prediction') >= 0)
      return { primary: "Fund $" + capital + " on " + n + " (" + chain + ") and place small positions in three unrelated markets instead of one big bet", repeat: "settle or add one small position so " + n + " shows activity across separate weeks", risk: "This is a market, not a deposit: cap total exposure at the $" + capital + " and never chase a losing position to farm volume." };
    if (c.indexOf('insurance') >= 0)
      return { primary: "Buy $" + capital + " of cover through " + n + " on " + chain + " for a protocol you actually use, and keep the policy token", repeat: "renew or extend the " + n + " policy for a second period", risk: "Cover only pays on its exact terms: read " + n + "'s exclusions before buying, and do not insure a position smaller than the premium." };
    if (c.indexOf('chain') >= 0 || c.indexOf('payments') >= 0 || c.indexOf('card') >= 0)
      return { primary: "Bridge $" + capital + " of USDC to " + chain + " and make three real transactions in " + n + "'s ecosystem (swap, lend, pay) in the first week", repeat: "make two or three genuine " + chain + " transactions through " + n + " apps", risk: "Bridge and ecosystem risk: use " + n + "'s official bridge link only, and keep the bridged amount at farm size until withdrawals are proven." };
    if (c.indexOf('restak') >= 0 || c.indexOf('staking pool') >= 0)
      return { primary: "Stake $" + capital + " of the native asset through " + n + " on " + chain + " and keep the receipt in the farming wallet", repeat: "stake or restake a further $" + q + " so " + n + " records a second epoch", risk: "Slashing and lock-up risk: check " + n + "'s unbonding period before staking; you may not be able to exit when you want to." };
    return { primary: "Deposit $" + capital + " of USDC into " + n + " on " + chain + " through its own app and keep the position open", repeat: "make one more genuine " + n + " transaction (deposit, swap or vote)", risk: "Smart-contract risk applies to every row: farm size only, revoke stale approvals monthly, and never sign a permit you cannot read." };
  }
  function farmSteps(p) {
    var chain = farmChain(p), capital = capitalFor(p.tvl_usd), hold = holdDaysFor(p.age_days);
    var play = playbook(p, capital, chain);
    var gas = chain === 'Ethereum' ? '$6-15' : '$0.10-2';
    var second = p.chains.filter(function (c) { return c !== chain; })[0] || chain;
    var multi = p.chains.length > 1
      ? " Repeat the first deposit on a second chain " + p.name + " runs on (" + second + ") with $25 if gas is cheap there." : '';
    return [
      { text: "Use a fresh wallet holding only farm funds, fund it on " + chain + ", and verify you are on " + p.name + "'s official app from its own site or docs before connecting.", cost: gas + " of gas to fund and approve", time: "10 minutes" },
      { text: play.primary + "." + multi, cost: "$" + capital + " of capital plus " + gas + " of gas", time: "15 minutes to set up" },
      { text: "Every week, " + play.repeat + ". Spread actions across at least 4 separate weeks; one burst of transactions reads as a sybil, not a user.", cost: "about " + gas + " of gas a week", time: "10 minutes a week" },
      { text: "Hold the position at least " + hold + " days" + (p.age_days !== null && p.age_days !== undefined && p.age_days < 180 ? " (this protocol is young, so the qualifying window is likely still open and long)" : "") + " and check TVL weekly; exit early if TVL falls 40% from entry.", cost: "the $" + capital + " stays deployed; budget a 5-10% drawdown", time: hold + " days" },
      { text: play.risk, cost: "nothing to check; the cost of skipping it is the position", time: "10 minutes of reading" },
      { text: "Log wallet, dates, amounts and transaction hashes; when " + p.name + " publishes points or a claim, use only the link it publishes and never pay to claim.", cost: "no fee to check or claim", time: "5 minutes, then 10 at claim time" }
    ];
  }
  function stepText(s) {
    var t = s.text + " Cost: " + s.cost + ". Time: " + s.time + ".";
    return t.length > 600 ? t.slice(0, 596) + "..." : t;
  }
  if (typeof window !== 'undefined') window.RADAR_FARM = { farmSteps: farmSteps, stepText: stepText };

  var DATA = typeof window !== 'undefined' ? window.RADAR : null;
  if (!DATA || typeof document === 'undefined') return;
  var app = document.getElementById('app');

  // State: URL query wins (deterministic screenshots), hash is the shareable mirror.
  var params = new URLSearchParams(location.search);
  var state = {
    tab: params.get('tab') || 'board', q: params.get('q') || '',
    cat: params.get('cat') || 'all', chain: params.get('chain') || 'all',
    tier: params.get('tier') || 'all', min: Number(params.get('min') || 0),
    sort: params.get('sort') || 'rank', dir: params.get('dir') === '1' ? 1 : -1,
    detail: params.get('detail') || null
  };
  if (state.sort === 'rank') state.dir = 1;

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    return d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd';
  }
  // The model recomputed in the page: detail view proves board.json and code agree.
  function impliedOf(r) {
    var m = r.model;
    return Math.max(1, Math.round(r.tvl_usd * m.multiple * m.growth_multiplier * m.maturity_multiplier * m.breadth_multiplier));
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(x); });
      else node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }
  function syncUrl() {
    var p = new URLSearchParams();
    if (state.tab !== 'board') p.set('tab', state.tab);
    if (state.q) p.set('q', state.q);
    if (state.cat !== 'all') p.set('cat', state.cat);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.tier !== 'all') p.set('tier', state.tier);
    if (state.min) p.set('min', String(state.min));
    if (state.sort !== 'rank') { p.set('sort', state.sort); p.set('dir', String(state.dir)); }
    if (state.detail) p.set('detail', state.detail);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p.toString() : ''));
  }

  var maxImplied = DATA.rows[0].implied_value_usd;
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.cat !== 'all' && (r.category || 'Other') !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier !== 'all' && r.tier !== state.tier) return false;
      if (r.implied_value_usd < state.min) return false;
      if (q && (r.name + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = { rank: 'rank', value: 'implied_value_usd', tvl: 'tvl_usd', chg: 'change_7d', age: 'age_days', signal: 'signal' }[state.sort] || 'rank';
    rows.sort(function (a, b) {
      var x = a[key] === null ? -Infinity : a[key], y = b[key] === null ? -Infinity : b[key];
      return (x - y) * state.dir || a.rank - b.rank;
    });
    return rows;
  }

  function header() {
    var totalImplied = DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    return el('header', null,
      el('div', { class: 'top' },
        el('div', null,
          el('div', { class: 'eyebrow', text: 'Pre-token radar · snapshot ' + DATA.as_of }),
          el('h1', null, 'Token Launch Radar ', el('span', { class: 'thin', text: '— what a launch would be worth' })),
          el('p', { class: 'lede' },
            el('b', { text: DATA.board_size + ' protocols that record no token' }),
            ', ranked by implied launch value calibrated on the ' + DATA.comps_total +
            ' live tokens in the same snapshot — and how to farm each one before any launch.'),
          el('div', { class: 'formula' },
            'implied = TVL × ', el('b', { text: 'category multiple' }),
            ' (live mcap/TVL, shrunk) × momentum × maturity × chain breadth')),
        el('div', { class: 'stats' },
          stat(DATA.board_size, 'ranked pre-token', true),
          stat(DATA.watchlist_size + ' + ' + DATA.early_size, 'watchlist + early'),
          stat(fmtUsd(totalImplied), 'total implied'),
          stat(DATA.global_median.toFixed(2) + '×', 'median live mcap/TVL'))),
      el('div', { class: 'funnel' },
        el('b', { text: DATA.universe + ' protocols' }), ' in snapshot',
        el('span', { class: 'arr', text: '→' }), DATA.screened.records_token + ' already record a token (they calibrate, never rank)',
        el('span', { class: 'arr', text: '→' }), DATA.screened.wrapped_or_exchange + ' wrapped / staked / bridge / CEX products screened out',
        el('span', { class: 'arr', text: '→' }), DATA.screened.above_floor_house_screened + ' above-floor left off by the house screen stay off',
        el('span', { class: 'arr', text: '→' }), el('b', { text: DATA.board_size + ' ranked' })));
    function stat(n, l, hero) {
      return el('div', { class: 'stat' + (hero ? ' hero' : '') },
        el('div', { class: 'n', text: String(n) }), el('div', { class: 'l', text: l }));
    }
  }

  function tabs() {
    var defs = [['board', 'Pre-token board (' + DATA.board_size + ')'],
      ['live', 'Live-token comparables (' + DATA.live.length + ')'],
      ['cal', 'Model calibration']];
    return el('nav', { class: 'tabs', 'aria-label': 'Views' }, defs.map(function (d) {
      return el('button', { class: 'tab', type: 'button', 'aria-pressed': state.tab === d[0] ? 'true' : 'false',
        text: d[1], onclick: function () { state.tab = d[0]; syncUrl(); render(); } });
    }));
  }

  function controls(count) {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains); }, []))).sort();
    function select(label, value, options, onchange) {
      var s = el('select', { 'aria-label': label }, options.map(function (o) {
        return el('option', { value: o[0], text: o[1], selected: String(o[0]) === String(value) ? 'selected' : null });
      }));
      s.addEventListener('change', function () { onchange(s.value); syncUrl(); render(); });
      return el('label', null, label, s);
    }
    var search = el('input', { type: 'search', placeholder: 'Search protocols…', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', function () {
      state.q = search.value; syncUrl();
      var pos = search.selectionStart; render();
      var again = document.querySelector('input[type="search"]');
      if (again) { again.focus(); again.setSelectionRange(pos, pos); }
    });
    return el('div', { class: 'controls' },
      el('label', null, 'Search', search),
      select('Category', state.cat, [['all', 'All categories']].concat(cats.map(function (c) { return [c, c]; })),
        function (v) { state.cat = v; }),
      select('Chain', state.chain, [['all', 'All chains']].concat(chains.map(function (c) { return [c, c]; })),
        function (v) { state.chain = v; }),
      select('Tier', state.tier, [['all', 'Watchlist + early'], ['watchlist', 'Watchlist only'], ['early', 'Early only']],
        function (v) { state.tier = v; }),
      select('Min implied', state.min, [[0, 'Any value'], [1000000, '≥ $1M'], [5000000, '≥ $5M'], [10000000, '≥ $10M'], [25000000, '≥ $25M'], [50000000, '≥ $50M']],
        function (v) { state.min = Number(v); }),
      el('button', { class: 'clear', type: 'button', text: 'Clear filters', onclick: function () {
        state.q = ''; state.cat = 'all'; state.chain = 'all'; state.tier = 'all'; state.min = 0; syncUrl(); render();
      } }),
      el('span', { class: 'count' }, 'Showing ', el('b', { text: String(count) }), ' of ' + DATA.board_size));
  }

  function sortTh(key, label, cls) {
    var arrow = state.sort === key ? (state.dir === 1 ? ' ^' : ' v') : '';
    return el('th', { class: cls || null },
      el('button', { type: 'button', text: label + arrow, onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'rank' ? 1 : -1; }
        syncUrl(); render();
      } }));
  }

  function boardTable(rows) {
    var visMax = rows.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 1);
    if (!rows.length) return el('div', { class: 'empty' },
      el('div', { text: 'No protocol matches these filters.' }),
      el('button', { type: 'button', text: 'Clear filters', onclick: function () {
        state.q = ''; state.cat = 'all'; state.chain = 'all'; state.tier = 'all'; state.min = 0; syncUrl(); render();
      } }));
    var body = rows.map(function (r) {
      var sigCls = r.signal >= 60 ? 'sig hi' : r.signal >= 45 ? 'sig mid' : 'sig';
      return el('tr', { class: r.rank <= 3 ? 'top3' : null, tabindex: '0', role: 'button',
          'aria-label': 'Open ' + r.name + ' detail',
          onclick: function () { state.detail = r.slug; syncUrl(); render(); },
          onkeydown: function (e) { if (e.key === 'Enter') { state.detail = r.slug; syncUrl(); render(); } } },
        el('td', { class: 'rank', text: String(r.rank) }),
        el('td', { class: 'proto' },
          el('span', { class: 'pname', text: r.name }),
          el('span', { class: 'badge ' + (r.tier === 'watchlist' ? 'watch' : 'early'),
            text: r.tier === 'watchlist' ? 'WATCHLIST' : 'EARLY' }),
          el('div', { class: 'pmeta', text: (r.category || 'Other') + ' · ' +
            r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') })),
        el('td', { class: 'value' },
          el('div', { class: 'val', text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'band', text: fmtUsd(r.band_lo_usd) + ' – ' + fmtUsd(r.band_hi_usd) + ' · conf ' + r.confidence }),
          el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.max(1.5, 100 * r.implied_value_usd / visMax) + '%' }))),
        el('td', { text: fmtUsd(r.tvl_usd) }),
        el('td', { class: r.change_7d === null ? 'dim' : r.change_7d >= 0 ? 'pos' : 'neg', text: fmtPct(r.change_7d) }),
        el('td', { class: 'dim hideS', text: fmtAge(r.age_days) }),
        el('td', { class: 'hideS', text: r.model.multiple.toFixed(2) + '×' }),
        el('td', null, el('span', { class: sigCls }, el('span', { class: 'dot' }), String(r.signal))),
        el('td', null, el('span', { class: 'farmchip', text: '$' + r.farm_capital_usd + ' · ' + r.farm_hold_days + 'd · ' + r.farm_chain })));
    });
    return el('table', null,
      el('thead', null, el('tr', null,
        sortTh('rank', '#', 'left'), el('th', { class: 'left', text: 'Protocol' }),
        sortTh('value', 'Implied value'), sortTh('tvl', 'TVL'), sortTh('chg', '7d'),
        sortTh('age', 'Age', 'hideS'), el('th', { class: 'hideS', text: 'Multiple' }),
        sortTh('signal', 'Farm signal'), el('th', { text: 'Farm plan' }))),
      el('tbody', null, body));
  }

  function liveTable() {
    return el('div', null,
      el('p', { class: 'note', style: 'margin:0 2px 12px' },
        'These tokens already trade, so they are never ranked. Their market-cap / TVL ratios are the ' +
        'comparables that set each category multiple on the board (winsorized, median, shrunk toward ' +
        'the global ' + DATA.global_median.toFixed(2) + '×).'),
      el('table', null,
        el('thead', null, el('tr', null,
          el('th', { class: 'left', text: 'Live protocol' }), el('th', { text: 'Market cap' }),
          el('th', { text: 'TVL' }), el('th', { text: 'Mcap / TVL' }), el('th', { text: '7d' }))),
        el('tbody', null, DATA.live.map(function (r) {
          return el('tr', null,
            el('td', { class: 'proto' }, el('span', { class: 'pname', text: r.name }),
              el('div', { class: 'pmeta', text: (r.category || 'Other') + ' · ' + r.chains.slice(0, 3).join(', ') })),
            el('td', { text: fmtUsd(r.mcap_usd) }), el('td', { text: fmtUsd(r.tvl_usd) }),
            el('td', { text: r.ratio.toFixed(2) + '×' }),
            el('td', { class: r.change_7d === null ? 'dim' : r.change_7d >= 0 ? 'pos' : 'neg', text: fmtPct(r.change_7d) }));
        }))));
  }

  function calTable() {
    return el('div', null,
      el('p', { class: 'note', style: 'margin:0 2px 12px' },
        'One multiple per category, derived only from this snapshot: live comparables in the category, ' +
        'ratio winsorized to [0.01×, 2.5×], median shrunk toward the global median with weight n/(n+6), ' +
        'clamped to [0.03×, 1.20×]. A category with no live comparable uses the global median and earns ' +
        'confidence C. No protocol name is special-cased anywhere in the model.'),
      el('table', null,
        el('thead', null, el('tr', null,
          el('th', { class: 'left', text: 'Category' }), el('th', { text: 'Live comps' }),
          el('th', { text: 'Comps median' }), el('th', { text: 'Multiple used' }), el('th', { text: 'Board rows' }))),
        el('tbody', null, DATA.calibration.map(function (c) {
          var rows = DATA.rows.filter(function (r) { return (r.category || 'Other') === c.category; }).length;
          return el('tr', null,
            el('td', { class: 'proto', text: c.category }),
            el('td', { text: String(c.comps_n) }),
            el('td', { text: c.comps_median === null ? '—' : c.comps_median.toFixed(2) + '×' }),
            el('td', null, el('b', { text: c.multiple.toFixed(2) + '×' })),
            el('td', { text: String(rows) }));
        }))));
  }

  function whyRanked(r) {
    var m = r.model, out = [];
    out.push(['Size: ', fmtUsd(r.tvl_usd) + ' TVL' + (r.tier === 'watchlist'
      ? ' — above the ' + fmtUsd(DATA.floor_usd) + ' watchlist floor.' : ' — below the watchlist floor, an early-radar find.')]);
    out.push(['Category pricing: ', (r.category || 'Other') + ' live tokens trade at a median ' +
      (m.comps_median === null ? '— (no live comparable; global median used)' : m.comps_median.toFixed(2) + '× TVL across ' + m.comps_n + ' comparables') +
      ', shrunk to ' + m.multiple.toFixed(2) + '× for this board.']);
    out.push(['Momentum: ', r.change_7d === null ? '7-day change unreported, counted as flat and the band widened.'
      : fmtPct(r.change_7d) + ' TVL in 7 days → ×' + m.growth_multiplier.toFixed(2) + ' (damped: one week is not a trend).']);
    out.push(['Maturity: ', r.age_days === null ? 'listing date unreported, counted as 270 days.'
      : 'tracked for ' + fmtAge(r.age_days) + ' with no token recorded → ×' + m.maturity_multiplier.toFixed(2) + '.']);
    out.push(['Breadth: ', r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') +
      ' (' + r.chains.slice(0, 4).join(', ') + (r.chains.length > 4 ? ', …' : '') + ') → ×' + m.breadth_multiplier.toFixed(2) + '.']);
    out.push(['Farm signal ' + r.signal + '/100: ', 'value density, momentum, low dilution, an open pre-token window and breadth — where farming is least crowded, separate from rank.']);
    return out;
  }

  function detailView(r) {
    var idx = DATA.rows.indexOf(r);
    var prev = DATA.rows[idx - 1], next = DATA.rows[idx + 1];
    var m = r.model, steps = farmSteps(r);
    function drow(label, frac, num, total) {
      return el('div', { class: 'drow' + (total ? ' total' : '') },
        el('span', { class: 'lab', text: label }),
        el('div', { class: 'dbar' }, el('i', { style: 'width:' + Math.min(100, Math.max(2, frac * 100)) + '%' })),
        el('span', { class: 'num', text: num }));
    }
    var panel = el('aside', { class: 'detail', role: 'dialog', 'aria-label': r.name + ' detail' },
      el('div', { class: 'dhead' },
        el('div', null,
          el('div', { class: 'eyebrow', text: 'Rank #' + r.rank + ' · ' + (r.tier === 'watchlist' ? 'Watchlist' : 'Early radar') }),
          el('h2', { text: r.name }),
          el('p', { class: 'sub', text: (r.category || 'Other') + ' · ' + r.chains.slice(0, 5).join(', ') + (r.chains.length > 5 ? ' +' + (r.chains.length - 5) + ' more' : '') +
            ' · records no token in the ' + DATA.as_of + ' snapshot' })),
        el('div', { class: 'dnav' },
          prev ? el('button', { type: 'button', text: '← #' + prev.rank, onclick: function () { state.detail = prev.slug; syncUrl(); render(); } }) : null,
          next ? el('button', { type: 'button', text: '#' + next.rank + ' →', onclick: function () { state.detail = next.slug; syncUrl(); render(); } }) : null,
          el('button', { type: 'button', text: 'Close ✕', onclick: closeDetail }))),
      el('div', { class: 'bigval', text: fmtUsd(r.implied_value_usd) }),
      el('div', { class: 'bigband', text: 'implied launch value · band ' + fmtUsd(r.band_lo_usd) + ' – ' +
        fmtUsd(r.band_hi_usd) + ' · confidence ' + r.confidence + ' · farm signal ' + r.signal + '/100' }),
      el('div', { class: 'grid' },
        cell(fmtUsd(r.tvl_usd), 'TVL'), cell(fmtPct(r.change_7d), 'TVL 7d'),
        cell(fmtAge(r.age_days), 'Tracked, no token'), cell(m.multiple.toFixed(2) + '×', 'Category multiple'),
        cell('$' + r.farm_capital_usd, 'Farm capital'), cell(r.farm_hold_days + ' days', 'Hold'),
        cell(r.farm_chain, 'Farm chain'), cell(String(m.comps_n), 'Live comparables')),
      el('h3', { class: 'sec', text: 'How the value is built' }),
      el('div', { class: 'decomp' },
        drow('TVL', r.tvl_usd / maxImplied, fmtUsd(r.tvl_usd)),
        drow('× category multiple (' + m.comps_n + ' comps)', m.multiple / 1.2, m.multiple.toFixed(2) + '×'),
        drow('× momentum (7d ' + fmtPct(r.change_7d) + ')', m.growth_multiplier / 1.3, m.growth_multiplier.toFixed(2) + '×'),
        drow('× maturity (' + fmtAge(r.age_days) + ')', m.maturity_multiplier, m.maturity_multiplier.toFixed(2) + '×'),
        drow('× chain breadth (' + r.chains.length + ')', m.breadth_multiplier / 1.12, m.breadth_multiplier.toFixed(2) + '×'),
        drow('= implied value', r.implied_value_usd / maxImplied, fmtUsd(r.implied_value_usd), true),
        el('div', { class: 'check', text: 'Recomputed in this page from the row above: ' + fmtUsd(impliedOf(r)) +
          (impliedOf(r) === r.implied_value_usd ? ' — identical to board.json.' : ' — differs from board.json (stale data).') +
          ' An estimate if the record stayed as it is, not a price and not a launch prediction.' })),
      el('h3', { class: 'sec', text: 'Farm plan — $' + r.farm_capital_usd + ' on ' + r.farm_chain + ', hold ' + r.farm_hold_days + ' days' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        return el('li', null, s.text, el('span', { class: 'ct', text: 'Cost: ' + s.cost + ' · Time: ' + s.time }));
      })),
      el('h3', { class: 'sec', text: 'Why it ranks here' }),
      el('ul', { class: 'why' }, whyRanked(r).map(function (w) {
        return el('li', null, el('b', { text: w[0] }), w[1]);
      })),
      el('div', { class: 'risk', text: 'No token is promised. "Records no token" is what the snapshot says, not proof none exists. ' +
        'Farm only money you can lose, verify the official app before connecting, and never pay to claim.' }));
    function cell(n, l) {
      return el('div', { class: 'cell' }, el('div', { class: 'n', text: n }), el('div', { class: 'l', text: l }));
    }
    return [el('div', { class: 'scrim', onclick: closeDetail }), panel];
  }
  function closeDetail() { state.detail = null; syncUrl(); render(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.detail) closeDetail(); });

  function render() {
    app.setAttribute('aria-busy', 'false');
    app.textContent = '';
    app.appendChild(header());
    app.appendChild(tabs());
    if (state.tab === 'board') {
      var rows = visibleRows();
      app.appendChild(controls(rows.length));
      app.appendChild(boardTable(rows));
      app.appendChild(el('p', { class: 'note' },
        el('b', { text: 'Reading the board. ' }),
        'Rank is by implied value; the band is the honest uncertainty (few comparables, unknown age or ' +
        'unreported growth widen it). Farm signal is separate: where a small wallet is least diluted. ' +
        'Click any row for its decomposition and six-step farm plan with costs and time. ' +
        'Source: ' + DATA.source + '. Model ' + DATA.model_version + ', computed offline from that snapshot alone.'));
    } else if (state.tab === 'live') {
      app.appendChild(liveTable());
    } else {
      app.appendChild(calTable());
    }
    if (state.detail) {
      var r = DATA.rows.filter(function (x) { return x.slug === state.detail; })[0];
      if (r) detailView(r).forEach(function (n) { app.appendChild(n); });
    }
  }
  render();
})();
