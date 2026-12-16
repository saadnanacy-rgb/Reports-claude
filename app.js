/* صيدلية د/ محمد سلام — الواجهة الرئيسية (بدون إنترنت) */
(function () {
  'use strict';
  var NF0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  var NF2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  var NF1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function api(p) { return window.ApiBridge.get(p); }
  function post(p, body) { return Promise.resolve({ ok: true }); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function toast(m) { var t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2800); }
  function num(v, d) { if (v == null) return '-'; return (d === 0 ? NF0 : d === 1 ? NF1 : NF2).format(v); }

  var App = window.App = { S: { status: null, as_of: null, first: null, catalog: [], charts: [] }, $: $, esc: esc, api: api, post: post, num: num, toast: toast, NF0: NF0, NF2: NF2 };
  var S = App.S;

  /* ---------------- الإعدادات: الثيم والخط ---------------- */
  var THEMES = [['fluent-light', 'فلوينت فاتح', '#0f6cbd'], ['fluent-dark', 'فلوينت داكن', '#60cdff'], ['emerald', 'زمردي', '#0f7b6c'],
    ['royal', 'ملكي', '#6b4fbb'], ['rose', 'وردي', '#c2255c'], ['sunset', 'غروب', '#d9480f'], ['midnight', 'ليل أزرق', '#4da3ff']];
  var XL_ACCENT = { 'fluent-light': '0F6CBD', 'fluent-dark': '0F6CBD', 'emerald': '0F7B6C', 'royal': '6B4FBB', 'rose': 'C2255C', 'sunset': 'D9480F', 'midnight': '1F6FD1' };
  var FONTS = [["'Segoe UI','Tahoma',sans-serif", 'Segoe UI'], ["Tahoma,'Segoe UI',sans-serif", 'Tahoma'], ["Arial,sans-serif", 'Arial'],
    ["Calibri,'Segoe UI',sans-serif", 'Calibri'], ["'Sakkal Majalla','Segoe UI',sans-serif", 'Sakkal Majalla'], ["'Traditional Arabic','Segoe UI',serif", 'Traditional Arabic'],
    ["'Simplified Arabic','Segoe UI',sans-serif", 'Simplified Arabic'], ["'Courier New',monospace", 'Courier New']];
  var cfg = { theme: store('theme') || 'fluent-light', font: parseInt(store('font') || '0', 10) || 0, fs: parseInt(store('fs') || '14', 10) || 14 };
  function applyCfg() {
    document.body.setAttribute('data-theme', cfg.theme);
    document.documentElement.style.setProperty('--font', FONTS[cfg.font] ? FONTS[cfg.font][0] : FONTS[0][0]);
    document.documentElement.style.setProperty('--fs', cfg.fs + 'px');
    store('theme', cfg.theme); store('font', String(cfg.font)); store('fs', String(cfg.fs));
    Array.prototype.forEach.call(document.querySelectorAll('.swatch'), function (b) { b.classList.toggle('on', b.getAttribute('data-t') === cfg.theme); });
    setTimeout(function () { window.dispatchEvent(new Event('resize')); redrawCharts(); }, 30);
  }
  function redrawCharts() { S.charts.forEach(function (c) { try { c.draw(); } catch (e) {} }); }
  App.accent = function () { return XL_ACCENT[cfg.theme] || '0F6CBD'; };
  function initTools() {
    var sw = $('#swatches');
    THEMES.forEach(function (t) {
      var b = document.createElement('button'); b.className = 'swatch'; b.title = t[1]; b.style.background = t[2]; b.setAttribute('data-t', t[0]);
      b.onclick = function () { cfg.theme = t[0]; applyCfg(); }; sw.appendChild(b);
    });
    var fs = $('#fontsel');
    FONTS.forEach(function (f, i) { var o = document.createElement('option'); o.value = i; o.textContent = f[1]; fs.appendChild(o); });
    fs.value = cfg.font; fs.onchange = function () { cfg.font = parseInt(fs.value, 10); applyCfg(); };
    $('#fsm').onclick = function () { cfg.fs = Math.max(11, cfg.fs - 1); applyCfg(); };
    $('#fbg').onclick = function () { cfg.fs = Math.min(19, cfg.fs + 1); applyCfg(); };
    var mb = $('#menuBtn'), side = $('#side'), bd = $('#sideBackdrop');
    function closeSide() { if (side) side.classList.remove('open'); if (bd) bd.classList.remove('open'); }
    App.closeSide = closeSide;
    if (mb) mb.onclick = function () { side.classList.toggle('open'); bd.classList.toggle('open'); };
    if (bd) bd.onclick = closeSide;
    if ($('#quit')) $('#quit').onclick = function () { aboutDlg(); };
    applyCfg();
  }

  /* ---------------- مدير النوافذ ---------------- */
  var WINS = {}, zTop = 20, cascade = 0;
  function focusWin(key) {
    var w = WINS[key]; if (!w) return;
    w.el.classList.remove('min'); w.el.style.zIndex = ++zTop;
    Object.keys(WINS).forEach(function (k) { WINS[k].tb.classList.toggle('on', k === key); });
  }
  function closeWin(key) {
    var w = WINS[key]; if (!w) return;
    if (w.cleanup) try { w.cleanup(); } catch (e) {}
    w.el.remove(); w.tb.remove(); delete WINS[key];
    var ks = Object.keys(WINS); if (ks.length) focusWin(ks[ks.length - 1]);
  }
  App.closeWin = closeWin;
  App.openWin = function (key, title, icon, build, opt) {
    opt = opt || {};
    if (WINS[key]) { focusWin(key); return WINS[key]; }
    var host = $('#wins'), vw = host.clientWidth, vh = host.clientHeight;
    var w = Math.min(opt.w || 1120, vw - 40), h = Math.min(opt.h || 740, vh - 140);
    var el = document.createElement('div'); el.className = 'win';
    var off = (cascade++ % 5) * 24;
    el.style.width = w + 'px'; el.style.height = h + 'px';
    el.style.left = Math.max(10, (vw - w) / 2 - 60 + off) + 'px'; el.style.top = (64 + off) + 'px';
    el.innerHTML = '<div class="wt"><span class="wi">' + icon + '</span><b>' + esc(title) + '</b><div class="wc"><button class="mi" title="تصغير">—</button><button class="mx" title="تكبير">▢</button><button class="x" title="خروج">✕</button></div></div><div class="wb"></div>';
    host.appendChild(el);
    var tb = document.createElement('div'); tb.className = 'tb'; tb.innerHTML = '<span>' + icon + '</span><span>' + esc(title) + '</span>';
    $('#task').appendChild(tb);
    var win = WINS[key] = { el: el, tb: tb, body: $('.wb', el), key: key };
    tb.onclick = function () { if (el.classList.contains('min') || !tb.classList.contains('on')) focusWin(key); else { el.classList.add('min'); tb.classList.remove('on'); } };
    $('.x', el).onclick = function () { closeWin(key); };
    $('.mi', el).onclick = function () { el.classList.add('min'); tb.classList.remove('on'); };
    function togMax() { el.classList.toggle('max'); setTimeout(redrawCharts, 50); window.dispatchEvent(new Event('resize')); }
    $('.mx', el).onclick = togMax;
    var wt = $('.wt', el); wt.ondblclick = function (e) { if (e.target.tagName !== 'BUTTON') togMax(); };
    wt.onmousedown = function (e) {
      if (e.target.tagName === 'BUTTON' || el.classList.contains('max')) return;
      var sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop;
      function mv(ev) { el.style.left = Math.min(Math.max(ox + ev.clientX - sx, -w + 120), vw - 80) + 'px'; el.style.top = Math.min(Math.max(oy + ev.clientY - sy, 0), vh - 50) + 'px'; }
      function up() { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); e.preventDefault();
    };
    el.addEventListener('mousedown', function () { focusWin(key); });
    build(win.body, win);
    focusWin(key);
    return win;
  };
  App.exitBtn = function (key) { return '<button class="btn danger" data-exit="' + key + '" title="إغلاق هذه الشاشة (Esc)">⏻ خروج</button>'; };
  document.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('[data-exit]') : null; if (b) closeWin(b.getAttribute('data-exit')); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'F3') { e.preventDefault(); App.openItemSearch(''); }
    if (e.key === 'F2') { e.preventDefault(); App.openOrder(); }
    if (e.key === 'Escape') { var top = null, z = -1; Object.keys(WINS).forEach(function (k) { var zi = parseInt(WINS[k].el.style.zIndex || 0, 10); if (!WINS[k].el.classList.contains('min') && zi > z) { z = zi; top = k; } }); if (top) closeWin(top); }
  });

  /* ---------------- جدول بيانات عام ---------------- */
  function cell(c, v, row) {
    if (c.render) return c.render(v, row);
    if (v == null || v === '') return '-';
    switch (c.type) {
      case 'm': return num(v, 2);
      case 'n': return num(v, 2);
      case 'i': return num(v, 0);
      case 'p': return NF1.format(v) + '%';
      default: return esc(v);
    }
  }
  function isNum(c) { return c.type === 'm' || c.type === 'n' || c.type === 'i' || c.type === 'p' || c.num; }
  App.DataTable = function (host, cols, totals, opt) {
    opt = opt || {};
    var st = { rows: [], sort: -1, dir: 1, limit: 500, filter: '' }, self = {};
    self.setRows = function (r, t) { st.rows = r; if (t !== undefined) totals = t; st.limit = 500; draw(); };
    self.setFilter = function (f) { st.filter = (f || '').toLowerCase(); st.limit = 500; draw(); };
    self.view = function () {
      var rows = st.rows;
      if (st.filter) rows = rows.filter(function (r) { return r.some(function (v) { return v != null && String(v).toLowerCase().indexOf(st.filter) >= 0; }); });
      if (st.sort >= 0) {
        var i = st.sort, d = st.dir, num_ = isNum(cols[i]);
        rows = rows.slice().sort(function (a, b) {
          var x = a[i], y = b[i];
          if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
          if (num_) return (x - y) * d;
          return String(x).localeCompare(String(y), 'ar') * d;
        });
      }
      return rows;
    };
    function draw() {
      var rows = self.view(), h = '<table><thead><tr>';
      cols.forEach(function (c, i) { h += '<th class="' + (isNum(c) ? 'num' : '') + '" data-i="' + i + '">' + esc(c.label) + (st.sort === i ? (st.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>'; });
      h += '</tr></thead><tbody>';
      var shown = rows.slice(0, st.limit);
      shown.forEach(function (r) {
        h += '<tr' + (opt.rowClass ? ' class="' + opt.rowClass(r) + '"' : '') + '>';
        cols.forEach(function (c, i) { var v = r[i]; h += '<td class="' + (isNum(c) ? 'num' : '') + ((c.type === 'm' || c.type === 'n') && v < 0 ? ' neg' : '') + '">' + cell(c, v, r) + '</td>'; });
        h += '</tr>';
      });
      if (totals && rows.length) {
        h += '<tr class="tot">';
        cols.forEach(function (c, i) {
          var v = totals[i];
          if (i === 0) { h += '<td>الإجمالي' + (st.filter ? ' (المعروض)' : '') + '</td>'; return; }
          if (st.filter && v != null) { if (c.type === 'p') { v = null; } else if (isNum(c)) { v = rows.reduce(function (a, r) { return a + (r[i] || 0); }, 0); } }
          h += '<td class="' + (isNum(c) ? 'num' : '') + '">' + (v == null ? '' : cell(c, v, null)) + '</td>';
        });
        h += '</tr>';
      }
      h += '</tbody></table>';
      if (rows.length > st.limit) h += '<div class="more"><button class="btn" id="moreb">عرض المزيد (' + NF0.format(rows.length - st.limit) + ' صف متبقٍ)</button></div>';
      if (!rows.length) h += '<div class="more note">لا توجد بيانات مطابقة.</div>';
      host.innerHTML = h;
      Array.prototype.forEach.call(host.querySelectorAll('th'), function (th) {
        th.onclick = function () { var i = parseInt(th.getAttribute('data-i'), 10); if (st.sort === i) st.dir = -st.dir; else { st.sort = i; st.dir = isNum(cols[i]) ? -1 : 1; } draw(); };
      });
      var mb = host.querySelector('#moreb'); if (mb) mb.onclick = function () { st.limit += 500; draw(); };
      if (opt.onDraw) opt.onDraw(rows.length);
    }
    self.draw = draw; self.state = st;
    return self;
  };
  App.printTable = function (title, sub, cols, rows, totals) {
    var h = '<html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:Tahoma,Arial;margin:18px}h2{margin:0}p{color:#555}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #999;padding:4px 6px;text-align:right}th{background:#e8eef5}td.n{text-align:left;direction:ltr}tr.t td{font-weight:bold;background:#f0f0f0}</style></head><body><h2>صيدلية د/ محمد سلام — ' + esc(title) + '</h2><p>' + esc(sub) + '</p><table><thead><tr>';
    cols.forEach(function (c) { h += '<th>' + esc(c.label) + '</th>'; });
    h += '</tr></thead><tbody>';
    rows.slice(0, 3000).forEach(function (r) { h += '<tr>'; cols.forEach(function (c, i) { h += '<td class="' + (isNum(c) ? 'n' : '') + '">' + (c.render ? (c.plain ? c.plain(r[i], r) : esc(r[i])) : cell(c, r[i], r)) + '</td>'; }); h += '</tr>'; });
    if (totals) { h += '<tr class="t">'; cols.forEach(function (c, i) { h += '<td class="' + (isNum(c) ? 'n' : '') + '">' + (i === 0 ? 'الإجمالي' : (totals[i] == null ? '' : cell(c, totals[i], null))) + '</td>'; }); h += '</tr>'; }
    h += '</tbody></table></body></html>';
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(h); f.contentDocument.close();
    setTimeout(function () { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(function () { f.remove(); }, 2000); }, 300);
  };
  App.download = function (url) { return window.ApiBridge.download(url); };

  /* ---------------- تواريخ ---------------- */
  function pd(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function addDays(s, n) { var d = pd(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  App.addDays = addDays;
  var PRESETS = [['d1', 'آخر يوم بالبيانات'], ['d3', 'آخر 3 أيام'], ['d7', 'آخر 7 أيام'], ['d14', 'آخر 14 يومًا'], ['d30', 'آخر 30 يومًا'], ['d90', 'آخر 90 يومًا'],
    ['m0', 'هذا الشهر'], ['m1', 'الشهر الماضي'], ['y0', 'هذه السنة'], ['all', 'كل البيانات'], ['cu', 'فترة مخصصة']];
  function presetRange(k) {
    var e = S.as_of, a = pd(e);
    if (k[0] === 'd') return [addDays(e, -(parseInt(k.slice(1), 10) - 1)), e];
    if (k === 'm0') return [e.slice(0, 8) + '01', e];
    if (k === 'm1') { var f = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() - 1, 1)), l = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 0)); return [iso(f), iso(l)]; }
    if (k === 'y0') return [e.slice(0, 4) + '-01-01', e];
    return [S.first, e];
  }

  /* ---------------- نافذة التقرير ---------------- */
  function chartData(res) {
    var sp = res.chart; if (!sp) return null;
    var labels, series;
    if (sp.data) { labels = sp.data.map(function (d) { return String(d[0]); }); series = [{ name: sp.title || '', data: sp.data.map(function (d) { return +d[1] || 0; }) }]; }
    else {
      var lim = sp.limit || (sp.type === 'line' || sp.type === 'bar' ? 400 : 12), rows = res.rows.slice(0, lim);
      labels = rows.map(function (r) { var s = String(r[sp.x || 0]); if (/^\d{4}-\d\d-\d\d/.test(s)) s = s.slice(5, 10); return s; });
      series = sp.series.map(function (ci) { return { name: res.columns[ci].label, data: rows.map(function (r) { return +r[ci] || 0; }) }; });
      if (sp.type === 'pie' && res.rows.length > lim) {
        var rest = res.rows.slice(lim).reduce(function (a, r) { return a + (+r[sp.series[0]] || 0); }, 0);
        labels.push('أخرى'); series[0].data.push(rest);
      }
    }
    return { type: sp.type, labels: labels, series: series, title: sp.title };
  }
  function extraBox(res, state) {
    return (res.extra || []).map(function (x) { return '<label>' + esc(x.label) + '</label><input type="number" min="1" data-x="' + x.key + '" value="' + (state.extra[x.key] || x.default) + '" style="width:76px">'; }).join('');
  }
  function buildReport(body, win, c) {
    var key = win.key, st = { preset: c.params === 'range' ? 'd30' : null, from: null, to: null, extra: {} };
    var rng = c.params === 'range';
    var h = '<div class="bar" id="bar">';
    if (rng) h += '<label>الفترة</label><select id="pre">' + PRESETS.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</select><label>من</label><input type="date" id="df"><label>إلى</label><input type="date" id="dt">';
    h += '<span id="xtra"></span><button class="btn pri" id="go">تحديث</button><input id="flt" placeholder="تصفية سريعة داخل الجدول…" style="min-width:150px"><span class="sp"></span>' +
      '<button class="btn" id="xl">📥 تصدير Excel</button><button class="btn" id="pr">🖨️ طباعة</button>' + App.exitBtn(key) + '</div>' +
      '<div class="split"><div class="card"><h3 id="ctitle"></h3><div class="ch sm" id="chh"><canvas></canvas></div></div><div class="card"><h3>🧠 ملاحظات ذكية</h3><ul class="ins" id="ins"></ul></div></div>' +
      '<div class="note" id="cnt"></div><div class="tw" id="tw"></div>';
    body.innerHTML = h;
    var chart = null, table = null, last = null;
    function range() {
      if (!rng) return {};
      if (st.preset !== 'cu') { var r = presetRange(st.preset); $('#df', body).value = r[0]; $('#dt', body).value = r[1]; }
      return { from: $('#df', body).value, to: $('#dt', body).value };
    }
    function qs() {
      var r = range(), q = 'id=' + c.id;
      if (rng) q += '&from=' + r.from + '&to=' + r.to;
      Object.keys(st.extra).forEach(function (k) { q += '&' + k + '=' + st.extra[k]; });
      return q;
    }
    function load() {
      $('#tw', body).innerHTML = '<div class="more note">جارٍ التحميل…</div>';
      api('/api/report?' + qs()).then(function (res) {
        last = res;
        if (res.extra && res.extra.length && !$('#xtra', body).innerHTML) {
          $('#xtra', body).innerHTML = extraBox(res, st);
          Array.prototype.forEach.call($('#xtra', body).querySelectorAll('input'), function (i) { st.extra[i.getAttribute('data-x')] = i.value; i.onchange = function () { st.extra[i.getAttribute('data-x')] = i.value; load(); }; });
        }
        $('#ins', body).innerHTML = res.insights.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') || '<li>لا توجد ملاحظات.</li>';
        var cd = chartData(res); $('#ctitle', body).textContent = (cd && cd.title) || 'الرسم البياني';
        if (chart) { var i = S.charts.indexOf(chart); if (i >= 0) S.charts.splice(i, 1); chart.destroy(); chart = null; }
        var chh = $('#chh', body); chh.innerHTML = '<canvas></canvas>';
        if (cd) { chart = new Chart2($('canvas', chh), cd); S.charts.push(chart); } else chh.innerHTML = '<div class="more note">لا يوجد رسم لهذا التقرير.</div>';
        table = App.DataTable($('#tw', body), res.columns, res.totals, { onDraw: function (n) { $('#cnt', body).textContent = 'عدد الصفوف المعروضة: ' + NF0.format(n) + ' من ' + NF0.format(res.rows.length) + (rng ? ' — الفترة من ' + res.from + ' إلى ' + res.to : ''); } });
        table.setRows(res.rows, res.totals);
        table.setFilter($('#flt', body).value);
      });
    }
    win.cleanup = function () { if (chart) { var i = S.charts.indexOf(chart); if (i >= 0) S.charts.splice(i, 1); chart.destroy(); } };
    if (rng) {
      $('#pre', body).value = st.preset;
      $('#pre', body).onchange = function () { st.preset = this.value; if (st.preset !== 'cu') load(); };
      $('#df', body).onchange = $('#dt', body).onchange = function () { st.preset = 'cu'; $('#pre', body).value = 'cu'; };
    }
    $('#go', body).onclick = load;
    $('#flt', body).oninput = function () { if (table) table.setFilter(this.value); };
    $('#xl', body).onclick = function () { App.download('/api/export?' + qs() + '&accent=' + App.accent()); toast('جارٍ تجهيز ملف Excel…'); };
    $('#pr', body).onclick = function () { if (last && table) App.printTable(last.title, rng ? 'الفترة من ' + last.from + ' إلى ' + last.to : 'حتى ' + S.as_of, last.columns, table.view(), last.totals); };
    load();
  }
  App.openReport = function (rid) {
    var c = S.catById[rid]; if (!c) return;
    App.openWin('r:' + rid, c.title, c.icon, function (b, w) { buildReport(b, w, c); }, { w: 1180, h: 760 });
  };

  /* ---------------- الشاشة الرئيسية ---------------- */
  function kpi(l, v, s, color) { return '<div class="card kpi" style="--k:' + (color || 'var(--accent)') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + (s || '&nbsp;') + '</div></div>'; }
  function tile(ic, big, small, cls, act) { return '<div class="card tile ' + (cls || '') + '" data-act="' + act + '"><div class="ic">' + ic + '</div><div><b>' + big + '</b><small>' + small + '</small></div></div>'; }
  function renderHome() {
    var m = $('#main'); S.charts.forEach(function (c) { if (!c.keep) c.destroy(); }); S.charts = S.charts.filter(function (c) { return c.keep; });
    m.innerHTML = '<div class="sub">جارٍ تحميل الملخص…</div>';
    api('/api/dashboard').then(function (d) {
      if (d.error) { m.innerHTML = ''; return; }
      var g = d.prev_same.growth, gtxt = g == null ? '' : '<span class="' + (g >= 0 ? 'up' : 'down') + '">' + (g >= 0 ? '▲ ' : '▼ ') + NF1.format(Math.abs(g)) + '%</span> عن نفس الفترة من الشهر السابق';
      var al = d.alerts || {};
      var h = '<h2 class="t">ملخص ' + d.month_label + '</h2><div class="sub">آخر بيانات مسجلة: ' + d.as_of + ' — ' + d.days_elapsed + ' يومًا منذ بداية الشهر</div>' +
        '<div class="grid kpis">' +
        kpi('💰 مبيعات الشهر', num(d.month.net, 0) + ' <small>ج</small>', gtxt, 'var(--c1)') +
        kpi('📅 المتوسط اليومي', num(d.month.daily_avg, 0) + ' <small>ج</small>', 'متوقع نهاية الشهر: ' + num(d.month.proj, 0) + ' ج', 'var(--c2)') +
        kpi('📈 صافي الربح (الربحية)', num(d.month.profit, 0) + ' <small>ج</small>', 'هامش الربح ' + NF1.format(d.month.margin) + '%', 'var(--c6)') +
        kpi('🧾 الفواتير', num(d.month.invoices, 0), 'متوسط الفاتورة ' + num(d.month.avg_ticket, 1) + ' ج', 'var(--c4)') +
        kpi('☀️ آخر يوم (' + d.as_of.slice(5) + ')', num(d.today.net, 0) + ' <small>ج</small>', d.today.invoices + ' فاتورة — ربح ' + num(d.today.profit, 0) + ' ج', 'var(--c3)') +
        kpi('🏬 قيمة المخزون', num(d.stock.cost, 0) + ' <small>ج</small>', 'بسعر البيع ' + num(d.stock.sale, 0) + ' ج', 'var(--c8)') +
        '</div><br><div class="grid tiles">' +
        tile('🛒', (al.order ? al.order[0] : 0) + ' صنف', 'طلبية ذكية مقترحة' + (al.order ? ' — ' + num(al.order[1], 0) + ' ج (' + al.order[2] + ' عاجل)' : ''), '', 'order') +
        tile('⚠️', (al.low || 0) + ' صنف', 'مهددة بالنفاد خلال 3 أيام', 'warn', 'low_stock') +
        tile('⏳', (al.expiring90 ? al.expiring90[0] : 0) + ' تشغيلة', 'تنتهي خلال 90 يومًا — ' + num(al.expiring90 ? al.expiring90[1] : 0, 0) + ' ج', 'warn', 'expiry') +
        tile('❌', (al.expired ? al.expired[0] : 0) + ' تشغيلة', 'منتهية الصلاحية — ' + num(al.expired ? al.expired[1] : 0, 0) + ' ج', 'bad', 'expiry') +
        tile('🧊', (al.dead ? al.dead[0] : 0) + ' صنف', 'راكدة (بدون بيع 90 يومًا)', '', 'dead_stock') +
        tile('🏦', num(d.payables, 0) + ' ج', 'أرصدة الموردين (كما في النظام القديم)', '', 'supplier_bal') +
        '</div><br><div class="grid row2"><div class="card"><h3>مبيعات وربح آخر 30 يومًا</h3><div class="ch"><canvas id="c1"></canvas></div></div>' +
        '<div class="card"><h3>أعلى 8 أصناف (قيمة آخر 30 يومًا)</h3><div class="ch"><canvas id="c2"></canvas></div></div></div><br>' +
        '<div class="grid row2"><div class="card"><h3>المبيعات الشهرية والربح</h3><div class="ch sm"><canvas id="c3"></canvas></div></div>' +
        '<div class="card"><h3>ساعات الذروة (آخر 30 يومًا)</h3><div class="ch sm"><canvas id="c4"></canvas></div></div></div>';
      m.innerHTML = h;
      Array.prototype.forEach.call(m.querySelectorAll('[data-act]'), function (t) { t.onclick = function () { var a = t.getAttribute('data-act'); if (a === 'order') App.openOrder(); else App.openReport(a); }; });
      function ch(id, spec) { var c = new Chart2($(id), spec); S.charts.push(c); }
      ch('#c1', { type: 'line', labels: d.series.map(function (r) { return r[0].slice(5); }), series: [{ name: 'صافي المبيعات', data: d.series.map(function (r) { return r[1]; }) }, { name: 'الربح', data: d.series.map(function (r) { return r[2]; }) }] });
      ch('#c2', { type: 'hbar', labels: d.top.map(function (r) { return r[0]; }), series: [{ name: '', data: d.top.map(function (r) { return r[1]; }) }] });
      var mo = d.monthly.filter(function (r) { return r[1] > 5000; });
      ch('#c3', { type: 'bar', labels: mo.map(function (r) { return r[0]; }), series: [{ name: 'المبيعات', data: mo.map(function (r) { return r[1]; }) }, { name: 'الربح', data: mo.map(function (r) { return r[2]; }) }] });
      ch('#c4', { type: 'bar', labels: d.hours.map(function (r) { return r[0] + ':00'; }), series: [{ name: 'المبيعات', data: d.hours.map(function (r) { return r[1]; }) }] });
    });
  }

  /* ---------------- القائمة الجانبية ---------------- */
  var GROUPS = ['المبيعات', 'الأصناف', 'المشتريات', 'المخزون', 'الحسابات'];
  function buildSide() {
    var h = '<div class="ni on" data-n="home"><i>🏠</i>الرئيسية</div><div class="ni hot" data-n="order"><i>🛒</i>الطلبية الذكية (F2)</div><div class="ni" data-n="search"><i>🔎</i>بحث الأصناف (F3)</div>';
    GROUPS.forEach(function (g) {
      h += '<div class="ng">' + g + '</div>';
      S.catalog.filter(function (c) { return c.group === g; }).forEach(function (c) { h += '<div class="ni" data-r="' + c.id + '"><i>' + c.icon + '</i>' + esc(c.title) + '</div>'; });
    });
    h += '<div class="ng">أدوات</div><div class="ni" data-n="bundle"><i>📦</i>تصدير كل التقارير (Excel)</div><div class="ni" data-n="import"><i>📥</i>استيراد نسخة جديدة</div><div class="ni" data-n="about"><i>ℹ️</i>عن البرنامج</div>';
    $('#side').innerHTML = h;
    Array.prototype.forEach.call($('#side').querySelectorAll('.ni'), function (n) {
      n.onclick = function () {
        var r = n.getAttribute('data-r'), k = n.getAttribute('data-n');
        if (r) return App.openReport(r);
        if (k === 'home') renderHome(); else if (k === 'order') App.openOrder(); else if (k === 'search') App.openItemSearch('');
        else if (k === 'import') App.openImport(); else if (k === 'bundle') bundleDlg(); else if (k === 'about') aboutDlg();
      };
    });
  }
  function bundleDlg() {
    App.openWin('bundle', 'تصدير كل التقارير', '📦', function (b, w) {
      b.innerHTML = '<div class="card stack"><h3>تصدير مصنف Excel واحد بكل التقارير (' + S.catalog.length + ' تقريرًا بالرسوم البيانية)</h3><div class="bar"><label>من</label><input type="date" id="bf"><label>إلى</label><input type="date" id="bt"><span class="sp"></span><button class="btn pri" id="bg">📥 ابدأ التصدير</button>' + App.exitBtn('bundle') + '</div><div class="note">يحتوي الملف على ورقة «الملخص التنفيذي» ثم ورقة لكل تقرير مع رسمه البياني وملاحظاته. قد يستغرق التجهيز بضع ثوانٍ.</div></div>';
      var r = presetRange('d30'); $('#bf', b).value = r[0]; $('#bt', b).value = r[1];
      $('#bg', b).onclick = function () { App.download('/api/bundle?from=' + $('#bf', b).value + '&to=' + $('#bt', b).value + '&accent=' + App.accent()); toast('جارٍ تجهيز الملف… سيبدأ التنزيل خلال ثوانٍ'); };
    }, { w: 640, h: 300 });
  }
  function aboutDlg() {
    App.openWin('about', 'عن التطبيق', 'ℹ️', function (b) {
      var m = (S.status && S.status.meta) || {};
      b.innerHTML = '<div class="card stack"><h3>صيدلية د/ محمد سلام — تطبيق الآيفون والويب (PWA)</h3>' +
        '<div class="note">الإصدار ' + (S.status ? S.status.version : '') + ' — يعمل بالكامل بدون إنترنت داخل المتصفح وعلى شاشة الآيفون.<br>' +
        'مصدر البيانات: ' + esc(m.source || '') + ' (' + esc(m.custom_db || '') + ')<br>' +
        'الأصناف: ' + esc(m.items || '') + ' — الفواتير: ' + esc(m.invoices || '') + ' — أسطر المبيعات: ' + esc(m.lines || '') + '<br>' +
        'الفترة: ' + esc(m.first_sale_date || '') + ' إلى ' + esc(m.last_sale_date || '') +
        '<br><br>📱 <b>للتثبيت على آيفون:</b> افتح الرابط في Safari ثم اضغط <b>مشاركة (Share)</b> ← <b>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</b>.</div>' +
        '<div class="bar"><span class="sp"></span>' + App.exitBtn('about') + '</div></div>';
    }, { w: 620, h: 350 });
  }

  /* ---------------- تحديث قاعدة البيانات على الآيفون ---------------- */
  App.openImport = function () {
    App.openWin('import', 'تحديث قاعدة البيانات', '📥', function (b) {
      b.innerHTML = '<div class="card stack"><h3>تحديث بيانات الصيدلية (ملف pharmacy.db)</h3>' +
        '<div class="drop" id="drop"><div style="font-size:2.4em">📱</div><b>اضغط هنا لاختيار ملف pharmacy.db أو pharmacy.db.gz من تطبيق الملفات</b><div class="note">يتم حفظ القاعدة الجديدة محليًا داخل جهازك (IndexedDB) وتعمل بدون إنترنت.</div><input type="file" id="file" accept=".db,.sqlite,.gz" class="hide"></div>' +
        '<div id="res"></div>' +
        '<div class="bar"><button class="btn" id="resetdb">🔄 استعادة القاعدة المدمجة الأصلية</button><span class="sp"></span>' + App.exitBtn('import') + '</div></div>';
      var drop = $('#drop', b), file = $('#file', b);
      drop.onclick = function () { file.click(); };
      file.onchange = function () {
        var f = file.files[0]; if (!f) return;
        $('#res', b).innerHTML = '<div class="card">جارٍ قراءة قاعدة البيانات والتحقق منها…</div>';
        window.ApiBridge.importDbFile(f).then(function (cnt) {
          $('#res', b).innerHTML = '<div class="card up">✅ تم تحديث القاعدة بنجاح (' + cnt + ' صنف).</div>';
          App.boot(true);
        }).catch(function (err) {
          $('#res', b).innerHTML = '<div class="card down">❌ ' + esc(err && err.message ? err.message : err) + '</div>';
        });
      };
      $('#resetdb', b).onclick = function () {
        if (!confirm('هل تريد استعادة قاعدة البيانات المدمجة الأصلية؟')) return;
        window.ApiBridge.resetDb().then(function () {
          toast('تمت استعادة القاعدة الأصلية');
          App.boot(true);
        });
      };
    }, { w: 620, h: 420 });
  };

  /* ---------------- الإقلاع ---------------- */
  App.boot = function (reload) {
    return Promise.all([api('/api/status'), api('/api/catalog')]).then(function (a) {
      S.status = a[0]; S.catalog = a[1]; S.catById = {}; S.catalog.forEach(function (c) { S.catById[c.id] = c; });
      if (!S.status.has_data) { $('#main').innerHTML = '<h2 class="t">مرحبًا بك 👋</h2><div class="sub">لا توجد بيانات بعد. استورد نسخة Weconst الاحتياطية للبدء.</div>'; buildSide(); App.openImport(true); return; }
      S.as_of = S.status.as_of; S.first = S.status.first; S.items = null;
      $('#asof').textContent = 'بيانات حتى ' + S.as_of;
      buildSide(); renderHome();
    });
  };
  initTools();
  App.boot();
  $('#gq').addEventListener('keydown', function (e) { if (e.key === 'Enter') App.openItemSearch(this.value, true); });
  var gt = null; $('#gq').addEventListener('input', function () { var v = this.value; clearTimeout(gt); gt = setTimeout(function () { if (v.length >= 2) App.openItemSearch(v); }, 350); });
})();
