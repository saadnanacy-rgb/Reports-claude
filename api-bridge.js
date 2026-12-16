/* جسر قاعدة البيانات والتصدير (SQLite WebAssembly + IndexedDB + SheetJS) */
(function (global) {
  'use strict';

  var E = global.PharmacyEngine;
  var R = global.PharmacyReports;
  var queryAll = E.queryAll;
  var queryObjs = E.queryObjs;
  var parseDate = E.parseDate;
  var isoDate = E.isoDate;
  var addDays = E.addDays;
  var diffDays = E.diffDays;

  var VERSION = '1.0.0-ios';
  var IDB_NAME = 'DrSalamPharmacyDB_v2';
  var IDB_STORE = 'files';
  var IDB_KEY = 'custom_pharmacy_db';
  var SQL_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/';

  var _db = null;
  var _initPromise = null;
  var _isCustomDb = false;

  function setLoader(msg, pct) {
    var el = document.getElementById('pwa-loader');
    if (!el) return;
    var m = el.querySelector('.ldr-msg');
    var b = el.querySelector('.ldr-bar > i');
    if (m && msg) m.textContent = msg;
    if (b && pct != null) b.style.width = pct + '%';
  }

  function hideLoader() {
    var el = document.getElementById('pwa-loader');
    if (el) el.classList.add('hide');
  }

  function idbOpen() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) return resolve(null);
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { resolve(null); };
    });
  }

  function idbGet(key) {
    return idbOpen().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
    });
  }

  function idbSet(key, val) {
    return idbOpen().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      });
    });
  }

  function idbDel(key) {
    return idbOpen().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      });
    });
  }

  function gunzip(buf) {
    if (typeof DecompressionStream !== 'undefined') {
      var ds = new DecompressionStream('gzip');
      var stream = new Blob([buf]).stream().pipeThrough(ds);
      return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
    }
    return Promise.reject(new Error('المتصفح لا يدعم فك ضغط gzip (يرجى تحديث iOS إلى 16.4 أو أحدث).'));
  }

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('فشل تحميل: ' + url)); };
      document.head.appendChild(s);
    });
  }

  async function ensureSqlJs() {
    if (typeof global.initSqlJs === 'function') return SQL_CDN;
    var cdns = [
      'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/',
      'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/',
      'https://unpkg.com/sql.js@1.10.3/dist/'
    ];
    for (var i = 0; i < cdns.length; i++) {
      try {
        await loadScript(cdns[i] + 'sql-wasm.js');
        if (typeof global.initSqlJs === 'function') return cdns[i];
      } catch (e) {}
    }
    throw new Error('تعذر تحميل محرك SQLite (sql.js). تأكد من الاتصال بالإنترنت في أول تشغيل.');
  }

  async function ensureXlsx() {
    if (global.XLSX) return;
    var urls = [
      'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
      'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
    ];
    for (var i = 0; i < urls.length; i++) {
      try {
        await loadScript(urls[i]);
        if (global.XLSX) return;
      } catch (e) {}
    }
    throw new Error('تعذر تحميل مكتبة التصدير Excel.');
  }

  function init() {
    if (_initPromise) return _initPromise;
    _initPromise = (async function () {
      setLoader('جارٍ تهيئة محرك قاعدة البيانات…', 15);
      var baseCdn = await ensureSqlJs();
      SQL_CDN = baseCdn;
      var SQL = await global.initSqlJs({
        locateFile: function (file) { return baseCdn + file; }
      });

      setLoader('جارٍ فحص البيانات المحفوظة…', 35);
      var customBytes = await idbGet(IDB_KEY);
      var bytes;
      if (customBytes && customBytes.byteLength > 0) {
        _isCustomDb = true;
        bytes = new Uint8Array(customBytes);
        setLoader('جارٍ فتح قاعدة البيانات المستوردة…', 75);
      } else {
        _isCustomDb = false;
        setLoader('جارٍ تحميل قاعدة بيانات الصيدلية (5.3 MB)…', 50);
        bytes = await pickDbFile(SQL);
        _isCustomDb = true;
      }

      _db = new SQL.Database(bytes);
      setLoader('جاهز!', 100);
      setTimeout(hideLoader, 200);
      return _db;
    })().catch(function (err) {
      setLoader('خطأ: ' + (err && err.message ? err.message : err), 100);
      throw err;
    });
    return _initPromise;
  }

  // أول تشغيل: البيانات لا تُرفع على الإنترنت، بل يختارها المستخدم من جهازه
  function pickDbFile(SQL) {
    setLoader('اختر ملف قاعدة البيانات pharmacy.db.gz من تطبيق «الملفات»', 60);
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.style.cssText = 'max-width:300px;margin-top:12px';
      document.getElementById('pwa-loader').appendChild(input);
      input.onchange = async function () {
        var file = input.files[0];
        if (!file) return;
        try {
          setLoader('جارٍ قراءة الملف…', 80);
          var buf = await file.arrayBuffer();
          var head = new Uint8Array(buf, 0, 2);
          var bytes = (head[0] === 0x1f && head[1] === 0x8b) ? await gunzip(buf) : new Uint8Array(buf);
          var test = new SQL.Database(bytes);
          var cnt = queryAll(test, 'SELECT COUNT(*) FROM items')[0][0];
          test.close();
          if (!cnt) throw new Error('empty');
          await idbSet(IDB_KEY, bytes.slice().buffer);
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
          input.remove();
          resolve(bytes);
        } catch (e) {
          input.value = '';
          setLoader('الملف غير صالح، اختر pharmacy.db.gz', 60);
        }
      };
    });
  }

  function getStatus(db) {
    try {
      var cnt = queryAll(db, 'SELECT COUNT(*) FROM items')[0][0];
      if (!cnt) return { has_data: false, version: VERSION };
      var meta = Object.create(null);
      queryAll(db, 'SELECT k, v FROM meta').forEach(function (r) { meta[r[0]] = r[1]; });
      meta.custom_db = _isCustomDb ? 'نعم (محدّثة محليًا)' : 'النسخة المدمجة';
      return {
        has_data: true,
        version: VERSION,
        meta: meta,
        as_of: meta.last_sale_date,
        first: meta.first_sale_date
      };
    } catch (e) {
      return { has_data: false, version: VERSION };
    }
  }

  function dashboard(db) {
    var md = R.metaDates(db);
    var asOf = md[0], first = md[1];
    var a = parseDate(asOf);
    var m0 = isoDate(new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1)));
    var daysEl = a.getUTCDate();
    var pmEnd = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 0));
    var pm0 = new Date(Date.UTC(pmEnd.getUTCFullYear(), pmEnd.getUTCMonth(), 1));
    var pmSame = isoDate(new Date(Date.UTC(pm0.getUTCFullYear(), pm0.getUTCMonth(), Math.min(a.getUTCDate(), pmEnd.getUTCDate()))));

    var cur = queryAll(db, 'SELECT COUNT(*), COALESCE(SUM(net),0), COALESCE(SUM(cost),0) FROM sales WHERE d BETWEEN ? AND ?', [m0, asOf])[0];
    var prv = queryAll(db, 'SELECT COUNT(*), COALESCE(SUM(net),0), COALESCE(SUM(cost),0) FROM sales WHERE d BETWEEN ? AND ?', [isoDate(pm0), pmSame])[0];
    var prvFull = queryAll(db, 'SELECT COALESCE(SUM(net),0) FROM sales WHERE d BETWEEN ? AND ?', [isoDate(pm0), isoDate(pmEnd)])[0][0];
    var today = queryAll(db, 'SELECT COUNT(*), COALESCE(SUM(net),0), COALESCE(SUM(net-cost),0) FROM sales WHERE d=?', [asOf])[0];

    var d30 = addDays(asOf, -29);
    var series = queryAll(db, 'SELECT d, SUM(net), SUM(net-cost) FROM sales WHERE d BETWEEN ? AND ? GROUP BY d ORDER BY d', [d30, asOf]);
    var monthly = queryAll(db, 'SELECT substr(d,1,7), SUM(net), SUM(net-cost) FROM sales GROUP BY 1 ORDER BY 1');
    var top = queryAll(db, 'SELECT i.name, SUM(l.revenue) v FROM sales_lines l JOIN items i ON i.item_id=l.item_id WHERE l.d BETWEEN ? AND ? GROUP BY i.item_id ORDER BY v DESC LIMIT 8', [d30, asOf]);
    var hours = queryAll(db, 'SELECT h, SUM(net) FROM sales WHERE d BETWEEN ? AND ? GROUP BY h ORDER BY h', [d30, asOf]);

    var net = cur[1], cost = cur[2];
    var daysInMonth = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 0)).getUTCDate();

    var out = {
      as_of: asOf,
      first: first,
      month_label: R.MONTHS[a.getUTCMonth()] + ' ' + a.getUTCFullYear(),
      days_elapsed: daysEl,
      month: {
        net: net,
        profit: net - cost,
        margin: net ? ((net - cost) * 100.0 / net) : 0,
        invoices: cur[0],
        daily_avg: net / daysEl,
        avg_ticket: cur[0] ? (net / cur[0]) : 0,
        proj: (net / daysEl) * daysInMonth
      },
      prev_same: {
        net: prv[1],
        profit: prv[1] - prv[2],
        growth: prv[1] ? ((net - prv[1]) * 100.0 / prv[1]) : null
      },
      prev_full: prvFull,
      today: { invoices: today[0], net: today[1], profit: today[2] },
      series: series,
      monthly: monthly,
      top: top,
      hours: hours
    };

    var sv = queryAll(db, 'SELECT COALESCE(SUM(stock*cost),0), COALESCE(SUM(stock*price),0) FROM items WHERE stock>0 AND notstock=0')[0];
    out.stock = { cost: sv[0], sale: sv[1] };
    out.payables = queryAll(db, 'SELECT COALESCE(SUM(balance),0) FROM suppliers')[0][0];
    out.receivables = queryAll(db, 'SELECT COALESCE(SUM(balance),0) FROM clients')[0][0];

    var al = {};
    try {
      var e = R.run(db, 'expiry', { days: 90 });
      var exp = e.rows.filter(function (r) { return r[3] < 0; });
      var soon = e.rows.filter(function (r) { return r[3] >= 0; });
      al.expired = [exp.length, exp.reduce(function (s, r) { return s + r[6]; }, 0)];
      al.expiring90 = [soon.length, soon.reduce(function (s, r) { return s + r[6]; }, 0)];
      al.low = R.run(db, 'low_stock', { days: 3 }).rows.length;
      al.dead = [R.run(db, 'dead_stock', { days: 90 }).rows.length];
      var ord = E.smartOrder(db, asOf, { sel_days: 3, cover_days: 7, lead_days: 1, service: 0.95 });
      al.order = [ord[1].to_order, ord[1].total_value, ord[1].urgent];
    } catch (err) {
      console.error(err);
    }
    out.alerts = al;
    return out;
  }

  function itemsList(db) {
    var codes = Object.create(null);
    queryAll(db, 'SELECT item_id, code FROM barcodes').forEach(function (r) {
      if (!codes[r[0]]) codes[r[0]] = Object.create(null);
      codes[r[0]][r[1]] = true;
    });
    var sold = Object.create(null);
    queryAll(db, 'SELECT item_id, SUM(packs) FROM sales_lines GROUP BY item_id').forEach(function (r) {
      sold[r[0]] = r[1];
    });
    var rows = [];
    queryAll(db, 'SELECT item_id, name, price, stock, uperp, notstock FROM items ORDER BY name').forEach(function (r) {
      var bc = codes[r[0]] ? Object.keys(codes[r[0]]).sort().join(' ') : '';
      rows.push([
        r[0], r[1], r[2], Math.round((r[3] || 0) * 100) / 100, r[4], bc, r[5] ? 1 : 0, Math.round(sold[r[0]] || 0)
      ]);
    });
    return rows;
  }

  function itemDetail(db, iid) {
    var itArr = queryObjs(db, 'SELECT i.*, c.name cat, f.name form, m.name manu FROM items i LEFT JOIN categories c ON c.id=i.categ_id LEFT JOIN forms f ON f.id=i.form_id LEFT JOIN manufacturers m ON m.id=i.manu_id WHERE item_id=?', [iid]);
    if (!itArr.length) return { error: 'not found' };
    var it = itArr[0];
    var asOf = R.metaDates(db)[0];
    function s(days) {
      var st = addDays(asOf, -(days - 1));
      return queryAll(db, 'SELECT COALESCE(SUM(packs),0), COALESCE(SUM(revenue),0), COALESCE(SUM(revenue-cost),0) FROM sales_lines WHERE item_id=? AND d BETWEEN ? AND ?', [iid, st, asOf])[0];
    }
    var s7 = s(7), s30 = s(30), s90 = s(90), s365 = s(365);
    var mon = queryAll(db, 'SELECT substr(d,1,7), SUM(packs), SUM(revenue) FROM sales_lines WHERE item_id=? GROUP BY 1 ORDER BY 1', [iid]);
    var last = queryAll(db, 'SELECT l.d, COALESCE(s.name,""), l.packs, l.cost, l.price FROM purch_lines l LEFT JOIN suppliers s ON s.supp_id=l.supp_id WHERE l.item_id=? ORDER BY l.d DESC, l.purch_id DESC LIMIT 12', [iid]);
    var bat = queryAll(db, 'SELECT batch, expiry, packs FROM batches WHERE item_id=? ORDER BY expiry', [iid]).map(function (r) {
      return [r[0], r[1], r[2], r[1] ? diffDays(r[1], asOf) : null];
    });
    var sup = queryAll(db, 'SELECT s.name FROM item_supp x JOIN suppliers s ON s.supp_id=x.supp_id WHERE x.item_id=?', [iid]).map(function (r) { return r[0]; });
    var rate = s90[0] / 90.0 * 0.55 + s30[0] / 30.0 * 0.35 + s7[0] / 7.0 * 0.10;
    it.s7 = s7; it.s30 = s30; it.s90 = s90; it.s365 = s365;
    it.monthly = mon; it.purchases = last; it.batches = bat;
    it.suppliers = sup; it.rate = rate;
    it.cover = rate > 0 ? (it.stock / rate) : null;
    return it;
  }

  function parseQuery(url) {
    var idx = url.indexOf('?');
    var path = idx >= 0 ? url.slice(0, idx) : url;
    var q = {};
    if (idx >= 0) {
      var sp = new URLSearchParams(url.slice(idx + 1));
      sp.forEach(function (v, k) { q[k] = v; });
    }
    return { path: path, q: q };
  }

  function orderParams(q) {
    return {
      sel_days: parseInt(q.sel || '3', 10),
      cover_days: parseInt(q.cover || '7', 10),
      lead_days: parseInt(q.lead || '1', 10),
      service: parseFloat(q.service || '0.95'),
      supplier_id: q.supplier ? parseInt(q.supplier, 10) : null,
      only_selected: (q.only !== undefined ? q.only : '1') === '1'
    };
  }

  async function apiGet(url) {
    var db = await init();
    var u = parseQuery(url);
    var p = u.path, q = u.q;

    if (p === '/api/status') return getStatus(db);
    if (p === '/api/catalog') return R.catalog();
    if (p === '/api/dashboard') return dashboard(db);
    if (p === '/api/report') {
      var md = R.metaDates(db);
      var prm = { from: q.from || md[1], to: q.to || md[0] };
      if (q.days) prm.days = q.days;
      return R.run(db, q.id, prm);
    }
    if (p === '/api/items') return itemsList(db);
    if (p === '/api/item') return itemDetail(db, parseInt(q.id, 10));
    if (p === '/api/suppliers') return queryAll(db, 'SELECT supp_id, name FROM suppliers ORDER BY name');
    if (p === '/api/order') {
      var asOf = R.metaDates(db)[0];
      var res = E.smartOrder(db, asOf, orderParams(q));
      return { rows: res[0], summary: res[1] };
    }
    throw new Error('Unknown API: ' + p);
  }

  function buildSheetFromReport(res) {
    var aoa = [];
    aoa.push([res.title + (res.from && res.to && res.params === 'range' ? ' (' + res.from + ' إلى ' + res.to + ')' : '')]);
    aoa.push(res.columns.map(function (c) { return c.label; }));
    res.rows.forEach(function (r) { aoa.push(r); });
    if (res.totals) aoa.push(res.totals);
    var ws = global.XLSX.utils.aoa_to_sheet(aoa);
    ws['!dir'] = 'rtl';
    return ws;
  }

  async function download(url) {
    await ensureXlsx();
    var db = await init();
    var u = parseQuery(url);
    var p = u.path, q = u.q;
    var wb = global.XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };

    if (p === '/api/export') {
      var md = R.metaDates(db);
      var prm = { from: q.from || md[1], to: q.to || md[0] };
      if (q.days) prm.days = q.days;
      var res = R.run(db, q.id, prm);
      global.XLSX.utils.book_append_sheet(wb, buildSheetFromReport(res), res.title.slice(0, 31));
      global.XLSX.writeFile(wb, res.title + '.xlsx');
      return;
    }

    if (p === '/api/bundle') {
      var md2 = R.metaDates(db);
      var prm2 = { from: q.from || md2[1], to: q.to || md2[0] };
      var d = dashboard(db);
      var kpis = [
        ['الملخص التنفيذي — صيدلية د/ محمد سلام', ''],
        ['آخر تاريخ بالبيانات', d.as_of],
        ['الشهر', d.month_label],
        ['مبيعات الشهر', d.month.net],
        ['المتوسط اليومي', d.month.daily_avg],
        ['ربح الشهر', d.month.profit],
        ['هامش الربح %', d.month.margin],
        ['قيمة المخزون بالتكلفة', d.stock.cost],
        ['أرصدة الموردين', d.payables],
        ['الفترة المحددة', prm2.from + ' إلى ' + prm2.to]
      ];
      var wsK = global.XLSX.utils.aoa_to_sheet(kpis);
      wsK['!dir'] = 'rtl';
      global.XLSX.utils.book_append_sheet(wb, wsK, 'الملخص التنفيذي');
      R.catalog().forEach(function (c) {
        var r = R.run(db, c.id, prm2);
        global.XLSX.utils.book_append_sheet(wb, buildSheetFromReport(r), c.title.replace(/[\\/?*[\]:]/g, '').slice(0, 31));
      });
      global.XLSX.writeFile(wb, 'كل التقارير.xlsx');
      return;
    }

    if (p === '/api/order_export') {
      var asOf = R.metaDates(db)[0];
      var ord = E.smartOrder(db, asOf, orderParams(q));
      var rows = ord[0].filter(function (r) { return r.qty > 0; });
      var aoa = [['الأولوية', 'الصنف', 'المورد', 'الرصيد', 'مبيع 7 أيام', 'المعدل اليومي', 'التغطية (يوم)', 'الكمية المطلوبة', 'التكلفة', 'القيمة', 'التصنيف', 'ملاحظات']];
      rows.forEach(function (r) {
        aoa.push([r.prio_label, r.name, r.supplier, r.stock, r.w7, r.rate, r.cover, r.qty, r.cost, r.value, r.cls, r.note]);
      });
      var wsO = global.XLSX.utils.aoa_to_sheet(aoa);
      wsO['!dir'] = 'rtl';
      global.XLSX.utils.book_append_sheet(wb, wsO, 'الطلبية الذكية');
      global.XLSX.writeFile(wb, 'الطلبية الذكية.xlsx');
    }
  }

  async function importDbFile(file) {
    var buf = await file.arrayBuffer();
    var bytes;
    if (file.name.toLowerCase().endsWith('.gz')) {
      bytes = await gunzip(buf);
    } else {
      bytes = new Uint8Array(buf);
    }
    var SQL = await global.initSqlJs({ locateFile: function (f) { return SQL_CDN + f; } });
    var testDb = new SQL.Database(bytes);
    var cnt = queryAll(testDb, 'SELECT COUNT(*) FROM items')[0][0];
    if (!cnt) throw new Error('الملف لا يحتوي على جدول أصناف صالح.');
    testDb.close();
    await idbSet(IDB_KEY, bytes.buffer);
    _initPromise = null;
    _db = null;
    await init();
    return cnt;
  }

  async function resetDb() {
    await idbDel(IDB_KEY);
    _initPromise = null;
    _db = null;
    await init();
  }

  global.ApiBridge = {
    init: init,
    get: apiGet,
    download: download,
    importDbFile: importDbFile,
    resetDb: resetDb,
    isCustomDb: function () { return _isCustomDb; }
  };
})(window);
