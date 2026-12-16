/* مكتبة رسوم بيانية خفيفة (Canvas) — بدون إنترنت وبدون أي اعتماديات */
(function () {
  var NF = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  var NF2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function pal() { var a = []; for (var i = 1; i <= 8; i++) a.push(css('--c' + i)); return a; }
  function short(v) {
    var a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K';
    return NF2.format(v);
  }
  function niceMax(m) {
    if (m <= 0) return 4;
    var raw = m / 4, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p * 4;
  }
  function isAr(s) { return /[\u0600-\u06FF]/.test(s); }
  function txt(ctx, s, x, y) { var d = ctx.direction; ctx.direction = isAr(s) ? 'rtl' : 'ltr'; ctx.fillText(s, x, y); ctx.direction = d; }
  function trunc(ctx, s, w) {
    s = String(s);
    if (ctx.measureText(s).width <= w) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > w) s = s.slice(0, -1);
    return s + '…';
  }

  function Chart(canvas, spec) {
    this.c = canvas; this.spec = spec; this.hover = -1;
    var self = this, host = canvas.parentElement;
    host.style.position = 'relative';
    this.tip = document.createElement('div'); this.tip.className = 'ctip'; host.appendChild(this.tip);
    canvas.addEventListener('mousemove', function (e) { self.onMove(e); });
    canvas.addEventListener('mouseleave', function () { self.hover = -1; self.tip.style.display = 'none'; self.draw(); });
    if (window.ResizeObserver) { this.ro = new ResizeObserver(function () { self.draw(); }); this.ro.observe(host); }
    this.draw();
  }
  Chart.prototype.destroy = function () { if (this.ro) this.ro.disconnect(); if (this.tip.parentNode) this.tip.parentNode.removeChild(this.tip); };
  Chart.prototype.setup = function () {
    var host = this.c.parentElement, dpr = window.devicePixelRatio || 1;
    var w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return null;
    this.c.width = w * dpr; this.c.height = h * dpr; this.c.style.width = w + 'px'; this.c.style.height = h + 'px';
    var ctx = this.c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = w; this.H = h; this.ctx = ctx;
    this.fg = css('--text'); this.muted = css('--muted'); this.grid = css('--line'); this.font = css('--font') || 'Tahoma';
    this.colors = pal();
    ctx.font = '12px ' + this.font; ctx.direction = 'rtl';
    return ctx;
  };
  Chart.prototype.draw = function () {
    var ctx = this.setup(); if (!ctx) return;
    ctx.clearRect(0, 0, this.W, this.H);
    var t = this.spec.type;
    if (!this.spec.labels || !this.spec.labels.length) { ctx.fillStyle = this.muted; ctx.textAlign = 'center'; ctx.fillText('لا توجد بيانات للرسم', this.W / 2, this.H / 2); return; }
    if (t === 'pie') this.pie(ctx); else if (t === 'hbar') this.hbar(ctx); else this.xy(ctx, t);
  };
  Chart.prototype.xy = function (ctx, type) {
    var S = this.spec.series, L = this.spec.labels, n = L.length;
    var pl = 52, pr = 12, pt = 14, pb = 40, W = this.W, H = this.H;
    if (S.length > 1) pb = 56;
    var pw = W - pl - pr, ph = H - pt - pb, max = 0;
    S.forEach(function (s) { s.data.forEach(function (v) { if (v > max) max = v; }); });
    max = niceMax(max * 1.05);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = this.muted; ctx.strokeStyle = this.grid; ctx.lineWidth = 1;
    for (var i = 0; i <= 4; i++) {
      var y = pt + ph - ph * i / 4;
      ctx.beginPath(); ctx.moveTo(pl, y); ctx.lineTo(W - pr, y); ctx.stroke();
      ctx.fillText(short(max * i / 4), pl - 6, y);
    }
    var step = pw / n, self = this;
    this.geo = { pl: pl, step: step, n: n };
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = this.muted;
    var every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 64))));
    for (var k = 0; k < n; k += every) {
      var lab = trunc(ctx, L[k], Math.max(40, step * every - 4));
      ctx.fillText(lab, pl + step * (k + 0.5), pt + ph + 8);
    }
    if (type === 'bar') {
      var gw = step * 0.72, bw = gw / S.length;
      S.forEach(function (s, si) {
        ctx.fillStyle = s.color || self.colors[si % 8];
        s.data.forEach(function (v, k) {
          var x = pl + step * k + (step - gw) / 2 + bw * si, h = ph * v / max;
          if (self.hover === k) { ctx.globalAlpha = 1; } else { ctx.globalAlpha = self.hover >= 0 ? 0.55 : 0.92; }
          var r = Math.min(4, bw / 2);
          ctx.beginPath(); ctx.moveTo(x, pt + ph); ctx.lineTo(x, pt + ph - h + r); ctx.quadraticCurveTo(x, pt + ph - h, x + r, pt + ph - h);
          ctx.lineTo(x + bw - r - 1, pt + ph - h); ctx.quadraticCurveTo(x + bw - 1, pt + ph - h, x + bw - 1, pt + ph - h + r); ctx.lineTo(x + bw - 1, pt + ph); ctx.fill();
        });
        ctx.globalAlpha = 1;
      });
    } else {
      S.forEach(function (s, si) {
        var col = s.color || self.colors[si % 8];
        var pts = s.data.map(function (v, k) { return [pl + step * (k + 0.5), pt + ph - ph * v / max]; });
        if (si === 0) {
          var g = ctx.createLinearGradient(0, pt, 0, pt + ph); g.addColorStop(0, col + '55'); g.addColorStop(1, col + '05');
          ctx.beginPath(); ctx.moveTo(pts[0][0], pt + ph); pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); }); ctx.lineTo(pts[pts.length - 1][0], pt + ph); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
        }
        ctx.beginPath(); pts.forEach(function (p, k) { if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();
        if (n <= 40) { ctx.fillStyle = col; pts.forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 2.6, 0, 7); ctx.fill(); }); }
        if (self.hover >= 0) { var p = pts[self.hover]; ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = css('--card'); ctx.lineWidth = 2; ctx.stroke(); }
      });
      ctx.lineWidth = 1;
    }
    if (this.hover >= 0) { var hx = pl + step * (this.hover + 0.5); ctx.strokeStyle = this.grid; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(hx, pt); ctx.lineTo(hx, pt + ph); ctx.stroke(); ctx.setLineDash([]); }
    if (S.length > 1 || S[0].name) {
      var lx = W - pr, ly = H - 12; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      S.forEach(function (s, si) {
        var tw = ctx.measureText(s.name || '').width;
        ctx.fillStyle = s.color || self.colors[si % 8]; ctx.fillRect(lx - 10, ly - 5, 10, 10);
        ctx.fillStyle = self.fg; ctx.fillText(s.name || '', lx - 16, ly); lx -= tw + 34;
      });
    }
  };
  Chart.prototype.hbar = function (ctx) {
    var L = this.spec.labels, v = this.spec.series[0].data, n = L.length, W = this.W, H = this.H;
    var lw = Math.min(190, W * 0.42), pr = 8, pl = 64, pt = 6, pb = 6;
    var max = niceMax(Math.max.apply(null, v) * 1.02), rh = (H - pt - pb) / n, self = this;
    var pw = W - lw - pl - pr;
    ctx.textBaseline = 'middle';
    L.forEach(function (lab, i) {
      var y = pt + rh * i + rh / 2, bh = Math.min(22, rh * 0.62), w = Math.max(2, pw * v[i] / max);
      ctx.textAlign = 'right'; ctx.fillStyle = self.fg; txt(ctx, trunc(ctx, lab, lw - 8), W - pr, y);
      ctx.globalAlpha = self.hover >= 0 && self.hover !== i ? 0.55 : 1;
      ctx.fillStyle = self.colors[i % 8];
      var x1 = W - pr - lw, x0 = x1 - w, r = Math.min(4, bh / 2);
      ctx.beginPath(); ctx.moveTo(x1, y - bh / 2); ctx.lineTo(x0 + r, y - bh / 2); ctx.quadraticCurveTo(x0, y - bh / 2, x0, y - bh / 2 + r);
      ctx.lineTo(x0, y + bh / 2 - r); ctx.quadraticCurveTo(x0, y + bh / 2, x0 + r, y + bh / 2); ctx.lineTo(x1, y + bh / 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.textAlign = 'right'; ctx.fillStyle = self.muted; ctx.fillText(short(v[i]), x0 - 5, y);
    });
    this.geo = { rows: n, rh: rh, pt: pt };
  };
  Chart.prototype.pie = function (ctx) {
    var L = this.spec.labels, v = this.spec.series[0].data, W = this.W, H = this.H, self = this;
    var tot = v.reduce(function (a, b) { return a + b; }, 0) || 1;
    var legendW = Math.min(230, W * 0.5), R = Math.min(H - 16, W - legendW - 10) / 2, cx = R + 12, cy = H / 2;
    if (R < 20) { R = 20; }
    var a0 = -Math.PI / 2; this.segs = [];
    v.forEach(function (x, i) {
      var a1 = a0 + Math.PI * 2 * x / tot;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R + (self.hover === i ? 5 : 0), a0, a1); ctx.closePath();
      ctx.fillStyle = self.colors[i % 8]; ctx.fill();
      ctx.strokeStyle = css('--card'); ctx.lineWidth = 2; ctx.stroke();
      self.segs.push([a0, a1]); a0 = a1;
    });
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.55, 0, 7); ctx.fillStyle = css('--card'); ctx.fill();
    ctx.fillStyle = this.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 15px ' + this.font;
    ctx.fillText(short(tot), cx, cy - 7); ctx.font = '11px ' + this.font; ctx.fillStyle = this.muted; ctx.fillText('الإجمالي', cx, cy + 10);
    ctx.font = '12px ' + this.font;
    var lh = Math.min(24, (H - 16) / L.length), x = W - 10, y0 = (H - lh * L.length) / 2 + lh / 2;
    ctx.textAlign = 'right';
    L.forEach(function (lab, i) {
      var y = y0 + lh * i;
      ctx.fillStyle = self.colors[i % 8]; ctx.fillRect(x - 10, y - 5, 10, 10);
      ctx.fillStyle = self.fg; txt(ctx, trunc(ctx, lab, legendW - 90), x - 16, y);
      ctx.fillStyle = self.muted; ctx.textAlign = 'left'; ctx.fillText((v[i] * 100 / tot).toFixed(1) + '%', x - legendW + 30, y); ctx.textAlign = 'right';
    });
    this.pgeo = { cx: cx, cy: cy, R: R };
  };
  Chart.prototype.onMove = function (e) {
    var r = this.c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, idx = -1, sp = this.spec;
    if (sp.type === 'pie') {
      var g = this.pgeo; if (!g) return;
      var dx = x - g.cx, dy = y - g.cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= g.R + 6 && d >= g.R * 0.55) {
        var a = Math.atan2(dy, dx); if (a < -Math.PI / 2) a += Math.PI * 2;
        for (var i = 0; i < this.segs.length; i++) if (a >= this.segs[i][0] && a < this.segs[i][1]) { idx = i; break; }
      }
    } else if (sp.type === 'hbar') {
      var q = this.geo; if (q) { idx = Math.floor((y - q.pt) / q.rh); if (idx < 0 || idx >= q.rows) idx = -1; }
    } else {
      var q2 = this.geo; if (q2) { idx = Math.floor((x - q2.pl) / q2.step); if (idx < 0 || idx >= q2.n) idx = -1; }
    }
    if (idx !== this.hover) { this.hover = idx; this.draw(); }
    if (idx < 0) { this.tip.style.display = 'none'; return; }
    var h = '<b>' + sp.labels[idx] + '</b>';
    sp.series.forEach(function (s, si) { h += '<div>' + (s.name ? s.name + ': ' : '') + NF2.format(s.data[idx]) + '</div>'; });
    this.tip.innerHTML = h; this.tip.style.display = 'block';
    var tx = Math.min(Math.max(x - this.tip.offsetWidth / 2, 4), this.W - this.tip.offsetWidth - 4);
    this.tip.style.left = tx + 'px'; this.tip.style.top = Math.max(y - this.tip.offsetHeight - 12, 2) + 'px';
  };
  window.Chart2 = Chart;
})();
