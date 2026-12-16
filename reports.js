/* سجل التقارير — نسخة الويب (35 تقريرًا بالرسوم البيانية والملاحظات الذكية) */
(function (global) {
  'use strict';
  var E = global.PharmacyEngine;
  var queryAll = E.queryAll;
  var queryObjs = E.queryObjs;
  var parseDate = E.parseDate;
  var addDays = E.addDays;
  var diffDays = E.diffDays;

  var WD = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function fmt(x, dec) {
    if (x == null) return '-';
    dec = dec || 0;
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(x);
  }

  function metaDates(db) {
    var r = queryAll(db, 'SELECT MAX(d), MIN(d) FROM sales')[0];
    return [r[0], r[1]];
  }

  function prevRange(frm, to) {
    var n = diffDays(to, frm) + 1;
    return [addDays(frm, -n), addDays(frm, -1)];
  }

  function col(key, label, t) {
    return { key: key, label: label, type: t || 't' };
  }

  function totals(columns, rows, sumKeys, ratios) {
    if (!rows || !rows.length) return null;
    var idx = Object.create(null);
    for (var i = 0; i < columns.length; i++) idx[columns[i].key] = i;
    var tot = new Array(columns.length).fill(null);
    tot[0] = 'الإجمالي';
    for (var s = 0; s < sumKeys.length; s++) {
      var ci = idx[sumKeys[s]];
      var sum = 0;
      for (var r = 0; r < rows.length; r++) sum += (rows[r][ci] || 0);
      tot[ci] = sum;
    }
    if (ratios) {
      Object.keys(ratios).forEach(function (k) {
        var cfg = ratios[k];
        var dv = tot[idx[cfg[1]]] || 0;
        tot[idx[k]] = dv ? ((tot[idx[cfg[0]]] || 0) * cfg[2] / dv) : 0;
      });
    }
    return tot;
  }

  function trendInsights(labels, vals, unit, what, per, trend) {
    unit = unit || 'جنيه';
    what = what || 'المبيعات';
    per = per || 'يوم';
    if (trend === undefined) trend = true;
    var n = vals.length;
    if (n === 0) return ['لا توجد بيانات في الفترة المحددة.'];
    var tot = 0, bi = 0, wi = 0;
    for (var i = 0; i < n; i++) {
      tot += vals[i];
      if (vals[i] > vals[bi]) bi = i;
      if (vals[i] < vals[wi]) wi = i;
    }
    var avg = tot / n;
    var out = [
      'إجمالي ' + what + ' ' + fmt(tot) + ' ' + unit + ' بمتوسط ' + fmt(avg) + ' ' + unit + ' لكل ' + per + '.',
      'الأعلى: ' + labels[bi] + ' (' + fmt(vals[bi]) + ' ' + unit + ')، والأقل: ' + labels[wi] + ' (' + fmt(vals[wi]) + ' ' + unit + ').'
    ];
    if (n >= 6 && trend) {
      var h = Math.floor(n / 2);
      var sa = 0, sb = 0;
      for (var ia = 0; ia < h; ia++) sa += vals[ia];
      for (var ib = h; ib < n; ib++) sb += vals[ib];
      var a = sa / h, b = sb / (n - h);
      if (a > 0) {
        var ch = (b - a) * 100.0 / a;
        if (ch > 3) out.push('الاتجاه صاعد: النصف الثاني من الفترة أعلى من الأول بنسبة ' + ch.toFixed(1) + '%.');
        else if (ch < -3) out.push('الاتجاه هابط: النصف الثاني من الفترة أقل من الأول بنسبة ' + Math.abs(ch).toFixed(1) + '% — يستحق المراجعة.');
        else out.push('الاتجاه مستقر تقريبًا (تغيّر ' + ch.toFixed(1) + '% بين نصفي الفترة).');
      }
      var sq = 0;
      for (var j = 0; j < n; j++) { var d = vals[j] - avg; sq += d * d; }
      var sd = n > 1 ? Math.sqrt(sq / n) : 0;
      if (sd > 0) {
        var odd = [];
        for (var k = 0; k < n; k++) {
          if (Math.abs(vals[k] - avg) > 2.5 * sd && vals[k] !== 0) odd.push(labels[k]);
        }
        if (odd.length) out.push('قيم شاذة تستحق الانتباه في: ' + odd.slice(0, 4).join('، ') + '.');
      }
    }
    return out;
  }

  function concentration(vals, label) {
    label = label || 'الأصناف';
    var arr = vals.filter(function (v) { return v && v > 0; }).sort(function (a, b) { return b - a; });
    if (!arr.length) return [];
    var tot = 0;
    for (var i = 0; i < arr.length; i++) tot += arr[i];
    var acc = 0, k80 = arr.length;
    for (var j = 0; j < arr.length; j++) {
      acc += arr[j];
      if (acc >= 0.8 * tot) { k80 = j + 1; break; }
    }
    var top10Sum = 0;
    for (var m = 0; m < Math.min(10, arr.length); m++) top10Sum += arr[m];
    var top10 = top10Sum * 100.0 / tot;
    return ['أعلى 10 من ' + label + ' تمثل ' + top10.toFixed(1) + '% من الإجمالي، و' + k80 + ' ' + label + ' فقط (' + (k80 * 100.0 / arr.length).toFixed(1) + '%) تحقق 80% من القيمة.'];
  }

  function salesSeries(db, p, gexpr, label, order, labFn, per, trend) {
    order = order || 'k';
    per = per || 'فترة';
    if (trend === undefined) trend = true;
    var rows = queryObjs(db,
      'SELECT ' + gexpr + ' k, COUNT(*) inv, SUM(total) gross, SUM(disc) disc, SUM(net) net, SUM(cost) cost, SUM(net-cost) profit ' +
      'FROM sales WHERE d BETWEEN ? AND ? GROUP BY k ORDER BY ' + order, [p.from, p.to]);
    var qRows = queryAll(db,
      'SELECT ' + gexpr + ' k, SUM(packs) FROM (SELECT l.packs packs, s.d d, s.h h, s.user_id user_id, s.type type, s.shift_id shift_id ' +
      'FROM sales_lines l JOIN sales s ON s.sales_id=l.sales_id WHERE s.d BETWEEN ? AND ?) GROUP BY k', [p.from, p.to]);
    var qty = Object.create(null);
    for (var qi = 0; qi < qRows.length; qi++) qty[String(qRows[qi][0])] = qRows[qi][1] || 0;

    var cols = [
      col('k', label), col('inv', 'عدد الفواتير', 'i'), col('qty', 'عدد العبوات', 'n'),
      col('gross', 'الإجمالي قبل الخصم', 'm'), col('disc', 'الخصم', 'm'), col('net', 'صافي المبيعات', 'm'),
      col('cost', 'التكلفة', 'm'), col('profit', 'الربح', 'm'), col('margin', 'هامش الربح %', 'p'), col('avg', 'متوسط الفاتورة', 'm')
    ];
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var k = r.k;
      var lab = labFn ? labFn(k) : k;
      var net = r.net || 0;
      var profit = r.profit || 0;
      out.push([
        lab, r.inv, qty[String(k)] || 0, r.gross || 0, r.disc || 0, net, r.cost || 0, profit,
        net ? (profit * 100.0 / net) : 0, r.inv ? (net / r.inv) : 0
      ]);
    }
    var tot = totals(cols, out, ['inv', 'qty', 'gross', 'disc', 'net', 'cost', 'profit'], { margin: ['profit', 'net', 100.0] });
    if (tot) tot[9] = tot[1] ? (tot[5] / tot[1]) : 0;
    var labels = out.map(function (r) { return r[0]; });
    var ins = trendInsights(labels, out.map(function (r) { return r[5]; }), 'جنيه', 'المبيعات', per, trend);
    if (out.length && tot) {
      ins.push('إجمالي الربح ' + fmt(tot[7]) + ' جنيه بهامش ' + tot[8].toFixed(1) + '%، ومتوسط الفاتورة ' + fmt(tot[9], 1) + ' جنيه.');
      var prRng = prevRange(p.from, p.to);
      var pr = queryAll(db, 'SELECT SUM(net), SUM(net-cost) FROM sales WHERE d BETWEEN ? AND ?', [prRng[0], prRng[1]])[0];
      if (pr && pr[0]) {
        var ch = (tot[5] - pr[0]) * 100.0 / pr[0];
        ins.push('مقارنة بالفترة السابقة المماثلة (' + prRng[0] + ' إلى ' + prRng[1] + '): المبيعات ' + (ch >= 0 ? 'ارتفعت' : 'انخفضت') + ' بنسبة ' + Math.abs(ch).toFixed(1) + '%.');
      }
    }
    return {
      columns: cols, rows: out, totals: tot, insights: ins,
      chart: { type: 'line', x: 0, series: [5, 7], title: 'صافي المبيعات والربح' }
    };
  }

  function r_sales_daily(db, p) {
    var res = salesSeries(db, p, 'd', 'اليوم', 'k', function (k) { return k; }, 'يوم');
    for (var i = 0; i < res.rows.length; i++) {
      var dt = parseDate(res.rows[i][0]);
      res.rows[i][0] = res.rows[i][0] + ' ' + WD[dt.getUTCDay()];
    }
    return res;
  }

  function r_sales_weekly(db, p) {
    var g = "date(d, '-' || ((CAST(strftime('%w', d) AS INT)+1)%7) || ' days')";
    return salesSeries(db, p, g, 'بداية الأسبوع (السبت)', 'k', null, 'أسبوع');
  }

  function r_sales_monthly(db, p) {
    return salesSeries(db, p, 'substr(d,1,7)', 'الشهر', 'k', function (k) {
      return MONTHS[parseInt(k.slice(5, 7), 10) - 1] + ' ' + k.slice(0, 4);
    }, 'شهر');
  }

  function simpleSales(db, p, gexpr, label, labFn, order, chartType, per) {
    var res = salesSeries(db, p, gexpr, label, order || 'k', labFn, per || 'فئة', false);
    res.chart.type = chartType || 'bar';
    return res;
  }

  function r_sales_hourly(db, p) {
    var res = simpleSales(db, p, 'h', 'الساعة', function (k) { return (k < 10 ? '0' : '') + k + ':00'; }, 'k', 'bar', 'ساعة');
    if (res.rows.length) {
      var best = res.rows.reduce(function (a, b) { return b[5] > a[5] ? b : a; });
      res.insights.push('ذروة المبيعات عند الساعة ' + best[0] + ' بصافي ' + fmt(best[5]) + ' جنيه — خصّص أكثر من موظف في هذا الوقت.');
    }
    return res;
  }

  function r_sales_weekday(db, p) {
    return simpleSales(db, p, "CAST(strftime('%w', d) AS INT)", 'اليوم', function (k) { return WD[k]; }, 'k', 'bar', 'يوم أسبوع');
  }

  function r_sales_user(db, p) {
    var users = Object.create(null);
    queryAll(db, 'SELECT id, name FROM users').forEach(function (r) { users[r[0]] = r[1]; });
    return simpleSales(db, p, 'user_id', 'الكاشير', function (k) { return users[k] || ('مستخدم ' + k); }, 'net DESC', 'bar', 'كاشير');
  }

  function r_sales_type(db, p) {
    return simpleSales(db, p, 'type', 'نوع الفاتورة', function (k) { return k === 1 ? 'آجل / عميل' : 'نقدي'; }, 'k', 'pie', 'نوع');
  }

  function r_sales_shift(db, p) {
    var users = Object.create(null);
    queryAll(db, 'SELECT id, name FROM users').forEach(function (r) { users[r[0]] = r[1]; });
    var rows = queryObjs(db, 'SELECT shift_id k, COUNT(*) inv, SUM(net) net, SUM(cost) cost, MIN(dt) a, MAX(dt) b, MAX(user_id) u FROM sales WHERE d BETWEEN ? AND ? GROUP BY shift_id ORDER BY shift_id', [p.from, p.to]);
    var cols = [col('k', 'رقم الوردية', 'i'), col('u', 'الكاشير'), col('a', 'من'), col('b', 'إلى'), col('inv', 'عدد الفواتير', 'i'), col('net', 'صافي المبيعات', 'm'), col('profit', 'الربح', 'm'), col('avg', 'متوسط الفاتورة', 'm')];
    var out = rows.map(function (r) {
      return [r.k, users[r.u] || r.u, r.a, r.b, r.inv, r.net, r.net - r.cost, r.inv ? r.net / r.inv : 0];
    });
    var tot = totals(cols, out, ['inv', 'net', 'profit']);
    if (tot) { tot[0] = 'الإجمالي'; tot[7] = tot[4] ? tot[5] / tot[4] : 0; }
    var ins = trendInsights(out.map(function (r) { return String(r[0]); }), out.map(function (r) { return r[5]; }), 'جنيه', 'المبيعات', 'وردية', false);
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'bar', x: 0, series: [5], title: 'صافي المبيعات لكل وردية' } };
  }

  function r_invoices(db, p) {
    var users = Object.create(null);
    queryAll(db, 'SELECT id, name FROM users').forEach(function (r) { users[r[0]] = r[1]; });
    var cl = Object.create(null);
    queryAll(db, 'SELECT client_id, name FROM clients').forEach(function (r) { cl[r[0]] = r[1]; });
    var rows = queryObjs(db, 'SELECT sales_id, dt, user_id, type, client_id, total, disc, net, cost FROM sales WHERE d BETWEEN ? AND ? ORDER BY dt DESC LIMIT 5000', [p.from, p.to]);
    var cols = [col('id', 'رقم الفاتورة', 'i'), col('dt', 'التاريخ والوقت'), col('u', 'الكاشير'), col('ty', 'النوع'), col('c', 'العميل'), col('total', 'الإجمالي', 'm'), col('disc', 'الخصم', 'm'), col('net', 'الصافي', 'm'), col('profit', 'الربح', 'm')];
    var out = rows.map(function (r) {
      return [r.sales_id, r.dt, users[r.user_id] || '', r.type === 1 ? 'آجل' : 'نقدي', r.type === 1 ? (cl[r.client_id] || '') : '', r.total, r.disc, r.net, r.net - r.cost];
    });
    var tot = totals(cols, out, ['total', 'disc', 'net', 'profit']);
    var ins = ['عدد الفواتير المعروضة ' + fmt(out.length) + ' (الحد الأقصى 5000 فاتورة — ضيّق الفترة للمزيد).'];
    var neg = out.filter(function (r) { return r[8] < 0; });
    if (neg.length) {
      var loss = neg.reduce(function (s, r) { return s - r[8]; }, 0);
      ins.push('يوجد ' + neg.length + ' فاتورة بربح سالب (بيع أقل من التكلفة) بإجمالي خسارة ' + fmt(loss) + ' جنيه — راجعها.');
    }
    var big = out.filter(function (r) { return r[5] && r[6] / r[5] > 0.2; });
    if (big.length) ins.push(big.length + ' فاتورة بخصم يتجاوز 20% من قيمتها.');
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: null };
  }

  function itemsSales(db, p, orderExpr, title) {
    var rows = queryObjs(db,
      'SELECT i.item_id, i.name, c.name cat, SUM(l.packs) q, SUM(l.revenue) rev, SUM(l.cost) cost, COUNT(DISTINCT l.sales_id) inv, i.stock ' +
      'FROM sales_lines l JOIN items i ON i.item_id=l.item_id LEFT JOIN categories c ON c.id=i.categ_id ' +
      'WHERE l.d BETWEEN ? AND ? GROUP BY i.item_id ORDER BY ' + orderExpr + ' DESC LIMIT 300', [p.from, p.to]);
    var cols = [col('name', 'الصنف'), col('cat', 'التصنيف'), col('q', 'الكمية (عبوات)', 'n'), col('rev', 'المبيعات', 'm'), col('cost', 'التكلفة', 'm'), col('profit', 'الربح', 'm'), col('margin', 'هامش %', 'p'), col('inv', 'عدد الفواتير', 'i'), col('stock', 'الرصيد الحالي', 'n')];
    var out = rows.map(function (r) {
      return [r.name, r.cat || '', r.q, r.rev, r.cost, r.rev - r.cost, r.rev ? (r.rev - r.cost) * 100.0 / r.rev : 0, r.inv, r.stock];
    });
    var tot = totals(cols, out, ['q', 'rev', 'cost', 'profit', 'inv'], { margin: ['profit', 'rev', 100.0] });
    var ins = concentration(out.map(function (r) { return r[3]; }), 'أصناف القائمة');
    if (out.length) {
      ins.unshift('الصنف الأول: ' + out[0][0] + ' (مبيعات ' + fmt(out[0][3]) + ' جنيه، ربح ' + fmt(out[0][5]) + ' جنيه).');
      var low = out.slice(0, 50).filter(function (r) { return r[8] != null && r[8] <= 0; });
      if (low.length) ins.push('تنبيه: ' + low.length + ' من أعلى 50 صنفًا رصيدها صفر الآن: ' + low.slice(0, 4).map(function (r) { return r[0]; }).join('، ') + '.');
    }
    var serMap = { qty: 2, rev: 3, profit: 5 };
    var titleMap = { qty: 'الأعلى مبيعًا بالكمية', rev: 'الأعلى مبيعًا بالقيمة', profit: 'الأعلى ربحًا' };
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'hbar', x: 0, series: [serMap[title]], limit: 12, title: titleMap[title] } };
  }

  function r_top_qty(db, p) { return itemsSales(db, p, 'q', 'qty'); }
  function r_top_value(db, p) { return itemsSales(db, p, 'rev', 'rev'); }
  function r_top_profit(db, p) { return itemsSales(db, p, '(SUM(l.revenue)-SUM(l.cost))', 'profit'); }

  function groupSales(db, p, key, table, label) {
    var rows = queryObjs(db,
      "SELECT COALESCE(t.name,'غير محدد') g, COUNT(DISTINCT i.item_id) n, SUM(l.packs) q, SUM(l.revenue) rev, SUM(l.cost) cost " +
      'FROM sales_lines l JOIN items i ON i.item_id=l.item_id LEFT JOIN ' + table + ' t ON t.id=i.' + key + ' ' +
      'WHERE l.d BETWEEN ? AND ? GROUP BY g ORDER BY rev DESC', [p.from, p.to]);
    var cols = [col('g', label), col('n', 'عدد الأصناف المباعة', 'i'), col('q', 'الكمية (عبوات)', 'n'), col('rev', 'المبيعات', 'm'), col('cost', 'التكلفة', 'm'), col('profit', 'الربح', 'm'), col('margin', 'هامش %', 'p'), col('share', 'نسبة من المبيعات %', 'p')];
    var totRev = rows.reduce(function (s, r) { return s + (r.rev || 0); }, 0) || 1;
    var out = rows.map(function (r) {
      return [r.g, r.n, r.q, r.rev, r.cost, r.rev - r.cost, r.rev ? (r.rev - r.cost) * 100.0 / r.rev : 0, r.rev * 100.0 / totRev];
    });
    var tot = totals(cols, out, ['q', 'rev', 'cost', 'profit', 'share'], { margin: ['profit', 'rev', 100.0] });
    var ins = [];
    if (out.length) {
      ins.push('أعلى ' + label + ' مبيعًا: ' + out[0][0] + ' بنسبة ' + out[0][7].toFixed(1) + '% من المبيعات.');
      var best = out.reduce(function (a, b) {
        var va = a[3] > totRev * 0.01 ? a[6] : -1;
        var vb = b[3] > totRev * 0.01 ? b[6] : -1;
        return vb > va ? b : a;
      });
      ins.push('أعلى هامش ربح بين المجموعات الكبيرة: ' + best[0] + ' (' + best[6].toFixed(1) + '%).');
    }
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'pie', x: 0, series: [3], limit: 10, title: 'توزيع المبيعات حسب ' + label } };
  }

  function r_by_category(db, p) { return groupSales(db, p, 'categ_id', 'categories', 'التصنيف'); }
  function r_by_form(db, p) { return groupSales(db, p, 'form_id', 'forms', 'الشكل الدوائي'); }
  function r_by_manu(db, p) { return groupSales(db, p, 'manu_id', 'manufacturers', 'الشركة المصنّعة'); }

  function r_sales_returns(db, p) {
    var rows = queryObjs(db, 'SELECT i.name, SUM(r.packs) q, SUM(r.revenue) v, COUNT(*) n FROM sret_lines r JOIN items i ON i.item_id=r.item_id WHERE r.d BETWEEN ? AND ? GROUP BY i.item_id ORDER BY v DESC LIMIT 500', [p.from, p.to]);
    var cols = [col('name', 'الصنف'), col('q', 'الكمية المرتجعة', 'n'), col('v', 'قيمة المرتجع', 'm'), col('n', 'عدد المرات', 'i')];
    var out = rows.map(function (r) { return [r.name, r.q, r.v, r.n]; });
    var tot = totals(cols, out, ['q', 'v', 'n']);
    var s = queryAll(db, 'SELECT SUM(net) FROM sales WHERE d BETWEEN ? AND ?', [p.from, p.to])[0][0] || 0;
    var ins = [];
    if (tot) ins.push('إجمالي المرتجعات ' + fmt(tot[2]) + ' جنيه = ' + (s ? (tot[2] * 100.0 / s).toFixed(1) : '0.0') + '% من صافي المبيعات في نفس الفترة.');
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'hbar', x: 0, series: [2], limit: 10, title: 'أعلى الأصناف مرتجعًا' } };
  }

  function r_pnl(db, p) {
    var sales = Object.create(null), rets = Object.create(null), rcost = Object.create(null), pur = Object.create(null), pret = Object.create(null), mSet = Object.create(null);
    queryAll(db, 'SELECT substr(d,1,7) m, SUM(net), SUM(cost) FROM sales WHERE d BETWEEN ? AND ? GROUP BY m', [p.from, p.to]).forEach(function (r) { sales[r[0]] = r; mSet[r[0]] = true; });
    queryAll(db, 'SELECT substr(d,1,7) m, SUM(net) FROM sret WHERE d BETWEEN ? AND ? GROUP BY m', [p.from, p.to]).forEach(function (r) { rets[r[0]] = r[1]; });
    queryAll(db, 'SELECT substr(d,1,7) m, SUM(cost) FROM sret_lines WHERE d BETWEEN ? AND ? GROUP BY m', [p.from, p.to]).forEach(function (r) { rcost[r[0]] = r[1]; });
    queryAll(db, 'SELECT substr(d,1,7) m, SUM(net) FROM purch WHERE d BETWEEN ? AND ? GROUP BY m', [p.from, p.to]).forEach(function (r) { pur[r[0]] = r[1]; mSet[r[0]] = true; });
    queryAll(db, 'SELECT substr(d,1,7) m, SUM(net) FROM pret WHERE d BETWEEN ? AND ? GROUP BY m', [p.from, p.to]).forEach(function (r) { pret[r[0]] = r[1]; });
    var months = Object.keys(mSet).sort();
    var cols = [col('m', 'الشهر'), col('s', 'صافي المبيعات', 'm'), col('r', 'مرتجعات المبيعات', 'm'), col('ns', 'المبيعات بعد المرتجع', 'm'), col('c', 'تكلفة البضاعة المباعة', 'm'), col('gp', 'مجمل الربح', 'm'), col('mg', 'هامش %', 'p'), col('pu', 'المشتريات', 'm'), col('pr', 'مرتجعات المشتريات', 'm'), col('np', 'صافي المشتريات', 'm')];
    var out = months.map(function (m) {
      var s = sales[m] || [m, 0, 0], sNet = s[1] || 0, sCost = s[2] || 0;
      var r = rets[m] || 0, rc = rcost[m] || 0;
      var ns = sNet - r, c = sCost - rc;
      var pNet = pur[m] || 0, prNet = pret[m] || 0;
      return [MONTHS[parseInt(m.slice(5, 7), 10) - 1] + ' ' + m.slice(0, 4), sNet, r, ns, c, ns - c, ns ? (ns - c) * 100.0 / ns : 0, pNet, prNet, pNet - prNet];
    });
    var tot = totals(cols, out, ['s', 'r', 'ns', 'c', 'gp', 'pu', 'pr', 'np'], { mg: ['gp', 'ns', 100.0] });
    var ins = trendInsights(out.map(function (r) { return r[0]; }), out.map(function (r) { return r[5]; }), 'جنيه', 'مجمل الربح', 'شهر');
    if (tot) {
      var diff = tot[9] - tot[4];
      ins.push('صافي المشتريات ' + fmt(tot[9]) + ' جنيه مقابل تكلفة بضاعة مباعة ' + fmt(tot[4]) + ' جنيه: المخزون ' + (diff > 0 ? 'زاد' : 'نقص') + ' بمقدار ' + fmt(Math.abs(diff)) + ' جنيه تقريبًا في هذه الفترة.');
    }
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'bar', x: 0, series: [3, 5, 9], title: 'المبيعات ومجمل الربح وصافي المشتريات' } };
  }

  function purchSeries(db, p, g, label, labFn) {
    var rows = queryObjs(db, 'SELECT ' + g + ' k, COUNT(*) n, SUM(total) t, SUM(disc) d, SUM(net) net, SUM(paid) paid, SUM(remind) rem FROM purch WHERE d BETWEEN ? AND ? GROUP BY k ORDER BY k', [p.from, p.to]);
    var cols = [col('k', label), col('n', 'عدد الفواتير', 'i'), col('t', 'الإجمالي', 'm'), col('d', 'الخصم', 'm'), col('net', 'الصافي', 'm'), col('paid', 'المدفوع', 'm'), col('rem', 'المتبقي', 'm')];
    var out = rows.map(function (r) { return [labFn ? labFn(r.k) : r.k, r.n, r.t, r.d, r.net, r.paid, r.rem]; });
    var tot = totals(cols, out, ['n', 't', 'd', 'net', 'paid', 'rem']);
    var ins = trendInsights(out.map(function (r) { return r[0]; }), out.map(function (r) { return r[4]; }), 'جنيه', 'المشتريات', 'فترة');
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'bar', x: 0, series: [4], title: 'صافي المشتريات' } };
  }

  function r_purch_daily(db, p) { return purchSeries(db, p, 'd', 'اليوم'); }
  function r_purch_monthly(db, p) { return purchSeries(db, p, 'substr(d,1,7)', 'الشهر', function (k) { return MONTHS[parseInt(k.slice(5, 7), 10) - 1] + ' ' + k.slice(0, 4); }); }

  function r_purch_supplier(db, p) {
    var rows = queryObjs(db, "SELECT COALESCE(s.name,'غير محدد') nm, COUNT(*) n, SUM(h.total) t, SUM(h.disc) d, SUM(h.net) net, SUM(h.paid) paid, SUM(h.remind) rem FROM purch h LEFT JOIN suppliers s ON s.supp_id=h.supp_id WHERE h.d BETWEEN ? AND ? GROUP BY nm ORDER BY net DESC", [p.from, p.to]);
    var cols = [col('nm', 'المورد'), col('n', 'عدد الفواتير', 'i'), col('t', 'الإجمالي', 'm'), col('d', 'الخصم', 'm'), col('net', 'الصافي', 'm'), col('paid', 'المدفوع', 'm'), col('rem', 'المتبقي', 'm'), col('share', 'نسبة من المشتريات %', 'p')];
    var tn = rows.reduce(function (s, r) { return s + (r.net || 0); }, 0) || 1;
    var out = rows.map(function (r) { return [r.nm, r.n, r.t, r.d, r.net, r.paid, r.rem, r.net * 100.0 / tn]; });
    var tot = totals(cols, out, ['n', 't', 'd', 'net', 'paid', 'rem', 'share']);
    var ins = concentration(out.map(function (r) { return r[4]; }), 'الموردين');
    if (out.length) ins.unshift('أكبر مورد: ' + out[0][0] + ' بصافي ' + fmt(out[0][4]) + ' جنيه (' + out[0][7].toFixed(1) + '% من المشتريات).');
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'pie', x: 0, series: [4], limit: 8, title: 'توزيع المشتريات على الموردين' } };
  }

  function r_purch_invoices(db, p) {
    var rows = queryObjs(db, "SELECT h.purch_id, h.d, COALESCE(s.name,'') nm, h.inv_num, h.total, h.disc, h.net, h.paid, h.remind FROM purch h LEFT JOIN suppliers s ON s.supp_id=h.supp_id WHERE h.d BETWEEN ? AND ? ORDER BY h.d DESC, h.purch_id DESC LIMIT 5000", [p.from, p.to]);
    var cols = [col('id', 'رقم', 'i'), col('d', 'التاريخ', 'd'), col('s', 'المورد'), col('inv', 'رقم فاتورة المورد'), col('t', 'الإجمالي', 'm'), col('d2', 'الخصم', 'm'), col('n', 'الصافي', 'm'), col('p', 'المدفوع', 'm'), col('r', 'المتبقي', 'm')];
    var out = rows.map(function (r) { return [r.purch_id, r.d, r.nm, r.inv_num || '', r.total, r.disc, r.net, r.paid, r.remind]; });
    return { columns: cols, rows: out, totals: totals(cols, out, ['t', 'd2', 'n', 'p', 'r']), insights: ['عدد فواتير الشراء ' + fmt(out.length) + '.'], chart: null };
  }

  function r_purch_items(db, p) {
    var rows = queryObjs(db, 'SELECT i.name, SUM(l.packs) q, SUM(l.total) t, AVG(l.disp) dp, MAX(l.cost) mx, MIN(l.cost) mn, COUNT(*) n FROM purch_lines l JOIN items i ON i.item_id=l.item_id WHERE l.d BETWEEN ? AND ? GROUP BY i.item_id ORDER BY t DESC LIMIT 500', [p.from, p.to]);
    var cols = [col('name', 'الصنف'), col('q', 'الكمية (عبوات)', 'n'), col('t', 'القيمة', 'm'), col('dp', 'متوسط خصم الشراء %', 'p'), col('mn', 'أقل تكلفة', 'm'), col('mx', 'أعلى تكلفة', 'm'), col('n', 'عدد مرات الشراء', 'i')];
    var out = rows.map(function (r) { return [r.name, r.q, r.t, r.dp, r.mn, r.mx, r.n]; });
    return { columns: cols, rows: out, totals: totals(cols, out, ['q', 't', 'n']), insights: concentration(out.map(function (r) { return r[2]; }), 'أصناف الشراء'), chart: { type: 'hbar', x: 0, series: [2], limit: 12, title: 'أعلى الأصناف شراءً' } };
  }

  function r_price_changes(db, p) {
    var hist = Object.create(null);
    queryAll(db, 'SELECT item_id, d, cost FROM purch_lines WHERE cost>0 ORDER BY item_id, d, purch_id').forEach(function (r) {
      if (!hist[r[0]]) hist[r[0]] = [];
      hist[r[0]].push([r[1], r[2]]);
    });
    var names = Object.create(null);
    queryAll(db, 'SELECT item_id, name FROM items').forEach(function (r) { names[r[0]] = r[1]; });
    var out = [];
    Object.keys(hist).forEach(function (iid) {
      var h = hist[iid];
      if (h.length < 2) return;
      var p1 = h[h.length - 2], p2 = h[h.length - 1];
      var d1 = p1[0], c1 = p1[1], d2 = p2[0], c2 = p2[1];
      if (d2 < p.from || d2 > p.to || c1 <= 0) return;
      var ch = (c2 - c1) * 100.0 / c1;
      if (Math.abs(ch) >= 0.5) out.push([names[iid] || '', d1, c1, d2, c2, c2 - c1, ch]);
    });
    out.sort(function (a, b) { return Math.abs(b[6]) - Math.abs(a[6]); });
    out = out.slice(0, 1000);
    var cols = [col('n', 'الصنف'), col('d1', 'تاريخ الشراء السابق', 'd'), col('c1', 'التكلفة السابقة', 'm'), col('d2', 'تاريخ آخر شراء', 'd'), col('c2', 'آخر تكلفة', 'm'), col('df', 'الفرق', 'm'), col('pc', 'نسبة التغيّر %', 'p')];
    var up = out.filter(function (r) { return r[6] > 0; });
    var ins = [up.length + ' صنفًا ارتفعت تكلفته و' + (out.length - up.length) + ' انخفضت في آخر شراء ضمن الفترة.'];
    if (up.length) ins.push('أكبر ارتفاع: ' + up[0][0] + ' بنسبة ' + up[0][6].toFixed(1) + '% — راجع سعر البيع.');
    return { columns: cols, rows: out, totals: null, insights: ins, chart: { type: 'hbar', x: 0, series: [6], limit: 12, title: 'أكبر تغيّر في تكلفة الشراء %' } };
  }

  function r_pret(db, p) {
    var rows = queryObjs(db, "SELECT COALESCE(s.name,'غير محدد') nm, COUNT(*) n, SUM(h.net) net FROM pret h LEFT JOIN suppliers s ON s.supp_id=h.supp_id WHERE h.d BETWEEN ? AND ? GROUP BY nm ORDER BY net DESC", [p.from, p.to]);
    var cols = [col('nm', 'المورد'), col('n', 'عدد المرتجعات', 'i'), col('net', 'قيمة المرتجع', 'm')];
    var out = rows.map(function (r) { return [r.nm, r.n, r.net]; });
    return { columns: cols, rows: out, totals: totals(cols, out, ['n', 'net']), insights: concentration(out.map(function (r) { return r[2]; }), 'الموردين'), chart: { type: 'pie', x: 0, series: [2], limit: 8, title: 'مرتجعات المشتريات حسب المورد' } };
  }

  function ratesMap(db, asOf, days) {
    days = days || 30;
    var a = addDays(asOf, -(days - 1));
    var m = Object.create(null);
    queryAll(db, 'SELECT item_id, SUM(packs) FROM sales_lines WHERE d BETWEEN ? AND ? GROUP BY item_id', [a, asOf]).forEach(function (r) {
      m[r[0]] = (r[1] || 0) / days;
    });
    return m;
  }

  function r_stock_value(db) {
    var rows = queryObjs(db, "SELECT i.name, COALESCE(c.name,'') cat, i.stock, i.cost, i.price, i.stock*i.cost vc, i.stock*i.price vs FROM items i LEFT JOIN categories c ON c.id=i.categ_id WHERE i.stock>0 AND i.notstock=0 ORDER BY vc DESC LIMIT 3000");
    var cols = [col('name', 'الصنف'), col('cat', 'التصنيف'), col('st', 'الرصيد (عبوات)', 'n'), col('cost', 'التكلفة', 'm'), col('price', 'سعر البيع', 'm'), col('vc', 'قيمة المخزون بالتكلفة', 'm'), col('vs', 'قيمة المخزون بسعر البيع', 'm')];
    var out = rows.map(function (r) { return [r.name, r.cat, r.stock, r.cost, r.price, r.vc, r.vs]; });
    var tot = totals(cols, out, ['st', 'vc', 'vs']);
    var cat = queryAll(db, "SELECT COALESCE(c.name,'غير محدد'), SUM(i.stock*i.cost) FROM items i LEFT JOIN categories c ON c.id=i.categ_id WHERE i.stock>0 GROUP BY 1 ORDER BY 2 DESC");
    var ins = [];
    if (tot) ins.push('قيمة المخزون ' + fmt(tot[5]) + ' جنيه بالتكلفة و' + fmt(tot[6]) + ' جنيه بسعر البيع (ربح كامن ' + fmt(tot[6] - tot[5]) + ' جنيه).');
    ins = ins.concat(concentration(out.map(function (r) { return r[5]; }), 'الأصناف'));
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'pie', data: cat.filter(function (c) { return c[1]; }).map(function (c) { return [c[0], c[1]]; }), limit: 8, title: 'قيمة المخزون حسب التصنيف' } };
  }

  function r_low_stock(db, p) {
    var asOf = metaDates(db)[0];
    var rate = ratesMap(db, asOf, 30);
    var lead = parseFloat(p.days || 7);
    var rows = queryObjs(db, 'SELECT item_id, name, stock, min_lvl, cost, price FROM items WHERE notstock=0 AND susp_p=0');
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var rt = rate[r.item_id] || 0;
      if (rt <= 0) continue;
      var cov = r.stock / rt;
      if (cov < lead || (r.min_lvl && r.stock <= r.min_lvl)) {
        out.push([r.name, r.stock, rt * 30, rt, cov, r.min_lvl || 0, Math.max(rt * lead * 1.2 - r.stock, 0) * r.cost]);
      }
    }
    out.sort(function (a, b) { return a[4] - b[4]; });
    out = out.slice(0, 1500);
    var cols = [col('n', 'الصنف'), col('st', 'الرصيد الحالي', 'n'), col('m30', 'مبيع آخر 30 يوم', 'n'), col('r', 'المعدل اليومي', 'n'), col('cov', 'يغطي كم يوم', 'n'), col('mn', 'الحد الأدنى', 'n'), col('est', 'تكلفة تقديرية للتغطية', 'm')];
    var z = out.filter(function (r) { return r[1] <= 0; }).length;
    var ins = [out.length + ' صنفًا مرصدته أقل من ' + lead + ' أيام بيع، منها ' + z + ' نفدت تمامًا.'];
    return { columns: cols, rows: out, totals: totals(cols, out, ['est']), insights: ins, extra: [{ key: 'days', label: 'أيام التغطية المطلوبة', default: 7 }], chart: { type: 'hbar', x: 0, series: [2], limit: 12, title: 'أكثر الأصناف المهددة بالنفاد (مبيع 30 يوم)' } };
  }

  function r_expiry(db, p) {
    var asOf = metaDates(db)[0];
    var days = parseInt(p.days || 180, 10);
    var lim = addDays(asOf, days);
    var rows = queryObjs(db, 'SELECT i.name, b.batch, b.expiry, b.packs, i.cost, b.packs*i.cost v FROM batches b JOIN items i ON i.item_id=b.item_id WHERE b.expiry IS NOT NULL AND b.expiry <= ? AND b.packs>0 ORDER BY b.expiry LIMIT 3000', [lim]);
    var cols = [col('n', 'الصنف'), col('b', 'التشغيلة'), col('e', 'تاريخ الانتهاء', 'd'), col('left', 'متبقي (يوم)', 'i'), col('q', 'الكمية (عبوات)', 'n'), col('c', 'التكلفة', 'm'), col('v', 'القيمة بالتكلفة', 'm'), col('st', 'الحالة')];
    var out = rows.map(function (r) {
      var left = diffDays(r.expiry, asOf);
      var st = left < 0 ? 'منتهي' : (left <= 30 ? 'خلال 30 يوم' : (left <= 90 ? 'خلال 90 يوم' : 'قريب'));
      return [r.name, r.batch || '', r.expiry, left, r.packs, r.cost, r.v, st];
    });
    var exp = out.filter(function (r) { return r[3] < 0; });
    var soon = out.filter(function (r) { return r[3] >= 0 && r[3] <= 90; });
    var expSum = exp.reduce(function (s, r) { return s + r[6]; }, 0);
    var soonSum = soon.reduce(function (s, r) { return s + r[6]; }, 0);
    var ins = ['قيمة الأصناف المنتهية بالتكلفة ' + fmt(expSum) + ' جنيه (' + exp.length + ' تشغيلة)، وخلال 90 يومًا ' + fmt(soonSum) + ' جنيه (' + soon.length + ' تشغيلة).'];
    if (exp.length) ins.push('أولوية: اعمل مرتجع/جرد للمنتهي، ثم صرّف القريب بعروض أو تحويل بين الفروع.');
    var byM = Object.create(null);
    out.forEach(function (r) {
      var k = r[3] >= 0 ? r[2].slice(0, 7) : 'منتهي';
      byM[k] = (byM[k] || 0) + r[6];
    });
    var keys = Object.keys(byM).sort(function (a, b) {
      var ka = a === 'منتهي' ? '0' : a, kb = b === 'منتهي' ? '0' : b;
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });
    return { columns: cols, rows: out, totals: totals(cols, out, ['q', 'v']), insights: ins, extra: [{ key: 'days', label: 'خلال كم يوم', default: 180 }], chart: { type: 'bar', data: keys.map(function (k) { return [k, byM[k]]; }), title: 'قيمة الأصناف حسب شهر الانتهاء' } };
  }

  function r_dead_stock(db, p) {
    var asOf = metaDates(db)[0];
    var days = parseInt(p.days || 90, 10);
    var since = addDays(asOf, -days);
    var sold = Object.create(null);
    queryAll(db, 'SELECT item_id, MAX(d) FROM sales_lines GROUP BY item_id').forEach(function (r) { sold[r[0]] = r[1]; });
    var rows = queryObjs(db, 'SELECT item_id, name, stock, cost, stock*cost v FROM items WHERE stock>0 AND notstock=0 ORDER BY v DESC');
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var ls = sold[r.item_id];
      if (!ls || ls < since) {
        out.push([r.name, r.stock, r.cost, r.v, ls || 'لم يُبع', ls ? diffDays(asOf, ls) : null]);
      }
    }
    out = out.slice(0, 2000);
    var cols = [col('n', 'الصنف'), col('st', 'الرصيد', 'n'), col('c', 'التكلفة', 'm'), col('v', 'قيمة راكدة', 'm'), col('ls', 'آخر بيع'), col('dd', 'منذ (يوم)', 'i')];
    var tv = out.reduce(function (s, r) { return s + r[3]; }, 0);
    var allv = queryAll(db, 'SELECT SUM(stock*cost) FROM items WHERE stock>0')[0][0] || 1;
    var ins = [out.length + ' صنفًا راكدًا (بلا بيع منذ ' + days + ' يومًا) قيمتها ' + fmt(tv) + ' جنيه = ' + (tv * 100.0 / allv).toFixed(1) + '% من المخزون.'];
    ins = ins.concat(concentration(out.map(function (r) { return r[3]; }), 'الأصناف الراكدة'));
    return { columns: cols, rows: out, totals: totals(cols, out, ['st', 'v']), insights: ins, extra: [{ key: 'days', label: 'بدون بيع منذ (يوم)', default: 90 }], chart: { type: 'hbar', x: 0, series: [3], limit: 12, title: 'أعلى قيمة راكدة' } };
  }

  function r_abc(db, p) {
    var rows = queryObjs(db, 'SELECT i.name, SUM(l.revenue) rev, SUM(l.revenue-l.cost) pr, SUM(l.packs) q FROM sales_lines l JOIN items i ON i.item_id=l.item_id WHERE l.d BETWEEN ? AND ? GROUP BY i.item_id ORDER BY rev DESC', [p.from, p.to]);
    var tot = rows.reduce(function (s, r) { return s + (r.rev || 0); }, 0) || 1;
    var acc = 0, out = [], cnt = { A: 0, B: 0, C: 0 }, val = { A: 0, B: 0, C: 0 };
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var before = acc;
      acc += (r.rev || 0);
      var c = before < 0.8 * tot ? 'A' : (before < 0.95 * tot ? 'B' : 'C');
      cnt[c]++; val[c] += (r.rev || 0);
      out.push([r.name, r.q, r.rev, r.pr, (r.rev || 0) * 100.0 / tot, acc * 100.0 / tot, c]);
    }
    var cols = [col('n', 'الصنف'), col('q', 'الكمية', 'n'), col('r', 'المبيعات', 'm'), col('pr', 'الربح', 'm'), col('s', 'النسبة %', 'p'), col('cs', 'النسبة التراكمية %', 'p'), col('c', 'الفئة')];
    var ins = [
      'فئة A: ' + cnt.A + ' صنفًا فقط (' + (cnt.A * 100.0 / Math.max(out.length, 1)).toFixed(1) + '% من الأصناف المباعة) تحقق ' + (val.A * 100.0 / tot).toFixed(0) + '% من المبيعات — لا يجوز أن تنفد.',
      'فئة B: ' + cnt.B + ' صنفًا (' + (val.B * 100.0 / tot).toFixed(0) + '% من المبيعات)، فئة C: ' + cnt.C + ' صنفًا (' + (val.C * 100.0 / tot).toFixed(0) + '%) — يكفيها طلب أقل تكرارًا.'
    ];
    return { columns: cols, rows: out.slice(0, 3000), totals: null, insights: ins, chart: { type: 'pie', data: [['A (' + cnt.A + ')', val.A], ['B (' + cnt.B + ')', val.B], ['C (' + cnt.C + ')', val.C]], title: 'مبيعات الفئات (عدد الأصناف بين القوسين)' } };
  }

  function r_turnover(db, p) {
    var rows = queryObjs(db, 'SELECT i.name, i.stock, i.cost, COALESCE(s.q,0) q, COALESCE(s.c,0) c FROM items i LEFT JOIN (SELECT item_id, SUM(packs) q, SUM(cost) c FROM sales_lines WHERE d BETWEEN ? AND ? GROUP BY item_id) s ON s.item_id=i.item_id WHERE (i.stock>0 OR s.q>0) AND i.notstock=0', [p.from, p.to]);
    var n = diffDays(p.to, p.from) + 1;
    var out = [], totCost = 0, totStock = 0;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var sv = r.stock * r.cost;
      totCost += r.c; totStock += sv;
      var rate = r.q / n;
      var turns = sv > 0 ? (r.c / sv) : null;
      var cover = rate > 0 ? (r.stock / rate) : null;
      out.push([r.name, r.stock, sv, r.q, rate, cover, turns]);
    }
    out.sort(function (a, b) {
      if ((a[5] == null) !== (b[5] == null)) return a[5] == null ? 1 : -1;
      return (b[5] || 0) - (a[5] || 0);
    });
    out = out.filter(function (r) { return r[2] > 0; }).slice(0, 2000);
    var cols = [col('n', 'الصنف'), col('st', 'الرصيد', 'n'), col('sv', 'قيمة المخزون', 'm'), col('q', 'مبيع الفترة', 'n'), col('r', 'المعدل اليومي', 'n'), col('cov', 'أيام التغطية', 'n'), col('t', 'معدل الدوران', 'n')];
    var over = out.filter(function (r) { return r[5] != null && r[5] > 180; });
    var ins = [over.length + ' صنفًا مخزونه يكفي أكثر من 180 يومًا (قيمة ' + fmt(over.reduce(function (s, r) { return s + r[2]; }, 0)) + ' جنيه) — تجنّب إعادة طلبها.'];
    if (totStock > 0) {
      ins.push('معدل دوران المخزون الإجمالي خلال الفترة: ' + (totCost / totStock).toFixed(2) + ' مرة (' + (totCost ? (n * totStock / totCost).toFixed(0) : '0') + ' يومًا لدوران كامل تقريبًا).');
    }
    return { columns: cols, rows: out, totals: totals(cols, out, ['st', 'sv', 'q']), insights: ins, chart: { type: 'hbar', x: 0, series: [2], limit: 12, title: 'أعلى قيمة مخزون (راجع أيام التغطية)' } };
  }

  function r_negative(db) {
    var rows = queryObjs(db, 'SELECT name, stock, cost FROM items WHERE stock<0 ORDER BY stock');
    var cols = [col('n', 'الصنف'), col('s', 'الرصيد', 'n'), col('c', 'التكلفة', 'm')];
    var out = rows.map(function (r) { return [r.name, r.stock, r.cost]; });
    return { columns: cols, rows: out, totals: null, insights: [!out.length ? 'لا توجد أصناف برصيد سالب — ممتاز.' : out.length + ' صنفًا برصيد سالب يحتاج جردًا وتسوية.'], chart: null };
  }

  function r_trial(db) {
    var rows = queryObjs(db, "SELECT code, name, type, debit, credit, balance FROM accounts WHERE name IS NOT NULL AND name!='' ORDER BY CAST(substr(code,1,1) AS INT), code");
    var cols = [col('c', 'الكود'), col('n', 'الحساب'), col('t', 'الطبيعة'), col('d', 'مدين', 'm'), col('cr', 'دائن', 'm'), col('b', 'الرصيد', 'm')];
    var out = rows.map(function (r) { return [r.code, r.name, r.type === 1 ? 'مدين' : 'دائن', r.debit, r.credit, r.balance]; });
    return { columns: cols, rows: out, totals: null, insights: ['الأرصدة معروضة كما هي مخزنة في النظام القديم (Weconst) دون إعادة احتساب.'], chart: { type: 'hbar', x: 1, series: [5], limit: 10, title: 'أكبر الحسابات رصيدًا' } };
  }

  function r_supplier_bal(db) {
    var rows = queryObjs(db, 'SELECT s.name, s.tel, s.mobil, s.debit, s.credit, s.balance, COALESCE(x.n,0) n, COALESCE(x.net,0) net, x.last FROM suppliers s LEFT JOIN (SELECT supp_id, COUNT(*) n, SUM(net) net, MAX(d) last FROM purch GROUP BY supp_id) x ON x.supp_id=s.supp_id ORDER BY ABS(s.balance) DESC');
    var cols = [col('n', 'المورد'), col('t', 'التليفون'), col('d', 'مدين', 'm'), col('c', 'دائن', 'm'), col('b', 'الرصيد', 'm'), col('pn', 'عدد فواتير الشراء', 'i'), col('pt', 'إجمالي المشتريات', 'm'), col('l', 'آخر شراء', 'd')];
    var out = rows.map(function (r) { return [r.name, r.mobil || r.tel || '', r.debit, r.credit, r.balance, r.n, r.net, r.last || '']; });
    var tot = totals(cols, out, ['d', 'c', 'b', 'pn', 'pt']);
    var ins = [tot ? ('إجمالي أرصدة الموردين ' + fmt(tot[4]) + ' جنيه.') : ''].concat(concentration(out.map(function (r) { return Math.abs(r[4]); }), 'الموردين'));
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'hbar', x: 0, series: [4], limit: 10, title: 'أكبر أرصدة الموردين' } };
  }

  function r_client_bal(db) {
    var rows = queryObjs(db, 'SELECT name, mobil, tel, debit, credit, balance FROM clients ORDER BY ABS(balance) DESC');
    var cols = [col('n', 'العميل'), col('t', 'التليفون'), col('d', 'مدين', 'm'), col('c', 'دائن', 'm'), col('b', 'الرصيد', 'm')];
    var out = rows.map(function (r) { return [r.name, r.mobil || r.tel || '', r.debit, r.credit, r.balance]; });
    return { columns: cols, rows: out, totals: totals(cols, out, ['d', 'c', 'b']), insights: ['عدد العملاء المسجلين ' + out.length + '.'], chart: { type: 'hbar', x: 0, series: [4], limit: 10, title: 'أكبر أرصدة العملاء' } };
  }

  function r_shifts(db, p) {
    var users = Object.create(null);
    queryAll(db, 'SELECT id, name FROM users').forEach(function (r) { users[r[0]] = r[1]; });
    var rows = queryObjs(db, 'SELECT * FROM shifts WHERE substr(sdate,1,10) BETWEEN ? AND ? ORDER BY shift_id DESC LIMIT 3000', [p.from, p.to]);
    var cols = [col('id', 'الوردية', 'i'), col('u', 'الكاشير'), col('s', 'البداية'), col('e', 'النهاية'), col('o', 'رصيد الافتتاح', 'm'), col('sa', 'المبيعات', 'm'), col('cr', 'آجل', 'm'), col('rt', 'مرتجع', 'm'), col('ti', 'وارد', 'm'), col('to', 'منصرف', 'm'), col('n', 'الصافي', 'm'), col('cl', 'الإقفال الفعلي', 'm'), col('df', 'العجز/الزيادة', 'm')];
    var out = rows.map(function (r) { return [r.shift_id, users[r.user_id] || '', r.sdate, r.edate, r.opening, r.sales, r.credits, r.salesr, r.transin, r.transout, r.net, r.closing, r.remind]; });
    var tot = totals(cols, out, ['o', 'sa', 'cr', 'rt', 'ti', 'to', 'n', 'cl', 'df']);
    var bad = out.filter(function (r) { return r[12] && Math.abs(r[12]) >= 5; });
    var ins = [];
    if (out.length) {
      var diffSum = bad.reduce(function (s, r) { return s + r[12]; }, 0);
      ins.push('عدد الورديات ' + out.length + '، منها ' + bad.length + ' وردية بفرق نقدية لا يقل عن 5 جنيه (إجمالي الفروق ' + fmt(diffSum) + ' جنيه).');
    }
    return { columns: cols, rows: out, totals: tot, insights: ins, chart: { type: 'bar', x: 0, series: [5], title: 'مبيعات الورديات', limit: 40 } };
  }

  var REPORTS = [
    ['sales_daily', 'المبيعات', 'المبيعات اليومية', '📅', 'range', r_sales_daily],
    ['sales_weekly', 'المبيعات', 'المبيعات الأسبوعية', '🗓️', 'range', r_sales_weekly],
    ['sales_monthly', 'المبيعات', 'المبيعات الشهرية', '📆', 'range', r_sales_monthly],
    ['sales_hourly', 'المبيعات', 'المبيعات حسب الساعة', '🕒', 'range', r_sales_hourly],
    ['sales_weekday', 'المبيعات', 'المبيعات حسب أيام الأسبوع', '📊', 'range', r_sales_weekday],
    ['sales_user', 'المبيعات', 'المبيعات حسب الكاشير', '👤', 'range', r_sales_user],
    ['sales_shift', 'المبيعات', 'المبيعات حسب الوردية', '🔁', 'range', r_sales_shift],
    ['sales_type', 'المبيعات', 'نقدي مقابل آجل', '💳', 'range', r_sales_type],
    ['invoices', 'المبيعات', 'سجل فواتير البيع', '🧾', 'range', r_invoices],
    ['top_qty', 'الأصناف', 'الأعلى مبيعًا (كمية)', '🔥', 'range', r_top_qty],
    ['top_value', 'الأصناف', 'الأعلى مبيعًا (قيمة)', '💰', 'range', r_top_value],
    ['top_profit', 'الأصناف', 'الأعلى ربحًا', '🏆', 'range', r_top_profit],
    ['by_category', 'الأصناف', 'المبيعات حسب التصنيف', '🗂️', 'range', r_by_category],
    ['by_form', 'الأصناف', 'المبيعات حسب الشكل الدوائي', '💊', 'range', r_by_form],
    ['by_manu', 'الأصناف', 'المبيعات حسب الشركة', '🏭', 'range', r_by_manu],
    ['abc', 'الأصناف', 'تحليل ABC (باريتو)', '🎯', 'range', r_abc],
    ['sales_returns', 'المبيعات', 'مرتجعات المشتريات', '↩️', 'range', r_sales_returns],
    ['pnl', 'الحسابات', 'الأرباح والخسائر الشهرية', '📈', 'range', r_pnl],
    ['purch_daily', 'المشتريات', 'المشتريات اليومية', '🛒', 'range', r_purch_daily],
    ['purch_monthly', 'المشتريات', 'المشتريات الشهرية', '📦', 'range', r_purch_monthly],
    ['purch_supplier', 'المشتريات', 'المشتريات حسب المورد', '🚚', 'range', r_purch_supplier],
    ['purch_invoices', 'المشتريات', 'سجل فواتير الشراء', '📑', 'range', r_purch_invoices],
    ['purch_items', 'المشتريات', 'أصناف المشتريات', '🧪', 'range', r_purch_items],
    ['price_changes', 'المشتريات', 'تغيّر أسعار الشراء', '💹', 'range', r_price_changes],
    ['pret', 'المشتريات', 'مرتجعات المشتريات', '🔙', 'range', r_pret],
    ['stock_value', 'المخزون', 'تقييم المخزون', '🏬', 'none', r_stock_value],
    ['low_stock', 'المخزون', 'نواقص ومهدد بالنفاد', '⚠️', 'none', r_low_stock],
    ['expiry', 'المخزون', 'الصلاحية والمنتهي', '⏳', 'none', r_expiry],
    ['dead_stock', 'المخزون', 'المخزون الراكد', '🧊', 'none', r_dead_stock],
    ['turnover', 'المخزون', 'دوران المخزون وأيام التغطية', '🔄', 'range', r_turnover],
    ['negative', 'المخزون', 'أرصدة سالبة', '➖', 'none', r_negative],
    ['trial', 'الحسابات', 'ميزان المراجعة (من النظام القديم)', '⚖️', 'none', r_trial],
    ['supplier_bal', 'الحسابات', 'أرصدة الموردين', '🏦', 'none', r_supplier_bal],
    ['client_bal', 'الحسابات', 'أرصدة العملاء', '👥', 'none', r_client_bal],
    ['shifts', 'الحسابات', 'الورديات والخزينة', '🗄️', 'range', r_shifts]
  ];
  // Fix sales_returns title to match original
  REPORTS[16][2] = 'مرتجعات المبيعات';

  var BY_ID = Object.create(null);
  REPORTS.forEach(function (r) { BY_ID[r[0]] = r; });

  function catalog() {
    return REPORTS.map(function (r) {
      return { id: r[0], group: r[1], title: r[2], icon: r[3], params: r[4] };
    });
  }

  function run(db, rid, p) {
    var r = BY_ID[rid];
    if (!r) throw new Error('Unknown report: ' + rid);
    var res = r[5](db, p);
    res.id = rid;
    res.title = r[2];
    res.icon = r[3];
    res.params = r[4];
    res.from = p.from;
    res.to = p.to;
    res.insights = (res.insights || []).filter(Boolean);
    if (!res.extra) res.extra = [];
    return res;
  }

  global.PharmacyReports = {
    MONTHS: MONTHS,
    WD: WD,
    metaDates: metaDates,
    catalog: catalog,
    run: run
  };
})(window);
