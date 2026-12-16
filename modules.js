/* الطلبية الذكية + بحث الأصناف */
(function () {
  'use strict';
  var App = window.App, $ = App.$, esc = App.esc, num = App.num, S = App.S, api = App.api;
  var PL = { 'عاجل': 'b1', 'مهم': 'b2', 'عادي': 'b3', 'اختياري': 'b4', 'لا يحتاج': 'b4' };

  /* ===================== الطلبية الذكية ===================== */
  function opts(arr, sel, fmt) { return arr.map(function (v) { return '<option value="' + v + '"' + (v === sel ? ' selected' : '') + '>' + (fmt ? fmt(v) : v) + '</option>'; }).join(''); }
  App.openOrder = function () { App.openWin('order', 'الطلبية الذكية', '🛒', buildOrder, { w: 1280, h: 780 }); };

  function buildOrder(body, win) {
    body.innerHTML =
      '<div class="bar" style="background:var(--card);padding:10px;border-radius:10px;border:1px solid var(--line)">' +
      '<label>اختر أصناف مبيعات آخر</label><select id="sel">' + opts([1, 2, 3, 4, 5, 7, 10, 14], 3, function (v) { return v + ' يوم'; }) + '</select>' +
      '<label>غطِّ مبيعات</label><select id="cover">' + opts([3, 5, 7, 10, 14, 21, 30], 7, function (v) { return v + ' يوم'; }) + '</select>' +
      '<label>مدة التوريد</label><select id="lead">' + opts([0, 1, 2, 3, 5, 7], 1, function (v) { return v + ' يوم'; }) + '</select>' +
      '<label>مستوى الخدمة</label><select id="svc"><option value="0.9">90%</option><option value="0.95" selected>95%</option><option value="0.975">97.5%</option><option value="0.99">99%</option></select>' +
      '<label>المورد</label><select id="sup"><option value="">كل الموردين</option></select></div>' +
      '<div class="bar"><label><input type="checkbox" id="only" checked> أصناف الفترة المختارة فقط</label><label><input type="checkbox" id="need" checked> ما يحتاج طلب فقط</label><label><input type="checkbox" id="grp"> تجميع حسب المورد</label>' +
      '<button class="btn pri" id="calc">⚙️ احسب الطلبية</button><input id="flt" placeholder="تصفية بالاسم…" style="min-width:160px"><span class="sp"></span><button class="btn" id="xl">📥 Excel (ورقة لكل مورد)</button><button class="btn" id="pr">🖨️ طباعة</button>' + App.exitBtn('order') + '</div>' +
      '<div class="bar" id="chips"></div>' +
      '<details class="expl"><summary style="cursor:pointer;font-weight:700">🧠 كيف تُحسب الكمية المطلوبة؟</summary>' +
      '١) أحدد الأصناف التي بيعت في الفترة المختارة. ٢) أقدّر الطلب اليومي لكل صنف بدمج متوسط آخر ٧ أيام (10%) و٢٨ يومًا (35%) و٩٠ يومًا (55%) — أوزان معايرة باختبار رجعي على مبيعات هذه الصيدلية. ' +
      '٣) أضربه في (أيام التغطية + مدة التوريد) مع تصحيح أيام الأسبوع. ٤) أضيف مخزونًا آمنًا = معامل مستوى الخدمة × تشتت الطلب (أكبر من تشتت السلسلة اليومية وتشتت بواسون). ' +
      '٥) أطرح الرصيد المتاح (بعد استبعاد المنتهي الصلاحية) وأقرّب لأعلى إلى عبوة كاملة. ٦) أستثني الأصناف الموقوف شراؤها والخدمات، وأراعي الحد الأدنى والأقصى المسجلين للصنف، وأصنّف الصنف (سريع/متوسط/بطيء/نادر) فلا أطلب نادرًا إلا إذا نفد وبيع حديثًا. ' +
      'في الاختبار الرجعي على سنة كاملة: التنبؤ بلا انحياز يُذكر، والتغطية الفعلية ≈ 93.5% قبل التقريب لعبوة كاملة.</details>' +
      '<div class="tw" id="tw"></div>';
    var data = null, tables = [];
    api('/api/suppliers').then(function (r) { $('#sup', body).innerHTML += r.map(function (s) { return '<option value="' + s[0] + '">' + esc(s[1]) + '</option>'; }).join(''); });
    var cols = [
      { label: 'الأولوية', render: function (v) { return '<span class="badge ' + PL[v[1]] + '">' + v[1] + '</span>'; }, plain: function (v) { return v[1]; } },
      { label: 'الصنف' },
      { label: 'الكمية المطلوبة', type: 'i', render: function (v) { return v > 0 ? '<b style="color:var(--accent);font-size:1.1em">' + v + '</b>' : '<span style="color:var(--muted)">0</span>'; }, plain: function (v) { return v; } },
      { label: 'الرصيد', type: 'n' }, { label: 'مبيع الفترة', type: 'n' }, { label: 'مبيع 7 أيام', type: 'n' }, { label: 'متوسط أسبوعي', type: 'n' }, { label: 'مبيع 30 يوم', type: 'n' },
      { label: 'معدل يومي', type: 'n' }, { label: 'يغطي (يوم)', type: 'n' }, { label: 'السرعة' }, { label: 'المورد' },
      { label: 'آخر تكلفة', type: 'm' }, { label: 'القيمة', type: 'm' }, { label: 'ملاحظة' }];
    var QI = 2, VI = 13;
    function rowOf(o) { return [[o.prio, o.prio_label], o.name, o.qty, o.stock, o.sold_sel, o.w7, o.w_avg, o.m_avg, o.rate, o.cover, o.cls, o.supplier, o.cost, o.value, o.note]; }
    function qs() {
      return 'sel=' + $('#sel', body).value + '&cover=' + $('#cover', body).value + '&lead=' + $('#lead', body).value + '&service=' + $('#svc', body).value +
        '&only=' + ($('#only', body).checked ? 1 : 0) + ($('#sup', body).value ? '&supplier=' + $('#sup', body).value : '');
    }
    function totalsOf(rows) { var t = new Array(cols.length).fill(null); t[QI] = rows.reduce(function (a, r) { return a + r[QI]; }, 0); t[VI] = rows.reduce(function (a, r) { return a + r[VI]; }, 0); return t; }
    function render() {
      if (!data) return;
      var sm = data.summary, rows = data.rows.map(rowOf);
      if ($('#need', body).checked) rows = rows.filter(function (r) { return r[QI] > 0; });
      $('#chips', body).innerHTML = '<span class="chip">📅 بيانات حتى <b>' + sm.as_of + '</b></span><span class="chip">أصناف مرشحة <b>' + sm.candidates + '</b></span><span class="chip">تحتاج طلب <b>' + sm.to_order + '</b></span>' +
        '<span class="chip">🔴 عاجل <b>' + sm.urgent + '</b></span><span class="chip">🟠 مهم <b>' + sm.important + '</b></span><span class="chip">موردون <b>' + sm.suppliers + '</b></span><span class="chip">💰 القيمة التقديرية <b>' + num(sm.total_value, 0) + ' ج</b></span>';
      var host = $('#tw', body); tables = []; host.innerHTML = '';
      var f = $('#flt', body).value.toLowerCase();
      if (f) rows = rows.filter(function (r) { return String(r[1]).toLowerCase().indexOf(f) >= 0; });
      if ($('#grp', body).checked) {
        var by = {}; rows.forEach(function (r) { (by[r[11]] = by[r[11]] || []).push(r); });
        Object.keys(by).sort(function (a, b) { return by[b].reduce(function (x, r) { return x + r[VI]; }, 0) - by[a].reduce(function (x, r) { return x + r[VI]; }, 0); }).forEach(function (k) {
          var v = by[k], val = v.reduce(function (x, r) { return x + r[VI]; }, 0);
          var h = document.createElement('div'); h.className = 'sec'; h.textContent = '🚚 ' + k + ' — ' + v.length + ' صنف — ' + num(val, 0) + ' جنيه'; host.appendChild(h);
          var d = document.createElement('div'); host.appendChild(d);
          var t = App.DataTable(d, cols, totalsOf(v)); t.setRows(v); tables.push(t);
        });
        if (!rows.length) host.innerHTML = '<div class="more note">لا توجد أصناف تحتاج طلبًا بهذه الإعدادات.</div>';
      } else {
        var t = App.DataTable(host, cols, rows.length ? totalsOf(rows) : null); t.setRows(rows); tables.push(t);
      }
      win.rowsNow = rows;
    }
    function calc() {
      $('#tw', body).innerHTML = '<div class="more note">جارٍ الحساب…</div>';
      api('/api/order?' + qs()).then(function (d) { data = d; render(); });
    }
    $('#calc', body).onclick = calc;
    ['#sel', '#cover', '#lead', '#svc', '#sup', '#only'].forEach(function (s) { $(s, body).onchange = calc; });
    $('#need', body).onchange = render; $('#grp', body).onchange = render; $('#flt', body).oninput = render;
    $('#xl', body).onclick = function () { App.download('/api/order_export?' + qs() + '&accent=' + App.accent()); App.toast('جارٍ تجهيز ملف الطلبية…'); };
    $('#pr', body).onclick = function () {
      if (!win.rowsNow) return; var rows = win.rowsNow.filter(function (r) { return r[QI] > 0; });
      App.printTable('الطلبية الذكية — تغطية ' + $('#cover', body).value + ' يوم', 'بيانات حتى ' + S.as_of, cols, rows, totalsOf(rows));
    };
    calc();
  }

  /* ===================== بحث الأصناف ===================== */
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  }
  var IDX = null;
  function loadItems() {
    if (IDX) return Promise.resolve(IDX);
    return api('/api/items').then(function (d) {
      var hay = new Array(d.length), nm = new Array(d.length), codes = {};
      for (var i = 0; i < d.length; i++) {
        nm[i] = norm(d[i][1]); hay[i] = nm[i] + ' ' + d[i][5];
        var cs = d[i][5] ? d[i][5].split(' ') : [];
        for (var k = 0; k < cs.length; k++) if (cs[k].length >= 4) codes[cs[k]] = i;
      }
      IDX = { d: d, hay: hay, nm: nm, codes: codes }; return IDX;
    });
  }
  App.getItemsIndex = loadItems;
  App.resetItems = function () { IDX = null; };
  function search(q) {
    var I = IDX, qn = norm(q); if (!qn) return [];
    var res = [], tk = qn.split(' ');
    if (I.codes[qn] !== undefined) return [I.codes[qn]];
    for (var i = 0; i < I.d.length; i++) {
      var h = I.hay[i], ok = true, sc = 0;
      for (var t = 0; t < tk.length; t++) {
        var p = h.indexOf(tk[t]);
        if (p < 0) { ok = false; break; }
        if (p === 0) sc += 60; else if (h.charAt(p - 1) === ' ') sc += 30;
      }
      if (!ok) continue;
      if (I.nm[i] === qn) sc += 500; else if (I.nm[i].indexOf(qn) === 0) sc += 200;
      if (I.d[i][3] > 0) sc += 15;
      if (I.d[i][7] > 0) sc += Math.min(70, 14 * Math.log(1 + I.d[i][7]));
      if (I.d[i][6]) sc -= 40;
      sc -= Math.min(I.nm[i].length, 80) / 10;
      res.push([sc, i]);
    }
    res.sort(function (a, b) { return b[0] - a[0]; });
    return res.slice(0, 80).map(function (r) { return r[1]; });
  }
  function hl(name, q) {
    var s = esc(name);
    norm(q).split(' ').forEach(function (t) { if (t.length > 1) { try { s = s.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); } catch (e) {} } });
    return s;
  }
  function stockText(st, up) {
    var pk = Math.floor(st + 1e-6), lo = Math.round((st - pk) * (up || 1));
    return pk + ' عبوة' + (lo > 0 && up > 1 ? ' + ' + lo + ' وحدة' : '');
  }
  App.openItemSearch = function (q, enter) {
    var w = App.openWin('search', 'بحث الأصناف', '🔎', buildSearch, { w: 1180, h: 740 });
    if (w && w.setQuery && q !== undefined && q !== '') w.setQuery(q, enter);
    else if (w && w.focusInput) w.focusInput();
  };
  function buildSearch(body, win) {
    body.innerHTML = '<div class="bar"><input class="big" id="sq" placeholder="اكتب جزءًا من اسم الصنف أو امسح الباركود… (بحث فوري بدون إنترنت)" autocomplete="off" style="flex:1"><span id="scnt" class="note"></span>' + App.exitBtn('search') + '</div><div class="srch"><div class="lst" id="lst"><div class="more note">جارٍ تجهيز فهرس الأصناف…</div></div><div class="stack" id="det" style="overflow:auto"></div></div>';
    var inp = $('#sq', body), sel = -1, results = [], dchart = null;
    win.focusInput = function () { inp.focus(); inp.select(); };
    win.setQuery = function (q, enter) { inp.value = q; doSearch(enter); inp.focus(); };
    win.cleanup = function () { if (dchart) { var i = S.charts.indexOf(dchart); if (i >= 0) S.charts.splice(i, 1); dchart.destroy(); } };
    function doSearch(enter) {
      if (!IDX) return;
      results = search(inp.value); sel = results.length ? 0 : -1;
      var h = '';
      results.forEach(function (i, k) {
        var r = IDX.d[i];
        h += '<div class="it' + (k === sel ? ' on' : '') + '" data-k="' + k + '"><div class="n">' + hl(r[1], inp.value) + '</div><div class="m">' + num(r[2], 2) + ' ج · ' + (r[3] > 0 ? '<b style="color:var(--good)">' + num(r[3], 1) + '</b>' : '<span style="color:var(--bad)">0</span>') + '</div></div>';
      });
      $('#lst', body).innerHTML = h || '<div class="more note">' + (inp.value ? 'لا توجد نتائج.' : 'ابدأ الكتابة للبحث…') + '</div>';
      $('#scnt', body).textContent = results.length ? results.length + (results.length >= 80 ? '+' : '') + ' نتيجة' : '';
      Array.prototype.forEach.call($('#lst', body).querySelectorAll('.it'), function (el) { el.onclick = function () { pick(parseInt(el.getAttribute('data-k'), 10)); }; });
      if (results.length && (enter || results.length === 1 && IDX.codes[norm(inp.value)] !== undefined)) pick(0); else if (results.length) showDetail(IDX.d[results[0]][0]);
    }
    function pick(k) {
      sel = k; Array.prototype.forEach.call($('#lst', body).querySelectorAll('.it'), function (el, i) { el.classList.toggle('on', i === k); });
      var el = $('#lst', body).children[k]; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
      showDetail(IDX.d[results[k]][0]);
    }
    inp.oninput = function () { doSearch(false); };
    inp.onkeydown = function (e) {
      if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); pick(Math.min(sel + 1, results.length - 1)); }
      else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); pick(Math.max(sel - 1, 0)); }
      else if (e.key === 'Enter') { doSearch(true); }
    };
    function showDetail(id) {
      api('/api/item?id=' + id).then(function (d) {
        if (d.error) return;
        var margin = d.price ? (d.price - d.cost) * 100 / d.price : 0;
        var h = '<div class="card"><h3 style="direction:ltr;text-align:right;font-size:1.2em">' + esc(d.name) + '</h3><div class="note">' + esc(d.cat || '') + (d.manu ? ' — ' + esc(d.manu) : '') + (d.uperp > 1 ? ' — العبوة = ' + d.uperp + ' وحدة' : '') + (d.susp_p ? ' — <b class="down">موقوف شراء</b>' : '') + '</div></div>' +
          '<div class="facts">' +
          fact('سعر البيع', num(d.price, 2) + ' ج') + fact('آخر تكلفة', num(d.cost, 2) + ' ج') + fact('هامش الربح', num(margin, 1) + '%') +
          fact('الرصيد الحالي', stockText(d.stock, d.uperp)) + fact('قيمة الرصيد', num(d.stock * d.cost, 0) + ' ج') +
          fact('مبيع 7 أيام', num(d.s7[0], 1)) + fact('مبيع 30 يوم', num(d.s30[0], 1)) + fact('مبيع 90 يوم', num(d.s90[0], 1)) +
          fact('المعدل اليومي المتوقع', num(d.rate, 2)) + fact('يغطي (يوم)', d.cover == null ? '-' : num(d.cover, 0)) + fact('ربح آخر 90 يوم', num(d.s90[2], 0) + ' ج') + fact('مبيع سنة', num(d.s365[0], 0)) + '</div>' +
          '<div class="card"><h3>المبيعات الشهرية (عبوات)</h3><div class="ch sm"><canvas></canvas></div></div>';
        if (d.batches.length) {
          h += '<div class="card"><h3>التشغيلات وتواريخ الصلاحية</h3><table><thead><tr><th>التشغيلة</th><th>الانتهاء</th><th class="num">الكمية</th><th class="num">متبقٍ (يوم)</th></tr></thead><tbody>' +
            d.batches.map(function (b) { var c = b[3] != null && b[3] < 0 ? 'down' : (b[3] != null && b[3] < 90 ? 'warn' : ''); return '<tr><td>' + esc(b[0] || '-') + '</td><td>' + esc(b[1] || '-') + '</td><td class="num">' + num(b[2], 2) + '</td><td class="num ' + c + '" style="' + (c === 'down' ? 'color:var(--bad)' : c === 'warn' ? 'color:var(--warn)' : '') + '">' + (b[3] == null ? '-' : b[3]) + '</td></tr>'; }).join('') + '</tbody></table></div>';
        }
        if (d.purchases.length) {
          h += '<div class="card"><h3>آخر مشتريات</h3><table><thead><tr><th>التاريخ</th><th>المورد</th><th class="num">الكمية</th><th class="num">التكلفة</th><th class="num">سعر الجمهور</th></tr></thead><tbody>' +
            d.purchases.map(function (p) { return '<tr><td>' + p[0] + '</td><td>' + esc(p[1]) + '</td><td class="num">' + num(p[2], 2) + '</td><td class="num">' + num(p[3], 2) + '</td><td class="num">' + num(p[4], 2) + '</td></tr>'; }).join('') + '</tbody></table></div>';
        }
        if (d.suppliers.length) h += '<div class="note">الموردون المرتبطون: ' + d.suppliers.map(esc).join('، ') + '</div>';
        if (dchart) { var i = S.charts.indexOf(dchart); if (i >= 0) S.charts.splice(i, 1); dchart.destroy(); dchart = null; }
        $('#det', body).innerHTML = h;
        var cv = $('#det canvas', body);
        if (cv) { var mo = d.monthly.slice(-12); dchart = new Chart2(cv, { type: 'bar', labels: mo.map(function (r) { return r[0]; }), series: [{ name: 'عبوات', data: mo.map(function (r) { return r[1]; }) }] }); S.charts.push(dchart); }
      });
    }
    function fact(l, v) { return '<div class="fact"><small>' + l + '</small><b>' + v + '</b></div>'; }
    loadItems().then(function () { doSearch(false); inp.focus(); });
    setTimeout(function () { inp.focus(); }, 60);
  }
})();
