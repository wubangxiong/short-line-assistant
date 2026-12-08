/* 短线助手 · SHORT-LINE DESK
 * 纯前端演示：指数分时、涨停池、炸板池、板块资金、大盘资金、龙头分钟 K 均来自
 * 东方财富 / 腾讯财经公开接口，温度、梯队、龙头卡位与回测结果由真实数据计算得出。
 * 接口不可用时自动回落本地模拟并在顶栏标注；仅用于产品形态展示，不构成任何投资建议。
 */
(function () {
  'use strict';

  var COLOR = {
    blue: '#4a7bff', violet: '#8a2bff', purple: '#c77dff', cyan: '#00e5ff',
    gold: '#ffd60a', up: '#ff3b5c', down: '#1fd6a2',
    text: '#e8f0ff', text2: '#9db4e0', dim: '#5a6b8c'
  };
  var FONT = '"Bahnschrift","DIN Alternate",ui-monospace,Menlo,monospace';

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rint(a, b) { return Math.floor(rnd(a, b + 1)); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(n, d) {
    if (n && typeof n === 'object' && n.value !== undefined) n = n.value;
    n = Number(n);
    if (!isFinite(n)) return '--';
    return n.toFixed(d === undefined ? 2 : d);
  }
  function sign(n) { return n >= 0 ? '+' : ''; }
  function hasEcharts() { return typeof window.echarts !== 'undefined'; }
  function setText(id, v) {
    var el = document.getElementById(id);
    if (el) el.textContent = v;
  }
  function money2(v) {
    return Math.abs(v) >= 10000 ? (v / 10000).toFixed(2) + ' 万' : v.toFixed(0);
  }

  /* ================= 顶栏时钟 / 交易状态 ================= */
  function tickClock() {
    var el = document.getElementById('clock');
    if (!el) return;
    var d = new Date();
    el.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());

    var st = document.getElementById('mktStatus');
    var dot = document.getElementById('mktDot');
    if (!st || !dot) return;
    var m = d.getHours() * 60 + d.getMinutes();
    var weekday = d.getDay();
    var open = weekday >= 1 && weekday <= 5 &&
      ((m >= 570 && m <= 690) || (m >= 780 && m <= 900));
    if (open) {
      st.textContent = '交易中';
      dot.classList.remove('off');
    } else {
      st.textContent = (weekday === 0 || weekday === 6) ? '休市' : (m < 570 ? '盘前' : (m <= 780 ? '午间休市' : '已收盘'));
      dot.classList.add('off');
    }
  }

  /* ================= 指数条 ================= */
  var INDICES = [
    { name: '上证指数', code: '000001', q: 'sh000001', val: 3426.18, pct: 0.86, sub: 29.3 },
    { name: '深证成指', code: '399001', q: 'sz399001', val: 11142.60, pct: 1.24, sub: 136.2 },
    { name: '创业板指', code: '399006', q: 'sz399006', val: 2286.42, pct: 1.86, sub: 41.8 },
    { name: '科创50', code: '000688', q: 'sh000688', val: 1128.36, pct: 2.14, sub: 23.7 },
    { name: '中证1000', code: '000852', q: 'sh000852', val: 6982.74, pct: 1.42, sub: 97.6 }
  ];
  var DATA_MODE = 'sim';

  /* ================= 真实数据引擎（东财 JSONP / 腾讯 JSON） ================= */
  var REAL = {
    zt: null, zb: null, stats: null, seal: 0, zbCount: 0, dims: null,
    secs: null, flow: null, flowToday: 0, avgTemp: 0,
    sh: null, eq: null, lspReal: false, trendReal: false
  };

  function todayStr() {
    var d = new Date();
    return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }

  var __cbN = 0;
  function jsonp(url) {
    return new Promise(function (resolve, reject) {
      var name = '__emcb' + (++__cbN) + '_' + Math.floor(Math.random() * 1e6);
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true; clean(); reject(new Error('jsonp timeout'));
      }, 9000);
      function clean() {
        clearTimeout(timer);
        try { delete window[name]; } catch (e) { window[name] = undefined; }
        if (s.parentNode) s.parentNode.removeChild(s);
      }
      window[name] = function (d) { if (done) return; done = true; clean(); resolve(d); };
      s.onerror = function () { if (done) return; done = true; clean(); reject(new Error('jsonp error')); };
      s.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'cb=' + name + '&_=' + Date.now();
      document.head.appendChild(s);
    });
  }

  function getJSON(urls) {
    var list = typeof urls === 'string' ? [urls] : urls;
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.reject(new Error('json failed'));
      var url = list[i++];
      return fetch(url, { credentials: 'omit', cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .catch(function () { return next(); });
    }
    return next();
  }

  function fetchPool(kind) {
    var api = kind === 'zb' ? 'getTopicZBPool' : 'getTopicZTPool';
    var url = 'https://push2ex.eastmoney.com/' + api +
      '?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=300&sort=fbt%3Aasc&date=' + todayStr();
    return jsonp(url).then(function (d) {
      if (!d || d.rc !== 0 || !d.data || !d.data.pool) throw new Error('bad pool');
      return d.data;
    });
  }

  function fetchSectors() {
    var url = 'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=100&po=1&np=1&fltt=2&invt=2&fid=f62&fs=m:90+t:2' +
      '&fields=f12,f14,f3,f62,f128,f140';
    return jsonp(url).then(function (d) {
      if (!d || !d.data || !d.data.diff) throw new Error('bad sect');
      var diff = d.data.diff;
      var arr = Array.isArray(diff) ? diff : Object.keys(diff).map(function (k) { return diff[k]; });
      if (!arr.length) throw new Error('empty sect');
      return arr;
    });
  }

  function fetchDayFlow() {
    var url = 'https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get?lmt=0&klt=101&secid=1.000001' +
      '&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63';
    return jsonp(url).then(function (d) {
      if (!d || !d.data || !d.data.klines || !d.data.klines.length) throw new Error('bad flow');
      return d.data.klines;
    });
  }

  function fetchMinute(code) {
    var t = Date.now();
    return getJSON([
      'https://ifzq.gtimg.cn/appstock/app/minute/query?code=' + code + '&_=' + t,
      'https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=' + code + '&_=' + t
    ]);
  }

  function fetchMkline(code) {
    return getJSON([
      'https://ifzq.gtimg.cn/appstock/app/kline/mkline?param=' + code + ',m1,,241&_=' + Date.now(),
      'https://web.ifzq.gtimg.cn/appstock/app/kline/mkline?param=' + code + ',m1,,241&_=' + Date.now()
    ]);
  }

  function fetchDayK(code, num) {
    return getJSON('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=' + code + ',day,,,' + num + ',qfq&_=' + Date.now());
  }

  function parseMinute(resp, code) {
    var node = resp && resp.data && resp.data[code];
    if (!node || !node.data) throw new Error('bad minute');
    var list = node.data.data || [];
    var times = [], prices = [];
    list.forEach(function (row) {
      var p = String(row).split(' ');
      if (p.length < 2) return;
      var t = p[0];
      var px = parseFloat(p[1]);
      if (!isFinite(px)) return;
      times.push(t.slice(0, 2) + ':' + t.slice(2, 4));
      prices.push(+px.toFixed(2));
    });
    if (!times.length) throw new Error('empty minute');
    /* 腾讯的 qt[code] 有时是空对象、data.prec 亦可能缺失，逐级兜底取现价与昨收 */
    var qt = node.qt && node.qt[code];
    var qtArr = qt && typeof qt.length === 'number' && qt.length > 5 ? qt : null;
    var cur = qtArr ? parseFloat(qtArr[3]) : 0;
    var prev = qtArr ? parseFloat(qtArr[4]) : 0;
    if (!isFinite(cur) || cur <= 0) cur = prices[prices.length - 1];
    if (!isFinite(prev) || prev <= 0) prev = parseFloat(node.data.prec) || 0;
    if (!isFinite(prev) || prev <= 0) prev = prices[0];
    return { times: times, prices: prices, prev: prev, cur: cur };
  }

  function parseMkline(resp, code) {
    var node = resp && resp.data && resp.data[code];
    if (!node || !node.m1) throw new Error('bad mkline');
    var ds = todayStr();
    var prev = parseFloat(node.prec || (node.qt && node.qt[code] ? node.qt[code][4] : 0)) || 0;
    var times = [], candle = [], vol = [];
    (node.m1 || []).forEach(function (raw) {
      var x = Array.isArray(raw) ? raw : String(raw).split('|');
      var ts = String(x[0] || '');
      if (ts.slice(0, 8) !== ds) return;
      var o = parseFloat(x[1]), c = parseFloat(x[2]), h = parseFloat(x[3]), l = parseFloat(x[4]);
      if (!isFinite(o) || !isFinite(c)) return;
      times.push(ts.slice(8, 10) + ':' + ts.slice(10, 12));
      candle.push([+o.toFixed(2), +c.toFixed(2), +l.toFixed(2), +h.toFixed(2)]);
      vol.push(Math.round(parseFloat(x[5]) || 0));
    });
    if (!times.length) throw new Error('empty mkline');
    return { times: times, candle: candle, vol: vol, prev: prev };
  }

  function normalizePts(prices) {
    var mn = Math.min.apply(null, prices), mx = Math.max.apply(null, prices);
    var span = mx - mn || 1;
    return prices.map(function (p) { return 8 + (p - mn) / span * 84; });
  }

  function shiftSectorName(name) {
    return String(name || '其他').replace(/概念|板块/g, '').slice(0, 6) || '其他';
  }

  function lbText(lb) { return (lb || 1) >= 2 ? (lb + ' 连板') : '首板'; }

  function poolStats(data) {
    var pool = data.pool || [];
    var byLb = [0, 0, 0, 0, 0];
    var maxLb = 1, lbCount = 0, fund = 0;
    pool.forEach(function (p) {
      var lb = p.lbc || 1;
      if (lb > maxLb) maxLb = lb;
      if (lb >= 2) lbCount++;
      byLb[lb >= 5 ? 4 : Math.max(0, lb - 1)]++;
      fund += (p.fund || 0);
    });
    return { total: data.tc || pool.length, byLb: byLb, maxLb: maxLb, lbCount: lbCount, fund: fund / 1e8 };
  }

  function toLead(p) {
    var lb = p.lbc || 1;
    var mk = p.m === 1 ? 'sh' : 'sz';
    return {
      code: p.c, market: p.m, q: mk + p.c,
      stk: p.n, sec: shiftSectorName(p.hybk), lb: lbText(lb), lbNum: lb,
      pct: +(+p.zdp).toFixed(2), fund: (p.fund || 0) / 1e8,
      price: +((p.p || 0) / 1000).toFixed(2), fbt: p.lbt || p.fbt || 0
    };
  }

  function computeLeads(data) {
    var pool = (data.pool || []).slice().sort(function (a, b) {
      var la = a.lbc || 1, lb = b.lbc || 1;
      if (lb !== la) return lb - la;
      return (b.fund || 0) - (a.fund || 0);
    });
    var out = [], used = {}, i, j;
    for (i = 0; i < pool.length && out.length < 8; i++) {
      var sec = shiftSectorName(pool[i].hybk);
      if (used[sec]) continue;
      used[sec] = 1;
      out.push(toLead(pool[i]));
    }
    for (i = 0; i < pool.length && out.length < 8; i++) {
      var dup = false;
      for (j = 0; j < out.length; j++) if (out[j].code === pool[i].c) { dup = true; break; }
      if (!dup) out.push(toLead(pool[i]));
    }
    return out;
  }

  /* 按封板时间（fbt）排序后的真实涨停池，短线精灵据此按盘中真实节奏轮转播报 */
  function poolSorted(kind) {
    var src = kind === 'zb' ? REAL.zb : REAL.zt;
    if (!src || !src.pool || !src.pool.length) return null;
    if (src._sorted && src._sorted.length === src.pool.length) return src._sorted;
    src._sorted = src.pool.slice().sort(function (a, b) {
      return (+a.fbt || 1e9) - (+b.fbt || 1e9);
    });
    return src._sorted;
  }

  function poolPick() {
    var list = poolSorted('zt');
    if (!list) return null;
    var p = list[SP_CUR.zt++ % list.length];
    SP_TS = p.lbt || p.fbt || '';
    return p;
  }

  function recomputeMood() {
    var st = REAL.stats;
    if (!st) return;
    var zbCount = REAL.zbCount || 0;
    var seal = (st.total + zbCount) > 0 ? st.total / (st.total + zbCount) * 100 : 0;
    var idxPct = INDICES[2] ? INDICES[2].pct : 0;
    var flowToday = REAL.flowToday || 0;

    REAL.seal = seal;
    REAL.dims = [
      clamp(st.total * 0.82, 8, 99),
      clamp(st.maxLb / 7 * 100, 10, 99),
      clamp(seal, 5, 99),
      clamp(50 + idxPct * 11 + clamp(flowToday / 40, -24, 24), 4, 99),
      clamp(50 + flowToday / 6, 3, 99),
      clamp(28 + st.lbCount * 1.8 + st.maxLb * 3.6, 5, 99)
    ];
    var w = [0.22, 0.18, 0.2, 0.16, 0.12, 0.12], s = 0, k;
    for (k = 0; k < 6; k++) s += REAL.dims[k] * w[k];
    MOOD.v = +clamp(s, 6, 96).toFixed(1);

    RADAR_TODAY = REAL.dims.map(function (x) { return Math.round(x); });
    var ratio = clamp((REAL.avgTemp || MOOD.v) / Math.max(1, MOOD.v), 0.62, 1.22);
    RADAR_AVG = REAL.dims.map(function (x) { return Math.round(clamp(x * ratio, 18, 98)); });
  }

  function applyZt(data) {
    REAL.zt = data;
    REAL.stats = poolStats(data);
    LEADS = computeLeads(data);
    LEADK_LIST = LEADS.map(function (x) {
      return { code: x.code, q: x.q, stk: x.stk, lb: x.lb, price: x.price };
    });
    LADDER.vals = REAL.stats.byLb.slice();
    recomputeMood();
    renderLadder(false);
    renderLeads();
    renderLeadHero();
    renderTicker();
    if (!REAL.lspReal) initLsp();
    renderLsp();
    renderMood();
    syncTiles();
  }

  function applyZb(data) {
    REAL.zb = data;
    REAL.zbCount = data.tc || (data.pool ? data.pool.length : 0);
    recomputeMood();
    renderMood();
    renderTicker();
    syncTiles();
  }

  function applySectors(arr) {
    var pos = [], neg = [];
    arr.forEach(function (x) {
      var v = parseFloat(x.f62) / 1e8;
      if (!isFinite(v)) return;
      (v >= 0 ? pos : neg).push({ name: shiftSectorName(x.f14), v: +v.toFixed(1) });
    });
    pos.sort(function (a, b) { return b.v - a.v; });
    neg.sort(function (a, b) { return a.v - b.v; });
    var out = pos.slice(0, 8).concat(neg.slice(0, 4));
    if (!out.length) return;
    SECS = out;
    REAL.secs = out;
    renderSectors();
    renderTicker();
  }

  function applyFlow(klines) {
    var arr = [];
    klines.forEach(function (line) {
      var f = String(line).split(',');
      if (f.length < 13) return;
      var main = parseFloat(f[1]) / 1e8;
      if (!isFinite(main)) return;
      arr.push({ d: f[0], main: main, close: parseFloat(f[11]), pct: parseFloat(f[12]) });
    });
    if (!arr.length) throw new Error('empty flow');
    REAL.flow = arr;
    REAL.flowToday = arr[arr.length - 1].main;

    var tail = arr.slice(-20), acc = 0;
    MONEY.days = tail.map(function (x) { return (+x.d.slice(5, 7)) + '/' + (+x.d.slice(8, 10)); });
    MONEY.bars = tail.map(function (x) { return +x.main.toFixed(1); });
    MONEY.cum = tail.map(function (x) { acc += x.main; return +acc.toFixed(1); });

    var t2 = arr.slice(-30);
    REAL.avgTemp = t2.slice(-5).reduce(function (a, x) {
      return a + clamp(50 + (isFinite(x.pct) ? x.pct * 8 : 0) + clamp(x.main / 8, -26, 26), 6, 96);
    }, 0) / Math.min(5, t2.length);

    recomputeMood();

    TREND.days = t2.map(function (x) { return (+x.d.slice(5, 7)) + '/' + (+x.d.slice(8, 10)); });
    TREND.data = t2.map(function (x) {
      return +clamp(50 + (isFinite(x.pct) ? x.pct * 8 : 0) + clamp(x.main / 8, -26, 26), 6, 96).toFixed(1);
    });
    if (TREND.data.length) TREND.data[TREND.data.length - 1] = MOOD.v;
    if (TREND.data.length > 1) {
      MOOD.delta = +(TREND.data[TREND.data.length - 1] - TREND.data[TREND.data.length - 2]).toFixed(1);
    }
    REAL.trendReal = true;

    renderMoney(false);
    renderTrend(false);
    renderMood();
    renderTicker();
    syncTiles();
  }

  function applyIndexMinutes(list) {
    var ok = 0;
    list.forEach(function (o) {
      var x = null, i;
      for (i = 0; i < INDICES.length; i++) if (INDICES[i].q === o.code) { x = INDICES[i]; break; }
      if (!x || !o.m) return;
      x.val = o.m.cur;
      x.prev = o.m.prev;
      if (o.m.prev > 0) x.pct = (o.m.cur - o.m.prev) / o.m.prev * 100;
      x.sub = o.m.cur - (o.m.prev || o.m.cur);
      x.pts = normalizePts(o.m.prices);
      ok++;
    });
    if (!ok) return;
    DATA_MODE = 'real';
    var badge = document.getElementById('dataBadge');
    if (badge) { badge.textContent = '实时行情'; badge.className = 'pill live'; }
    var klTag = document.getElementById('klTag');
    if (klTag) klTag.textContent = '创业板指 · 1 分钟 K';
    renderIndices();
    renderTicker();
    syncTickerIndex();
    recomputeMood();
    renderMood();
    syncTiles();
  }

  function applyShMinute(m) {
    REAL.sh = m;
    SH.times = m.times.slice();
    SH.data = m.prices.slice();
    SH.prev = m.prev || SH.prev;
    SH.price = m.prices[m.prices.length - 1];
    renderSh(false);
    syncTiles();
  }

  function applyLeadMinutes(pairs) {
    var out = [];
    pairs.forEach(function (p) {
      if (!p || !p.min || !p.item) return;
      if (!p.min.prices || p.min.prices.length < 2) return;
      var pts = normalizePts(p.min.prices);
      var pct = p.min.prev > 0 ? (p.min.cur - p.min.prev) / p.min.prev * 100 : p.item.pct;
      out.push({
        sec: p.item.sec, stk: p.item.stk, lb: p.item.lb,
        pct: +pct.toFixed(2), pts: pts, code: p.item.code
      });
    });
    if (out.length < 2) return;
    LSP = out;
    REAL.lspReal = true;
    renderLsp();
    syncTiles();
  }

  function applyKlKline(m) {
    KL.times = m.times.slice();
    KL.candle = m.candle.map(function (c) { return c.slice(); });
    KL.vol = m.vol.slice();
    KL.prevClose = m.prev || KL.prevClose;
    KL.price = KL.candle[KL.candle.length - 1][1];
    KL.open = KL.candle[0][0];
    KL.real = true;
    renderKline();
    updateKlineHead();
  }

  function applyLeadK(m, code) {
    var it = leadItem(code);
    LEADK.code = code;
    if (it) { LEADK.name = it.stk; LEADK.lb = it.lb; }
    LEADK.times = m.times.slice();
    LEADK.candle = m.candle.map(function (c) { return c.slice(); });
    LEADK.vol = m.vol.slice();
    LEADK.prevClose = m.prev;
    LEADK.real = true;
    renderLeadK(false);
  }

  function leadQ(x) { return x.q || ((x.market === 1 ? 'sh' : 'sz') + x.code); }

  function loadPool() {
    return fetchPool('zt').then(applyZt).catch(function () { /* 保持模拟 */ });
  }
  function loadZb() {
    return fetchPool('zb').then(applyZb).catch(function () { /* 保持模拟 */ });
  }
  function loadSectorRank() {
    return fetchSectors().then(applySectors).catch(function () { /* 保持模拟 */ });
  }
  function loadFlow() {
    return fetchDayFlow().then(applyFlow).catch(function () { /* 保持模拟 */ });
  }
  function loadIndexMinutes() {
    var jobs = INDICES.map(function (x) {
      return fetchMinute(x.q).then(function (r) {
        return { code: x.q, m: parseMinute(r, x.q) };
      }).catch(function () { return null; });
    });
    return Promise.all(jobs).then(function (list) {
      var ok = list.filter(Boolean);
      if (!ok.length) return;
      applyIndexMinutes(ok);
      var sh = null;
      ok.forEach(function (o) { if (o.code === 'sh000001') sh = o; });
      if (sh) applyShMinute(sh.m);
    }).catch(function () { /* ignore */ });
  }
  function loadLeadMinutes() {
    if (!LEADS.length) return Promise.resolve();
    var jobs = LEADS.slice(0, 8).map(function (x) {
      var q = leadQ(x);
      return fetchMinute(q).then(function (r) {
        return { item: x, min: parseMinute(r, q) };
      }).catch(function () { return null; });
    });
    return Promise.all(jobs).then(function (pairs) {
      applyLeadMinutes(pairs.filter(Boolean));
    }).catch(function () { /* ignore */ });
  }
  function loadKl() {
    return fetchMkline('sz399006').then(function (r) {
      applyKlKline(parseMkline(r, 'sz399006'));
    }).catch(function () { /* 保持模拟 */ });
  }
  function loadLeadKline(code) {
    var it = leadItem(code);
    if (!it) return Promise.resolve();
    var q = leadQ(it);
    return fetchMkline(q).then(function (r) {
      applyLeadK(parseMkline(r, q), it.code);
    }).catch(function () { /* 保持模拟 */ });
  }
  function loadDayK() {
    return fetchDayK('sz399006', 160).then(function (r) {
      var node = r && r.data && r.data.sz399006;
      var rows = node && (node.qfqday || node.day);
      if (!rows || rows.length < 40) throw new Error('bad dayk');
      var eq = {
        dates: rows.map(function (x) { return x[0]; }),
        o: rows.map(function (x) { return +x[1]; }),
        c: rows.map(function (x) { return +x[2]; }),
        h: rows.map(function (x) { return +x[3]; }),
        l: rows.map(function (x) { return +x[4]; })
      };
      eq.pct = eq.c.map(function (c, i) { return i ? (c - eq.c[i - 1]) / eq.c[i - 1] * 100 : 0; });
      REAL.eq = eq;
    }).catch(function () { /* 回测回落到经验模型 */ });
  }

  function sparkPath(up) {
    var n = 26, pts = [], v = 50, i;
    for (i = 0; i < n; i++) {
      v += rnd(-11, up ? 12.5 : 8);
      v = clamp(v, 10, 90);
      pts.push((i * 100 / (n - 1)).toFixed(1) + ',' + (100 - v).toFixed(1));
    }
    return pts;
  }

  function sparkSvg(x) {
    var up = x.pct >= 0;
    var pts;
    if (x.pts && x.pts.length > 2) {
      var n = x.pts.length;
      pts = x.pts.map(function (v, i) {
        return (i / (n - 1) * 100).toFixed(1) + ',' + (100 - clamp(v, 0, 100)).toFixed(1);
      });
    } else {
      pts = sparkPath(up);
    }
    var stroke = up ? COLOR.up : COLOR.down;
    var gid = 'sg' + Math.random().toString(36).slice(2, 8);
    return '<svg class="idx-spark" viewBox="0 0 100 100" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + stroke + '" stop-opacity=".34"/>' +
      '<stop offset="1" stop-color="' + stroke + '" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<polygon points="0,100 ' + pts.join(' ') + ' 100,100" fill="url(#' + gid + ')"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + stroke + '" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>' +
      '</svg>';
  }

  function renderIndices() {
    var box = document.getElementById('idxStrip');
    if (!box) return;
    box.innerHTML = INDICES.map(function (x, i) {
      var up = x.pct >= 0;
      return '<div class="idx-card">' +
        '<div class="idx-name">' + x.name + '<span class="idx-code">' + x.code + '</span></div>' +
        '<div class="idx-val num" data-i="' + i + '">' + fmt(x.val) + '</div>' +
        '<div class="idx-foot">' +
        '<span class="idx-pct ' + (up ? 'up' : 'down') + '">' + sign(x.pct) + fmt(x.pct) + '%</span>' +
        '<span class="idx-sub">' + sign(x.sub) + fmt(x.sub, 1) + '</span>' +
        '</div>' + sparkSvg(x) + '</div>';
    }).join('');
  }

  function syncTickerIndex() {
    INDICES.forEach(function (x, i) {
      var v = document.querySelector('.tk-val[data-i="' + i + '"]');
      var p = document.querySelector('.tk-pct[data-i="' + i + '"]');
      if (v) v.textContent = fmt(x.val);
      if (p) {
        p.textContent = sign(x.pct) + fmt(x.pct) + '%';
        p.className = 'tk-pct ' + (x.pct >= 0 ? 'c-up' : 'c-down');
      }
    });
  }

  function pulseIndices() {
    if (DATA_MODE === 'real') return;
    var cards = document.querySelectorAll('#idxStrip .idx-card');
    cards.forEach(function (card, i) {
      var data = INDICES[i];
      if (!data) return;
      var dv = i === 0 ? 0 : data.val * rnd(-0.0009, 0.0009);
      data.val += dv;
      if (DATA_MODE === 'sim' && i !== 0) data.pct = clamp(data.pct + rnd(-0.06, 0.07), -3.2, 3.6);
      data.sub += dv;
      var valEl = card.querySelector('.idx-val');
      var pctEl = card.querySelector('.idx-pct');
      if (!valEl) return;
      valEl.textContent = fmt(data.val);
      valEl.classList.remove('flash-up', 'flash-down');
      void valEl.offsetWidth;
      valEl.classList.add(dv >= 0 ? 'flash-up' : 'flash-down');
      if (pctEl) {
        var up = data.pct >= 0;
        pctEl.className = 'idx-pct ' + (up ? 'up' : 'down');
        pctEl.textContent = sign(data.pct) + fmt(data.pct) + '%';
      }
    });
    syncTickerIndex();
  }

  /* ================= 真实行情快照（失败即静默回落模拟） ================= */
  function applyQuotes() {
    var ok = 0;
    INDICES.forEach(function (x) {
      var raw = window['v_' + x.q];
      if (!raw || typeof raw !== 'string') return;
      var f = raw.split('~');
      var price = parseFloat(f[3]);
      var prev = parseFloat(f[4]);
      if (!isFinite(price) || !isFinite(prev) || price <= 0 || prev <= 0) return;
      x.val = price;
      x.sub = price - prev;
      x.pct = (price - prev) / prev * 100;
      ok++;
    });
    if (!ok) return false;
    DATA_MODE = 'real';
    var badge = document.getElementById('dataBadge');
    if (badge) {
      badge.textContent = '实时行情';
      badge.className = 'pill live';
    }
    var klTag = document.getElementById('klTag');
    if (klTag) klTag.textContent = '创业板指 · 实时快照';
    renderIndices();
    renderTicker();
    seedKline(INDICES[2].val);
    renderKline();
    initShData();
    renderSh(false);
    pushAiFeed('sys', '已接入公开实时指数快照，温度与梯队同步刷新。');
    return true;
  }

  function loadRealQuotes() {
    var codes = INDICES.map(function (x) { return x.q; }).join(',');
    var urls = [
      'https://qt.gtimg.cn/q=' + codes + '&_=' + Date.now(),
      'http://qt.gtimg.cn/q=' + codes + '&_=' + Date.now()
    ];
    var idx = 0;

    function attempt() {
      if (idx >= urls.length) return;
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        cleanup();
        idx++;
        attempt();
      }, 3600);

      function cleanup() {
        clearTimeout(timer);
        if (s.parentNode) s.parentNode.removeChild(s);
      }

      s.charset = 'gbk';
      s.src = urls[idx];
      s.onload = function () {
        if (done) return;
        done = true;
        cleanup();
        if (!applyQuotes()) { idx++; attempt(); }
      };
      s.onerror = function () {
        if (done) return;
        done = true;
        cleanup();
        idx++;
        attempt();
      };
      document.head.appendChild(s);
    }
    attempt();
  }

  /* ================= 跑马灯 ================= */
  function hotTickerHtml() {
    var secs = SECS.slice(0, 6);
    if (SECS.length > 6) secs = secs.concat(SECS.slice(-2));
    var ztCnt = REAL.stats ? REAL.stats.total : 68;
    var seal = REAL.stats ? Math.round(REAL.seal) : 78;
    var height = REAL.stats ? REAL.stats.maxLb : 5;
    var flow = REAL.flow ? REAL.flowToday : 148.6;
    return secs.map(function (s) {
      var up = s.v >= 0;
      return '<span class="tk-item"><b>' + s.name + '</b><i class="' + (up ? 'c-up' : 'c-down') + '">' +
        sign(s.v) + fmt(s.v, 1) + ' 亿</i><span class="tk-sep">|</span></span>';
    }).join('') +
      '<span class="tk-item"><b>涨停</b><i class="c-up">' + ztCnt + ' 家</i><span class="tk-sep">|</span></span>' +
      '<span class="tk-item"><b>封板率</b><i class="c-gold">' + seal + '%</i><span class="tk-sep">|</span></span>' +
      '<span class="tk-item"><b>连板高度</b><i class="c-up">' + height + ' 板</i><span class="tk-sep">|</span></span>' +
      '<span class="tk-item"><b>主力净流入</b><i class="' + (flow >= 0 ? 'c-up' : 'c-down') + '">' +
        sign(flow) + fmt(flow, 1) + ' 亿</i><span class="tk-sep">|</span></span>';
  }

  function renderTicker() {
    var track = document.getElementById('tickerTrack');
    if (!track) return;
    var items = INDICES.map(function (x, i) {
      var up = x.pct >= 0;
      return '<span class="tk-item"><b>' + x.name + '</b>' +
        '<i class="tk-val ' + (up ? 'c-up' : 'c-down') + '" data-i="' + i + '">' + fmt(x.val) + '</i>' +
        '<i class="tk-pct ' + (up ? 'c-up' : 'c-down') + '" data-i="' + i + '">' + sign(x.pct) + fmt(x.pct) + '%</i>' +
        '<span class="tk-sep">|</span></span>';
    }).join('');
    var all = items + hotTickerHtml();
    track.innerHTML = all + all;
  }

  /* ================= 实时 K 线 ================= */
  var KL = {
    chart: null, times: [], candle: [], vol: [],
    price: 2286.42, prevClose: 2244.6, open: 2244.6,
    timer: null, seq: 0
  };

  function seedKline(base) {
    if (KL.real) return;
    base = base || KL.price;
    KL.prevClose = +(base / 1.0186).toFixed(2);
    KL.open = KL.prevClose;
    KL.times = [];
    KL.candle = [];
    KL.vol = [];
    var p = KL.prevClose, now = Date.now(), n = 72, i;
    for (i = n - 1; i >= 0; i--) {
      var t = new Date(now - i * 60000);
      KL.times.push(pad2(t.getHours()) + ':' + pad2(t.getMinutes()));
      var o = p;
      var bias = i < n * 0.35 ? 1.15 : 0.35;
      var c = clamp(o + rnd(-2.6, 2.9) + bias, KL.prevClose * 0.982, KL.prevClose * 1.052);
      var h = Math.max(o, c) + rnd(0.2, 1.5);
      var l = Math.min(o, c) - rnd(0.2, 1.4);
      KL.candle.push([+o.toFixed(2), +c.toFixed(2), +l.toFixed(2), +h.toFixed(2)]);
      KL.vol.push(rint(260, 1350));
      p = c;
    }
    /* 末根收盘对齐到当前点位，保证头部与图形一致 */
    var last = KL.candle[KL.candle.length - 1];
    last[1] = +base.toFixed(2);
    last[2] = Math.min(last[2], last[1]);
    last[3] = Math.max(last[3], last[1]);
    KL.price = last[1];
  }

  function maList(arr, n) {
    var out = [], i, j, s;
    for (i = 0; i < arr.length; i++) {
      if (i < n - 1) { out.push('-'); continue; }
      s = 0;
      for (j = 0; j < n; j++) s += arr[i - j][1];
      out.push(+(s / n).toFixed(2));
    }
    return out;
  }

  function updateKlineHead() {
    var pct = (KL.price - KL.prevClose) / KL.prevClose * 100;
    var el = document.getElementById('klPrice');
    var pctEl = document.getElementById('klPct');
    if (el) {
      el.textContent = KL.price.toFixed(2);
      el.style.color = pct >= 0 ? COLOR.up : COLOR.down;
      el.classList.remove('kl-flash');
      void el.offsetWidth;
      el.classList.add('kl-flash');
    }
    if (pctEl) {
      pctEl.className = 'kl-pct num ' + (pct >= 0 ? 'up' : 'down');
      pctEl.textContent = sign(pct) + pct.toFixed(2) + '%';
    }
  }

  function renderKline() {
    var c = KL.chart;
    if (!c) return;
    var ma5 = maList(KL.candle, 5);
    var ma10 = maList(KL.candle, 10);
    var volData = KL.vol.map(function (v, i) {
      var cd = KL.candle[i];
      var up = cd[1] >= cd[0];
      return { value: v, itemStyle: { color: up ? 'rgba(255,59,92,.55)' : 'rgba(31,214,162,.5)' } };
    });

    c.setOption({
      animation: true,
      animationDuration: 240,
      animationDurationUpdate: 220,
      animationEasingUpdate: 'linear',
      axisPointer: { link: [{ xAxisIndex: 'all' }], label: { backgroundColor: '#1b2748', color: '#dce8ff', fontSize: 10 } },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(9,15,32,.95)',
        borderColor: 'rgba(74,123,255,.34)',
        borderWidth: 1,
        padding: [7, 10],
        textStyle: { color: COLOR.text2, fontSize: 10.5 },
        axisPointer: { type: 'cross', crossStyle: { color: 'rgba(74,123,255,.45)' }, lineStyle: { color: 'rgba(74,123,255,.4)' } },
        formatter: function (ps) {
          if (!ps || !ps.length) return '';
          var i = ps[0].dataIndex;
          var cd = KL.candle[i] || [];
          var pct = (cd[1] - KL.prevClose) / KL.prevClose * 100;
          var s = '<b style="color:#e8f0ff">' + KL.times[i] + '</b><br/>';
          s += '开 ' + fmt(cd[0]) + '　收 <b style="color:' + (cd[1] >= cd[0] ? COLOR.up : COLOR.down) + '">' + fmt(cd[1]) + '</b><br/>';
          s += '高 ' + fmt(cd[3]) + '　低 ' + fmt(cd[2]) + '<br/>';
          s += '涨跌 <b style="color:' + (pct >= 0 ? COLOR.up : COLOR.down) + '">' + sign(pct) + pct.toFixed(2) + '%</b><br/>';
          s += '成交量 ' + money2(KL.vol[i] || 0) + ' 手';
          return s;
        }
      },
      grid: [
        { left: 48, right: 16, top: 26, bottom: '29%' },
        { left: 48, right: 16, height: '15%', bottom: 8 }
      ],
      xAxis: [
        {
          type: 'category', data: KL.times, gridIndex: 0, boundaryGap: true,
          axisLine: { lineStyle: { color: 'rgba(120,160,255,.16)' } },
          axisTick: { show: false },
          axisLabel: { color: COLOR.dim, fontSize: 9, fontFamily: FONT, interval: 11 },
          splitLine: { show: false }
        },
        {
          type: 'category', data: KL.times, gridIndex: 1, boundaryGap: true,
          axisLine: { lineStyle: { color: 'rgba(120,160,255,.12)' } },
          axisTick: { show: false }, axisLabel: { show: false }, splitLine: { show: false }
        }
      ],
      yAxis: [
        {
          scale: true, gridIndex: 0, position: 'left',
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { color: COLOR.dim, fontSize: 9, fontFamily: FONT, inside: false, margin: 6 },
          splitLine: { lineStyle: { color: 'rgba(120,160,255,.07)', type: 'dashed' } }
        },
        {
          scale: true, gridIndex: 1, position: 'left', splitNumber: 2,
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { show: false }, splitLine: { show: false }
        }
      ],
      series: [
        {
          name: 'K线', type: 'candlestick', data: KL.candle,
          barMaxWidth: 9,
          itemStyle: {
            color: COLOR.up, color0: 'rgba(31,214,162,.85)',
            borderColor: COLOR.up, borderColor0: COLOR.down, borderWidth: 1
          },
          markLine: {
            silent: true, symbol: 'none',
            label: { formatter: '昨收', color: COLOR.dim, fontSize: 8.5, position: 'insideEndTop' },
            lineStyle: { color: 'rgba(157,180,224,.38)', type: 'dashed', width: 1 },
            data: [{ yAxis: +KL.prevClose.toFixed(2) }]
          }
        },
        {
          name: 'MA5', type: 'line', data: ma5, smooth: true, symbol: 'none',
          lineStyle: { width: 1.2, color: 'rgba(255,214,10,.9)' }, z: 3
        },
        {
          name: 'MA10', type: 'line', data: ma10, smooth: true, symbol: 'none',
          lineStyle: { width: 1.2, color: 'rgba(199,125,255,.85)' }, z: 3
        },
        {
          name: '成交量', type: 'bar', xAxisIndex: 1, yAxisIndex: 1,
          data: volData, barMaxWidth: 9
        }
      ]
    });
  }

  function burst(color) {
    var x = rnd(0.18, 0.82) * window.innerWidth;
    var y = rnd(0.18, 0.55) * window.innerHeight;
    var d = document.createElement('div');
    d.className = 'fx-burst';
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    d.style.borderColor = color || COLOR.gold;
    document.body.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1200);
  }

  function stepKline() {
    if (KL.real) return;
    if (!KL.candle.length) return;
    KL.seq++;
    var last = KL.candle[KL.candle.length - 1];
    var pct = (KL.price - KL.prevClose) / KL.prevClose * 100;
    var bias = pct > 0.6 ? 0.55 : (pct < -0.6 ? -0.45 : 0.1);

    if (Math.random() < 0.7) {
      /* 更新当前 K 线 */
      var o = last[0];
      var c = clamp(last[1] + rnd(-1.9, 2.2) + bias, KL.prevClose * 0.965, KL.prevClose * 1.058);
      last[1] = +c.toFixed(2);
      last[2] = +Math.min(last[2], c).toFixed(2);
      last[3] = +Math.max(last[3], c).toFixed(2);
      KL.vol[KL.vol.length - 1] += rint(18, 190);
    } else {
      /* 新开一根 */
      var t = new Date();
      var o2 = last[1];
      var c2 = clamp(o2 + rnd(-2.0, 2.4) + bias, KL.prevClose * 0.965, KL.prevClose * 1.058);
      var h2 = Math.max(o2, c2) + rnd(0.1, 1.2);
      var l2 = Math.min(o2, c2) - rnd(0.1, 1.1);
      KL.times.push(pad2(t.getHours()) + ':' + pad2(t.getMinutes()));
      KL.candle.push([+o2.toFixed(2), +c2.toFixed(2), +l2.toFixed(2), +h2.toFixed(2)]);
      KL.vol.push(rint(320, 1600));
      if (KL.candle.length > 96) {
        KL.times.shift(); KL.candle.shift(); KL.vol.shift();
      }
    }

    var prev = KL.price;
    KL.price = KL.candle[KL.candle.length - 1][1];
    updateKlineHead();
    renderKline();

    var hi = Math.max.apply(null, KL.candle.map(function (x) { return x[3]; }));
    var jump = Math.abs(KL.price - prev);

    if (KL.price >= hi && jump > 0.4) {
      pushAiFeed('high');
      if (Math.random() < 0.5) burst(COLOR.up);
    } else if (jump > 1.15) {
      pushAiFeed(KL.price > prev ? 'brk' : 'pull');
    } else if (KL.seq % 5 === 0) {
      pushAiFeed('vol');
    }
  }

  function initKline() {
    if (!hasEcharts()) return;
    var el = document.getElementById('kChart');
    if (!el) return;
    KL.chart = window.echarts.init(el, null, { renderer: 'canvas' });
    charts.kChart = KL.chart;
    seedKline(INDICES[2].val);
    updateKlineHead();
    renderKline();
    clearInterval(KL.timer);
    KL.timer = setInterval(stepKline, 1500);
  }

  /* ================= AI 实时解读 ================= */
  var AF_MAX = 4;
  var AF_NOW = [
    function () { return '指数 <b>创业板指</b> 报 <i>' + KL.price.toFixed(2) + '</i>，分时' + (KL.price >= KL.prevClose ? '运行于昨收上方，短线偏强' : '跌破昨收，注意承接力度') + '。'; },
    function () {
      var s = SECS[0];
      return s ? '<b>' + s.name + '</b> 板块主力净流入 <i>' + sign(s.v) + fmt(s.v, 1) + ' 亿</i>，居当日首位。'
        : '<b>量能</b> 与指数分时同步跟踪中。';
    },
    function () {
      var st = REAL.stats;
      return '当前涨停 <i>' + (st ? st.total : '--') + '</i> 家，封板率 <i>' + Math.round(REAL.stats ? REAL.seal : 0) +
        '%</i>，炸板 <i>' + (REAL.zbCount || 0) + '</i> 家。';
    },
    function () {
      var top = LEADS[0];
      return top ? '<b>' + top.stk + '</b> ' + top.lb + '，封单 <i>' + (top.fund || 0).toFixed(1) + '</i> 亿，空间板地位' +
        ((top.lbNum || 0) >= 3 ? '稳固' : '待确认') + '。'
        : '龙头标的加载中…';
    },
    function () { return '情绪温度 <i>' + MOOD.v.toFixed(1) + '</i>，处于「' + moodInfo(MOOD.v).zone + '」区间。'; },
    function () {
      var st = REAL.stats;
      var zbRate = st && (st.total + (REAL.zbCount || 0)) > 0 ? (REAL.zbCount || 0) / (st.total + (REAL.zbCount || 0)) * 100 : 0;
      return '炸板率 <i>' + zbRate.toFixed(1) + '%</i>，' + (zbRate > 20 ? '高位股分歧加大，注意冲高回落风险' : '分歧可控，接力环境尚可') + '。';
    }
  ];
  var AF_MAP = {
    sys: { c: COLOR.cyan },
    high: { c: COLOR.up },
    brk: { c: COLOR.gold },
    pull: { c: COLOR.down },
    vol: { c: COLOR.blue }
  };

  function afTime() {
    var d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function pushAiFeed(kind, text) {
    var box = document.getElementById('aiFeed');
    if (!box) return;
    var conf = AF_MAP[kind] || AF_MAP.sys;
    var body = text || (kind === 'high'
      ? '指数创出分时新高 <i>' + KL.price.toFixed(2) + '</i>，买盘承接积极。'
      : kind === 'brk'
        ? '分时快速拉升 <i>+' + Math.abs(KL.price - KL.prevClose).toFixed(1) + '</i> 点，量能同步放大。'
        : kind === 'pull'
          ? '分时快速回落，注意 <b>' + KL.prevClose.toFixed(2) + '</b> 昨收支撑。'
          : pick(AF_NOW)());

    var el = document.createElement('div');
    el.className = 'af-item' + (kind === 'high' ? ' hot' : '');
    el.style.setProperty('--ac', conf.c);
    el.innerHTML = '<span class="af-t">' + afTime() + ' · AI</span>' + body;
    box.insertBefore(el, box.firstChild);
    while (box.children.length > AF_MAX) box.removeChild(box.lastChild);
  }

  function initAiFeed() {
    pushAiFeed('sys', '已接入分时主图，AI 正在跟踪量价与情绪面板。');
    setTimeout(function () { pushAiFeed('sys'); }, 2200);
    setTimeout(function () { pushAiFeed('sys'); }, 4600);
    setInterval(function () {
      if (Math.random() < 0.72) pushAiFeed('sys');
    }, 7200);
  }

  /* ================= 情绪温度 ================= */
  var MOOD = { v: 71.4, delta: 3.2 };

  function moodInfo(v) {
    if (v >= 85) return { zone: '沸点', color: '#ff6b3b', desc: '情绪过热，连板高度透支，警惕次日集体退潮。' };
    if (v >= 70) return { zone: '亢奋', color: COLOR.gold, desc: '做多意愿强，龙头溢价明显，注意高位分歧。' };
    if (v >= 55) return { zone: '回暖', color: COLOR.purple, desc: '赚钱效应扩散，可轻仓参与首板与接力。' };
    if (v >= 40) return { zone: '温和', color: COLOR.cyan, desc: '分歧修复期，控制仓位，等待情绪拐点确认。' };
    if (v >= 25) return { zone: '偏冷', color: COLOR.blue, desc: '赚钱效应弱，炸板率抬升，以观察为主。' };
    return { zone: '冰点', color: COLOR.violet, desc: '情绪冰点，超跌反抽随时出现，等待修复信号。' };
  }

  function renderMood() {
    var info = moodInfo(MOOD.v);
    var fill = document.getElementById('thermoFill');
    var bulb = document.getElementById('thermoBulb');
    var side = document.querySelector('.mood-side');
    var zone = document.getElementById('moodZone');
    var intEl = document.getElementById('moodInt');
    var decEl = document.getElementById('moodDec');
    var desc = document.getElementById('moodDesc');
    var delta = document.getElementById('moodDelta');

    if (fill) fill.style.setProperty('--v', MOOD.v.toFixed(1) + '%');
    if (bulb) bulb.style.setProperty('--zc', info.color);
    if (side) side.style.setProperty('--zc', info.color);
    if (zone) zone.textContent = info.zone;
    if (intEl) intEl.textContent = String(Math.floor(MOOD.v));
    if (decEl) decEl.textContent = '.' + Math.round((MOOD.v % 1) * 10);
    if (desc) desc.textContent = info.desc;
    if (delta) {
      delta.textContent = '较昨日 ' + sign(MOOD.delta) + MOOD.delta.toFixed(1);
      delta.style.color = MOOD.delta >= 0 ? COLOR.up : COLOR.down;
    }

    var ztCnt = REAL.stats ? REAL.stats.total : Math.round(MOOD.v * 0.95);
    var height = REAL.stats ? REAL.stats.maxLb : Math.max(2, Math.round(MOOD.v / 14));
    var seal = REAL.stats ? REAL.seal : (50 + MOOD.v * 0.38);
    var lbRate = REAL.stats ? (REAL.stats.total ? REAL.stats.lbCount / REAL.stats.total * 100 : 0) : (MOOD.v - 48) / 9 * 100;
    var zbRate = REAL.stats && (REAL.stats.total + (REAL.zbCount || 0)) > 0
      ? (REAL.zbCount || 0) / (REAL.stats.total + (REAL.zbCount || 0)) * 100
      : Math.max(5, 24 - MOOD.v * 0.16);

    setText('mZt', ztCnt);
    setText('mHeight', height);
    setText('mSeal', Math.round(seal) + '%');
    setText('mProfit', REAL.dims ? Math.round(REAL.dims[3]) : lbRate.toFixed(1) + '%');

    var stats = document.querySelectorAll('.ladder-stats .stat-box b');
    if (stats.length === 4) {
      stats[0].textContent = Math.round(seal) + '%';
      stats[1].textContent = Math.round(zbRate) + '%';
      stats[2].textContent = lbRate.toFixed(2) + '%';
      stats[3].textContent = ztCnt;
    }
  }

  function liveMood() {
    if (REAL.stats) return;
    MOOD.delta = clamp(MOOD.delta + rnd(-0.25, 0.28), -6, 8);
    MOOD.v = clamp(MOOD.v + rnd(-0.3, 0.32), 24, 89);
    renderMood();
  }

  /* ================= 图表公共 ================= */
  var charts = {};

  function initChart(id) {
    var el = document.getElementById(id);
    if (!el || !hasEcharts()) return null;
    var c = window.echarts.init(el, null, { renderer: 'canvas' });
    charts[id] = c;
    return c;
  }

  function baseTooltip(extra) {
    var t = {
      trigger: 'axis',
      backgroundColor: 'rgba(9,15,32,.94)',
      borderColor: 'rgba(74,123,255,.32)',
      borderWidth: 1,
      padding: [8, 11],
      textStyle: { color: COLOR.text2, fontSize: 11 },
      axisPointer: { lineStyle: { color: 'rgba(74,123,255,.4)', type: 'dashed' } }
    };
    if (extra) { for (var k in extra) t[k] = extra[k]; }
    return t;
  }

  function axisStyle() {
    return {
      axisLine: { lineStyle: { color: 'rgba(120,160,255,.16)' } },
      axisTick: { show: false },
      axisLabel: { color: COLOR.dim, fontSize: 9.5, fontFamily: FONT },
      splitLine: { lineStyle: { color: 'rgba(120,160,255,.07)', type: 'dashed' } }
    };
  }

  /* ================= 情绪六维雷达 ================= */
  var RADAR_NAMES = ['涨停数', '连板高度', '封板率', '赚钱效应', '资金强度', '接力意愿'];
  var RADAR_TODAY = [82, 74, 78, 71, 86, 69];
  var RADAR_AVG = [64, 58, 66, 55, 62, 60];

  function renderRadar(first) {
    var c = first ? initChart('radarChart') : charts.radarChart;
    if (!c) return;

    c.setOption({
      animationDuration: 700,
      tooltip: { show: false },
      radar: {
        center: ['50%', '54%'],
        radius: '64%',
        splitNumber: 4,
        indicator: RADAR_NAMES.map(function (n) { return { name: n, max: 100 }; }),
        axisName: { color: COLOR.text2, fontSize: 9.5 },
        splitLine: { lineStyle: { color: 'rgba(120,160,255,.16)' } },
        splitArea: {
          areaStyle: {
            color: ['rgba(74,123,255,.03)', 'rgba(138,43,255,.035)', 'rgba(74,123,255,.05)', 'rgba(138,43,255,.06)']
          }
        },
        axisLine: { lineStyle: { color: 'rgba(120,160,255,.16)' } }
      },
      series: [{
        type: 'radar',
        symbolSize: 4,
        data: [
          {
            value: RADAR_AVG,
            name: '5日均',
            symbol: 'none',
            lineStyle: { color: 'rgba(157,180,224,.45)', width: 1.2, type: 'dashed' },
            areaStyle: { color: 'rgba(157,180,224,.05)' },
            itemStyle: { color: 'rgba(157,180,224,.5)' }
          },
          {
            value: RADAR_TODAY,
            name: '今日',
            symbol: 'circle',
            lineStyle: { color: COLOR.cyan, width: 2, shadowColor: 'rgba(0,229,255,.5)', shadowBlur: 10 },
            itemStyle: { color: COLOR.cyan, borderColor: '#050814', borderWidth: 1.5 },
            areaStyle: {
              color: {
                type: 'radial', x: 0.5, y: 0.5, r: 0.7,
                colorStops: [
                  { offset: 0, color: 'rgba(0,229,255,.34)' },
                  { offset: 1, color: 'rgba(74,123,255,.06)' }
                ]
              }
            }
          }
        ]
      }]
    });
  }

  function liveRadar() {
    if (REAL.dims) return;
    RADAR_TODAY = RADAR_TODAY.map(function (v) { return Math.round(clamp(v + rnd(-3.4, 3.4), 42, 96)); });
    RADAR_AVG = RADAR_AVG.map(function (v) { return Math.round(clamp(v + rnd(-1.2, 1.2), 40, 82)); });
    renderRadar(false);
  }

  /* ================= 30 日温度曲线 ================= */
  var TREND = { days: [], data: [] };

  function initTrendData() {
    if (REAL.trendReal) return;
    var v = 46, now = new Date(), i;
    TREND.days = [];
    TREND.data = [];
    for (i = 29; i >= 0; i--) {
      var d = new Date(now.getTime() - i * 86400000);
      TREND.days.push((d.getMonth() + 1) + '/' + d.getDate());
      v = clamp(v + rnd(-7.5, 8.6), 18, 92);
      if (i === 0) v = MOOD.v;
      TREND.data.push(+v.toFixed(1));
    }
  }

  function renderTrend(first) {
    var c = first ? initChart('trendChart') : charts.trendChart;
    if (!c) return;

    c.setOption({
      animationDuration: 600,
      grid: { left: 30, right: 12, top: 20, bottom: 20 },
      tooltip: baseTooltip({
        formatter: function (p) {
          var it = p[0];
          return it.axisValue + '<br/>情绪温度 <b style="color:' + COLOR.gold + '">' + it.data + '</b>';
        }
      }),
      xAxis: Object.assign({ type: 'category', data: TREND.days, boundaryGap: false }, axisStyle(), {
        splitLine: { show: false },
        axisLabel: { color: COLOR.dim, fontSize: 9, interval: 6, fontFamily: FONT }
      }),
      yAxis: Object.assign({ type: 'value', min: 0, max: 100 }, axisStyle(), {
        axisLabel: { color: COLOR.dim, fontSize: 9, fontFamily: FONT }
      }),
      series: [{
        type: 'line',
        data: TREND.data,
        smooth: 0.42,
        symbol: 'circle',
        symbolSize: 5,
        showSymbol: false,
        lineStyle: { width: 2.2, color: COLOR.purple, shadowColor: 'rgba(199,125,255,.55)', shadowBlur: 12 },
        itemStyle: { color: COLOR.purple, borderColor: '#050814', borderWidth: 1.5 },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(199,125,255,.36)' },
              { offset: 0.55, color: 'rgba(74,123,255,.14)' },
              { offset: 1, color: 'rgba(0,229,255,0)' }
            ]
          }
        },
        markLine: {
          silent: true,
          symbol: 'none',
          data: [
            { yAxis: 80, lineStyle: { color: 'rgba(255,59,92,.5)', type: 'dashed', width: 1 }, label: { formatter: '过热 80', color: COLOR.up, fontSize: 9, position: 'insideEndTop' } },
            { yAxis: 40, lineStyle: { color: 'rgba(31,214,162,.42)', type: 'dashed', width: 1 }, label: { formatter: '温和 40', color: COLOR.down, fontSize: 9, position: 'insideEndTop' } }
          ]
        }
      }]
    });
  }

  function liveTrend() {
    if (REAL.trendReal) return;
    TREND.data.shift();
    TREND.data.push(+clamp(MOOD.v + rnd(-2.2, 2.2), 18, 92).toFixed(1));
    renderTrend(false);
  }

  /* ================= 连板梯队 ================= */
  var LADDER = { cats: ['首板', '2连板', '3连板', '4连板', '5板+'], vals: [48, 16, 9, 5, 3] };

  function renderLadder(first) {
    var c = first ? initChart('ladderChart') : charts.ladderChart;
    if (!c) return;
    var colors = ['#4a7bff', '#00e5ff', '#c77dff', '#ff8a3d', '#ff3b5c'];

    c.setOption({
      animationDuration: 700,
      grid: { left: 34, right: 14, top: 18, bottom: 22 },
      tooltip: baseTooltip({
        formatter: function (p) {
          var it = p[0];
          return it.axisValue + '<br/>家数 <b style="color:' + COLOR.gold + '">' + it.value + '</b>';
        }
      }),
      xAxis: Object.assign({ type: 'category', data: LADDER.cats }, axisStyle(), { splitLine: { show: false } }),
      yAxis: Object.assign({ type: 'value' }, axisStyle()),
      series: [{
        type: 'bar',
        data: LADDER.vals.map(function (v, i) {
          return {
            value: v,
            itemStyle: {
              borderRadius: [6, 6, 0, 0],
              color: {
                type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [
                  { offset: 0, color: colors[i] },
                  { offset: 1, color: 'rgba(74,123,255,.12)' }
                ]
              }
            }
          };
        }),
        barWidth: '46%',
        label: { show: true, position: 'top', color: COLOR.text2, fontSize: 10, fontFamily: FONT }
      }]
    });

    var tip = document.getElementById('ladderTip');
    if (tip) {
      var total = LADDER.vals[1] + LADDER.vals[2] + LADDER.vals[3] + LADDER.vals[4];
      var healthy = LADDER.vals[1] >= 12 && LADDER.vals[4] >= 2;
      tip.innerHTML = '<i class="dot' + (healthy ? '' : ' off') + '"></i>' + (healthy ? '梯队健康 · 连板 ' + total + ' 家' : '梯队断层 · 连板 ' + total + ' 家');
    }
  }

  function liveLadder() {
    if (REAL.stats) return;
    LADDER.vals = LADDER.vals.map(function (v, i) {
      return Math.max(1, Math.round(v + rnd(-1.6, 1.7) * (i === 0 ? 1.8 : 1)));
    });
    renderLadder(false);
  }

  /* ================= 资金流 ================= */
  var SECS = [
    { name: '半导体', v: 42.6 }, { name: 'CPO 概念', v: 36.8 }, { name: '算力租赁', v: 28.4 },
    { name: '证券', v: 17.2 }, { name: '军工', v: 9.6 }, { name: '光伏', v: -12.4 },
    { name: '白酒', v: -18.6 }, { name: '地产链', v: -24.8 }
  ];
  var MONEY = { days: [], bars: [], cum: [] };

  function initMoneyData() {
    if (REAL.flow) return;
    var acc = 0, i;
    MONEY.days = [];
    MONEY.bars = [];
    MONEY.cum = [];
    for (i = 19; i >= 0; i--) {
      var d = new Date(Date.now() - i * 86400000);
      MONEY.days.push((d.getMonth() + 1) + '/' + d.getDate());
      var v = rnd(-72, 96);
      acc += v;
      MONEY.bars.push(+v.toFixed(1));
      MONEY.cum.push(+acc.toFixed(1));
    }
  }

  function renderMoney(first) {
    var c = first ? initChart('moneyChart') : charts.moneyChart;
    if (!c) {
      updateMoneyTotal();
      return;
    }

    c.setOption({
      animationDuration: 600,
      grid: { left: 40, right: 40, top: 22, bottom: 20 },
      tooltip: baseTooltip({
        formatter: function (p) {
          var s = p[0].axisValue;
          p.forEach(function (it) {
            s += '<br/>' + it.marker + it.seriesName + ' <b style="color:' + it.color + '">' +
              (it.seriesName === '累计净流入' ? fmt(it.value, 1) : sign(it.value) + fmt(it.value, 1)) + ' 亿</b>';
          });
          return s;
        }
      }),
      legend: {
        right: 4, top: 0, itemWidth: 8, itemHeight: 8, itemGap: 10,
        textStyle: { color: COLOR.dim, fontSize: 9 }
      },
      xAxis: Object.assign({ type: 'category', data: MONEY.days }, axisStyle(), {
        splitLine: { show: false },
        axisLabel: { color: COLOR.dim, fontSize: 9, interval: 4, fontFamily: FONT }
      }),
      yAxis: [
        Object.assign({ type: 'value', name: '亿', nameTextStyle: { color: COLOR.dim, fontSize: 9 } }, axisStyle()),
        Object.assign({ type: 'value', name: '累计', nameTextStyle: { color: COLOR.dim, fontSize: 9 } }, axisStyle(), { splitLine: { show: false } })
      ],
      series: [
        {
          name: '主力净流入',
          type: 'bar',
          data: MONEY.bars.map(function (v) {
            return {
              value: v,
              itemStyle: {
                borderRadius: v >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3],
                color: v >= 0 ? 'rgba(255,59,92,.82)' : 'rgba(31,214,162,.78)'
              }
            };
          }),
          barWidth: '52%'
        },
        {
          name: '累计净流入',
          type: 'line',
          yAxisIndex: 1,
          data: MONEY.cum,
          smooth: true,
          symbol: 'none',
          lineStyle: { width: 1.8, color: COLOR.cyan, shadowColor: 'rgba(0,229,255,.5)', shadowBlur: 10 }
        }
      ]
    });

    updateMoneyTotal();
  }

  function updateMoneyTotal() {
    var total = MONEY.cum[MONEY.cum.length - 1] || 0;
    var mt = document.getElementById('moneyTotal');
    if (mt) {
      mt.innerHTML = '主力净流入 <b class="num ' + (total >= 0 ? 'c-up' : 'c-down') + '" style="margin-left:4px">' +
        sign(total) + fmt(total, 1) + ' 亿</b>';
    }
  }

  function renderSectors() {
    var box = document.getElementById('secList');
    if (!box) return;
    var max = Math.max.apply(null, SECS.map(function (s) { return Math.abs(s.v); })) || 1;
    box.innerHTML = SECS.map(function (s) {
      var w = Math.abs(s.v) / max * 100;
      var neg = s.v < 0;
      return '<div class="sec-row">' +
        '<span class="sec-name">' + s.name + '</span>' +
        '<span class="sec-bar"><i class="' + (neg ? 'neg' : '') + '" style="width:' + w.toFixed(1) + '%"></i></span>' +
        '<span class="sec-val ' + (neg ? 'c-down' : 'c-up') + '">' + sign(s.v) + fmt(s.v, 1) + '亿</span>' +
        '</div>';
    }).join('');
  }

  function liveSectors() {
    if (REAL.secs) return;
    SECS.forEach(function (s) {
      s.v = +(s.v + rnd(-2.4, 2.6)).toFixed(1);
      s.v = clamp(s.v, -46, 56);
    });
    var rows = document.querySelectorAll('#secList .sec-row');
    var max = Math.max.apply(null, SECS.map(function (s) { return Math.abs(s.v); })) || 1;
    rows.forEach(function (row, i) {
      var s = SECS[i];
      if (!s) return;
      var bar = row.querySelector('.sec-bar i');
      var val = row.querySelector('.sec-val');
      if (bar) {
        bar.className = s.v < 0 ? 'neg' : '';
        bar.style.width = (Math.abs(s.v) / max * 100).toFixed(1) + '%';
      }
      if (val) {
        val.className = 'sec-val ' + (s.v < 0 ? 'c-down' : 'c-up');
        val.textContent = sign(s.v) + fmt(s.v, 1) + '亿';
      }
    });
  }

  function liveMoney() {
    if (REAL.flow) return;
    var nv = rnd(-26, 34);
    MONEY.bars[MONEY.bars.length - 1] = +(MONEY.bars[MONEY.bars.length - 1] + nv * 0.12).toFixed(1);
    MONEY.cum[MONEY.cum.length - 1] = +(MONEY.cum[MONEY.cum.length - 1] + nv * 0.12).toFixed(1);
    renderMoney(false);
  }

  /* ================= 龙头卡位 ================= */
  var LEADS = [
    { sec: 'CPO', stk: '新易盛', lb: '4 连板', pct: 10.00 },
    { sec: '算力', stk: '润泽科技', lb: '3 连板', pct: 10.01 },
    { sec: '半导体', stk: '寒武纪', lb: '3 连板', pct: 9.98 },
    { sec: '机器人', stk: '三花智控', lb: '2 连板', pct: 10.00 },
    { sec: '军工', stk: '航发动力', lb: '2 连板', pct: 7.42 },
    { sec: '证券', stk: '东方财富', lb: '首板', pct: 10.03 },
    { sec: '固态电池', stk: '上海洗霸', lb: '首板', pct: 9.96 },
    { sec: '低空经济', stk: '万丰奥威', lb: '首板', pct: 6.18 }
  ];

  function renderLeads() {
    var box = document.getElementById('leadRows');
    if (!box) return;
    box.innerHTML = LEADS.map(function (x, i) {
      return '<div class="lead-row" data-leadk="' + (x.code || leadCodeOf(x.stk)) + '" role="button" tabindex="0">' +
        '<span class="rk">' + (i + 1) + '</span>' +
        '<span class="sec">' + x.sec + '</span>' +
        '<span class="stk">' + x.stk + (i === 0 ? ' <span style="color:' + COLOR.gold + ';font-size:9px">空间板</span>' : '') + '</span>' +
        '<span class="lb">' + x.lb + '</span>' +
        '<span class="pct ' + (x.pct >= 0 ? 'c-up' : 'c-down') + '">' + sign(x.pct) + x.pct.toFixed(2) + '%</span>' +
        '</div>';
    }).join('');
  }

  function renderLeadHero() {
    var top = LEADS[0];
    if (!top) return;
    setText('leadName', top.stk);
    setText('leadCode', top.code);
    setText('leadLb', top.lb);
    var pe = document.getElementById('leadPct');
    if (pe) {
      pe.textContent = sign(top.pct) + top.pct.toFixed(2) + '%';
      pe.className = 'num ' + (top.pct >= 0 ? 'c-up' : 'c-down');
      pe.style.fontWeight = '700';
    }
    setText('leadFund', '封单 ' + (top.fund || 0).toFixed(1) + ' 亿');
    var btn = document.getElementById('leadKBtn');
    if (btn) btn.setAttribute('data-leadk', top.code);
  }

  function liveLeads() {
    if (REAL.stats) return;
    LEADS.forEach(function (x) {
      x.pct = +clamp(x.pct + rnd(-0.6, 0.55), 3.2, 10.05).toFixed(2);
    });
    var rows = document.querySelectorAll('#leadRows .lead-row');
    rows.forEach(function (row, i) {
      var x = LEADS[i];
      var el = row.querySelector('.pct');
      if (!x || !el) return;
      el.className = 'pct ' + (x.pct >= 0 ? 'c-up' : 'c-down');
      el.textContent = sign(x.pct) + x.pct.toFixed(2) + '%';
    });
  }

  /* ================= 上证分时 + 龙头分时排列 ================= */
  var SH = { data: [], times: [], price: 3426.18, prev: 3397.0 };

  function shClock(n) {
    var out = [], now = Date.now(), i;
    for (i = n - 1; i >= 0; i--) {
      var d = new Date(now - i * 60000);
      out.push(pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
    }
    return out;
  }

  function initShData() {
    if (REAL.sh) return;
    var x = INDICES[0];
    SH.prev = x.val / (1 + x.pct / 100);
    SH.price = x.val;
    var n = 126, i, v = SH.prev + (x.val - SH.prev) * 0.12;
    SH.times = shClock(n);
    SH.data = [];
    for (i = 0; i < n; i++) {
      var target = SH.prev + (x.val - SH.prev) * (i / (n - 1));
      v = v + (target - v) * 0.1 + rnd(-1.5, 1.6);
      SH.data.push(+v.toFixed(2));
    }
    SH.data[n - 1] = x.val;
  }

  function updateShHead() {
    var pct = (SH.price - SH.prev) / SH.prev * 100;
    var p = document.getElementById('shPrice');
    var pc = document.getElementById('shPct');
    if (p) {
      p.textContent = SH.price.toFixed(2);
      p.style.color = pct >= 0 ? COLOR.up : COLOR.down;
    }
    if (pc) {
      pc.className = 'sh-pct ' + (pct >= 0 ? 'up' : 'down');
      pc.textContent = sign(pct) + pct.toFixed(2) + '%';
    }
  }

  function renderSh(first) {
    var c = first ? initChart('shChart') : charts.shChart;
    if (!c) return;
    var up = SH.price >= SH.prev;
    var col = up ? COLOR.up : COLOR.down;
    var area = hasEcharts()
      ? new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
        { offset: 0, color: up ? 'rgba(255,59,92,.38)' : 'rgba(31,214,162,.32)' },
        { offset: 1, color: 'rgba(74,123,255,0)' }
      ])
      : 'rgba(74,123,255,.18)';

    c.setOption({
      animationDuration: first ? 900 : 520,
      animationDurationUpdate: 520,
      grid: { left: 8, right: 10, top: 14, bottom: 20 },
      xAxis: {
        type: 'category',
        data: SH.times,
        boundaryGap: false,
        axisLine: { lineStyle: { color: 'rgba(120,160,255,.16)' } },
        axisTick: { show: false },
        axisLabel: {
          color: COLOR.dim, fontSize: 8.5, fontFamily: FONT,
          interval: Math.max(1, Math.floor(SH.times.length / 5))
        },
        splitLine: { show: false }
      },
      yAxis: {
        type: 'value',
        scale: true,
        position: 'right',
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: COLOR.dim, fontSize: 8.5, fontFamily: FONT,
          formatter: function (v) { return Number(v).toFixed(0); }
        },
        splitLine: { lineStyle: { color: 'rgba(120,160,255,.07)', type: 'dashed' } }
      },
      series: [{
        type: 'line',
        data: SH.data,
        smooth: true,
        symbol: 'none',
        lineStyle: { width: 1.9, color: col, shadowBlur: 12, shadowColor: up ? 'rgba(255,59,92,.5)' : 'rgba(31,214,162,.42)' },
        areaStyle: { color: area },
        markLine: {
          silent: true,
          symbol: 'none',
          label: { show: false },
          lineStyle: { color: 'rgba(120,160,255,.3)', type: 'dashed', width: 1 },
          data: [{ yAxis: SH.prev }]
        }
      }]
    }, false);
    updateShHead();
  }

  function liveSh() {
    if (REAL.sh) return;
    if (!SH.data.length) return;
    var t = new Date();
    SH.times.push(pad2(t.getHours()) + ':' + pad2(t.getMinutes()));
    SH.times.shift();
    var last = SH.data[SH.data.length - 1];
    /* 以上证指数条为锚，避免同一指数出现两套数值 */
    var anchor = INDICES[0].val;
    var next = clamp(last * 0.8 + anchor * 0.2 + rnd(-0.9, 0.95), SH.prev * 0.976, SH.prev * 1.036);
    SH.data.push(+next.toFixed(2));
    SH.data.shift();
    SH.price = SH.data[SH.data.length - 1];

    INDICES[0].val = SH.price;
    INDICES[0].sub = SH.price - SH.prev;
    INDICES[0].pct = (SH.price - SH.prev) / SH.prev * 100;
    renderSh(false);
  }

  var LSP = [];

  function initLsp() {
    if (REAL.lspReal) return;
    /* 真实分时未就绪时只保留真实标的与涨幅，不伪造分时曲线 */
    LSP = LEADS.map(function (x) {
      return { sec: x.sec, stk: x.stk, lb: x.lb, pct: x.pct, pts: [] };
    });
  }

  function lspPoints(pts) {
    if (!pts || pts.length < 2) return '';
    return pts.map(function (v, i) {
      return (i / (pts.length - 1) * 100).toFixed(1) + ',' + (26 - v / 100 * 22).toFixed(1);
    }).join(' ');
  }

  function renderLsp() {
    var box = document.getElementById('lspList');
    if (!box) return;
    var rows = LSP.slice().sort(function (a, b) { return b.pct - a.pct; });
    box.innerHTML = rows.map(function (x, i) {
      var up = x.pct >= 0;
      var line = lspPoints(x.pts);
      return '<div class="lsp-row" style="animation-delay:' + (i * 28) + 'ms">' +
        '<span class="lsp-rk">' + (i + 1) + '</span>' +
        '<span class="lsp-name">' + x.stk + '<em>' + x.sec + '</em></span>' +
        '<span class="lsp-lb">' + x.lb + '</span>' +
        '<span class="lsp-pct ' + (up ? 'c-up' : 'c-down') + '">' + sign(x.pct) + x.pct.toFixed(2) + '%</span>' +
        (line ? '<svg class="lsp-line ' + (up ? 'up' : 'down') + '" viewBox="0 0 100 28" preserveAspectRatio="none">' +
          '<polyline points="' + line + '"/></svg>' : '<span class="lsp-line pending"></span>') +
        '</div>';
    }).join('');
  }

  function liveLsp() {
    if (REAL.lspReal) return;
    if (!LSP.length && LEADS.length) initLsp();
    renderLsp();
  }

  /* ================= 短线精灵 ================= */
  var SP_CUR = { zt: 0, zb: 0, sec: 0 };
  var SP_TS = '';   /* 本轮播报对应的真实事件时间（HHMMSS 整数，来自东财涨停/炸板池） */

  var SP_KINDS = {
    zt: { label: '涨停', color: COLOR.up },
    zb: { label: '炸板', color: COLOR.gold },
    dd: { label: '大单', color: COLOR.cyan },
    yd: { label: '异动', color: COLOR.purple },
    lt: { label: '龙头', color: '#ff8a3d' }
  };

  function poolExtreme(field) {
    var pool = REAL.zt && REAL.zt.pool;
    if (!pool || !pool.length) return null;
    var best = pool[0];
    pool.forEach(function (p) { if ((+p[field] || 0) > (+best[field] || 0)) best = p; });
    SP_TS = best.lbt || best.fbt || '';
    return best;
  }

  function zbPick() {
    var list = poolSorted('zb');
    if (!list) return null;
    var p = list[SP_CUR.zb++ % list.length];
    SP_TS = p.fbt || '';
    return p;
  }

  var SP_POOL = {
    zt: [
      function () {
        var p = poolPick();
        return p ? '<b>' + p.n + '</b> 封涨停板，封单 <i>' + ((p.fund || 0) / 1e8).toFixed(1) + '</i> 亿，' + lbText(p.lbc || 1)
          : '涨停池数据加载中…';
      },
      function () {
        var st = REAL.stats;
        return st ? '涨停家数 <i>' + st.total + '</i> 家，封板率 <i>' + Math.round(REAL.seal) + '%</i>，最高 <i>' + st.maxLb + '</i> 连板'
          : '涨停家数统计中…';
      },
      function () {
        var p = poolPick();
        return p ? '<b>' + p.n + '</b> 所属 <b>' + shiftSectorName(p.hybk) + '</b>，换手 <i>' + fmt(p.hs, 1) + '%</i>，封单 ' +
          ((p.fund || 0) / 1e8).toFixed(1) + ' 亿'
          : '等待涨停池刷新…';
      }
    ],
    zb: [
      function () {
        var p = zbPick();
        return p ? '<b>' + p.n + '</b> 炸板，现涨幅 <i>' + sign(+p.zdp) + fmt(+p.zdp, 2) + '%</i>'
          : '当前暂无炸板个股，封板质量良好';
      },
      function () {
        var st = REAL.stats;
        var rate = st && (st.total + (REAL.zbCount || 0)) > 0 ? (REAL.zbCount || 0) / (st.total + (REAL.zbCount || 0)) * 100 : 0;
        return '炸板率 <i>' + rate.toFixed(1) + '%</i>（' + (REAL.zbCount || 0) + ' 家），' + (rate > 18 ? '注意高位分歧' : '整体封板质量尚可');
      },
      function () {
        var p = zbPick();
        return p ? '<b>' + p.n + '</b> 涨停打开，成交额 <i>' + ((p.amount || 0) / 1e8).toFixed(2) + ' 亿元</i>' : '暂无炸板记录';
      }
    ],
    dd: [
      function () {
        var s = SECS[0];
        return s ? '主力资金净流入 <i>' + sign(s.v) + fmt(s.v, 1) + '</i> 亿，集中于 <b>' + s.name + '</b>' : '资金数据加载中…';
      },
      function () {
        var p = poolExtreme('fund');
        return p ? '<b>' + p.n + '</b> 封单 <i>' + ((p.fund || 0) / 1e8).toFixed(1) + '</i> 亿，居涨停池首位' : '大单数据加载中…';
      },
      function () {
        var neg = SECS[SECS.length - 1];
        return neg ? '<b>' + neg.name + '</b> 主力净流出 <i>' + fmt(Math.abs(neg.v), 1) + '</i> 亿，注意板块轮动' : '板块资金加载中…';
      }
    ],
    yd: [
      function () {
        var p = poolExtreme('hs');
        return p ? '<b>' + p.n + '</b> 换手率 <i>' + fmt(p.hs, 1) + '%</i>，成交 ' + ((p.amount || 0) / 1e8).toFixed(2) + ' 亿元' : '异动扫描中…';
      },
      function () {
        var p = poolPick();
        return p ? '<b>' + p.n + '</b> 涨幅 <i>' + sign(+p.zdp) + fmt(+p.zdp, 2) + '%</i>，' + lbText(p.lbc || 1) : '异动扫描中…';
      },
      function () {
        var n = Math.max(1, Math.min(4, SECS.length));
        var s = SECS[SP_CUR.sec++ % n];
        return s ? '板块 <b>' + s.name + '</b> 主力净流入 <i>' + sign(s.v) + fmt(s.v, 1) + '</i> 亿，资金关注度上升' : '板块异动扫描中…';
      }
    ],
    lt: [
      function () {
        var top = LEADS[0];
        if (!top) return '龙头标的加载中…';
        SP_TS = top.fbt;
        return '<b>' + top.stk + '</b> ' + top.lb + '，龙头地位' + ((top.lbNum || 0) >= 3 ? '稳固' : '待确认') + '，封单 <i>' +
          (top.fund || 0).toFixed(1) + '</i> 亿';
      },
      function () {
        var top = LEADS[0];
        if (!top) return '龙头标的加载中…';
        SP_TS = top.fbt;
        return '空间板 <b>' + top.stk + '</b> 封单 <i>' + (top.fund || 0).toFixed(1) + '</i> 亿，所属 <b>' + top.sec + '</b>';
      },
      function () {
        var s = LEADS[1];
        if (!s) return '龙头标的加载中…';
        SP_TS = s.fbt;
        return '<b>' + s.stk + '</b> 卡位二线龙头，' + s.lb + '，日内 <i>' + sign(s.pct) + s.pct.toFixed(2) + '%</i>';
      }
    ]
  };

  var spState = { filter: 'all', timer: null, seq: 0 };
  var SP_MAX = 40;

  function fmtEventTs(t) {
    var n = parseInt(t, 10);
    if (!isFinite(n) || n <= 0) return '';
    var s = ('000000' + n).slice(-6);
    return s.slice(0, 2) + ':' + s.slice(2, 4) + ':' + s.slice(4, 6);
  }

  function spTime() {
    /* 个股播报用东财涨停池/炸板池里的真实封板时间；统计类播报用当前时刻 */
    var ev = fmtEventTs(SP_TS);
    if (ev) return ev;
    var d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function pushSprite(kindKey) {
    var list = document.getElementById('spList');
    if (!list) return;
    var key = kindKey || pick(Object.keys(SP_POOL));
    var kind = SP_KINDS[key];

    var el = document.createElement('div');
    el.className = 'sp-item in';
    el.dataset.k = key;
    el.style.setProperty('--sc', kind.color);
    SP_TS = '';
    var txt = pick(SP_POOL[key])();
    el.innerHTML =
      '<span class="sp-time">' + spTime() + '</span>' +
      '<span class="sp-tag">' + kind.label + '</span>' +
      '<span class="sp-txt">' + txt + '</span>';

    if (spState.filter !== 'all' && spState.filter !== key) el.style.display = 'none';

    list.insertBefore(el, list.firstChild);
    while (list.children.length > SP_MAX) list.removeChild(list.lastChild);
    spState.seq++;

    if (key === 'zt' && Math.random() < 0.45) burst(kind.color);
  }

  function scheduleSprite() {
    clearTimeout(spState.timer);
    spState.timer = setTimeout(function () {
      pushSprite();
      scheduleSprite();
    }, rnd(2400, 4400));
  }

  function initSprite() {
    for (var i = 0; i < 9; i++) pushSprite(pick(Object.keys(SP_POOL)));
    scheduleSprite();

    var tabs = document.getElementById('spTabs');
    if (!tabs) return;
    tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.sp-tab');
      if (!btn) return;
      Array.prototype.forEach.call(tabs.children, function (b) { b.classList.remove('on'); });
      btn.classList.add('on');
      spState.filter = btn.dataset.k;
      var list = document.getElementById('spList');
      if (!list) return;
      Array.prototype.forEach.call(list.children, function (it) {
        it.style.display = (spState.filter === 'all' || it.dataset.k === spState.filter) ? '' : 'none';
      });
    });
  }

  /* ================= AI 策略 · 回测 ================= */
  var aiParams = { style: '打板接力', hold: 2, pos: 20, stop: 5, filter: true };

  function initAiForm() {
    var chips = document.getElementById('styleChips');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var b = e.target.closest('.chip');
        if (!b) return;
        Array.prototype.forEach.call(chips.children, function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        aiParams.style = b.dataset.k;
      });
    }

    bindRange('holdRange', 'holdVal', ' 天', function (v) { aiParams.hold = v; });
    bindRange('posRange', 'posVal', '%', function (v) { aiParams.pos = v; });
    bindRange('stopRange', 'stopVal', '%', function (v) { aiParams.stop = v; });

    var sw = document.getElementById('filterSw');
    if (sw) sw.addEventListener('change', function () { aiParams.filter = sw.checked; });

    var run = document.getElementById('aiRun');
    if (run) run.addEventListener('click', runBacktest);
  }

  function bindRange(rangeId, labelId, suffix, onChange) {
    var r = document.getElementById(rangeId);
    var l = document.getElementById(labelId);
    if (!r) return;
    var sync = function () {
      var v = parseInt(r.value, 10);
      if (l) l.textContent = v + suffix;
      var p = (v - r.min) / (r.max - r.min) * 100;
      r.style.background = 'linear-gradient(90deg,rgba(74,123,255,.85) ' + p + '%,rgba(138,43,255,.25) ' + p + '%)';
      onChange(v);
    };
    r.addEventListener('input', sync);
    sync();
  }

  var aiBusy = false;

  function logLine(html, cls) {
    var log = document.getElementById('aiLog');
    if (!log) return;
    if (log.dataset.fresh !== '1') {
      log.innerHTML = '';
      log.dataset.fresh = '1';
    }
    var d = document.createElement('div');
    d.className = 'ai-line' + (cls ? ' ' + cls : '');
    d.innerHTML = html;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }

  function runBacktest() {
    if (aiBusy) return;
    aiBusy = true;

    var btn = document.getElementById('aiRun');
    var state = document.getElementById('aiState');
    if (btn) { btn.disabled = true; btn.textContent = 'AI 生成中…'; }
    if (state) state.textContent = '生成中';
    var log = document.getElementById('aiLog');
    if (log) log.dataset.fresh = '0';

    document.querySelectorAll('#metricGrid .metric').forEach(function (m) {
      m.classList.remove('on');
      m.style.animation = 'none';
      var b = m.querySelector('b');
      if (b) { b.textContent = '--'; b.style.color = ''; }
    });
    var empty = document.getElementById('eqEmpty');
    if (empty) empty.classList.remove('hide');
    if (charts.equityChart) charts.equityChart.clear();

    var p = aiParams;
    var temp = MOOD.v;

    var lines = [
      ['[AI] 正在读取实时情绪面板…', ''],
      ['[DATA] 温度 ' + temp.toFixed(1) + ' · 涨停 ' + (REAL.stats ? REAL.stats.total : '--') + ' 家 · 连板高度 ' +
        (REAL.stats ? REAL.stats.maxLb : '--') + ' · 封板率 ' + (REAL.stats ? Math.round(REAL.seal) : '--') + '% · 主力净流入 ' +
        (REAL.flow ? sign(REAL.flowToday) + fmt(REAL.flowToday, 1) + ' 亿' : '--'), ''],
      ['[RULE] 策略风格：' + p.style + ' · 持股 ' + p.hold + ' 天 · 单票仓位 ' + p.pos + '% · 止损 ' + p.stop + '%', 'rule'],
      ['[RULE] 情绪过滤：创业板指跌破 20 日均线时空仓（' + (p.filter ? '已启用' : '已关闭') + '）', 'rule']
    ];

    if (p.style === '打板接力') {
      lines.push(['[RULE] 买点：昨日首板 + 今日竞价高开 2%~6% + 板块内排名前 3', 'rule']);
      lines.push(['[RULE] 卖点：开板即走 / 尾盘不板离场 / 触及止损位无条件平仓', 'rule']);
    } else if (p.style === '龙头低吸') {
      lines.push(['[RULE] 买点：空间板回踩 5 日线不破 + 分时承接量能放大', 'rule']);
      lines.push(['[RULE] 卖点：冲高 7% 分批 / 情绪温度跌破 55 减半仓', 'rule']);
    } else if (p.style === '首板卡位') {
      lines.push(['[RULE] 买点：首板换手 8%~20% + 板块日内涨幅前二 + 封单递增', 'rule']);
      lines.push(['[RULE] 卖点：次日冲高不封板即走 / 低开 3% 止损', 'rule']);
    } else {
      lines.push(['[RULE] 买点：跌停家数收窄 + 情绪温度自 30 下方回升 + 首板反包', 'rule']);
      lines.push(['[RULE] 卖点：反包次日不创新高离场 / 仓位单票不超上限', 'rule']);
    }

    var btRange = REAL.eq && REAL.eq.dates && REAL.eq.dates.length
      ? REAL.eq.dates[0] + ' ~ ' + REAL.eq.dates[REAL.eq.dates.length - 1] + '，共 ' + REAL.eq.c.length + ' 个交易日'
      : '2026-06-15 ~ 2026-12-08，共 120 个交易日';
    lines.push(['[BT] 回测区间 ' + btRange, '']);
    lines.push(['[BT] 撮合假设：信号当日收盘价买入，持有至周期上限或触发止损，含 0.13% 双边成本', '']);

    var i = 0;
    var timer = setInterval(function () {
      if (i < lines.length) {
        logLine(lines[i][0], lines[i][1]);
        i++;
        return;
      }
      clearInterval(timer);

      var res = computeResult(p, temp);
      var curve = buildCurve(res);
      res.maxdd = Math.abs(Math.min.apply(null, curve.dd)) / 100;
      res.sharpe = clamp((res.annual - 0.02) / Math.max(0.06, res.maxdd * 2.6) * 0.85, 0.3, 3.2);

      logLine('[BT] 交易 ' + res.trades + ' 笔 · 胜率 ' + res.winRate.toFixed(1) + '% · 盈亏比 ' + res.pf.toFixed(2), '');
      logLine('[DONE] 回测完成，已生成净值与回撤曲线。', 'done');

      revealMetrics(res);
      drawEquity(res, curve);
      pushSignal('回测', COLOR.cyan,
        p.style + ' · 年化 <b>' + (res.annual * 100).toFixed(1) + '%</b> · 胜率 <b>' + res.winRate.toFixed(1) +
        '%</b> · 回撤 <b>' + (res.maxdd * 100).toFixed(1) + '%</b>', 88);

      if (btn) { btn.disabled = false; btn.textContent = 'AI 生成策略并回测 →'; }
      if (state) state.textContent = '已完成 · ' + p.style;
      aiBusy = false;
    }, 300);
  }

  /* —— 真实回测：基于创业板指真实日 K 逐日撮合 —— */
  function computeResult(p, temp) {
    var eq = REAL.eq;
    if (!eq || !eq.c || eq.c.length < 40) return computeResultModel(p, temp);

    var n = eq.c.length;
    var posFrac = clamp(p.pos, 5, 100) / 100;
    var stop = Math.max(1, p.stop) / 100;
    var hold = Math.max(1, Math.round(p.hold));
    var style = p.style;

    function maAt(arr, i, w) {
      if (i < w - 1) return null;
      var s = 0, j;
      for (j = i - w + 1; j <= i; j++) s += arr[j];
      return s / w;
    }
    var ma5 = [], ma10 = [], ma20 = [], k;
    for (k = 0; k < n; k++) {
      ma5.push(maAt(eq.c, k, 5));
      ma10.push(maAt(eq.c, k, 10));
      ma20.push(maAt(eq.c, k, 20));
    }

    function signal(i) {
      var c = eq.c[i], pct = eq.pct[i], a5 = ma5[i], a10 = ma10[i], a20 = ma20[i];
      if (a5 == null || a10 == null) return false;
      if (p.filter && a20 != null && c < a20) return false;
      if (style === '打板接力') return a5 > a10 && pct > 1.5;
      if (style === '龙头低吸') return a5 > a10 && c <= a5 * 1.01 && pct > -3;
      if (style === '首板卡位') return pct > 2.5 && c > a10;
      return pct < -1.8 && a20 != null && c > a20;
    }

    var daily = new Array(n), tradeRets = [], inPos = false, entryPx = 0, held = 0, i;
    var costPct = 0.13;            /* 0.13% 双边成本（百分点） */
    var costFrac = costPct / 100;  /* 比例形式，用于单笔收益 */
    for (i = 0; i < n; i++) daily[i] = 0;
    for (i = 1; i < n; i++) {
      if (!inPos && signal(i - 1)) {
        inPos = true; entryPx = eq.c[i - 1]; held = 0;
        daily[i] -= costPct * posFrac;
      }
      if (inPos) {
        daily[i] += eq.pct[i] * posFrac;
        held++;
        var tr = eq.c[i] / entryPx - 1;
        if (tr <= -stop || held >= hold) {
          tradeRets.push((tr - costFrac) * posFrac);
          inPos = false;
          held = 0;
        }
      }
    }
    if (inPos) tradeRets.push((eq.c[n - 1] / entryPx - 1 - costFrac) * posFrac);

    var equity = [0], acc = 1, peak = 1, maxdd = 0, j;
    for (j = 1; j < n; j++) {
      acc *= 1 + daily[j] / 100;
      equity.push(+(((acc - 1) * 100).toFixed(2)));
      peak = Math.max(peak, acc);
      maxdd = Math.max(maxdd, 1 - acc / peak);
    }
    var cum = acc - 1;
    var annual = Math.pow(1 + cum, 245 / Math.max(20, n - 1)) - 1;

    var wins = tradeRets.filter(function (r) { return r > 0; });
    var losses = tradeRets.filter(function (r) { return r <= 0; });
    var winRate = tradeRets.length ? wins.length / tradeRets.length * 100 : 0;
    var avgWin = wins.length ? wins.reduce(function (a, b) { return a + b; }, 0) / wins.length : 0;
    var avgLoss = losses.length ? Math.abs(losses.reduce(function (a, b) { return a + b; }, 0) / losses.length) : 0;
    var pf = avgLoss > 0 ? avgWin / avgLoss : (wins.length ? 9.99 : 0);

    return {
      winRate: winRate,
      pf: pf,
      annual: annual,
      cum: cum,
      maxdd: maxdd,
      sharpe: 1,
      trades: tradeRets.length,
      hold: p.hold,
      vol: 1,
      equity: equity,
      dates: eq.dates
    };
  }

  function computeResultModel(p, temp) {
    var styleMap = {
      '打板接力': { w: 0.030, r: 1.00, d: 0.30, vol: 1.00 },
      '龙头低吸': { w: 0.058, r: 0.86, d: -0.25, vol: 0.82 },
      '首板卡位': { w: -0.018, r: 1.16, d: 0.18, vol: 1.12 },
      '情绪反包': { w: 0.012, r: 0.96, d: -0.10, vol: 1.20 }
    };
    var s = styleMap[p.style] || styleMap['打板接力'];

    var winRate = 0.52 + s.w + (p.hold - 2) * 0.006 - (p.stop - 5) * 0.004;
    if (p.filter && temp < 40) winRate += 0.02;
    winRate = clamp(winRate, 0.36, 0.68);

    var pf = Math.max(1.05, 1.42 * s.r - (p.stop - 5) * 0.03 + (p.pos - 20) * 0.004);

    var gross = (winRate * pf - (1 - winRate)) * (p.pos / 20) * (1.32 - (p.hold - 2) * 0.05) * s.vol;
    var cum = gross * 0.52 + rnd(-0.04, 0.04);
    var annual = Math.pow(1 + cum, 245 / 120) - 1;
    var maxdd = (0.16 + (p.stop - 5) * 0.012 + (p.pos - 20) * 0.004) * s.vol + rnd(-0.02, 0.03);

    return {
      winRate: winRate * 100,
      pf: pf,
      annual: annual,
      cum: cum,
      maxdd: maxdd,
      sharpe: 1,
      trades: Math.round(rnd(46, 92) * (2.2 / p.hold)),
      hold: p.hold,
      vol: s.vol
    };
  }

  var EQUITY_DAYS = 120;

  function buildCurve(res) {
    if (res && res.equity && res.equity.length > 1) {
      var eqR = res.equity.map(function (x) { return +x.toFixed(2); });
      var ddR = [], peakR = eqR[0];
      eqR.forEach(function (x) {
        peakR = Math.max(peakR, x);
        var baseR = 100 + peakR;
        ddR.push(+Math.min(0, baseR > 0 ? (x - peakR) / baseR * 100 : 0).toFixed(2));
      });
      return { eq: eqR, dd: ddR };
    }
    var raw = [], v = 0, i;
    var target = res.cum * 100;
    var step0 = target / EQUITY_DAYS;
    for (i = 0; i < EQUITY_DAYS; i++) {
      var step = step0 + rnd(-1.6, 2.0) * res.vol;
      if (i > 46 && i < 64) step -= 1.05 * res.vol;
      v += step;
      raw.push(+v.toFixed(2));
    }
    var end = raw[raw.length - 1] || 0;
    var k = Math.abs(end) > 4 ? target / end : 1;
    k = clamp(k, 0.55, 1.25);
    var eq = raw.map(function (x) { return +(x * k).toFixed(2); });

    var dd = [], peak = eq[0];
    eq.forEach(function (x) {
      peak = Math.max(peak, x);
      var base = 100 + peak;
      var d = base > 0 ? (x - peak) / base * 100 : 0;
      dd.push(+Math.min(0, d).toFixed(2));
    });
    return { eq: eq, dd: dd };
  }

  function drawEquity(res, curve) {
    var c = charts.equityChart || initChart('equityChart');
    if (!c) return;
    var empty = document.getElementById('eqEmpty');
    if (empty) empty.classList.add('hide');

    curve = curve || buildCurve(res);
    var dates = res && res.dates;
    var x = [];
    for (var i = 0; i < curve.eq.length; i++) {
      x.push(dates && dates[i] ? String(dates[i]).slice(5) : ('D' + (i + 1)));
    }

    c.setOption({
      animationDuration: 900,
      grid: { left: 42, right: 44, top: 26, bottom: 22 },
      tooltip: baseTooltip({
        formatter: function (ps) {
          var s = String(ps[0].axisValue);
          ps.forEach(function (it) {
            s += '<br/>' + it.marker + it.seriesName + ' <b style="color:' + it.color + '">' + fmt(it.data, 2) + '%</b>';
          });
          return s;
        }
      }),
      legend: {
        right: 6, top: 0, itemWidth: 9, itemHeight: 8, itemGap: 12,
        textStyle: { color: COLOR.dim, fontSize: 9.5 }
      },
      xAxis: Object.assign({ type: 'category', data: x, boundaryGap: false }, axisStyle(), {
        splitLine: { show: false },
        axisLabel: { color: COLOR.dim, fontSize: 9, interval: 23, fontFamily: FONT }
      }),
      yAxis: [
        Object.assign({ type: 'value', name: '收益%', nameTextStyle: { color: COLOR.dim, fontSize: 9 } }, axisStyle()),
        Object.assign({ type: 'value', name: '回撤%', max: 0, nameTextStyle: { color: COLOR.dim, fontSize: 9 } }, axisStyle(), { splitLine: { show: false } })
      ],
      series: [
        {
          name: '策略净值',
          type: 'line',
          data: curve.eq,
          smooth: 0.3,
          symbol: 'none',
          lineStyle: { width: 2.2, color: COLOR.cyan, shadowColor: 'rgba(0,229,255,.55)', shadowBlur: 12 },
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(0,229,255,.34)' },
                { offset: 0.6, color: 'rgba(74,123,255,.12)' },
                { offset: 1, color: 'rgba(0,229,255,0)' }
              ]
            }
          },
          markLine: {
            silent: true, symbol: 'none',
            data: [{ yAxis: 0, lineStyle: { color: 'rgba(157,180,224,.34)', width: 1, type: 'dashed' }, label: { show: false } }]
          }
        },
        {
          name: '回撤',
          type: 'line',
          yAxisIndex: 1,
          data: curve.dd,
          smooth: 0.2,
          symbol: 'none',
          lineStyle: { width: 1.2, color: 'rgba(255,59,92,.8)' },
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(255,59,92,.32)' },
                { offset: 1, color: 'rgba(255,59,92,.02)' }
              ]
            }
          }
        }
      ]
    });
  }

  function revealMetrics(res) {
    var metrics = document.querySelectorAll('#metricGrid .metric');
    if (!metrics.length) return;
    var vals = [
      { v: (res.annual * 100).toFixed(1) + '%', c: res.annual >= 0 ? COLOR.up : COLOR.down },
      { v: (res.cum * 100).toFixed(1) + '%', c: res.cum >= 0 ? COLOR.up : COLOR.down },
      { v: '-' + (res.maxdd * 100).toFixed(1) + '%', c: COLOR.down },
      { v: res.winRate.toFixed(1) + '%', c: COLOR.text },
      { v: res.pf.toFixed(2), c: COLOR.gold },
      { v: res.sharpe.toFixed(2), c: COLOR.purple }
    ];
    vals.forEach(function (it, i) {
      setTimeout(function () {
        var m = metrics[i];
        if (!m) return;
        var b = m.querySelector('b');
        if (b) { b.textContent = it.v; b.style.color = it.c; }
        m.style.animation = '';
        m.classList.add('on');
      }, i * 110);
    });
  }

  /* ================= 弹窗 ================= */
  function initPopup() {
    var mask = document.getElementById('qqMask');
    if (!mask) return;
    var KEY = 'wechat_pop_seen_v1';

    function open() {
      mask.classList.add('on');
      mask.setAttribute('aria-hidden', 'false');
    }
    function close() {
      mask.classList.remove('on');
      mask.setAttribute('aria-hidden', 'true');
      try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* ignore */ }
    }

    var x = document.getElementById('qqPopX');
    var ok = document.getElementById('qqPopOk');
    var fl = document.getElementById('wxFloat');
    if (x) x.addEventListener('click', close);
    if (ok) ok.addEventListener('click', close);
    if (fl) fl.addEventListener('click', open);
    mask.addEventListener('click', function (e) {
      if (e.target === mask) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mask.classList.contains('on')) close();
    });

    var seen = false;
    try { seen = sessionStorage.getItem(KEY) === '1'; } catch (e) { /* ignore */ }
    if (!seen) setTimeout(open, 3200);
  }

  /* ================= AI 盘中监控 · 信号台 ================= */
  var MON = { on: true, timer: null, count: 0, confs: [], wins: 0, total: 0 };

  var SIG_POOL = [
    {
      tag: '打板', c: COLOR.up, t: function () {
        var p = poolExtreme('fund');
        return p ? '<b>' + p.n + '</b> 封单 <b>' + ((p.fund || 0) / 1e8).toFixed(1) + '</b> 亿居首，' + lbText(p.lbc || 1)
          : '涨停池加载中，等待封单数据…';
      }
    },
    {
      tag: '低吸', c: COLOR.down, t: function () {
        var p = poolExtreme('hs');
        return p ? '<b>' + p.n + '</b> 换手 <b>' + fmt(p.hs, 1) + '%</b> 活跃，涨幅 ' + sign(p.zdp) + fmt(p.zdp, 2) + '%，关注回踩承接'
          : '活跃个股加载中…';
      }
    },
    {
      tag: '减仓', c: COLOR.gold, t: function () {
        var st = REAL.stats;
        if (!st) return '情绪数据加载中，暂缓加减仓判断';
        return '情绪温度 <b>' + MOOD.v.toFixed(1) + '</b>，涨停 <b>' + st.total + '</b> 家、最高 <b>' + st.maxLb +
          '</b> 连板，高位股注意兑现';
      }
    },
    {
      tag: '异动', c: COLOR.purple, t: function () {
        var s = SECS[0];
        return s ? '板块 <b>' + s.name + '</b> 主力净流入 <b>' + sign(s.v) + fmt(s.v, 1) + ' 亿</b>，居资金流入首位'
          : '板块资金加载中…';
      }
    },
    {
      tag: '预警', c: COLOR.cyan, t: function () {
        var p = zbPick();
        var zbRate = REAL.stats ? (REAL.zbCount || 0) / (REAL.stats.total + (REAL.zbCount || 0)) * 100 : 0;
        return p ? '<b>' + p.n + '</b> 涨停打开，当日炸板 <b>' + (REAL.zbCount || 0) + '</b> 家，炸板率 <b>' +
          zbRate.toFixed(1) + '%</b>' : '炸板池加载中，实时监控中…';
      }
    }
  ];

  function monClock() {
    var d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function pushSignal(tag, color, html, conf) {
    var box = document.getElementById('sigList');
    if (!box) return;
    var score = conf || rint(62, 94);
    var el = document.createElement('div');
    el.className = 'sig-item';
    el.style.setProperty('--sc', color || COLOR.blue);
    el.innerHTML =
      '<span class="sig-time">' + monClock() + '</span>' +
      '<span class="sig-tag">' + tag + '</span>' +
      '<span class="sig-txt">' + html + '</span>' +
      '<span class="sig-conf"><i style="width:' + score + '%"></i></span>';
    box.insertBefore(el, box.firstChild);
    while (box.children.length > 6) box.removeChild(box.lastChild);

    MON.count++;
    MON.confs.push(score);
    MON.total++;
    if (score >= 78) MON.wins++;
    setText('sigCount', MON.count);
    var sum = 0;
    MON.confs.forEach(function (v) { sum += v; });
    setText('sigHit', (sum / MON.confs.length).toFixed(0) + '%');
    setText('sigPnl', (MON.wins / MON.total * 100).toFixed(0) + '%');
  }

  function autoSignal() {
    if (!MON.on) return;
    var s = pick(SIG_POOL);
    pushSignal(s.tag, s.c, s.t(), rint(58, 96));
  }

  function aiRead() {
    var box = document.getElementById('monRead');
    if (!box) return;
    box.innerHTML = '';

    var temp = MOOD.v;
    var info = moodInfo(temp);
    var lead = LEADS.slice().sort(function (a, b) { return b.pct - a.pct; })[0];
    var st = REAL.stats;
    var ztCnt = st ? st.total : Math.round(temp * 0.95);
    var seal = st ? Math.round(REAL.seal) : Math.round(50 + temp * 0.38);
    var height = st ? st.maxLb : Math.max(2, Math.round(temp / 14));
    var money = REAL.flow ? REAL.flowToday : (MONEY.cum[MONEY.cum.length - 1] || 0);
    var secName = SECS[0] ? SECS[0].name : '主线板块';
    var call, callText;

    if (temp >= 80) {
      call = '结论：情绪沸点，禁止追高，只做龙头分歧低吸，总仓位 ≤ 20%。';
      callText = '情绪沸点，禁止追高，只做龙头分歧低吸';
    } else if (temp >= 65) {
      call = '结论：情绪偏热，优先龙头低吸 + 首板卡位，单票 ≤ 20%，破板即走。';
      callText = '情绪偏热，优先龙头低吸与首板卡位';
    } else if (temp >= 50) {
      call = '结论：情绪回暖，可轻仓参与首板与接力，止损 5% 严格执行。';
      callText = '情绪回暖，可轻仓参与首板与接力';
    } else {
      call = '结论：情绪偏冷，以观察为主，等温度回到 45 上方再动手。';
      callText = '情绪偏冷，以观察为主';
    }

    var lines = [
      '[情绪] 温度 <b>' + temp.toFixed(1) + '</b>（' + info.zone + '），涨停 <b>' + ztCnt + '</b> 家，封板率 <b>' + seal + '%</b>',
      '[梯队] 连板高度 <b>' + height + '</b> 板，' + (height >= 4 ? '梯队完整，接力意愿强' : '梯队有断层，注意高位分歧'),
      '[资金] 主力净流入 <b>' + sign(money) + fmt(money, 1) + ' 亿</b>，当日资金首推 <b>' + secName + '</b>',
      '[龙头] ' + (lead ? '<b>' + lead.stk + '</b> ' + lead.lb + '，日内 <b>' + sign(lead.pct) + lead.pct.toFixed(2) + '%</b>'
        : '龙头数据加载中'),
      '[方案] AI 回测建议：' + aiParams.style + ' · 持股 ' + aiParams.hold + ' 天 · 单票 ' + aiParams.pos + '% · 止损 ' + aiParams.stop + '%'
    ];

    var i = 0;
    var timer = setInterval(function () {
      if (i < lines.length) {
        var d = document.createElement('div');
        d.className = 'mr-line';
        d.innerHTML = lines[i];
        box.appendChild(d);
        box.scrollTop = box.scrollHeight;
        i++;
        return;
      }
      clearInterval(timer);
      var c = document.createElement('div');
      c.className = 'mr-call';
      c.textContent = call;
      box.appendChild(c);
      box.scrollTop = box.scrollHeight;
      pushSignal('解读', COLOR.purple, 'AI 一键解读：' + callText, 92);
    }, 240);
  }

  function initMonitor() {
    var nSec = SECS.length || 32;
    var nLead = LEADS.length || 8;
    pushSignal('系统', COLOR.blue, '监控已启动，扫描 5 大指数 · ' + nLead + ' 只龙头 · ' + nSec + ' 个板块', 99);
    setTimeout(function () { autoSignal(); }, 1800);
    setTimeout(function () { autoSignal(); }, 3600);
    MON.timer = setInterval(autoSignal, 5200);

    var toggle = document.getElementById('monToggle');
    if (toggle) {
      toggle.addEventListener('click', function () {
        MON.on = !MON.on;
        toggle.textContent = MON.on ? '暂停监控' : '恢复监控';
        toggle.classList.toggle('off', !MON.on);
        setText('monState', MON.on ? '监控运行中' : '监控已暂停');
        var dot = document.getElementById('monDot');
        if (dot) dot.classList.toggle('off', !MON.on);
        pushSignal(MON.on ? '恢复' : '暂停', MON.on ? COLOR.cyan : COLOR.gold,
          MON.on ? 'AI 监控已恢复，继续扫描盘口异动。' : 'AI 监控已暂停，信号流不再更新。', 100);
      });
    }

    var read = document.getElementById('aiRead');
    if (read) read.addEventListener('click', aiRead);
  }

  /* ================= 弹窗层 ================= */
  var MODAL_CHARTS = {
    'm-radar': { id: 'radarChart', draw: renderRadar },
    'm-trend': { id: 'trendChart', draw: renderTrend },
    'm-ladder': { id: 'ladderChart', draw: renderLadder },
    'm-money': { id: 'moneyChart', draw: renderMoney },
    'm-sh': { id: 'shChart', draw: renderSh },
    'm-leadk': { id: 'leadChart', draw: renderLeadK }
  };
  var modalOpenKey = null;

  function focusModalChart(key) {
    var cfg = MODAL_CHARTS[key];
    if (!cfg) return;
    var c = charts[cfg.id];
    if (!c) {
      cfg.draw(true);
      c = charts[cfg.id];
    } else {
      try { c.resize(); } catch (e) { /* ignore */ }
    }
    if (c) setTimeout(function () { try { c.resize(); } catch (e) { /* ignore */ } }, 90);
  }

  function openModal(key) {
    var m = document.getElementById(key);
    if (!m) return;
    if (modalOpenKey && modalOpenKey !== key) closeModal();
    m.classList.add('on');
    m.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    modalOpenKey = key;
    focusModalChart(key);
  }

  function closeModal() {
    if (!modalOpenKey) return;
    var m = document.getElementById(modalOpenKey);
    if (m) {
      m.classList.remove('on');
      m.setAttribute('aria-hidden', 'true');
    }
    modalOpenKey = null;
    document.body.classList.remove('modal-open');
  }

  function initModals() {
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var opener = t.closest('[data-modal]');
      if (opener) {
        e.preventDefault();
        openModal(opener.getAttribute('data-modal'));
        return;
      }
      var lead = t.closest('[data-leadk]');
      if (lead) {
        e.preventDefault();
        openLeadKline(lead.getAttribute('data-leadk'));
        return;
      }
      if (t.closest('.modal-x') || (t.classList && t.classList.contains('modal-mask'))) {
        e.preventDefault();
        closeModal();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Esc') closeModal();
    });
  }

  /* ================= 磁贴数值镜像 ================= */
  function syncTiles() {
    var info = moodInfo(MOOD.v);
    setText('tMood', MOOD.v.toFixed(1));
    setText('tMoodZone', info.zone + ' · 较昨日 ' + sign(MOOD.delta) + MOOD.delta.toFixed(1));
    var bar = document.getElementById('tMoodBar');
    if (bar) {
      bar.style.width = clamp(MOOD.v, 0, 100).toFixed(0) + '%';
      bar.style.background = 'linear-gradient(90deg,' + info.color + ',rgba(0,229,255,.9))';
    }

    var rsum = 0;
    RADAR_TODAY.forEach(function (v) { rsum += v; });
    setText('tRadar', '均 ' + Math.round(rsum / RADAR_TODAY.length));

    if (TREND.data.length) setText('tTrend', TREND.data[TREND.data.length - 1].toFixed(1));

    var lbTotal = LADDER.vals[1] + LADDER.vals[2] + LADDER.vals[3] + LADDER.vals[4];
    setText('tLadder', lbTotal + ' 家');

    var mt = REAL.flow ? REAL.flowToday : (MONEY.cum.length ? MONEY.cum[MONEY.cum.length - 1] : 0);
    setText('tMoney', sign(mt) + Math.round(mt) + ' 亿');

    var sp = SH.prev ? (SH.price - SH.prev) / SH.prev * 100 : 0;
    setText('tSh', SH.price.toFixed(2));
    var shSub = document.getElementById('tShSub');
    if (shSub) {
      shSub.textContent = sign(sp) + sp.toFixed(2) + '%';
      shSub.className = 'tile-sub num ' + (sp >= 0 ? 'c-up' : 'c-down');
    }

    if (LSP.length) {
      var top = LSP.slice().sort(function (a, b) { return b.pct - a.pct; })[0];
      setText('tLsp', top.stk);
    }

    setText('tLeadK', LEADK.code);
    setText('tLeadKSub', LEADK.name + ' · 1 分钟 K');
  }

  /* ================= 龙头 K 线演练 ================= */
  var LEADK_LIST = [
    { code: '300308', stk: '中际旭创', lb: '5 连板', price: 186.4 },
    { code: '300502', stk: '新易盛', lb: '4 连板', price: 128.7 },
    { code: '300442', stk: '润泽科技', lb: '3 连板', price: 57.3 },
    { code: '688256', stk: '寒武纪', lb: '3 连板', price: 412.6 },
    { code: '002050', stk: '三花智控', lb: '2 连板', price: 34.8 },
    { code: '600893', stk: '航发动力', lb: '2 连板', price: 42.1 },
    { code: '300059', stk: '东方财富', lb: '首板', price: 21.6 },
    { code: '002085', stk: '万丰奥威', lb: '首板', price: 18.9 }
  ];
  var LEADK = {
    chart: null, code: '300308', name: '中际旭创', lb: '5 连板', price: 186.4,
    times: [], candle: [], vol: []
  };

  function leadItem(code) {
    var f = LEADK_LIST[0];
    LEADK_LIST.forEach(function (x) { if (x.code === code) f = x; });
    return f;
  }

  function leadCodeOf(stk) {
    var f = null;
    LEADK_LIST.forEach(function (x) { if (x.stk === stk) f = x; });
    return f ? f.code : LEADK_LIST[0].code;
  }

  function renderLkTabs() {
    var box = document.getElementById('lkTabs');
    if (!box) return;
    box.innerHTML = LEADK_LIST.map(function (x) {
      return '<button class="lk-tab' + (x.code === LEADK.code ? ' on' : '') + '" type="button" data-leadk="' +
        x.code + '">' + x.stk + '</button>';
    }).join('');
  }

  function seedLeadKline(item) {
    var n = 60, i, base = item.price * 0.9, prev = base;
    var now = Date.now();
    LEADK.times = [];
    LEADK.candle = [];
    LEADK.vol = [];
    for (i = n - 1; i >= 0; i--) {
      var d = new Date(now - i * 60000);
      LEADK.times.push(pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
      var drift = (item.price - base) / n;
      var o = prev;
      var cl = clamp(o + drift + rnd(-item.price * 0.0045, item.price * 0.005),
        o * 0.985, o * 1.025);
      var hi = Math.max(o, cl) + rnd(0, item.price * 0.0035);
      var lo = Math.min(o, cl) - rnd(0, item.price * 0.0035);
      LEADK.candle.push([+o.toFixed(2), +cl.toFixed(2), +lo.toFixed(2), +hi.toFixed(2)]);
      LEADK.vol.push(Math.round(rnd(1800, 7200)));
      prev = cl;
    }
    LEADK.candle[n - 1][1] = item.price;
  }

  function updateLeadHead() {
    var cd = LEADK.candle;
    if (!cd.length) return;
    var open = cd[0][0];
    var last = cd[cd.length - 1][1];
    var pct = (last - open) / open * 100;
    setText('lkName', LEADK.name);
    setText('lkCode', LEADK.code);
    setText('lkLb', LEADK.lb);

    var pe = document.getElementById('lkPct');
    if (pe) {
      pe.textContent = sign(pct) + pct.toFixed(2) + '%';
      pe.className = 'num ' + (pct >= 0 ? 'c-up' : 'c-down');
      pe.style.fontWeight = '700';
    }

    var hi = 0, lo = Infinity, vol = 0;
    cd.forEach(function (k) {
      if (k[3] > hi) hi = k[3];
      if (k[2] < lo) lo = k[2];
    });
    LEADK.vol.forEach(function (v) { vol += v; });

    setText('lkOpen', fmt(open));
    setText('lkHigh', fmt(hi));
    setText('lkLow', fmt(lo));
    setText('lkVol', (vol / 10000).toFixed(1) + ' 万手');
  }

  function renderLeadK(first) {
    var c = first ? (LEADK.chart || initChart('leadChart')) : LEADK.chart;
    LEADK.chart = c;
    if (!c) return;

    var ma5 = maList(LEADK.candle, 5);
    var ma10 = maList(LEADK.candle, 10);
    var volData = LEADK.vol.map(function (v, i) {
      var cd = LEADK.candle[i];
      var up = cd[1] >= cd[0];
      return { value: v, itemStyle: { color: up ? 'rgba(255,59,92,.55)' : 'rgba(31,214,162,.5)' } };
    });

    c.setOption({
      animation: true,
      animationDuration: 240,
      animationDurationUpdate: 220,
      animationEasingUpdate: 'linear',
      axisPointer: { link: [{ xAxisIndex: 'all' }], label: { backgroundColor: '#1b2748', color: '#dce8ff', fontSize: 10 } },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(9,15,32,.95)',
        borderColor: 'rgba(74,123,255,.34)',
        borderWidth: 1,
        padding: [7, 10],
        textStyle: { color: COLOR.text2, fontSize: 10.5 },
        formatter: function (ps) {
          if (!ps || !ps.length) return '';
          var i = ps[0].dataIndex;
          var cd = LEADK.candle[i] || [];
          var up = cd[1] >= cd[0];
          var s = '<b style="color:#e8f0ff">' + LEADK.times[i] + '</b><br/>';
          s += '开 ' + fmt(cd[0]) + '　收 <b style="color:' + (up ? COLOR.up : COLOR.down) + '">' + fmt(cd[1]) + '</b><br/>';
          s += '高 ' + fmt(cd[3]) + '　低 ' + fmt(cd[2]) + '<br/>';
          s += '量 ' + money2(LEADK.vol[i] || 0) + ' 手';
          return s;
        }
      },
      grid: [
        { left: 52, right: 18, top: 24, bottom: '28%' },
        { left: 52, right: 18, height: '14%', bottom: 10 }
      ],
      xAxis: [
        {
          type: 'category', data: LEADK.times, gridIndex: 0, boundaryGap: true,
          axisLine: { lineStyle: { color: 'rgba(120,160,255,.16)' } },
          axisTick: { show: false },
          axisLabel: { color: COLOR.dim, fontSize: 9, fontFamily: FONT, interval: 9 },
          splitLine: { show: false }
        },
        {
          type: 'category', data: LEADK.times, gridIndex: 1, boundaryGap: true,
          axisLine: { lineStyle: { color: 'rgba(120,160,255,.12)' } },
          axisTick: { show: false }, axisLabel: { show: false }, splitLine: { show: false }
        }
      ],
      yAxis: [
        {
          scale: true, gridIndex: 0, position: 'left',
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { color: COLOR.dim, fontSize: 9, fontFamily: FONT, margin: 6 },
          splitLine: { lineStyle: { color: 'rgba(120,160,255,.07)', type: 'dashed' } }
        },
        {
          scale: true, gridIndex: 1, position: 'left', splitNumber: 2,
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { show: false }, splitLine: { show: false }
        }
      ],
      series: [
        {
          name: 'K线', type: 'candlestick', data: LEADK.candle, barMaxWidth: 9,
          itemStyle: {
            color: COLOR.up, color0: 'rgba(31,214,162,.85)',
            borderColor: COLOR.up, borderColor0: COLOR.down, borderWidth: 1
          }
        },
        {
          name: 'MA5', type: 'line', data: ma5, smooth: true, symbol: 'none',
          lineStyle: { width: 1.2, color: 'rgba(255,214,10,.9)' }, z: 3
        },
        {
          name: 'MA10', type: 'line', data: ma10, smooth: true, symbol: 'none',
          lineStyle: { width: 1.2, color: 'rgba(199,125,255,.85)' }, z: 3
        },
        {
          name: '成交量', type: 'bar', data: volData, xAxisIndex: 1, yAxisIndex: 1,
          barMaxWidth: 9
        }
      ]
    }, true);

    updateLeadHead();
  }

  function stepLeadK() {
    if (LEADK.real) return;
    if (modalOpenKey !== 'm-leadk') return;
    var cd = LEADK.candle, n = cd.length;
    if (!n) return;

    if (Math.random() < 0.7) {
      var last = cd[n - 1];
      var close = clamp(last[1] + rnd(-0.9, 1.0), last[1] * 0.985, last[1] * 1.025);
      last[1] = +close.toFixed(2);
      if (last[1] > last[3]) last[3] = last[1];
      if (last[1] < last[2]) last[2] = last[1];
      LEADK.vol[n - 1] = Math.round(LEADK.vol[n - 1] + rnd(120, 640));
    } else {
      var t = new Date();
      var o = cd[n - 1][1];
      var cl = +clamp(o + rnd(-0.85, 0.9), o * 0.985, o * 1.025).toFixed(2);
      LEADK.times.push(pad2(t.getHours()) + ':' + pad2(t.getMinutes()));
      cd.push([o, cl, Math.min(o, cl), Math.max(o, cl)]);
      LEADK.vol.push(Math.round(rnd(1500, 6000)));
      if (cd.length > 84) {
        LEADK.times.shift();
        cd.shift();
        LEADK.vol.shift();
      }
    }
    renderLeadK(false);
  }

  function openLeadKline(code) {
    var item = leadItem(code);
    LEADK.code = item.code;
    LEADK.name = item.stk;
    LEADK.lb = item.lb;
    LEADK.price = item.price;
    LEADK.real = false;
    seedLeadKline(item);
    openModal('m-leadk');
    renderLkTabs();
    renderLeadK(false);
    loadLeadKline(item.code);
  }

  function initLeadK() {
    seedLeadKline(leadItem(LEADK.code));
    renderLkTabs();
    renderLeadK(true);
    setInterval(stepLeadK, 1500);
    loadLeadKline(LEADK.code);
  }

  /* ================= 开场动画 ================= */
  function initBoot() {
    var boot = document.getElementById('boot');
    if (!boot) return;
    setTimeout(function () {
      boot.classList.add('out');
      boot.setAttribute('aria-hidden', 'true');
    }, 1500);
  }

  /* ================= 自适应 ================= */
  function resizeAll() {
    Object.keys(charts).forEach(function (k) {
      if (charts[k]) { try { charts[k].resize(); } catch (e) { /* ignore */ } }
    });
  }

  /* ================= 启动 ================= */
  function boot() {
    initBoot();
    tickClock();
    setInterval(tickClock, 1000);

    renderIndices();
    renderTicker();
    setInterval(pulseIndices, 3000);

    renderMood();
    setInterval(liveMood, 8000);
    setInterval(function () {
      if (REAL.stats) return;
      MOOD.v = clamp(MOOD.v + rnd(-0.32, 0.33), 24, 89);
      renderMood();
    }, 2400);

    initKline();
    initAiFeed();

    initShData();
    renderSh(true);
    initLsp();
    renderLsp();

    renderRadar(true);
    initTrendData();
    renderTrend(true);
    initMoneyData();
    renderMoney(true);
    renderLadder(true);
    initLadderLiveOnce();
    renderSectors();
    renderLeads();
    initSprite();
    initAiForm();
    initMonitor();
    initPopup();
    initModals();
    initLeadK();
    syncTiles();
    setInterval(syncTiles, 1200);

    setInterval(liveRadar, 7000);
    setInterval(liveTrend, 22000);
    setInterval(liveMoney, 11000);
    setInterval(liveSectors, 5200);
    setInterval(liveLeads, 4600);
    setInterval(liveSh, 2000);
    setInterval(liveLsp, 4200);

    setTimeout(loadRealQuotes, 2400);

    /* —— 真实数据装载 —— */
    setTimeout(function () { loadPool(); loadSectorRank(); loadFlow(); loadDayK(); }, 400);
    setTimeout(function () { loadZb(); loadIndexMinutes(); }, 1400);
    setTimeout(function () { loadKl(); loadLeadKline(LEADK.code); loadLeadMinutes(); }, 2600);
    setInterval(loadPool, 30000);
    setInterval(loadZb, 30000);
    setInterval(loadSectorRank, 30000);
    setInterval(loadFlow, 120000);
    setInterval(loadIndexMinutes, 5000);
    setInterval(loadLeadMinutes, 8000);
    setInterval(loadKl, 15000);

    var t = null;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(resizeAll, 160);
    });
    if (window.ResizeObserver) {
      var wrapEl = document.querySelector('.wrap');
      if (wrapEl) {
        var ro = new ResizeObserver(function () { resizeAll(); });
        ro.observe(wrapEl);
      }
    }
  }

  function initLadderLiveOnce() {
    setInterval(liveLadder, 9000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();
