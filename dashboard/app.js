// Capital-efficiency launch radar — page logic. Data arrives as window.RADAR
// from ../data.js, written by main.ts from the same board as board.json, so
// the screenshots and the code cannot disagree. No network, no framework.
(function () {
  'use strict';
  var data = window.RADAR || { meta: {}, rows: [] };
  var rows = data.rows, meta = data.meta;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var money = function (v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(0) + 'k';
    return '$' + v;
  };
  var growth = function (v) {
    if (v === null) return '<span class="psub">unreported</span>';
    var cls = v >= 0 ? 'pos' : 'neg';
    return '<span class="' + cls + '">' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  };

  // Header numbers come straight from the model meta, never typed by hand.
  $('kpis').innerHTML = [
    [meta.board_rows, 'protocols boarded'],
    [meta.watchlist_total + '/' + meta.watchlist_total, 'watchlist covered'],
    [meta.tier_a + ' A · ' + meta.tier_b + ' B', 'measured / unmeasured inflow'],
    [meta.fee_coverage, 'fee-data coverage'],
    [meta.as_of, 'snapshot date'],
  ].map(function (k) {
    return '<div class="kpi"><b>' + esc(k[0]) + '</b><span>' + esc(k[1]) + '</span></div>';
  }).join('');
  $('feeCoverage').textContent = meta.fee_coverage;
  var wrappedCats = 0, otherReasons = [];
  Object.keys(meta.excluded || {}).forEach(function (reason) {
    if (reason.indexOf('wrapped/staked/bridge/CEX category') === 0) wrappedCats += meta.excluded[reason];
    else otherReasons.push(meta.excluded[reason] + ' × ' + reason);
  });
  $('exclusions').textContent = otherReasons.concat([
    wrappedCats + ' × wrapped/staked/bridge/CEX category',
  ]).join('; ') + '.';
  $('sourceLine').textContent = 'Source: ' + meta.source + ' · floor $' +
    Number(meta.floor_usd).toLocaleString('en-US') + ' · ' + meta.protocols_total +
    ' protocols in snapshot. Click any row for its detail and farm plan.';

  var cats = [];
  rows.forEach(function (r) { if (cats.indexOf(r.category) < 0) cats.push(r.category); });
  cats.sort();
  $('cat').innerHTML = '<option value="">all categories</option>' + cats.map(function (c) {
    return '<option>' + esc(c) + '</option>';
  }).join('');

  var selected = rows.length ? rows[0].slug : null;

  function visible() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value, tier = $('tier').value, sort = $('sort').value;
    var watchOnly = $('watchOnly').checked;
    var out = rows.filter(function (r) {
      if (cat && r.category !== cat) return false;
      if (tier && r.tier !== tier) return false;
      if (watchOnly && !r.watchlist) return false;
      if (q) {
        var hay = (r.name + ' ' + r.slug + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      score: function (a, b) { return b.score - a.score || a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd || a.rank - b.rank; },
      growth: function (a, b) {
        var av = a.change_7d === null ? -1e9 : a.change_7d;
        var bv = b.change_7d === null ? -1e9 : b.change_7d;
        return bv - av || a.rank - b.rank;
      },
    };
    return out.sort(by[sort] || by.rank);
  }

  function renderBoard() {
    var list = visible();
    $('count').textContent = list.length + ' of ' + rows.length + ' shown';
    $('rows').innerHTML = list.slice(0, 60).map(function (r) {
      var badges = (r.watchlist ? '<span class="badge watch">watchlist</span>' : '') +
        (r.tier === 'B' ? '<span class="badge tierb">tier B</span>' : '');
      return '<tr data-slug="' + esc(r.slug) + '"' +
        (r.slug === selected ? ' class="selected"' : '') + '>' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' + badges +
        '<div class="psub">' + esc(r.category) + ' · ' + esc(r.slug) + '</div></td>' +
        '<td><div class="eff"><span class="bar"><i style="width:' + r.score + '%"></i></span>' +
        r.score.toFixed(1) + '</div></td>' +
        '<td>' + money(r.tvl_usd) + '</td><td>' + growth(r.change_7d) + '</td>' +
        '<td>' + r.chains.length + '</td>' +
        '<td class="num">' + money(r.implied_value_usd) + '</td></tr>';
    }).join('') || '<tr><td colspan="7">No protocol matches this filter.</td></tr>';
    Array.prototype.forEach.call($('rows').querySelectorAll('tr[data-slug]'), function (tr) {
      tr.addEventListener('click', function () { select(tr.getAttribute('data-slug')); });
    });
  }

  function compRow(label, weight, value) {
    return '<div class="comp-row"><span>' + label + ' ' + weight + '</span>' +
      '<span class="bar"><i style="width:' + Math.round(value * 100) + '%"></i></span>' +
      '<b>' + value.toFixed(2) + '</b></div>';
  }

  function renderDetail() {
    var r = rows.filter(function (x) { return x.slug === selected; })[0] || rows[0];
    if (!r) { $('detail').innerHTML = '<p>No data.</p>'; return; }
    var c = r.components;
    $('detail').innerHTML =
      '<p class="kicker" style="color:var(--amber)">Rank #' + r.rank + ' · tier ' + r.tier +
      (r.watchlist ? ' · watchlist' : ' · early, below the floor or unlisted') + '</p>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.category) + ' · ' + esc(r.slug) +
      ' · records no token in the snapshot</p>' +
      '<div class="bigvalue"><small>Implied launch value (efficiency-adjusted)</small>' +
      money(r.implied_value_usd) + '</div>' +
      '<div class="comp">' +
      compRow('Inflow', '35%', c.inflow) + compRow('Scale', '30%', c.scale) +
      compRow('Spread', '20%', c.spread) + compRow('Durability', '15%', c.durability) +
      '<div class="comp-row"><span><strong>Score</strong></span><span></span><b>' +
      r.score.toFixed(1) + '</b></div></div>' +
      '<div class="facts">' +
      '<div class="fact"><span>TVL</span><b>' + money(r.tvl_usd) + '</b></div>' +
      '<div class="fact"><span>7-day change</span><b>' +
      (r.change_7d === null ? 'unreported (tier B)' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(2) + '%') +
      '</b></div>' +
      '<div class="fact"><span>Tracked since</span><b>' + esc(r.listed_at || 'unreported') + '</b></div>' +
      '<div class="fact"><span>Value / TVL</span><b>' +
      (100 * r.implied_value_usd / r.tvl_usd).toFixed(1) + '%</b></div></div>' +
      '<h3>Chains (' + r.chains.length + ')</h3><div class="chips">' +
      r.chains.map(function (ch) { return '<span class="chip">' + esc(ch) + '</span>'; }).join('') +
      '</div>' +
      '<h3>How to farm it — cost &amp; time stated</h3><ol class="farm">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '<p class="fine">No points program or airdrop is recorded for this protocol in the ' +
      'snapshot; step 1 verifies what exists before any money moves.</p>';
  }

  function select(slug) { selected = slug; renderBoard(); renderDetail(); }
  ['q', 'cat', 'tier', 'sort', 'watchOnly'].forEach(function (id) {
    $(id).addEventListener('input', renderBoard);
    $(id).addEventListener('change', renderBoard);
  });

  window.addEventListener('hashchange', function () { location.reload(); });
  // Deep links for screenshots and sharing: #detail=<slug>, #cat=<category>,
  // #tier=B, #watch=1, #q=<text>, #sort=score — combined with &.
  var hash = {};
  location.hash.replace(/^#/, '').split('&').forEach(function (pair) {
    var i = pair.indexOf('=');
    if (i > 0) hash[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1));
  });
  if (hash.cat) $('cat').value = hash.cat;
  if (hash.tier) $('tier').value = hash.tier;
  if (hash.sort) $('sort').value = hash.sort;
  if (hash.q) $('q').value = hash.q;
  if (hash.watch) $('watchOnly').checked = true;
  if (hash.detail && rows.some(function (r) { return r.slug === hash.detail; })) {
    selected = hash.detail;
  }
  renderBoard();
  renderDetail();
})();
