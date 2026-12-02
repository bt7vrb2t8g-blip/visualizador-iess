/* Visualizador de estudios actuariales del IESS — prototipo estático.
   Los datos viven en data/kpis.json (y su copia data/kpis.js); este archivo solo dibuja. */
(function () {
  'use strict';
  var D = window.IESS_DATA;
  // Si los PDF se publican junto al sitio (p. ej. carpeta "pdf/"), poner aquí la ruta base para que "p. N" abra la página.
  var PDF_BASE = '';

  var NOMBRE_ESC = { legal: 'Legal', base: 'Base', optimista: 'Optimista', pesimista: 'Pesimista', alternativo: 'Alternativo',
    reforma_integral: 'Reforma integral', reforma_urgente: 'Reforma urgente', reforma_comision: 'Propuesta Comisión' };
  var css = getComputedStyle(document.documentElement);
  function color(id) { return css.getPropertyValue('--s-' + id).trim() || '#888'; }
  var C = { navy: '#233351', azul: '#003f8a', celeste: '#53c1ef', verde: '#007435', ok: '#0a7a32', mal: '#c62828', grid: '#e6eaf0', txt2: '#5a6478' };
  var FONT = '"Open Sans", system-ui, sans-serif';

  // ---------- formato ----------
  var nf = function (d) { return new Intl.NumberFormat('es-EC', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  function usd(v, compact) {
    if (v == null) return '—';
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e9) return s + 'USD ' + nf(compact ? 1 : 2).format(a / 1e9) + ' mil millones';
    if (a >= 1e6) return s + 'USD ' + nf(1).format(a / 1e6) + ' millones';
    return s + 'USD ' + nf(0).format(a);
  }
  function pct(v, d) { return v == null ? '—' : nf(d == null ? 2 : d).format(v) + ' %'; }
  function ent(v) { return nf(0).format(v); }
  function fmtInd(i) { return i.formato === 'usd' ? usd(i.valor, true) : i.formato === 'pct' ? pct(i.valor) : i.formato === 'decimal' ? nf(2).format(i.valor) : ent(i.valor); }
  function fuente(s, pag, extra) {
    var t = 'Fuente: estudio ' + s.sigla + ', p. ' + pag + (extra ? ' (' + extra + ')' : '');
    if (PDF_BASE) return '<span class="fuente"><a href="' + PDF_BASE + s.pdf + '#page=' + pag + '" target="_blank" rel="noopener">' + t + '</a></span>';
    return '<span class="fuente" title="' + s.pdf + '">' + t + '</span>';
  }
  function esc(str) { return String(str).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function escRef(s) { return s.escenarios.find(function (e) { return e.id === 'base'; }) || s.escenarios.find(function (e) { return e.id === 'legal'; }); }
  function actuales(s) { return s.escenarios.filter(function (e) { return e.id.indexOf('reforma') !== 0; }); }
  function estado(s) {
    var def = actuales(s).filter(function (e) { return e.balance_actuarial < 0; }).length, n = actuales(s).length;
    if (def === 0) return { ok: true, txt: 'Superávit en todos los escenarios' };
    if (def === n) return { ok: false, txt: 'Déficit en todos los escenarios actuales' };
    return { ok: false, txt: 'Déficit en ' + def + ' de ' + n + ' escenarios actuales' };
  }
  function badge(st) { return '<span class="badge ' + (st.ok ? 'ok' : 'mal') + '">' + (st.ok ? '✓' : '⚠') + ' ' + esc(st.txt) + '</span>'; }
  function agot(e, s) {
    if (e.ultimo_anio_reserva_positiva != null) return String(e.ultimo_anio_reserva_positiva);
    if (e.id === 'reforma_integral' && s.id === 'sal') return 'Se recupera en 2034';
    return 'No se agota (hasta ' + s.horizonte.slice(5, 9) + ')';
  }

  // ---------- charts ----------
  var charts = [];
  function mk(el) { var c = echarts.init(el, null, { renderer: 'svg' }); charts.push(c); return c; }
  window.addEventListener('resize', function () { charts.forEach(function (c) { c.resize(); }); });
  var base = {
    textStyle: { fontFamily: FONT, color: '#1d2433' },
    grid: { left: 12, right: 24, top: 30, bottom: 28, containLabel: true },
    tooltip: { backgroundColor: '#fff', borderColor: '#dde3ec', textStyle: { color: '#1d2433', fontSize: 12 }, extraCssText: 'box-shadow:0 4px 14px rgba(0,0,0,.12);border-radius:8px;' }
  };
  function axisY(fmt) { return { type: 'value', splitNumber: 4, axisLabel: { color: C.txt2, formatter: fmt, hideOverlap: true }, splitLine: { lineStyle: { color: C.grid } } }; }
  function axisCat(data) { return { type: 'category', data: data, axisLine: { lineStyle: { color: '#c3cad6' } }, axisTick: { show: false }, axisLabel: { color: C.txt2 } }; }

  function chartReservas(el, s, visibles) {
    var esc_ = s.escenarios.filter(function (e) { return e.reservas && visibles[e.id]; });
    var years = {}; s.escenarios.forEach(function (e) { if (e.reservas) Object.keys(e.reservas.valores).forEach(function (y) { years[y] = 1; }); });
    var xs = Object.keys(years).map(Number).sort(function (a, b) { return a - b; });
    var few = esc_.length <= 4;
    var c = charts.find(function (k) { return k.getDom() === el; }) || mk(el);
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: few ? 130 : 24, top: 20, bottom: 28, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: '#9aa5b8' } },
        formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b><br>' + ps.filter(function (p) { return p.value != null; }).sort(function (a, b) { return b.value - a.value; }).map(function (p) { return p.marker + p.seriesName + ': <b>' + usd(p.value * 1e9) + '</b>'; }).join('<br>'); } }),
      xAxis: axisCat(xs),
      yAxis: axisY(function (v) { return nf(0).format(v) + ' mil M'; }),
      series: esc_.map(function (e) {
        return { name: NOMBRE_ESC[e.id], type: 'line', showSymbol: false, symbolSize: 8, smooth: false,
          lineStyle: { width: 2, color: color(e.id), type: e.id === 'pesimista' ? 'dashed' : 'solid' }, itemStyle: { color: color(e.id) },
          emphasis: { focus: 'series' },
          endLabel: few ? { show: true, formatter: '{a}', color: '#1d2433', fontSize: 11.5 } : { show: false },
          data: xs.map(function (y) { var v = e.reservas.valores[y]; return v == null ? null : v / 1e9; }),
          markLine: e === esc_[0] ? { silent: true, symbol: 'none', label: { formatter: 'Reserva = 0', color: C.txt2, position: 'insideStartTop' }, lineStyle: { color: '#1d2433', width: 1 }, data: [{ yAxis: 0 }] } : undefined };
      })
    }), true);
    return xs;
  }

  function chartBalance(el, s) {
    var es = s.escenarios.slice().reverse();
    var c = mk(el);
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 90, top: 10, bottom: 24, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var e = es[p.dataIndex]; return '<b>' + NOMBRE_ESC[e.id] + '</b><br>Balance actuarial: <b>' + usd(e.balance_actuarial) + '</b><br>' + (e.balance_actuarial < 0 ? 'Déficit' : 'Superávit'); } }),
      yAxis: axisCat(es.map(function (e) { return NOMBRE_ESC[e.id]; })),
      xAxis: axisY(function (v) { return nf(0).format(v) + ' mil M'; }),
      series: [{ type: 'bar', barMaxWidth: 22, data: es.map(function (e) {
        return { value: e.balance_actuarial / 1e9, itemStyle: { color: e.balance_actuarial < 0 ? '#d9534f' : '#2e8b57', borderRadius: e.balance_actuarial < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0] } }; }),
        label: { show: true, position: 'right', color: '#1d2433', fontSize: 11.5, formatter: function (p) { return (p.value < 0 ? '−' : '+') + nf(Math.abs(p.value) >= 10 ? 0 : 2).format(Math.abs(p.value)) + ' mil M'; } },
        markLine: { silent: true, symbol: 'none', lineStyle: { color: '#1d2433', width: 1 }, label: { show: false }, data: [{ xAxis: 0 }] } }]
    }));
  }

  function chartPrima(el, s) {
    var es = s.escenarios.filter(function (e) { return e.prima_suficiente != null; });
    var v = s.prima_vigente.valor, c = mk(el);
    var dec = v < 1 ? 3 : 2;
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 24, top: 34, bottom: 28, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var e = es[p.dataIndex]; return '<b>' + NOMBRE_ESC[e.id] + '</b><br>Prima suficiente: <b>' + pct(e.prima_suficiente, dec) + '</b><br>Aporte vigente: ' + pct(v, dec) + '<br>' + (e.prima_suficiente > v ? 'Se necesita ' + nf(1).format(e.prima_suficiente / v) + ' veces el aporte vigente' : 'El aporte vigente alcanza'); } }),
      xAxis: Object.assign(axisCat(es.map(function (e) { return NOMBRE_ESC[e.id]; })), { axisLabel: { color: C.txt2, interval: 0, fontSize: 11, formatter: function (t) { return t.replace(' ', '\n'); } } }),
      yAxis: Object.assign(axisY(function (x) { return x + ' %'; }), { max: function (m) { return +(Math.max(m.max, v) * 1.15).toPrecision(2); }, axisLabel: { color: C.txt2, showMaxLabel: false, formatter: function (x) { return String(x).replace('.', ',') + ' %'; } } }),
      series: [{ type: 'bar', barMaxWidth: 46, data: es.map(function (e) { return { value: e.prima_suficiente, itemStyle: { color: color(e.id), borderRadius: [4, 4, 0, 0] } }; }),
        label: { show: true, position: 'top', color: '#1d2433', fontSize: 11.5, formatter: function (p) { return pct(p.value, dec); } },
        markLine: { silent: true, symbol: 'none', lineStyle: { color: C.navy, width: 2, type: 'dashed' }, label: { formatter: 'Vigente ' + pct(v, dec), position: 'insideEndTop', color: C.navy, fontWeight: 600 }, data: [{ yAxis: v }] } }]
    }));
  }

  function chartAgot(el, s) {
    var es = s.escenarios.filter(function (e) { return e.ultimo_anio_reserva_positiva != null; }).sort(function (a, b) { return a.ultimo_anio_reserva_positiva - b.ultimo_anio_reserva_positiva; });
    var c = mk(el);
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 40, top: 10, bottom: 28, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var e = es[p.dataIndex]; return '<b>' + NOMBRE_ESC[e.id] + '</b><br>Último año con reserva positiva: <b>' + e.ultimo_anio_reserva_positiva + '</b>'; } }),
      yAxis: axisCat(es.map(function (e) { return NOMBRE_ESC[e.id]; })),
      xAxis: { type: 'value', min: 2024, max: Math.max(2045, es.length ? es[es.length - 1].ultimo_anio_reserva_positiva + 2 : 2045), interval: 2, axisLabel: { color: C.txt2, formatter: String }, splitLine: { lineStyle: { color: C.grid } } },
      series: [{ type: 'bar', barWidth: 2, itemStyle: { color: '#c3cad6' }, data: es.map(function (e) { return e.ultimo_anio_reserva_positiva; }), silent: true },
        { type: 'scatter', symbolSize: 14, data: es.map(function (e, i) { return { value: [e.ultimo_anio_reserva_positiva, i], itemStyle: { color: color(e.id), borderColor: '#fff', borderWidth: 2 } }; }),
          label: { show: true, position: 'right', formatter: function (p) { return p.value[0]; }, color: '#1d2433', fontWeight: 600 } }]
    }));
  }

  function chartComp(el, comp) {
    var it = comp.items.slice().sort(function (a, b) { return a.valor - b.valor; });
    var c = mk(el);
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 70, top: 10, bottom: 24, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { return p.name + ': <b>' + pct(p.value, 2) + '</b> ' + comp.unidad; } }),
      yAxis: axisCat(it.map(function (i) { return i.etiqueta; })),
      xAxis: axisY(function (x) { return x + ' %'; }),
      series: [{ type: 'bar', barMaxWidth: 20, itemStyle: { color: C.azul, borderRadius: [0, 4, 4, 0] }, data: it.map(function (i) { return { name: i.etiqueta, value: i.valor }; }),
        label: { show: true, position: 'right', formatter: function (p) { return pct(p.value, p.value < 0.1 ? 3 : 2); }, color: '#1d2433', fontSize: 11.5 } }]
    }));
  }

  function chartDemo(el, demo, conSoporte) {
    var xs = demo.serie.map(function (r) { return r.anio; }), c = mk(el);
    var series = [
      { name: 'Afiliados activos', type: 'line', showSymbol: false, lineStyle: { width: 2, color: color('legal') }, itemStyle: { color: color('legal') }, data: demo.serie.map(function (r) { return r.afiliados; }), endLabel: { show: true, formatter: '{a}', fontSize: 11.5 } },
      { name: 'Pensionistas', type: 'line', showSymbol: false, lineStyle: { width: 2, color: color('base') }, itemStyle: { color: color('base') }, data: demo.serie.map(function (r) { return r.pensionistas; }), endLabel: { show: true, formatter: '{a}', fontSize: 11.5 } }
    ];
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 120, top: 20, bottom: 28, containLabel: true },
      legend: { show: false },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', formatter: function (ps) {
        var r = demo.serie[ps[0].dataIndex];
        return '<b>' + r.anio + '</b><br>' + ps.map(function (p) { return p.marker + p.seriesName + ': <b>' + ent(p.value) + '</b>'; }).join('<br>') + (conSoporte ? '<br>Afiliados por pensionista: <b>' + nf(2).format(r.soporte) + '</b>' : ''); } }),
      xAxis: axisCat(xs), yAxis: axisY(function (v) { return v >= 1e6 ? nf(1).format(v / 1e6) + ' M' : nf(0).format(v / 1e3) + ' mil'; }),
      series: series
    }));
  }

  function chartSoporte(el, demo) {
    var c = mk(el);
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 30, top: 24, bottom: 28, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b><br>' + nf(2).format(ps[0].value) + ' afiliados por pensionista'; } }),
      xAxis: axisCat(demo.serie.map(function (r) { return r.anio; })), yAxis: Object.assign(axisY(function (v) { return v; }), { min: 0 }),
      series: [{ type: 'line', showSymbol: false, lineStyle: { width: 2, color: C.azul }, itemStyle: { color: C.azul }, areaStyle: { color: 'rgba(0,63,138,.08)' },
        data: demo.serie.map(function (r) { return r.soporte; }),
        markLine: { silent: true, symbol: 'none', lineStyle: { color: '#c62828', type: 'dashed' }, label: { formatter: 'Umbral crítico: 3', color: '#c62828', position: 'insideEndTop' }, data: [{ yAxis: 3 }] } }]
    }));
  }

  function chartGradual(el, g) {
    var c = mk(el), xs = g.serie.map(function (r) { return r.anio; });
    var parts = [['trabajador', 'Trabajador', color('legal')], ['empleador', 'Empleador', color('base')], ['estado', 'Estado', color('optimista')]];
    c.setOption(Object.assign({}, base, {
      legend: { top: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 12, textStyle: { color: '#1d2433' } },
      grid: { left: 12, right: 24, top: 36, bottom: 28, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var t = 0; ps.forEach(function (p) { t += p.value; }); return '<b>' + ps[0].axisValue + '</b><br>' + ps.map(function (p) { return p.marker + p.seriesName + ': ' + pct(p.value); }).join('<br>') + '<br><b>Total: ' + pct(t) + '</b>'; } }),
      xAxis: axisCat(xs), yAxis: axisY(function (v) { return v + ' %'; }),
      series: parts.map(function (p, i) { return { name: p[1], type: 'bar', stack: 't', barMaxWidth: 40, itemStyle: { color: p[2], borderColor: '#fff', borderWidth: 1, borderRadius: i === 2 ? [4, 4, 0, 0] : 0 }, data: g.serie.map(function (r) { return r[p[0]]; }) }; })
    }));
  }

  // ---------- vistas ----------
  var main = document.getElementById('main');
  function pg(s, p) { return '<span class="pg" title="Página del PDF ' + esc(s.pdf) + '">p. ' + p + '</span>'; }
  function fin(s) { return parseInt(s.horizonte.slice(5, 9), 10); }
  function d2(v) { return v < 1 ? 3 : 2; }
  function compact(v) { var a = Math.abs(v), sg = v < 0 ? '−' : '';
    return a >= 1e9 ? sg + 'USD ' + nf(a >= 1e11 ? 0 : 1).format(a / 1e9) + ' mil M' : sg + 'USD ' + nf(0).format(a / 1e6) + ' M'; }
  function meter(nec, vig) {
    var mx = Math.max(nec, vig), dec = d2(Math.min(nec, vig));
    return '<div class="meter"><div class="row"><span>Necesario</span><span class="bar"><b style="width:' + (nec / mx * 100) + '%;background:' + (nec > vig ? '#d9534f' : '#2e8b57') + '"></b></span><span class="v">' + pct(nec, dec) + '</span></div>' +
      '<div class="row"><span>Actual</span><span class="bar"><b style="width:' + (vig / mx * 100) + '%;background:' + C.navy + '"></b></span><span class="v">' + pct(vig, dec) + '</span></div></div>';
  }

  function tabs(actual) {
    var items = [{ id: 'inicio', nombre: 'Resumen' }].concat(D.seguros);
    document.getElementById('tabs').innerHTML = items.map(function (s) {
      var st = s.id === 'inicio' ? null : estado(s);
      return '<a href="#' + s.id + '" class="' + (s.id === actual ? 'activo' : '') + '">' + (st ? '<span class="st ' + (st.ok ? '' : 'mal') + '" title="' + esc(st.txt) + '"></span>' : '') + esc(s.nombre) + '</a>';
    }).join('');
    var a = document.querySelector('.tabs a.activo'); if (a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  var secObs = null;
  function secciones() {
    var secs = Array.prototype.slice.call(main.querySelectorAll('section.sec'));
    var ul = document.getElementById('secList');
    ul.innerHTML = secs.map(function (x, i) { return '<li><a href="#" data-sec="' + x.id + '"><span class="n">' + (i + 1) + '</span>' + esc(x.dataset.t) + '</a></li>'; }).join('');
    ul.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); document.getElementById(a.dataset.sec).scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
    if (secObs) secObs.disconnect();
    function marca(id) { ul.querySelectorAll('a').forEach(function (a) { a.classList.toggle('activo', a.dataset.sec === id); }); }
    marca(secs.length ? secs[0].id : '');
    secObs = new IntersectionObserver(function (ents) { ents.forEach(function (en) { if (en.isIntersecting) marca(en.target.id); }); }, { rootMargin: '-140px 0px -60% 0px' });
    secs.forEach(function (x) { secObs.observe(x); });
  }
  function sec(id, t, html) { return '<section class="sec" id="' + id + '" data-t="' + esc(t) + '"><h2 class="section-t">' + esc(t) + '</h2>' + html + '</section>'; }

  function vistaInicio() {
    var cards = D.seguros.map(function (s) {
      var r = escRef(s), st = estado(s), ok = r.ultimo_anio_reserva_positiva == null;
      return '<div class="card seguro-card seg-card" data-go="' + s.id + '" role="link" tabindex="0">' +
        '<div class="head"><span class="nm">' + esc(s.nombre) + '</span><span class="badge ' + (st.ok ? 'ok' : 'mal') + '">' + (st.ok ? '✓ Superávit' : '⚠ Déficit') + '</span></div>' +
        '<div class="s">La reserva alcanza</div><div class="big ' + (ok ? 'ok' : 'mal') + '">' + (ok ? 'Hasta ' + fin(s) + '+' : 'Hasta ' + r.ultimo_anio_reserva_positiva) + '</div>' +
        (r.prima_suficiente != null ? '<div class="s">Aporte, % del salario</div>' + meter(r.prima_suficiente, s.prima_vigente.valor) : '<div class="s">Resultado: ' + compact(r.balance_actuarial) + '</div>') +
        '<span class="ver">Ver ' + esc(s.nombre) + ' →</span></div>';
    }).join('');
    var h = D.hipotesis.items.map(function (i) { return '<tr><td>' + i.etiqueta + '</td><td class="num">' + pct(i.valor) + '</td></tr>'; }).join('');
    main.innerHTML =
      '<h1>Estudios actuariales del IESS <span class="verde">· corte 2024</span></h1>' +
      '<p class="titular">Tres seguros tienen déficit (pensiones, salud y campesino) y tres tienen superávit.</p>' +
      sec('estado', 'Estado de los seguros', '<p class="esc-desc">Escenario base (o legal si el estudio no tiene base). Pulse una tarjeta para ver el detalle.</p><div class="grid g3">' + cards + '</div>') +
      sec('reservas', '¿Hasta cuándo alcanzan las reservas?', '<div class="card"><div id="cAgotGen" class="chart sm"></div><span class="fuente">Fuente: resúmenes ejecutivos (IVM p. 54, SAL p. 23, SSC p. 30, RTR p. 26, CES p. 22, DES p. 19).</span></div>') +
      sec('supuestos', 'Supuestos y glosario',
        '<div class="grid g2"><div class="card"><h2>Hipótesis 2025–2064</h2><table class="datos">' + h + '</table>' + fuente(D.seguros[0], D.hipotesis.pagina_ivm, 'tabla 1.1') + '</div>' +
        '<div class="card glosario"><h2>Cómo leer</h2><dl><dt>Reserva alcanza hasta</dt><dd>Último año en que el fondo tiene dinero para pagar.</dd><dt>Aporte necesario</dt><dd>% del salario que equilibra el fondo (prima suficiente).</dd><dt>Escenarios</dt><dd>Legal: el Estado cumple la ley. Base: lo más probable. Pesimista: el Estado no aporta.</dd></dl></div></div>') +
      '<div class="foot">' + esc(D.meta.nota) + '</div>';
    var rows = D.seguros.map(function (s) { var r = escRef(s); return { s: s, r: r, y: r.ultimo_anio_reserva_positiva != null ? r.ultimo_anio_reserva_positiva : fin(s), ok: r.ultimo_anio_reserva_positiva == null }; }).sort(function (a, b) { return a.y - b.y; });
    var c = mk(document.getElementById('cAgotGen'));
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 150, top: 10, bottom: 28, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var r = rows[p.dataIndex]; return '<b>' + r.s.nombre + '</b> (escenario ' + NOMBRE_ESC[r.r.id].toLowerCase() + ')<br>' + (r.ok ? 'La reserva no se agota hasta ' + r.y : 'Último año con reserva positiva: <b>' + r.y + '</b>'); } }),
      yAxis: axisCat(rows.map(function (r) { return r.s.nombre; })),
      xAxis: { type: 'value', min: 2020, max: 2066, axisLabel: { color: C.txt2, formatter: String }, splitLine: { lineStyle: { color: C.grid } } },
      series: [{ type: 'bar', barMaxWidth: 18, data: rows.map(function (r) { return { value: r.y, itemStyle: { color: r.ok ? '#2e8b57' : '#d9534f', borderRadius: [0, 4, 4, 0] } }; }),
        label: { show: true, position: 'right', color: '#1d2433', fontSize: 12, fontWeight: 600, formatter: function (p) { var r = rows[p.dataIndex]; return r.ok ? '✓ alcanza hasta ' + r.y : '⚠ hasta ' + r.y; } } }]
    }));
    c.on('click', function (p) { location.hash = rows[p.dataIndex].s.id; });
    main.querySelectorAll('[data-go]').forEach(function (el) {
      el.addEventListener('click', function () { location.hash = el.dataset.go; });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter') location.hash = el.dataset.go; });
    });
  }

  function kpis(s, e) {
    var ok = e.ultimo_anio_reserva_positiva == null, sup = e.balance_actuarial >= 0;
    var reservaTxt = ok ? (e.id === 'reforma_integral' && s.id === 'sal' ? 'Se recupera en 2034' : 'Hasta ' + fin(s) + '+') : 'Hasta ' + e.ultimo_anio_reserva_positiva;
    var t = [];
    t.push('<div class="card kpi ' + (ok ? 'ok' : 'mal') + '">' + pg(s, e.fuente_pagina) + '<div class="q">¿Hasta cuándo alcanza la reserva?</div><div class="big ' + (ok ? 'ok' : 'mal') + '">' + reservaTxt + '</div><div class="s">' + (ok ? 'No se agota en el horizonte del estudio' : 'Después de ese año no hay dinero para pagar') + '</div></div>');
    t.push('<div class="card kpi ' + (sup ? 'ok' : 'mal') + '">' + pg(s, e.fuente_pagina) + '<div class="q">Resultado del fondo (' + s.horizonte.slice(0, 9) + ')</div><div class="big ' + (sup ? 'ok' : 'mal') + '">' + (sup ? 'Superávit' : 'Déficit') + '</div><div class="s">' + compact(e.balance_actuarial) + ' a valor presente</div></div>');
    if (e.prima_suficiente != null) {
      var v = s.prima_vigente.valor, x = e.prima_suficiente / v;
      t.push('<div class="card kpi ' + (x > 1 ? 'mal' : 'ok') + '">' + pg(s, e.fuente_pagina) + '<div class="q">Aporte necesario vs. actual</div><div class="big ' + (x > 1 ? 'mal' : 'ok') + '">' + (x > 1 ? nf(1).format(x) + ' veces' : 'Alcanza') + '</div><div class="s">' + (x > 1 ? 'el aporte actual' : 'el aporte actual sobra') + '</div>' + meter(e.prima_suficiente, v) + '</div>');
    } else {
      t.push('<div class="card kpi neu">' + pg(s, s.prima_vigente.pagina) + '<div class="q">' + esc(s.prima_vigente.etiqueta) + '</div><div class="big">' + pct(s.prima_vigente.valor) + '</div><div class="s">del salario</div></div>');
    }
    var h = s.kpi_extra || (s.indicadores && s.indicadores[0]);
    if (s.id === 'ivm') t.push('<div class="card kpi mal">' + pg(s, 59) + '<div class="q">Afiliados por cada pensionista</div><div class="big">4,3 → 1,1</div><div class="s">de 2024 a 2064 (crítico bajo 3)</div></div>');
    else if (h) t.push('<div class="card kpi neu">' + pg(s, h.pagina) + '<div class="q">' + esc(h.etiqueta) + '</div><div class="big">' + (h.formato === 'usd' ? compact(h.valor) : fmtInd(h)) + '</div></div>');
    return '<div class="grid g4">' + t.join('') + '</div>';
  }

  function vistaSeguro(s) {
    var r = escRef(s), sel = r;
    var deficit = s.escenarios.some(function (e) { return e.ultimo_anio_reserva_positiva != null; });
    var tieneRes = s.escenarios.some(function (e) { return e.reservas; });
    var tienePrima = s.escenarios.some(function (e) { return e.prima_suficiente != null; });
    var pills = s.escenarios.map(function (e) { return '<button class="pill' + (e === r ? ' on' : '') + '" data-e="' + e.id + '"><i style="background:' + color(e.id) + '"></i>' + NOMBRE_ESC[e.id] + '</button>'; }).join('');
    var visibles = {}; s.escenarios.forEach(function (e) { visibles[e.id] = !!e.reservas; });
    var chips = s.escenarios.filter(function (e) { return e.reservas; }).map(function (e) { return '<span class="chip" data-esc="' + e.id + '" tabindex="0"><i style="background:' + color(e.id) + '"></i>' + NOMBRE_ESC[e.id] + '</span>'; }).join('');
    var tablasRes = s.escenarios.filter(function (e) { return e.reservas; }).map(function (e) { return NOMBRE_ESC[e.id] + ' t. ' + e.reservas.tabla + ' (p. ' + e.reservas.pagina + ')'; }).join('; ');
    var tablaEsc = '<table class="datos"><tr><th>Escenario</th><th>Supuesto</th><th style="text-align:right">Balance actuarial</th><th style="text-align:right">Aporte necesario</th><th>Reserva hasta</th><th>p.</th></tr>' +
      s.escenarios.map(function (e) { return '<tr><td><span class="esc-dot" style="background:' + color(e.id) + '"></span><b>' + NOMBRE_ESC[e.id] + '</b></td><td>' + esc(e.descripcion) + (e.nota ? '<br><span class="fuente">' + esc(e.nota) + '</span>' : '') + '</td><td class="num">' + usd(e.balance_actuarial) + '</td><td class="num">' + (e.prima_suficiente != null ? pct(e.prima_suficiente, d2(e.prima_suficiente)) : '—') + '</td><td>' + agot(e, s) + '</td><td class="fuente">' + e.fuente_pagina + '</td></tr>'; }).join('') + '</table>';
    var extras = [];
    if (s.composicion_prima) extras.push('<div class="card"><h2>' + esc(s.composicion_prima.titulo) + '</h2><p class="sub">' + s.composicion_prima.unidad + '</p><div id="cComp" class="chart sm"></div>' + fuente(s, s.composicion_prima.pagina) + '</div>');
    if (s.demografia) extras.push('<div class="card"><h2>' + esc(s.demografia.titulo) + '</h2><div id="cDem" class="chart sm"></div>' + fuente(s, s.demografia.pagina, 'tabla ' + s.demografia.tabla) + '</div>');
    if (s.id === 'ivm') extras.push('<div class="card"><h2>Afiliados por cada pensionista</h2><p class="sub">Bajo 3 se considera crítico.</p><div id="cSop" class="chart sm"></div>' + fuente(s, s.demografia.pagina, 'calculado de la tabla 9.1') + '</div>');
    if (s.gradualidad) extras.push('<div class="card"><h2>' + esc(s.gradualidad.titulo) + '</h2><p class="sub">% de la masa salarial.</p><div id="cGra" class="chart sm"></div>' + fuente(s, s.gradualidad.pagina, 'tabla 9.41') + '</div>');
    var ind = (s.indicadores || []).slice(s.id === 'ivm' ? 0 : 1).map(function (i) { return '<div class="card kpi neu mini">' + pg(s, i.pagina) + '<div class="q">' + esc(i.etiqueta) + '</div><div class="big">' + (i.formato === 'usd' ? compact(i.valor) : fmtInd(i)) + '</div></div>'; }).join('');

    var html = '<h1>' + esc(s.nombre_largo) + '</h1><p class="titular">' + esc(s.titular) + '</p>' +
      sec('kpis', 'Indicadores clave', '<div class="esc-sel" role="group" aria-label="Escenario"><span class="l">Escenario:</span>' + pills + '</div><p class="esc-desc" id="escDesc"></p><div id="kpiBox"></div>');
    if (tieneRes) html += sec('reservas', 'Reserva proyectada',
      '<div class="card"><p class="sub">USD corrientes, mil millones. Bajo la línea de cero, el fondo ya no tiene reserva.</p>' +
      '<div class="toolbar">' + chips + '<span style="flex:1"></span><button class="btn" id="btnTabla">Ver tabla</button><button class="btn" id="btnCsv">Copiar datos (CSV)</button></div>' +
      '<div id="cRes" class="chart"></div><div id="tRes" class="tabla-wrap" hidden></div><span class="fuente">Fuente: ' + s.sigla + ', ' + tablasRes + '.</span></div>');
    html += sec('escenarios', 'Comparación de escenarios', '<div class="grid ' + (tienePrima || deficit ? 'g2' : '') + '">' +
      '<div class="card"><h2>Superávit o déficit</h2><div id="cBal" class="chart sm"></div>' + fuente(s, r.fuente_pagina) + '</div>' +
      (tienePrima ? '<div class="card"><h2>Aporte necesario vs. actual</h2><div id="cPri" class="chart sm"></div>' + fuente(s, r.fuente_pagina) + '</div>' : '') +
      (deficit ? '<div class="card"><h2>Año en que se agota la reserva</h2><div id="cAgo" class="chart sm"></div>' + fuente(s, r.fuente_pagina) + '</div>' : '') + '</div>');
    if (extras.length) html += sec('mas', s.demografia ? 'Población y aportes' : 'Composición del aporte', '<div class="grid g2">' + extras.join('') + '</div>');
    if (ind) html += sec('cifras', 'Otras cifras', '<div class="grid g4">' + ind + '</div>');
    html += sec('detalle', 'Detalle del estudio',
      '<details class="mas"><summary>Supuestos de cada escenario</summary><div style="overflow:auto">' + tablaEsc + '</div></details>' +
      '<details class="mas"><summary>Hallazgos del estudio</summary><ul class="hallazgos">' + s.hallazgos.map(function (h) { return '<li>' + esc(h.texto) + ' <span class="fuente">p. ' + h.pagina + '</span></li>'; }).join('') + '</ul>' + (s.nota_prima ? '<p class="fuente">' + esc(s.nota_prima) + '</p>' : '') + '</details>' +
      '<div class="foot">' + esc(s.pdf) + ' · ' + esc(s.financiamiento) + ' · Horizonte ' + s.horizonte + '. ' + esc(D.meta.nota) + '</div>');
    main.innerHTML = html;

    function pinta() {
      document.getElementById('kpiBox').innerHTML = kpis(s, sel);
      document.getElementById('escDesc').textContent = sel.descripcion;
      main.querySelectorAll('.pill').forEach(function (p) { p.classList.toggle('on', p.dataset.e === sel.id); });
    }
    main.querySelectorAll('.pill').forEach(function (p) { p.addEventListener('click', function () { sel = s.escenarios.find(function (e) { return e.id === p.dataset.e; }); pinta(); }); });
    pinta();

    if (tieneRes) {
      var el = document.getElementById('cRes');
      var xs = chartReservas(el, s, visibles);
      main.querySelectorAll('.chip').forEach(function (ch) {
        function tg() { var id = ch.dataset.esc; visibles[id] = !visibles[id]; ch.classList.toggle('off', !visibles[id]); chartReservas(el, s, visibles); }
        ch.addEventListener('click', tg); ch.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tg(); } });
      });
      var conRes = s.escenarios.filter(function (e) { return e.reservas; });
      document.getElementById('btnTabla').addEventListener('click', function () {
        var t = document.getElementById('tRes'), show = t.hidden;
        if (show && !t.innerHTML) t.innerHTML = '<table class="datos"><tr><th>Año</th>' + conRes.map(function (e) { return '<th style="text-align:right">' + NOMBRE_ESC[e.id] + '</th>'; }).join('') + '</tr>' +
          xs.map(function (y) { return '<tr><td>' + y + '</td>' + conRes.map(function (e) { var v = e.reservas.valores[y]; return '<td class="num">' + (v == null ? '—' : usd(v)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
        t.hidden = !show; el.style.display = show ? 'none' : ''; this.textContent = show ? 'Ver gráfico' : 'Ver tabla';
        if (!show) charts.forEach(function (c) { c.resize(); });
      });
      document.getElementById('btnCsv').addEventListener('click', function () {
        var lines = ['anio;' + conRes.map(function (e) { return e.id; }).join(';')].concat(xs.map(function (y) { return y + ';' + conRes.map(function (e) { var v = e.reservas.valores[y]; return v == null ? '' : String(v).replace('.', ','); }).join(';'); }));
        var btn = this;
        try { navigator.clipboard.writeText(lines.join('\n')).then(function () { btn.textContent = 'Copiado ✓'; setTimeout(function () { btn.textContent = 'Copiar datos (CSV)'; }, 1800); }, function () { btn.textContent = 'No se pudo copiar'; }); }
        catch (e) { btn.textContent = 'No se pudo copiar'; }
      });
    }
    chartBalance(document.getElementById('cBal'), s);
    if (tienePrima) chartPrima(document.getElementById('cPri'), s);
    if (deficit) chartAgot(document.getElementById('cAgo'), s);
    if (s.composicion_prima) chartComp(document.getElementById('cComp'), s.composicion_prima);
    if (s.demografia) chartDemo(document.getElementById('cDem'), s.demografia, s.id === 'ivm');
    if (s.id === 'ivm') chartSoporte(document.getElementById('cSop'), s.demografia);
    if (s.gradualidad) chartGradual(document.getElementById('cGra'), s.gradualidad);
  }

  function router() {
    charts.forEach(function (c) { c.dispose(); }); charts = [];
    var id = (location.hash || '#inicio').slice(1);
    var s = D.seguros.find(function (x) { return x.id === id; });
    tabs(s ? s.id : 'inicio');
    if (s) vistaSeguro(s); else vistaInicio();
    secciones();
    window.scrollTo(0, 0);
    document.title = (s ? s.nombre + ' · ' : '') + 'Estudios actuariales IESS 2024';
  }
  window.addEventListener('hashchange', router);
  router();
})();
