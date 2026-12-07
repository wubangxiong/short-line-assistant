/* 短线助手 · SHORT-LINE DESK
 * 纯前端交互演示：所有行情 / 梯队 / 资金 / 回测数据均由本地模拟生成，不构成任何投资建议。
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
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(n, d) {
    if (n && typeof n === 'object' && n.value !== undefined) n = n.value;
    n = Number(n);
    if (!isFinite(n)) return '--';
    return n.toFixed(d === undefined ? 2 : d);
  }
  function sign(n) { return n >= 0 ? '+' : ''; }
  function hasEcharts() { return typeof window.echarts !== 'undefined'; }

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
    { name: '上证指数', code: '000001', val: 3426.18, pct: 0.86, sub: 29.3 },
    { name: '深证成指', code: '399001', val: 11142.60, pct: 1.24, sub: 136.2 },
    { name: '创业板指', code: '399006', val: 2286.42, pct: 1.86, sub: 41.8 },
    { name: '科创50', code: '000688', val: 1128.36, pct: 2.14, sub: 23.7 },
    { name: '中证1000', code: '000852', val: 6982.74, pct: 1.42, sub: 97.6 }
  ];

  function sparkSvg(up) {
    var n = 24, pts = [], v = 50, i;
    for (i = 0; i < n; i++) {
      v += rnd(-11, up ? 12 : 8);
      v = Math.max(10, Math.min(90, v));
      pts.push((i * 100 / (n - 1)).toFixed(1) + ',' + (100 - v).toFixed(1));
    }
    var stroke = up ? COLOR.up : COLOR.down;
    var gid = 'sg' + Math.random().toString(36).slice(2, 8);
    return '<svg class="idx-spark" viewBox="0 0 100 100" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + stroke + '" stop-opacity=".32"/>' +
      '<stop offset="1" stop-color="' + stroke + '" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<polygon points="0,100 ' + pts.join(' ') + ' 100,100" fill="url(#' + gid + ')"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + stroke + '" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>' +
      '</svg>';
  }

  function renderIndices() {
    var box = document.getElementById('idxStrip');
    if (!box) return;
    box.innerHTML = INDICES.map(function (x) {
      var up = x.pct >= 0;
      return '<div class="idx-card">' +
        '<div class="idx-name">' + x.name + '<span class="idx-code">' + x.code + '</span></div>' +
        '<div class="idx-val num">' + fmt(x.val) + '</div>' +
        '<div class="idx-foot">' +
        '<span class="idx-pct ' + (up ? 'up' : 'down') + '">' + sign(x.pct) + fmt(x.pct) + '%</span>' +
        '<span class="idx-sub">' + sign(x.sub) + fmt(x.sub, 1) + '</span>' +
        '</div>' + sparkSvg(up) + '</div>';
    }).join('');
  }

  function pulseIndices() {
    var cards = document.querySelectorAll('#idxStrip .idx-card');
    cards.forEach(function (card, i) {
      var data = INDICES[i];
      if (!data) return;
      var dv = data.val * rnd(-0.0009, 0.0009);
      data.val += dv;
      data.pct = Math.max(-3.2, Math.min(3.6, data.pct + rnd(-0.06, 0.07)));
      data.sub += dv;
      var valEl = card.querySelector('.idx-val');
      var pctEl = card.querySelector('.idx-pct');
      if (!valEl) return;
      valEl.textContent = fmt(data.val);
      valEl.classList.remove('flash-up', 'flash-down');
      valEl.classList.add(dv >= 0 ? 'flash-up' : 'flash-down');
      if (pctEl) {
        var up = data.pct >= 0;
        pctEl.className = 'idx-pct ' + (up ? 'up' : 'down');
        pctEl.textContent = sign(data.pct) + fmt(data.pct) + '%';
      }
    });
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

    var zt = Math.round(MOOD.v * 0.95);
    var height = Math.max(2, Math.round(MOOD.v / 14));
    var seal = Math.round(50 + MOOD.v * 0.38);
    var profit = (MOOD.v - 48) / 9;

    setText('mZt', zt);
    setText('mHeight', height);
    setText('mSeal', seal + '%');
    setText('mProfit', sign(profit) + profit.toFixed(1) + '%');
  }

  function setText(id, v) {
    var el = document.getElementById(id);
    if (el) el.textContent = v;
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

  function axisStyle(opt) {
    return {
      axisLine: { lineStyle: { color: 'rgba(120,160,255,.16)' } },
      axisTick: { show: false },
      axisLabel: { color: COLOR.dim, fontSize: 9.5, fontFamily: FONT },
      splitLine: { lineStyle: { color: 'rgba(120,160,255,.07)', type: 'dashed' } }
    };
  }

  /* ================= 情绪六维雷达 ================= */
  var RADAR_NAMES = ['涨停数', '连板高度', '封板率', '赚钱效应', '资金强度', '接力意愿'];

  function renderRadar() {
    var c = initChart('radarChart');
    if (!c) return;
    var today = [82, 74, 78, 71, 86, 69];
    var avg = [64, 58, 66, 55, 62, 60];

    c.setOption({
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
            value: avg,
            name: '5日均',
            symbol: 'none',
            lineStyle: { color: 'rgba(157,180,224,.45)', width: 1.2, type: 'dashed' },
            areaStyle: { color: 'rgba(157,180,224,.05)' },
            itemStyle: { color: 'rgba(157,180,224,.5)' }
          },
          {
            value: today,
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

  /* ================= 30 日温度曲线 ================= */
  function renderTrend() {
    var c = initChart('trendChart');
    if (!c) return;
    var days = [], data = [], v = 46, i;
    var now = new Date();
    for (i = 29; i >= 0; i--) {
      var d = new Date(now.getTime() - i * 86400000);
      days.push((d.getMonth() + 1) + '/' + d.getDate());
      v += rnd(-7.5, 8.6);
      v = Math.max(18, Math.min(92, v));
      if (i === 0) v = MOOD.v;
      data.push(+v.toFixed(1));
    }

    c.setOption({
      grid: { left: 30, right: 12, top: 20, bottom: 20 },
      tooltip: baseTooltip({
        formatter: function (p) {
          var it = p[0];
          return it.axisValue + '<br/>情绪温度 <b style="color:' + COLOR.gold + '">' + it.data + '</b>';
        }
      }),
      xAxis: Object.assign({ type: 'category', data: days, boundaryGap: false }, axisStyle(), {
        splitLine: { show: false },
        axisLabel: { color: COLOR.dim, fontSize: 9, interval: 6, fontFamily: FONT }
      }),
      yAxis: Object.assign({ type: 'value', min: 0, max: 100 }, axisStyle(), {
        axisLabel: { color: COLOR.dim, fontSize: 9, fontFamily: FONT }
      }),
      series: [{
        type: 'line',
        data: data,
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

  /* ================= 连板梯队 ================= */
  function renderLadder() {
    var c = initChart('ladderChart');
    if (!c) return;
    var cats = ['首板', '2连板', '3连板', '4连板', '5板+'];
    var vals = [48, 16, 9, 5, 3];
    var colors = ['#4a7bff', '#00e5ff', '#c77dff', '#ff8a3d', '#ff3b5c'];

    c.setOption({
      grid: { left: 34, right: 14, top: 18, bottom: 22 },
      tooltip: baseTooltip({
        formatter: function (p) {
          var it = p[0];
          return it.axisValue + '<br/>家数 <b style="color:' + COLOR.gold + '">' + it.value + '</b>';
        }
      }),
      xAxis: Object.assign({ type: 'category', data: cats }, axisStyle(), { splitLine: { show: false } }),
      yAxis: Object.assign({ type: 'value' }, axisStyle()),
      series: [{
        type: 'bar',
        data: vals.map(function (v, i) {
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
        label: {
          show: true, position: 'top', color: COLOR.text2,
          fontSize: 10, fontFamily: FONT
        }
      }]
    });
  }

  /* ================= 资金流 ================= */
  var SECS = [
    { name: '半导体', v: 42.6 }, { name: 'CPO 概念', v: 36.8 }, { name: '算力租赁', v: 28.4 },
    { name: '证券', v: 17.2 }, { name: '军工', v: 9.6 }, { name: '光伏', v: -12.4 },
    { name: '白酒', v: -18.6 }, { name: '地产链', v: -24.8 }
  ];

  function renderMoney() {
    var c = initChart('moneyChart');
    if (!c) return;
    var days = [], bars = [], cum = [], acc = 0, i;
    for (i = 19; i >= 0; i--) {
      var d = new Date(Date.now() - i * 86400000);
      days.push((d.getMonth() + 1) + '/' + d.getDate());
      var v = rnd(-72, 96);
      acc += v;
      bars.push(+v.toFixed(1));
      cum.push(+acc.toFixed(1));
    }

    c.setOption({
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
      xAxis: Object.assign({ type: 'category', data: days }, axisStyle(), {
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
          data: bars.map(function (v) {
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
          data: cum,
          smooth: true,
          symbol: 'none',
          lineStyle: { width: 1.8, color: COLOR.cyan, shadowColor: 'rgba(0,229,255,.5)', shadowBlur: 10 }
        }
      ]
    });

    var total = cum[cum.length - 1];
    var mt = document.getElementById('moneyTotal');
    if (mt) {
      mt.innerHTML = '主力净流入 <b class="num ' + (total >= 0 ? 'c-up' : 'c-down') + '" style="margin-left:4px">' +
        sign(total) + fmt(total, 1) + ' 亿</b>';
    }

    renderSectors();
  }

  function renderSectors() {
    var box = document.getElementById('secList');
    if (!box) return;
    var max = Math.max.apply(null, SECS.map(function (s) { return Math.abs(s.v); }));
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
      var hot = i === 0;
      return '<div class="lead-row">' +
        '<span class="rk">' + (i + 1) + '</span>' +
        '<span class="sec">' + x.sec + '</span>' +
        '<span class="stk">' + x.stk + (hot ? ' <span style="color:' + COLOR.gold + ';font-size:9px">主营</span>' : '') + '</span>' +
        '<span class="lb">' + x.lb + '</span>' +
        '<span class="pct ' + (x.pct >= 0 ? 'c-up' : 'c-down') + '">' + sign(x.pct) + x.pct.toFixed(2) + '%</span>' +
        '</div>';
    }).join('');
  }

  /* ================= 短线精灵 ================= */
  var SP_KINDS = {
    zt: { label: '涨停', color: COLOR.up },
    zb: { label: '炸板', color: COLOR.gold },
    dd: { label: '大单', color: COLOR.cyan },
    yd: { label: '异动', color: COLOR.purple },
    lt: { label: '龙头', color: '#ff8a3d' }
  };

  var SP_POOL = {
    zt: [
      function () { return '<b>' + pick(['寒武纪', '中际旭创', '新易盛', '润泽科技', '三花智控']) + '</b> 封涨停板，封单 <i>' + rnd(1.2, 14.6).toFixed(1) + '</i> 亿'; },
      function () { return '<b>' + pick(['东方财富', '上海洗霸', '万丰奥威', '光迅科技']) + '</b> 触及涨停，当前 <i>10.0%</i>'; },
      function () { return '涨停家数升至 <i>' + rint(62, 82) + '</i> 家，封板率 <i>' + rint(70, 86) + '%</i>'; }
    ],
    zb: [
      function () { return '<b>' + pick(['中际旭创', '润泽科技', '剑桥科技']) + '</b> 炸板，回落 <i>' + rnd(2.1, 6.8).toFixed(1) + '%</i>'; },
      function () { return '炸板率抬升至 <i>' + rint(9, 18) + '%</i>，注意高位分歧'; },
      function () { return '<b>' + pick(['拓维信息', '鸿博股份']) + '</b> 涨停打开，卖单涌出 <i>' + rnd(0.8, 4.2).toFixed(1) + '</i> 亿'; }
    ],
    dd: [
      function () { return '<b>' + pick(['中际旭创', '寒武纪', '新易盛']) + '</b> 出现 <i>' + rint(3, 28) + '</i> 万手大单，方向买入'; },
      function () { return '主力资金净流入 <i>+' + rnd(3.2, 26.8).toFixed(1) + '</i> 亿，集中在 <b>' + pick(['CPO', '算力', '半导体']) + '</b>'; },
      function () { return '<b>' + pick(['东方财富', '中信证券']) + '</b> 尾盘大单扫货 <i>' + rnd(1.5, 8.6).toFixed(1) + '</i> 亿'; }
    ],
    yd: [
      function () { return '<b>' + pick(['三花智控', '万丰奥威']) + '</b> 5 分钟拉升 <i>' + rnd(2.2, 5.6).toFixed(1) + '%</i>，量能放大'; },
      function () { return '<b>' + pick(['上海洗霸', '光迅科技']) + '</b> 换手率突破 <i>' + rint(18, 42) + '%</i>'; },
      function () { return '板块 <b>' + pick(['CPO', '算力租赁', '固态电池']) + '</b> 5 分钟内拉升 <i>' + rnd(1.1, 3.4).toFixed(1) + '%</i>'; }
    ],
    lt: [
      function () { return '<b>中际旭创</b> 5 连板，龙头地位稳固，溢价 <i>+' + rnd(6.2, 9.8).toFixed(1) + '%</i>'; },
      function () { return '空间板 <b>中际旭创</b> 封单增至 <i>' + rnd(8.4, 16.2).toFixed(1) + '</i> 亿'; },
      function () { return '<b>' + pick(['新易盛', '寒武纪']) + '</b> 卡位二线龙头，跟随度 <i>' + rint(78, 96) + '%</i>'; }
    ]
  };

  var spState = { filter: 'all', timer: null, seq: 0 };
  var SP_MAX = 40;

  function spTime() {
    var d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function pushSprite(kindKey) {
    var list = document.getElementById('spList');
    if (!list) return;
    var key = kindKey || pick(Object.keys(SP_POOL));
    var kind = SP_KINDS[key];
    var txt = pick(SP_POOL[key])();

    var el = document.createElement('div');
    el.className = 'sp-item in';
    el.dataset.k = key;
    el.style.setProperty('--sc', kind.color);
    el.innerHTML =
      '<span class="sp-time">' + spTime() + '</span>' +
      '<span class="sp-tag">' + kind.label + '</span>' +
      '<span class="sp-txt">' + txt + '</span>';

    if (spState.filter !== 'all' && spState.filter !== key) {
      el.style.display = 'none';
    }

    list.insertBefore(el, list.firstChild);
    while (list.children.length > SP_MAX) {
      list.removeChild(list.lastChild);
    }
    spState.seq++;
  }

  function scheduleSprite() {
    clearTimeout(spState.timer);
    var delay = rnd(2600, 4600);
    spState.timer = setTimeout(function () {
      pushSprite();
      scheduleSprite();
    }, delay);
  }

  function initSprite() {
    /* 首屏预填，避免空列表 */
    for (var i = 0; i < 9; i++) {
      pushSprite(pick(Object.keys(SP_POOL)));
    }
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
      r.style.background = 'linear-gradient(90deg,rgba(74,123,255,.85) ' +
        ((v - r.min) / (r.max - r.min) * 100) + '%,rgba(138,43,255,.25) ' +
        ((v - r.min) / (r.max - r.min) * 100) + '%)';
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

    /* 重置指标与图表 */
    var metrics = document.querySelectorAll('#metricGrid .metric');
    metrics.forEach(function (m) {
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
      ['[DATA] 温度 ' + temp.toFixed(1) + ' · 涨停 ' + Math.round(temp * 0.95) + ' 家 · 连板高度 ' + Math.max(2, Math.round(temp / 14)) +
        ' · 封板率 ' + Math.round(50 + temp * 0.38) + '% · 主力净流入 +148.6 亿', ''],
      ['[RULE] 策略风格：' + p.style + ' · 持股 ' + p.hold + ' 天 · 单票仓位 ' + p.pos + '% · 止损 ' + p.stop + '%', 'rule'],
      ['[RULE] 情绪过滤：温度 < 40 时强制空仓（' + (p.filter ? '已启用' : '已关闭') + '）', 'rule']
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

    lines.push(['[BT] 回测区间 2026-06-15 ~ 2026-12-08，共 120 个交易日', '']);
    lines.push(['[BT] 撮合假设：次日开盘价成交，含 0.13% 双边成本', '']);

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
      /* 夏普与展示口径对齐：基于实际回测曲线的回撤重算 */
      res.sharpe = Math.max(0.3, Math.min(3.2, (res.annual - 0.02) / Math.max(0.06, res.maxdd * 2.6) * 0.85));

      logLine('[BT] 交易 ' + res.trades + ' 笔 · 胜率 ' + res.winRate.toFixed(1) + '% · 盈亏比 ' + res.pf.toFixed(2), '');
      logLine('[DONE] 回测完成，已生成净值与回撤曲线。', 'done');

      revealMetrics(res);
      drawEquity(res, curve);

      if (btn) { btn.disabled = false; btn.textContent = 'AI 生成策略并回测 →'; }
      if (state) state.textContent = '已完成 · ' + p.style;
      aiBusy = false;
    }, 320);
  }

  function computeResult(p, temp) {
    var styleMap = {
      '打板接力': { w: 0.030, r: 1.00, d: 0.30, vol: 1.00 },
      '龙头低吸': { w: 0.058, r: 0.86, d: -0.25, vol: 0.82 },
      '首板卡位': { w: -0.018, r: 1.16, d: 0.18, vol: 1.12 },
      '情绪反包': { w: 0.012, r: 0.96, d: -0.10, vol: 1.20 }
    };
    var s = styleMap[p.style] || styleMap['打板接力'];

    /* 参数参与计算：持股越长收益波动越小、止损越宽回撤越大、仓位越高收益与回撤同步放大 */
    var winRate = 0.52 + s.w + (p.hold - 2) * 0.006 - (p.stop - 5) * 0.004;
    if (p.filter && temp < 40) winRate += 0.02;
    winRate = Math.max(0.36, Math.min(0.68, winRate));

    var pf = Math.max(1.05, 1.42 * s.r - (p.stop - 5) * 0.03 + (p.pos - 20) * 0.004);

    var gross = (winRate * pf - (1 - winRate)) * (p.pos / 20) * (1.32 - (p.hold - 2) * 0.05) * s.vol;
    var cum = gross * 0.52 + rnd(-0.04, 0.04);
    var annual = Math.pow(1 + cum, 245 / 120) - 1;
    var maxdd = (0.16 + (p.stop - 5) * 0.012 + (p.pos - 20) * 0.004) * s.vol + rnd(-0.02, 0.03);
    var sharpe = (annual - 0.02) / Math.max(0.08, maxdd * 1.6) * 0.62 + rnd(-0.08, 0.12);

    return {
      winRate: winRate * 100,
      pf: pf,
      annual: annual,
      cum: cum,
      maxdd: maxdd,
      sharpe: Math.max(0.3, sharpe),
      trades: Math.round(rnd(46, 92) * (2.2 / p.hold)),
      hold: p.hold,
      vol: s.vol
    };
  }

  var EQUITY_DAYS = 120;

  function buildCurve(res) {
    var raw = [], v = 0, i;
    var target = res.cum * 100;
    var step0 = target / EQUITY_DAYS;
    for (i = 0; i < EQUITY_DAYS; i++) {
      var step = step0 + rnd(-1.6, 2.0) * res.vol;
      /* 中段制造一次可控回撤，观感更真实 */
      if (i > 46 && i < 64) step -= 1.05 * res.vol;
      v += step;
      raw.push(+v.toFixed(2));
    }
    /* 轻微校准，使曲线末值与“累计收益”指标一致 */
    var end = raw[raw.length - 1] || 0;
    var k = Math.abs(end) > 4 ? target / end : 1;
    k = Math.max(0.55, Math.min(1.25, k));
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
    var x = [];
    for (var i = 1; i <= EQUITY_DAYS; i++) x.push('D' + i);

    c.setOption({
      animationDuration: 900,
      grid: { left: 42, right: 44, top: 26, bottom: 22 },
      tooltip: baseTooltip({
        formatter: function (ps) {
          var s = '第 ' + ps[0].axisValue.replace('D', '') + ' 个交易日';
          ps.forEach(function (it) {
            s += '<br/>' + it.marker + it.seriesName + ' <b style="color:' + it.color + '">' +
              (it.seriesIndex === 0 ? fmt(it.data, 2) + '%' : fmt(it.data, 2) + '%') + '</b>';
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
        axisLabel: { color: COLOR.dim, fontSize: 9, interval: 23, fontFamily: FONT, formatter: function (v) { return v.replace('D', 'D'); } }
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
      }, i * 120);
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
    if (!seen) {
      setTimeout(open, 900);
    }
  }

  /* ================= 自适应 ================= */
  function resizeAll() {
    Object.keys(charts).forEach(function (k) {
      if (charts[k]) { try { charts[k].resize(); } catch (e) { /* ignore */ } }
    });
  }

  /* ================= 启动 ================= */
  function boot() {
    tickClock();
    setInterval(tickClock, 1000);

    renderIndices();
    setInterval(pulseIndices, 3800);

    renderMood();
    setInterval(function () {
      MOOD.delta = Math.max(-6, Math.min(8, MOOD.delta + rnd(-0.25, 0.28)));
      MOOD.v = Math.max(24, Math.min(89, MOOD.v + rnd(-0.28, 0.3)));
      renderMood();
    }, 9000);

    renderRadar();
    renderTrend();
    renderLadder();
    renderMoney();
    renderLeads();
    initSprite();
    initAiForm();
    initPopup();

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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
