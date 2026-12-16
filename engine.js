/* محرك الطلبية الذكية — نسخة الويب (بدون خادم) */
(function (global) {
  'use strict';

  var DEFAULT_W = { w7: 0.10, w28: 0.35, w90: 0.55 };
  var Z = { '0.8': 0.84, '0.80': 0.84, '0.85': 1.04, '0.9': 1.28, '0.90': 1.28, '0.95': 1.65, '0.975': 1.96, '0.99': 2.33 };

  function parseDate(s) {
    return new Date(Date.UTC(parseInt(s.slice(0, 4), 10), parseInt(s.slice(5, 7), 10) - 1, parseInt(s.slice(8, 10), 10)));
  }

  function isoDate(d) {
    return d.toISOString().slice(0, 10);
  }

  function addDays(s, n) {
    var d = parseDate(s);
    d.setUTCDate(d.getUTCDate() + n);
    return isoDate(d);
  }

  function diffDays(aStr, bStr) {
    return Math.round((parseDate(aStr) - parseDate(bStr)) / 86400000);
  }

  // Python weekday(): Monday=0 .. Sunday=6; JS getUTCDay(): Sunday=0 .. Saturday=6
  function pyWeekday(d) {
    return (d.getUTCDay() + 6) % 7;
  }

  function queryAll(db, sql, params) {
    var stmt = db.prepare(sql);
    if (params && params.length) stmt.bind(params);
    var rows = [];
    while (stmt.step()) rows.push(stmt.get());
    stmt.free();
    return rows;
  }

  function queryObjs(db, sql, params) {
    var stmt = db.prepare(sql);
    if (params && params.length) stmt.bind(params);
    var rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  }

  function loadSeries(db, asOf, back) {
    back = back || 365;
    var start = addDays(asOf, -back);
    var n = back + 1;
    var ser = Object.create(null);
    var rows = queryAll(db, 'SELECT item_id, d, SUM(packs) FROM sales_lines WHERE d BETWEEN ? AND ? GROUP BY item_id, d', [start, asOf]);
    for (var i = 0; i < rows.length; i++) {
      var iid = rows[i][0], d = rows[i][1], q = rows[i][2] || 0;
      var idx = diffDays(d, start);
      if (idx < 0 || idx >= n) continue;
      var a = ser[iid];
      if (!a) {
        a = ser[iid] = new Float64Array(n);
      }
      a[idx] += q;
    }
    return ser;
  }

  function weekdayFactors(db, asOf, weeks) {
    weeks = weeks || 26;
    var start = addDays(asOf, -(weeks * 7 - 1));
    var tot = [0, 0, 0, 0, 0, 0, 0];
    var cnt = [0, 0, 0, 0, 0, 0, 0];
    var days = Object.create(null);
    var rows = queryAll(db, 'SELECT d, SUM(net) FROM sales WHERE d BETWEEN ? AND ? GROUP BY d', [start, asOf]);
    for (var i = 0; i < rows.length; i++) {
      days[rows[i][0]] = rows[i][1] || 0;
    }
    var cur = parseDate(start);
    for (var j = 0; j < weeks * 7; j++) {
      var k = isoDate(cur);
      var w = pyWeekday(cur);
      if (days[k] !== undefined) {
        tot[w] += days[k];
        cnt[w] += 1;
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    var avg = [];
    var sumAvg = 0;
    for (var m = 0; m < 7; m++) {
      var v = cnt[m] ? tot[m] / cnt[m] : 0;
      avg.push(v);
      sumAvg += v;
    }
    var mean = sumAvg ? sumAvg / 7.0 : 1.0;
    return avg.map(function (x) { return (mean && x) ? (x / mean) : 1.0; });
  }

  function rateAt(a, t, w, minDays) {
    w = w || DEFAULT_W;
    minDays = minDays || 14;
    var first = null;
    var lo = Math.max(0, t - 364);
    for (var i = lo; i <= t; i++) {
      if (a[i] > 0) { first = i; break; }
    }
    if (first === null) return [0.0, 0.0, {}];
    var age = t - first + 1;
    function win(k) {
      var k2 = Math.min(k, t + 1);
      var eff = Math.max(Math.min(k2, age), minDays);
      eff = k2 >= minDays ? Math.min(eff, k2) : minDays;
      var s = 0;
      for (var j = t - k2 + 1; j <= t; j++) s += a[j];
      return s / Math.max(eff, 1);
    }
    var r7 = win(7), r28 = win(28), r90 = win(90);
    var r = w.w7 * r7 + w.w28 * r28 + w.w90 * r90;
    return [r, win(180), { r7: r7, r28: r28, r90: r90 }];
  }

  function sigmaAt(a, t, k) {
    k = k || 90;
    var lo = Math.max(0, t - k + 1);
    var n = t - lo + 1;
    if (n < 2) return 0.0;
    var s = 0;
    for (var i = lo; i <= t; i++) s += a[i];
    var m = s / n;
    var sq = 0;
    for (var j = lo; j <= t; j++) {
      var d = a[j] - m;
      sq += d * d;
    }
    return Math.sqrt(sq / (n - 1));
  }

  function classify(saleDays90) {
    if (saleDays90 >= 30) return 'سريع';
    if (saleDays90 >= 10) return 'متوسط';
    if (saleDays90 >= 3) return 'بطيء';
    return 'نادر';
  }

  function smartOrder(db, asOf, opts) {
    opts = opts || {};
    var selDays = opts.sel_days != null ? opts.sel_days : 3;
    var coverDays = opts.cover_days != null ? opts.cover_days : 7;
    var leadDays = opts.lead_days != null ? opts.lead_days : 1;
    var service = opts.service != null ? opts.service : 0.95;
    var supplierId = opts.supplier_id || null;
    var onlySelected = opts.only_selected !== undefined ? opts.only_selected : true;
    var minSaleDays = opts.min_sale_days != null ? opts.min_sale_days : 1;
    var w = opts.w || DEFAULT_W;

    var back = 365;
    var ser = loadSeries(db, asOf, back);
    var t = back;
    var end = parseDate(asOf);
    var wf = weekdayFactors(db, asOf);
    var z = Z[String(service)] || 1.65;
    var H = coverDays + leadDays;
    var wkSum = 0;
    for (var i = 1; i <= H; i++) {
      var d = new Date(end.getTime());
      d.setUTCDate(d.getUTCDate() + i);
      wkSum += wf[pyWeekday(d)];
    }
    var wk = wkSum / H;

    var items = Object.create(null);
    var itemRows = queryObjs(db, 'SELECT item_id, name, uperp, price, cost, stock, min_lvl, max_lvl, susp_p, form_id, manu_id, notstock FROM items');
    for (var j = 0; j < itemRows.length; j++) {
      items[itemRows[j].item_id] = itemRows[j];
    }

    var last = Object.create(null);
    var pRows = queryAll(db, 'SELECT item_id, supp_id, cost, d FROM purch_lines ORDER BY d, purch_id');
    for (var p = 0; p < pRows.length; p++) {
      last[pRows[p][0]] = [pRows[p][1], pRows[p][2], pRows[p][3]];
    }

    var mainSup = Object.create(null);
    var msRows = queryAll(db, 'SELECT item_id, supp_id FROM item_supp WHERE main=1');
    for (var m = 0; m < msRows.length; m++) {
      mainSup[msRows[m][0]] = msRows[m][1];
    }

    var supName = Object.create(null);
    var sRows = queryAll(db, 'SELECT supp_id, name FROM suppliers');
    for (var s = 0; s < sRows.length; s++) {
      supName[sRows[s][0]] = sRows[s][1];
    }

    var expired = Object.create(null);
    var eRows = queryAll(db, 'SELECT item_id, SUM(packs) q FROM batches WHERE expiry IS NOT NULL AND expiry < ? GROUP BY item_id', [asOf]);
    for (var e = 0; e < eRows.length; e++) {
      expired[eRows[e][0]] = eRows[e][1] || 0;
    }

    var selStart = t - selDays + 1;
    var out = [];
    var keys = Object.keys(ser);
    for (var k = 0; k < keys.length; k++) {
      var iid = parseInt(keys[k], 10);
      var a = ser[iid];
      var it = items[iid];
      if (!it || it.notstock) continue;

      var soldSel = 0;
      for (var si = Math.max(0, selStart); si <= t; si++) soldSel += a[si];
      if (onlySelected && soldSel <= 0) continue;

      var saleDays90 = 0;
      for (var d90 = t - 89; d90 <= t; d90++) {
        if (a[d90] > 0) saleDays90++;
      }
      if (saleDays90 < minSaleDays && soldSel <= 0) continue;

      var rtRes = rateAt(a, t, w);
      var r = rtRes[0], parts = rtRes[2];
      var sg = sigmaAt(a, t);
      var demand = r * H * wk;
      var L = H;
      var safety = z * Math.max(sg * Math.sqrt(L), Math.sqrt(Math.max(demand, 0.0)));
      safety = Math.min(safety, demand + 1.0);

      var stock = it.stock || 0.0;
      var expQ = Math.min(expired[iid] || 0.0, Math.max(stock, 0.0));
      var avail = Math.max(stock - expQ, 0.0);
      var target = demand + safety;
      var floorMin = it.min_lvl || 0.0;
      target = floorMin > 0 ? Math.max(target, floorMin) : target;
      var need = target - avail;
      var cls = classify(saleDays90);
      var qty = 0;
      var note = '';
      if (need > 1e-9) qty = Math.ceil(need - 0.05);
      if (cls === 'نادر') {
        if (avail <= 0 && soldSel > 0) {
          qty = 1; note = 'صنف نادر البيع — طلب اختياري';
        } else {
          qty = 0;
        }
      }
      var mx = it.max_lvl || 0;
      if (mx > 0 && avail + qty > mx) {
        qty = Math.max(Math.trunc(mx - avail), 0);
        if (qty === 0) note = 'وصل للحد الأقصى المحدد للصنف';
      }
      if (it.susp_p) {
        qty = 0; note = 'الصنف موقوف شراء';
      }
      var rate = r;
      var cover = rate > 1e-9 ? (avail / rate) : 999.0;
      var pr, prl;
      if (qty > 0 && cls === 'نادر') {
        pr = 4; prl = 'اختياري';
      } else if (qty > 0 && cover < leadDays) {
        if (cls === 'سريع' || cls === 'متوسط') { pr = 1; prl = 'عاجل'; }
        else { pr = 2; prl = 'مهم'; }
      } else if (qty > 0 && cover < coverDays / 2.0) {
        pr = 2; prl = 'مهم';
      } else if (qty > 0) {
        pr = 3; prl = 'عادي';
      } else {
        pr = 5; prl = 'لا يحتاج';
      }

      var lp = last[iid];
      var sid = (lp ? lp[0] : null) || mainSup[iid] || null;
      if (supplierId && sid !== supplierId) continue;
      var cost = (lp && lp[1] ? lp[1] : null) || it.cost || 0.0;

      var w7Sum = 0;
      for (var x7 = t - 6; x7 <= t; x7++) w7Sum += a[x7];
      var m30Sum = 0;
      for (var x30 = t - 29; x30 <= t; x30++) m30Sum += a[x30];

      out.push({
        item_id: iid,
        name: it.name,
        supplier_id: sid,
        supplier: supName[sid] || 'بدون مورد',
        stock: Math.round(stock * 100) / 100,
        expired: Math.round(expQ * 100) / 100,
        sold_sel: Math.round(soldSel * 100) / 100,
        w7: Math.round(w7Sum * 100) / 100,
        w_avg: Math.round((parts.r28 || 0) * 7 * 100) / 100,
        m_avg: Math.round(m30Sum * 100) / 100,
        rate: Math.round(rate * 1000) / 1000,
        cover: cover < 999 ? Math.round(cover * 10) / 10 : null,
        cls: cls,
        demand: Math.round(demand * 100) / 100,
        safety: Math.round(safety * 100) / 100,
        qty: qty,
        cost: Math.round(cost * 100) / 100,
        value: Math.round(qty * cost * 100) / 100,
        prio: pr,
        prio_label: prl,
        last_buy: lp ? lp[2] : '',
        note: note,
        price: it.price
      });
    }

    out.sort(function (a, b) {
      if (a.prio !== b.prio) return a.prio - b.prio;
      if (a.supplier !== b.supplier) return a.supplier < b.supplier ? -1 : 1;
      return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0);
    });

    var needItems = out.filter(function (o) { return o.qty > 0; });
    var supSet = Object.create(null);
    var totalVal = 0, urgent = 0, important = 0;
    for (var n = 0; n < needItems.length; n++) {
      var o = needItems[n];
      totalVal += o.value;
      if (o.prio === 1) urgent++;
      if (o.prio === 2) important++;
      supSet[String(o.supplier_id)] = true;
    }

    var summary = {
      as_of: asOf,
      candidates: out.length,
      to_order: needItems.length,
      total_value: Math.round(totalVal * 100) / 100,
      urgent: urgent,
      important: important,
      suppliers: Object.keys(supSet).length,
      weekday_factor: Math.round(wk * 1000) / 1000
    };
    return [out, summary];
  }

  global.PharmacyEngine = {
    parseDate: parseDate,
    isoDate: isoDate,
    addDays: addDays,
    diffDays: diffDays,
    pyWeekday: pyWeekday,
    queryAll: queryAll,
    queryObjs: queryObjs,
    smartOrder: smartOrder
  };
})(window);
