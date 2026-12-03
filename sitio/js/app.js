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
  // Las fuentes no se muestran en cada tarjeta: se acumulan y se listan en "Detalle del estudio".
  var FUENTES = [];
  function anotaFuente(t) { if (FUENTES.indexOf(t) < 0) FUENTES.push(t); return ''; }
  function fuente(s, pag, extra) { return anotaFuente('p. ' + pag + (extra ? ' (' + extra + ')' : '')); }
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
  function movil() { return window.innerWidth < 600; }
  // Eje de categorías para barras horizontales: en celular corta las etiquetas largas en dos líneas.
  function catY(data) { var a = axisCat(data); a.axisLabel = { color: C.txt2, fontSize: movil() ? 10.5 : 12, width: movil() ? 78 : 160, overflow: 'break', lineHeight: 13 }; return a; }
  function mk(el) { var c = echarts.init(el, null, { renderer: 'svg' }); charts.push(c); return c; }
  var eraMovil = window.innerWidth < 600;
  window.addEventListener('resize', function () {
    // Al cruzar el tamaño de celular se redibuja la vista con el diseño adecuado.
    if (movil() !== eraMovil) { eraMovil = movil(); var y = window.scrollY; router(); window.scrollTo(0, y); return; }
    charts.forEach(function (c) { c.resize(); });
  });
  var base = {
    textStyle: { fontFamily: FONT, color: '#1d2433' },
    grid: { left: 12, right: 24, top: 30, bottom: 28, containLabel: true },
    // confine: el recuadro se queda dentro del gráfico; en celular además se ajusta el ancho y el texto baja de línea.
    tooltip: { confine: true, backgroundColor: '#fff', borderColor: '#dde3ec', textStyle: { color: '#1d2433', fontSize: 12 },
      extraCssText: 'box-shadow:0 4px 14px rgba(0,0,0,.12);border-radius:8px;white-space:normal;max-width:min(320px,calc(100vw - 40px));overflow-wrap:anywhere;' }
  };
  function axisY(fmt) { return { type: 'value', splitNumber: 4, axisLabel: { color: C.txt2, formatter: function (v) { return String(fmt(v)).replace(/^-/, '−'); }, hideOverlap: true }, splitLine: { lineStyle: { color: C.grid } } }; }
  function axisCat(data) { return { type: 'category', data: data, axisLine: { lineStyle: { color: '#c3cad6' } }, axisTick: { show: false }, axisLabel: { color: C.txt2 } }; }

  function chartReservas(el, s, visibles) {
    var esc_ = s.escenarios.filter(function (e) { return e.reservas && visibles[e.id]; });
    var years = {}; s.escenarios.forEach(function (e) { if (e.reservas) Object.keys(e.reservas.valores).forEach(function (y) { years[y] = 1; }); });
    var xs = Object.keys(years).map(Number).sort(function (a, b) { return a - b; });
    var few = esc_.length <= 4 && !movil();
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
      grid: { left: 8, right: movil() ? 70 : 90, top: 10, bottom: 24, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var e = es[p.dataIndex]; return '<b>' + NOMBRE_ESC[e.id] + '</b><br>Balance actuarial: <b>' + usd(e.balance_actuarial) + '</b><br>' + (e.balance_actuarial < 0 ? 'Déficit' : 'Superávit'); } }),
      yAxis: catY(es.map(function (e) { return NOMBRE_ESC[e.id]; })),
      xAxis: Object.assign(axisY(function (v) { return nf(0).format(v) + (movil() ? '' : ' mil M'); }), { splitNumber: movil() ? 2 : 4 }),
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
    if (movil()) {
      // En celular las barras van horizontales para que se lean los nombres de los escenarios.
      var er = es.slice().reverse();
      c.setOption(Object.assign({}, base, {
        grid: { left: 8, right: 62, top: 26, bottom: 24, containLabel: true },
        tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var e = er[p.dataIndex]; return '<b>' + NOMBRE_ESC[e.id] + '</b><br>Prima suficiente: <b>' + pct(e.prima_suficiente, dec) + '</b><br>Aporte vigente: ' + pct(v, dec); } }),
        yAxis: catY(er.map(function (e) { return NOMBRE_ESC[e.id]; })),
        xAxis: Object.assign(axisY(function (x) { return String(x).replace('.', ',') + ' %'; }), { splitNumber: 2, max: function (m) { return +(Math.max(m.max, v) * 1.1).toPrecision(2); }, axisLabel: { color: C.txt2, showMaxLabel: false, hideOverlap: true, formatter: function (x) { return String(x).replace('.', ',') + ' %'; } } }),
        series: [{ type: 'bar', barMaxWidth: 18, data: er.map(function (e) { return { value: e.prima_suficiente, itemStyle: { color: color(e.id), borderRadius: [0, 4, 4, 0] } }; }),
          label: { show: true, position: 'right', color: '#1d2433', fontSize: 11, formatter: function (p) { return pct(p.value, dec); } },
          markLine: { silent: true, symbol: 'none', lineStyle: { color: C.navy, width: 2, type: 'dashed' }, label: { formatter: 'Vigente ' + pct(v, dec), position: 'end', color: C.navy, fontWeight: 600, fontSize: 11 }, data: [{ xAxis: v }] } }]
      }));
      return;
    }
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
    var ult = es.length ? es[es.length - 1].ultimo_anio_reserva_positiva : 2030;
    var mx = Math.ceil((ult + 3) / 5) * 5, c = mk(el);
    c.setOption(Object.assign({}, base, {
      grid: { left: 8, right: 70, top: 10, bottom: 24, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var e = es[p.dataIndex]; return '<b>' + NOMBRE_ESC[e.id] + '</b><br>Último año con reserva: <b>' + e.ultimo_anio_reserva_positiva + '</b>'; } }),
      yAxis: catY(es.map(function (e) { return NOMBRE_ESC[e.id]; })),
      xAxis: { type: 'value', min: 2020, max: mx, interval: movil() && mx - 2020 > 15 ? 10 : 5, showMaxLabel: !movil(), axisLabel: { color: C.txt2, formatter: String }, splitLine: { lineStyle: { color: C.grid } } },
      series: [{ type: 'bar', barMaxWidth: 18, data: es.map(function (e) { return { value: e.ultimo_anio_reserva_positiva, itemStyle: { color: color(e.id), borderRadius: [0, 4, 4, 0] } }; }),
        label: { show: true, position: 'right', color: '#1d2433', fontWeight: 600, formatter: function (p) { return 'hasta ' + p.value; } } }]
    }));
  }

  function chartComp(el, comp) {
    var it = comp.items.slice().sort(function (a, b) { return a.valor - b.valor; });
    var c = mk(el);
    c.setOption(Object.assign({}, base, {
      grid: { left: 12, right: 70, top: 10, bottom: 24, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { return p.name + ': <b>' + pct(p.value, 2) + '</b> ' + String(comp.unidad).replace(/^%\s*/, ''); } }),
      yAxis: catY(it.map(function (i) { return i.etiqueta; })),
      xAxis: Object.assign(axisY(function (x) { return x + ' %'; }), { splitNumber: movil() ? 2 : 4 }),
      series: [{ type: 'bar', barMaxWidth: 20, itemStyle: { color: C.azul, borderRadius: [0, 4, 4, 0] }, data: it.map(function (i) { return { name: i.etiqueta, value: i.valor }; }),
        label: { show: true, position: 'right', formatter: function (p) { return pct(p.value, p.value < 0.1 ? 3 : 2); }, color: '#1d2433', fontSize: 11.5 } }]
    }));
  }

  // Ingresos y egresos: histórico contable (2014-2024) unido a la proyección del escenario elegido.
  var NOTA_FLUJO = {
    ivm: 'Egresos históricos: pensiones y auxilio de funerales. Ingresos proyectados: aportes, aporte del Estado y excedente de gasto administrativo; egresos proyectados: prestaciones y gasto administrativo. Según el estudio, la contabilidad registra completo el aporte del Estado de cada año aunque el Estado no lo pague en ese año.',
    sal: 'Los gastos de 2014–2024 son los registrados en la contabilidad del fondo. Según el estudio, están por debajo de lo real porque la auditoría de la facturación de las unidades médicas tiene unos 5 años de retraso y ese gasto aún no se registra. Lo proyectado desde 2025 es el costo estimado de las prestaciones.',
    rtr: 'Los egresos proyectados son las prestaciones: las tablas del estudio muestran además el gasto administrativo, pero no lo restan del balance corriente.',
    ssc: 'Egresos históricos: prestaciones de jubilación y salud. Los ingresos proyectados incluyen el aporte del Estado; los egresos, todas las prestaciones (con dispensarios). Según el estudio, desde 2019 el Estado no paga o paga solo en parte el 40 % de las pensiones de invalidez y vejez, aunque la contabilidad lo registra completo como ingreso.',
    ces: 'Los egresos proyectados son los pagos de cesantía a los afiliados, que se cubren con sus cuentas individuales.',
    des: 'El estudio presenta el histórico desde 2017.'
  };
  function escala(maxv) { return maxv >= 2e9 ? { d: 1e9, u: 'mil M', dec: 1 } : { d: 1e6, u: 'M', dec: 0 }; }
  function chartFlujo(el, s, e) {
    var h = s.historico, f = e.flujo;
    var xs = (h ? h.anios : []).concat(f.anios);
    var mx = Math.max.apply(null, f.ingresos.concat(f.egresos, h ? h.ingresos.concat(h.egresos) : []));
    var k = escala(mx), nh = h ? h.anios.length : 0, ultH = h ? h.anios[nh - 1] : null;
    var serie = function (hv, pv, hist) { return xs.map(function (y, i) {
      if (i < nh) return hist ? hv[i] / k.d : (i === nh - 1 ? hv[i] / k.d : null); // el último dato histórico une las dos líneas
      return hist ? null : pv[i - nh] / k.d; }); };
    var ci = '#0a7a32', ce = '#c62828';
    var linea = function (nom, col, data, punteada) { return { name: nom, type: 'line', data: data, symbol: 'circle', symbolSize: 5, showSymbol: !punteada || f.anios.length <= 12, connectNulls: false,
      lineStyle: { width: 2.5, color: col, type: punteada ? [6, 4] : 'solid' }, itemStyle: { color: col } }; };
    var c = charts.find(function (q) { return q.getDom() === el; }) || mk(el);
    var series = [];
    if (h) { series.push(linea('Ingresos', ci, serie(h.ingresos, f.ingresos, true), false)); series.push(linea('Egresos', ce, serie(h.egresos, f.egresos, true), false)); }
    series.push(linea('Ingresos proyectados', ci, serie(h ? h.ingresos : [], f.ingresos, false), true));
    series.push(linea('Egresos proyectados', ce, serie(h ? h.egresos : [], f.egresos, false), true));
    if (h) series[0].markArea = { silent: true, itemStyle: { color: 'rgba(35,51,81,.05)' }, label: { show: true, position: 'insideTop', color: C.txt2, fontSize: 11, formatter: movil() ? 'Proyección' : 'Proyección (escenario ' + NOMBRE_ESC[e.id].toLowerCase() + ')' },
      data: [[{ xAxis: String(ultH) }, { xAxis: String(xs[xs.length - 1]) }]] };
    var fmtv = function (v) { return 'USD ' + nf(k.dec).format(v) + ' ' + k.u; };
    c.setOption(Object.assign({}, base, {
      grid: { left: 8, right: 16, top: 34, bottom: movil() ? 64 : 44, containLabel: true },
      legend: { bottom: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 4, textStyle: { color: C.txt2, fontSize: movil() ? 10.5 : 12 },
        data: (h ? ['Ingresos', 'Egresos'] : []).concat(['Ingresos proyectados', 'Egresos proyectados']) },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', formatter: function (ps) {
        var y = +ps[0].axisValue, i = xs.indexOf(y), proy = i >= nh;
        var ing = proy ? f.ingresos[i - nh] : h.ingresos[i], egr = proy ? f.egresos[i - nh] : h.egresos[i], dif = ing - egr;
        return '<b>' + y + '</b> · ' + (proy ? 'Proyección' : 'Dato contable') + '<br>' +
          '<span style="color:' + ci + '">●</span> Ingresos: <b>' + fmtv(ing / k.d) + '</b><br>' +
          '<span style="color:' + ce + '">●</span> Egresos: <b>' + fmtv(egr / k.d) + '</b><br>' +
          'Diferencia: <b style="color:' + (dif < 0 ? ce : ci) + '">' + (dif < 0 ? '−' : '+') + fmtv(Math.abs(dif) / k.d) + '</b>'; } }),
      xAxis: Object.assign(axisCat(xs.map(String)), { boundaryGap: false, axisLabel: { color: C.txt2, interval: function (i, v) { return +v % (movil() ? 10 : 5) === 0; } } }),
      yAxis: Object.assign(axisY(function (v) { return nf(k.dec && v % 1 ? 1 : 0).format(v) + (movil() ? '' : ' ' + k.u); }), { min: 0,
        name: movil() ? 'USD ' + k.u : '', nameTextStyle: { color: C.txt2, fontSize: 10.5, align: 'left' } }),
      series: series
    }), true);
  }

  function chartDemo(el, demo, conSoporte) {
    var pick = demo.serie.filter(function (r, i) { return r.anio % 5 === 0 || i === 0 || i === demo.serie.length - 1; });
    var c = mk(el), M = function (v) { return v >= 1e6 ? nf(1).format(v / 1e6) + ' M' : nf(0).format(v / 1e3) + ' mil'; };
    c.setOption(Object.assign({}, base, {
      legend: { top: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 12, textStyle: { color: '#1d2433' } },
      grid: { left: 12, right: 16, top: 36, bottom: 24, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) {
        var r = pick[ps[0].dataIndex];
        return '<b>' + r.anio + '</b><br>' + ps.map(function (p) { return p.marker + p.seriesName + ': <b>' + ent(p.value) + '</b>'; }).join('<br>') + '<br>Afiliados por pensionista: <b>' + nf(1).format(r.afiliados / r.pensionistas) + '</b>'; } }),
      xAxis: axisCat(pick.map(function (r) { return r.anio; })), yAxis: axisY(M),
      series: [
        { name: 'Afiliados que aportan', type: 'bar', barGap: '10%', barMaxWidth: 22, itemStyle: { color: color('legal'), borderRadius: [4, 4, 0, 0] }, data: pick.map(function (r) { return r.afiliados; }) },
        { name: 'Pensionistas', type: 'bar', barMaxWidth: 22, itemStyle: { color: color('base'), borderRadius: [4, 4, 0, 0] }, data: pick.map(function (r) { return r.pensionistas; }) }
      ]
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
  function pg(s, p) { return ''; }
  // Quita referencias a páginas o tablas del PDF (p. 57, pp. 3-4, t. 9.1) de los textos.
  function sinPag(t) { return String(t == null ? '' : t).replace(/\s*\((?:p|pp|pág|t)\.\s?[\d.,–\- ]+\)/gi, '').replace(/\s*\b(?:p|pp|pág)\.\s?\d+[\d–\-]*\.?\s*$/i, ''); }
  // En el SSC la prima la aportan las familias campesinas, no se calcula sobre un salario.
  function etqAporte(s) { return s.id === 'ssc' ? '% de aporte de las familias campesinas' : '% de aporte sobre el salario'; }
  function fin(s) { return parseInt(s.horizonte.slice(5, 9), 10); }
  function d2(v) { return v < 1 ? 3 : 2; }
  function compact(v) { var a = Math.abs(v), sg = v < 0 ? '−' : '';
    return a >= 1e9 ? sg + 'USD ' + nf(a >= 1e11 ? 0 : 1).format(a / 1e9) + ' mil M' : sg + 'USD ' + nf(0).format(a / 1e6) + ' M'; }
  function meter(nec, vig) {
    var mx = Math.max(nec, vig), dec = d2(Math.min(nec, vig));
    return '<div class="meter"><div class="row"><span>Se necesita</span><span class="bar"><b style="width:' + (nec / mx * 100) + '%;background:' + (nec > vig ? '#d9534f' : '#2e8b57') + '"></b></span><span class="v">' + pct(nec, dec) + '</span></div>' +
      '<div class="row"><span>Se cobra hoy</span><span class="bar"><b style="width:' + (vig / mx * 100) + '%;background:' + C.navy + '"></b></span><span class="v">' + pct(vig, dec) + '</span></div></div>';
  }

  // Pestañas de seguros: se construyen una vez; al cambiar de seguro la barra se desliza,
  // al pasar el mouse aparece un resumen y se puede navegar con las flechas del teclado.
  var tabPop = null;
  function resumenTab(s) {
    if (s.id === 'inicio') return '<div class="tp-t">Resumen general</div><div class="tp-r">Estado de los 6 seguros y supuestos comunes</div>';
    var r = escRef(s), st = estado(s), y = r.ultimo_anio_reserva_positiva;
    return '<div class="tp-t">' + esc(s.nombre) + ' <span class="badge ' + (st.ok ? 'ok' : 'mal') + '">' + (st.ok ? '✓ Superávit' : '⚠ Déficit') + '</span></div>' +
      '<div class="tp-r"><span>Reserva alcanza</span><b class="' + (y == null ? 'ok' : 'mal') + '">' + (y == null ? 'hasta ' + fin(s) + '+' : 'hasta ' + y) + '</b></div>' +
      '<div class="tp-r"><span>Balance actuarial</span><b class="' + (r.balance_actuarial < 0 ? 'mal' : 'ok') + '">' + compact(r.balance_actuarial) + '</b></div>' +
      '<div class="tp-n">Escenario ' + NOMBRE_ESC[r.id].toLowerCase() + ' · clic para ver el detalle</div>';
  }
  function tabs(actual) {
    var nav = document.getElementById('tabs');
    var items = [{ id: 'inicio', nombre: 'Resumen' }].concat(D.seguros);
    if (!nav.dataset.listo) {
      nav.dataset.listo = '1';
      nav.setAttribute('role', 'tablist');
      nav.innerHTML = items.map(function (s) {
        var st = s.id === 'inicio' ? null : estado(s);
        return '<a href="#' + s.id + '" role="tab" data-id="' + s.id + '">' + (st ? '<span class="st ' + (st.ok ? '' : 'mal') + '"></span>' : '<span class="st home"></span>') + esc(s.nombre) + '</a>';
      }).join('') + '<span class="tab-ind" aria-hidden="true"></span>';
      tabPop = document.createElement('div'); tabPop.className = 'tab-pop'; tabPop.setAttribute('role', 'tooltip'); document.body.appendChild(tabPop);
      var oculta = null;
      var muestra = function (a) {
        clearTimeout(oculta);
        var s = items.find(function (x) { return x.id === a.dataset.id; });
        tabPop.innerHTML = resumenTab(s);
        var b = a.getBoundingClientRect();
        tabPop.style.left = Math.max(8, Math.min(b.left, window.innerWidth - 290)) + 'px';
        tabPop.style.top = (b.bottom + 6) + 'px';
        tabPop.classList.add('on');
      };
      var esconde = function () { oculta = setTimeout(function () { tabPop.classList.remove('on'); }, 80); };
      nav.querySelectorAll('a').forEach(function (a) {
        a.addEventListener('mouseenter', function () { muestra(a); });
        a.addEventListener('mouseleave', esconde);
        a.addEventListener('focus', function () { muestra(a); });
        a.addEventListener('blur', esconde);
        a.addEventListener('click', function () { tabPop.classList.remove('on'); });
      });
      nav.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var ls = Array.prototype.slice.call(nav.querySelectorAll('a')), i = ls.indexOf(document.activeElement);
        if (i < 0) return;
        e.preventDefault();
        var n = ls[(i + (e.key === 'ArrowRight' ? 1 : ls.length - 1)) % ls.length];
        n.focus(); location.hash = n.dataset.id;
      });
      window.addEventListener('resize', function () { mueveInd(); });
    }
    nav.querySelectorAll('a').forEach(function (a) { var on = a.dataset.id === actual; a.classList.toggle('activo', on); a.setAttribute('aria-selected', on ? 'true' : 'false'); });
    mueveInd();
    var act = nav.querySelector('a.activo'); if (act) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function mueveInd() {
    var nav = document.getElementById('tabs'), a = nav.querySelector('a.activo'), ind = nav.querySelector('.tab-ind');
    if (!a || !ind) return;
    ind.style.width = a.offsetWidth + 'px'; ind.style.transform = 'translateX(' + a.offsetLeft + 'px)';
  }

  var spy = null;
  function secciones() {
    var secs = Array.prototype.slice.call(main.querySelectorAll('section.sec'));
    var ul = document.getElementById('secList');
    ul.innerHTML = secs.map(function (x, i) { return '<li><a href="#" data-sec="' + x.id + '"><span class="n">' + (i + 1) + '</span>' + esc(x.dataset.t) + '</a></li>'; }).join('');
    var links = Array.prototype.slice.call(ul.querySelectorAll('a'));
    var fijo = null; // sección elegida con un clic: se mantiene hasta que termina el desplazamiento
    function marca(id) { links.forEach(function (a) { a.classList.toggle('activo', a.dataset.sec === id); }); }
    function calcula() {
      if (!secs.length) return;
      // Activa la última sección cuyo inicio ya pasó la línea de lectura (bajo la cabecera fija).
      // Cerca del final la página ya no puede subir más: la línea baja poco a poco hasta el borde
      // inferior, así las secciones cortas del final también se activan una por una.
      var vh = window.innerHeight, resta = document.documentElement.scrollHeight - (window.scrollY + vh);
      var avance = Math.max(0, Math.min(1, 1 - resta / (vh * 0.8)));
      var linea = 150 + (vh - 150 - 40) * avance, act = secs[0].id;
      secs.forEach(function (x) { if (x.getBoundingClientRect().top - linea <= 0) act = x.id; });
      // Al llegar al final de la página, la última sección queda activa aunque sea corta.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) act = secs[secs.length - 1].id;
      marca(fijo || act);
    }
    var pend = false, tFin = null;
    if (spy) window.removeEventListener('scroll', spy);
    spy = function () {
      if (!pend) { pend = true; requestAnimationFrame(function () { pend = false; calcula(); }); }
      clearTimeout(tFin); tFin = setTimeout(function () { fijo = null; calcula(); }, 150);
    };
    window.addEventListener('scroll', spy, { passive: true });
    links.forEach(function (a) { a.addEventListener('click', function (e) {
      e.preventDefault(); fijo = a.dataset.sec; marca(fijo);
      document.getElementById(a.dataset.sec).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }); });
    calcula();
  }
  function sec(id, t, html) { return '<section class="sec" id="' + id + '" data-t="' + esc(t) + '"><h2 class="section-t">' + esc(t) + '</h2>' + html + '</section>'; }

  function tablaSost() {
    var filas = D.seguros.map(function (s) {
      var r = escRef(s), f = r.flujo;
      if (!f) return '';
      var y = f.primer_anio_egresos_mayores, a = f.anios_cubre_reserva, q = f.ingresos_sobre_egresos, ry = r.ultimo_anio_reserva_positiva;
      return '<tr><td><b>' + esc(s.nombre) + '</b><br><span class="fuente">Escenario ' + NOMBRE_ESC[r.id].toLowerCase() + '</span></td>' +
        '<td class="num ' + (q < 100 ? 'mal' : 'ok') + '">' + pct(q, 1) + '</td>' +
        '<td class="' + (y == null ? 'ok' : 'mal') + '">' + (y == null ? 'No ocurre hasta ' + f.anios[f.anios.length - 1] : 'Desde ' + y) + '</td>' +
        '<td class="num">' + (s.id === 'ces' ? '—' : a == null ? 'Sin reserva' : nf(1).format(a) + ' años') + '</td>' +
        '<td class="' + (ry == null ? 'ok' : 'mal') + '">' + (ry == null ? 'Hasta ' + fin(s) + '+' : 'Hasta ' + ry) + '</td></tr>';
    }).join('');
    return '<div class="card"><p class="sub">Escenario base (o legal si el estudio no tiene base). Calculado con las tablas de balance corriente de cada estudio; el detalle por escenario está en la pestaña de cada seguro.</p>' +
      '<div style="overflow:auto"><table class="datos sost"><tr><th>Seguro</th><th style="text-align:right">Ingresos / egresos ' + 2025 + '</th><th>Egresos mayores que ingresos</th><th style="text-align:right">Años de egresos que cubre la reserva</th><th>Reserva alcanza</th></tr>' + filas + '</table></div>' +
      '<p class="fuente" style="margin-top:8px">Cesantía no se compara por años de cobertura porque su reserva corresponde sobre todo a las cuentas individuales. Salud se proyecta a 10 años y el Seguro Social Campesino a 20.</p></div>';
  }

  function vistaInicio() {
    var def = D.seguros.filter(function (s) { return !estado(s).ok; }), sup = D.seguros.filter(function (s) { return estado(s).ok; });
    var prim = D.seguros.map(function (s) { return { s: s, y: escRef(s).ultimo_anio_reserva_positiva }; }).filter(function (x) { return x.y != null; }).sort(function (a, b) { return a.y - b.y; })[0];
    var nombres = function (l) { return l.map(function (s) { return esc(s.nombre); }).join(' · '); };
    var info = '<div class="grid g3 info">' +
      '<div class="card info-box mal"><div class="num">' + def.length + '</div><div><div class="t">seguros con déficit</div><div class="s">' + nombres(def) + '</div></div></div>' +
      '<div class="card info-box ok"><div class="num">' + sup.length + '</div><div><div class="t">seguros con superávit</div><div class="s">' + nombres(sup) + '</div></div></div>' +
      (prim ? '<div class="card info-box neu"><div class="num">' + (prim.y + 1) + '</div><div><div class="t">primer año en que un fondo se queda sin reserva</div><div class="s">' + esc(prim.s.nombre) + ', escenario ' + NOMBRE_ESC[escRef(prim.s).id].toLowerCase() + '</div></div></div>' : '') +
      '</div>';
    var cards = D.seguros.map(function (s) {
      var r = escRef(s), st = estado(s), neg = r.balance_actuarial < 0;
      var aporte = r.prima_suficiente != null
        ? '<div class="s ap"><b>' + etqAporte(s) + '</b></div>' + meter(r.prima_suficiente, s.prima_vigente.valor)
        : '<div class="s ap">Aporte personal de ' + pct(s.prima_vigente.valor, 0) + ' del salario, que se acumula en cuentas individuales</div>';
      return '<div class="card seguro-card seg-card" data-go="' + s.id + '" role="link" tabindex="0">' +
        '<div class="head"><span class="nm">' + esc(s.nombre) + '</span><span class="badge ' + (st.ok ? 'ok' : 'mal') + '">' + (st.ok ? '✓ Superávit' : '⚠ Déficit') + '</span></div>' +
        '<div class="s">Balance actuarial (' + s.horizonte.slice(0, 9) + ')</div><div class="big ' + (neg ? 'mal' : 'ok') + '">' + compact(r.balance_actuarial) + '</div>' +
        aporte + '<span class="ver">Ver detalle →</span></div>';
    }).join('');
    var h = D.hipotesis.items.map(function (i) { return '<tr><td>' + i.etiqueta + '</td><td class="num">' + pct(i.valor) + '</td></tr>'; }).join('');
    main.innerHTML =
      '<div class="hero"><h1>Estudios Actuariales</h1><p>Seguros administrados por el IESS · corte al 31 de diciembre de 2024</p></div>' +
      sec('panorama', 'Panorama general', info) +
      sec('seguros', 'Estado de cada seguro',
        '<div class="card"><h2>¿Hasta cuándo alcanzan las reservas?</h2><p class="sub">Escenario base (o legal si el estudio no tiene base).</p><div id="cAgotGen" class="chart sm"></div></div>' +
        '<div class="grid g3" style="margin-top:16px">' + cards + '</div>') +
      sec('sostenibilidad', 'Sostenibilidad comparada', tablaSost()) +
      sec('supuestos', 'Supuestos y glosario',
        '<div class="grid g2"><div class="card"><h2>Hipótesis de los estudios a 40 años</h2><p class="sub">Invalidez, Vejez y Muerte; Riesgos del Trabajo; Cesantía y Desempleo (2025–2064).</p><table class="datos">' + h + '</table><p class="sub" style="margin-top:10px">Salud (10 años) y Seguro Social Campesino (20 años) usan supuestos propios según su horizonte.</p>' + fuente(D.seguros[0], D.hipotesis.pagina_ivm, 'tabla 1.1') + '</div>' +
        '<div class="card glosario"><h2>Cómo leer</h2><dl><dt>Balance actuarial</dt><dd>Lo que el fondo tendrá menos lo que deberá pagar, a valor de hoy. Negativo = déficit.</dd><dt>Aporte que se necesita</dt><dd>% del salario que haría falta cobrar para cubrir todas las prestaciones (prima suficiente).</dd><dt>Escenarios</dt><dd>Cada estudio define los suyos. En general: Legal, se cumple la normativa vigente; Base, lo más probable; Pesimista, condiciones adversas. El detalle de cada uno está en la pestaña del seguro.</dd></dl></div></div>') +
      '<div class="foot">' + esc(D.meta.nota) + '</div>';
    var rows = D.seguros.map(function (s) { var r = escRef(s); return { s: s, r: r, y: r.ultimo_anio_reserva_positiva != null ? r.ultimo_anio_reserva_positiva : fin(s), ok: r.ultimo_anio_reserva_positiva == null }; }).sort(function (a, b) { return a.y - b.y; });
    var c = mk(document.getElementById('cAgotGen'));
    c.setOption(Object.assign({}, base, {
      grid: { left: 8, right: movil() ? 100 : 150, top: 10, bottom: 28, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (p) { var r = rows[p.dataIndex]; return '<b>' + r.s.nombre + '</b> (escenario ' + NOMBRE_ESC[r.r.id].toLowerCase() + ')<br>' + (r.ok ? 'La reserva no se agota hasta ' + r.y : 'Último año con reserva positiva: <b>' + r.y + '</b>'); } }),
      yAxis: catY(rows.map(function (r) { return r.s.nombre; })),
      xAxis: { type: 'value', min: 2020, max: 2066, interval: movil() ? 20 : 10, showMaxLabel: false, axisLabel: { color: C.txt2, formatter: String }, splitLine: { lineStyle: { color: C.grid } } },
      series: [{ type: 'bar', barMaxWidth: 18, data: rows.map(function (r) { return { value: r.y, itemStyle: { color: r.ok ? '#2e8b57' : '#d9534f', borderRadius: [0, 4, 4, 0] } }; }),
        label: { show: true, position: 'right', color: '#1d2433', fontWeight: 600, formatter: function (p) { var r = rows[p.dataIndex]; return r.ok ? (movil() ? '✓ ' : '✓ alcanza hasta ') + r.y : '⚠ hasta ' + r.y; }, fontSize: movil() ? 11 : 12 } }]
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
    t.push('<div class="card kpi ' + (ok ? 'ok' : 'mal') + '">' + pg(s, e.fuente_pagina) + '<div class="q">¿Hasta cuándo alcanza la reserva?</div><div class="big ' + (ok ? 'ok' : 'mal') + '">' + reservaTxt + '</div></div>');
    t.push('<div class="card kpi ' + (sup ? 'ok' : 'mal') + '">' + pg(s, e.fuente_pagina) + '<div class="q">Resultado del fondo (' + s.horizonte.slice(0, 9) + ')</div><div class="big ' + (sup ? 'ok' : 'mal') + '">' + (sup ? 'Superávit' : 'Déficit') + '</div><div class="s">' + compact(e.balance_actuarial) + ' a valor presente</div></div>');
    if (e.prima_suficiente != null) {
      var v = s.prima_vigente.valor, x = e.prima_suficiente / v;
      t.push('<div class="card kpi ' + (x > 1 ? 'mal' : 'ok') + '">' + pg(s, e.fuente_pagina) + '<div class="q">' + etqAporte(s) + '</div><div class="big ' + (x > 1 ? 'mal' : 'ok') + '">' + (x > 1 ? nf(1).format(x) + ' veces' : 'Alcanza') + '</div><div class="s">' + (x > 1 ? 'lo que se cobra hoy' : 'lo que se cobra hoy es suficiente') + '</div>' + meter(e.prima_suficiente, v) + '</div>');
    } else {
      t.push('<div class="card kpi neu">' + pg(s, s.prima_vigente.pagina) + '<div class="q">' + esc(s.prima_vigente.etiqueta) + '</div><div class="big">' + pct(s.prima_vigente.valor) + '</div><div class="s">del salario</div></div>');
    }
    var h = s.kpi_extra || (s.indicadores && s.indicadores[0]);
    if (s.id === 'ivm') t.push('<div class="card kpi mal">' + pg(s, 59) + '<div class="q">Afiliados por cada pensionista</div><div class="big">4,3 → 1,1</div><div class="s">de 2024 a 2064 (crítico bajo 3)</div></div>');
    else if (h) t.push('<div class="card kpi neu">' + pg(s, h.pagina) + '<div class="q">' + esc(h.etiqueta) + '</div><div class="big">' + (h.formato === 'usd' ? compact(h.valor) : fmtInd(h)) + '</div></div>');
    return '<div class="grid g4">' + t.join('') + '</div>';
  }

  function sostenibilidad(s, e) {
    var f = e.flujo, h = s.historico, t = [];
    if (!f) return '<p class="sub">El estudio no publica el flujo anual de este escenario.</p>';
    var r = f.ingresos_sobre_egresos, ok = r >= 100;
    t.push('<div class="card kpi ' + (ok ? 'ok' : 'mal') + '"><div class="q">Ingresos frente a egresos en ' + f.anios[0] + '</div><div class="big ' + (ok ? 'ok' : 'mal') + '">' + pct(r, 1) + '</div><div class="s">' + (ok ? 'los ingresos cubren todos los egresos del año' : 'de los egresos se cubre con los ingresos del año; el faltante debe salir de la reserva') + '</div></div>');
    var y = f.primer_anio_egresos_mayores, fy = f.anios[f.anios.length - 1];
    t.push('<div class="card kpi ' + (y == null ? 'ok' : 'mal') + '"><div class="q">¿Desde cuándo se gasta más de lo que ingresa?</div><div class="big ' + (y == null ? 'ok' : 'mal') + '">' + (y == null ? 'No ocurre' : 'Desde ' + y) + '</div><div class="s">' + (y == null ? 'hasta ' + fy + ' los ingresos superan a los egresos cada año' : 'primer año proyectado con egresos mayores que ingresos') + '</div></div>');
    if (s.id !== 'ces') {
      var a = f.anios_cubre_reserva;
      t.push('<div class="card kpi ' + (a == null ? 'mal' : a < 1 ? 'mal' : 'neu') + '"><div class="q">¿Cuántos años de egresos cubre la reserva inicial?</div><div class="big ' + (a == null || a < 1 ? 'mal' : '') + '">' + (a == null ? 'Sin reserva' : nf(1).format(a) + ' años') + '</div><div class="s">' + (a == null ? 'el escenario parte sin reserva' : 'reserva de 2024 dividida para los egresos de ' + f.anios[0]) + '</div></div>');
    } else {
      t.push('<div class="card kpi neu"><div class="q">Reserva inicial</div><div class="big">' + compact(e.reservas.valores[f.anios[0] - 1]) + '</div><div class="s">corresponde sobre todo a las cuentas individuales de los afiliados</div></div>');
    }
    if (h) {
      var n = h.anios.length - 1, rh = h.ingresos[n] / h.egresos[n] * 100;
      t.push('<div class="card kpi neu"><div class="q">Ingresos frente a egresos en ' + h.anios[n] + ' (contable)</div><div class="big">' + pct(rh, 1) + '</div><div class="s">según los estados financieros del fondo</div></div>');
    }
    return '<div class="grid g4">' + t.join('') + '</div>';
  }

  // Explica en palabras el gráfico de composición: el aporte necesario del escenario base repartido por concepto.
  function compSub(s) {
    var b = s.escenarios.find(function (e) { return e.id === 'base'; }), tot = b && b.prima_suficiente;
    var que = s.id === 'sal' ? 'según el grupo de personas que recibe la atención' : 'según la prestación que paga';
    return (tot ? 'En el escenario base se necesita un aporte de ' + pct(tot) + ' de la masa salarial. Aquí se ve cuánto de ese aporte corresponde a cada parte, ' + que + '.' : esc(s.composicion_prima.unidad));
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
    var tablaEsc = '<table class="datos"><tr><th>Escenario</th><th>Supuesto</th><th style="text-align:right">Balance actuarial</th><th style="text-align:right">Aporte necesario</th><th>Reserva hasta</th></tr>' +
      s.escenarios.map(function (e) { return '<tr><td><span class="esc-dot" style="background:' + color(e.id) + '"></span><b>' + NOMBRE_ESC[e.id] + '</b></td><td>' + esc(sinPag(e.descripcion)) + (e.nota ? '<br><span class="fuente">' + esc(sinPag(e.nota)) + '</span>' : '') + '</td><td class="num">' + usd(e.balance_actuarial) + '</td><td class="num">' + (e.prima_suficiente != null ? pct(e.prima_suficiente, d2(e.prima_suficiente)) : '—') + '</td><td>' + agot(e, s) + '</td></tr>'; }).join('') + '</table>';
    var aporte = [], pob = [];
    if (s.composicion_prima) aporte.push('<div class="card"><h2>' + esc(s.composicion_prima.titulo) + '</h2><p class="sub">' + compSub(s) + '</p><div id="cComp" class="chart sm"></div>' + fuente(s, s.composicion_prima.pagina) + '</div>');
    if (s.gradualidad) aporte.push('<div class="card"><h2>' + esc(s.gradualidad.titulo) + '</h2><p class="sub">% de la masa salarial que aporta cada parte.</p><div id="cGra" class="chart sm"></div>' + fuente(s, s.gradualidad.pagina, 'tabla 9.41') + '</div>');
    if (s.demografia) pob.push('<div class="card"><h2>¿Cuántos aportan y cuántos reciben pensión?</h2><p class="sub">Número de personas proyectado.</p><div id="cDem" class="chart sm"></div>' + fuente(s, s.demografia.pagina, 'tabla ' + s.demografia.tabla) + '</div>');
    if (s.id === 'ivm') pob.push('<div class="card"><h2>Afiliados que aportan por cada pensionista</h2><p class="sub">Menos de 3 se considera crítico para pagar las pensiones.</p><div id="cSop" class="chart sm"></div>' + fuente(s, s.demografia.pagina, 'calculado de la tabla 9.1') + '</div>');
    var ind = (s.indicadores || []).slice(s.id === 'ivm' ? 0 : 1).map(function (i) { return '<div class="card kpi neu mini">' + pg(s, i.pagina) + '<div class="q">' + esc(i.etiqueta) + '</div><div class="big">' + (i.formato === 'usd' ? compact(i.valor) : fmtInd(i)) + '</div></div>'; }).join('');

    var html = '<h1>' + esc(s.nombre_largo) + '</h1><p class="titular">' + esc(s.titular) + '</p>' +
      sec('kpis', 'Indicadores clave', '<div class="esc-sel" role="group" aria-label="Escenario"><span class="l">Escenario:</span>' + pills + '</div><div class="supuesto" id="escDesc"></div><div id="kpiBox"></div>');
    if (tieneRes) html += sec('reservas', 'Reserva proyectada',
      '<div class="card"><p class="sub">USD corrientes, mil millones. Bajo la línea de cero, el fondo ya no tiene reserva.</p>' +
      '<div class="toolbar">' + chips + '<span style="flex:1"></span><button class="btn" id="btnTabla">Ver tabla</button><button class="btn" id="btnCsv">Copiar datos (CSV)</button></div>' +
      '<div id="cRes" class="chart"></div><div id="tRes" class="tabla-wrap" hidden></div></div>' + anotaFuente('Reserva proyectada: ' + tablasRes));
    html += sec('escenarios', 'Comparación de escenarios', '<div class="grid g2">' +
      '<div class="card"><h2>Superávit o déficit</h2><div id="cBal" class="chart sm"></div>' + fuente(s, r.fuente_pagina) + '</div>' +
      (tienePrima ? '<div class="card"><h2>% de aporte: necesario vs. vigente</h2><div id="cPri" class="chart sm"></div>' + fuente(s, r.fuente_pagina) + '</div>' : '') +
      (deficit ? '<div class="card"><h2>¿Hasta qué año alcanza la reserva?</h2><div id="cAgo" class="chart sm"></div>' + fuente(s, r.fuente_pagina) + '</div>' : '') + '</div>');
    var tieneFlujo = s.escenarios.some(function (e) { return e.flujo; });
    if (tieneFlujo) {
      var pillsF = s.escenarios.filter(function (e) { return e.flujo; }).map(function (e) { return '<button class="pill" data-e="' + e.id + '"><i style="background:' + color(e.id) + '"></i>' + NOMBRE_ESC[e.id] + '</button>'; }).join('');
      var fh = s.historico ? s.historico.anios[0] + '–' + s.historico.anios[s.historico.anios.length - 1] : '';
      html += sec('flujo', 'Ingresos y egresos',
        '<div class="card">' +
        '<div class="esc-sel" role="group" aria-label="Escenario"><span class="l">Escenario:</span>' + pillsF + '</div>' +
        '<div id="cFlu" class="chart"></div><p class="fuente" style="margin-top:8px">' + esc(NOTA_FLUJO[s.id] || '') + '' + '</p></div>');
      html += sec('sostenibilidad', 'Indicadores de sostenibilidad', '<div class="esc-sel" role="group" aria-label="Escenario"><span class="l">Escenario:</span>' + pillsF + '</div><p class="sub" id="sostEsc"></p><div id="sostBox"></div>');
    }
    if (aporte.length) html += sec('aporte', 'El aporte en detalle', '<div class="grid g2">' + aporte.join('') + '</div>');
    if (pob.length) html += sec('poblacion', 'Afiliados y pensionistas', '<div class="grid g2">' + pob.join('') + '</div>');
    if (ind) html += sec('cifras', 'Otras cifras', '<div class="grid auto">' + ind + '</div>');
    html += sec('detalle', 'Detalle del estudio',
      '<details class="mas"><summary>Supuestos de cada escenario</summary><div style="overflow:auto">' + tablaEsc + '</div></details>' +
      '<details class="mas"><summary>Hallazgos del estudio</summary><ul class="hallazgos">' + s.hallazgos.map(function (h) { return '<li>' + esc(sinPag(h.texto)) + '</li>'; }).join('') + '</ul>' + (s.nota_prima ? '<p class="fuente">' + esc(sinPag(s.nota_prima)) + '</p>' : '') + '</details>' +
      '<div class="foot">' + esc(s.financiamiento) + ' · Horizonte ' + s.horizonte + '. ' + esc(D.meta.nota) + '</div>');
    main.innerHTML = html;

    function pinta() {
      document.getElementById('kpiBox').innerHTML = kpis(s, sel);
      document.getElementById('escDesc').innerHTML = '<span class="ico" style="background:' + color(sel.id) + '">i</span><div><div class="t">Supuesto del escenario ' + esc(NOMBRE_ESC[sel.id].toLowerCase()) + '</div><div class="d">' + esc(sel.descripcion) + (sel.nota ? ' ' + esc(sel.nota) : '') + '</div></div>';
      main.querySelectorAll('.pill').forEach(function (p) { p.classList.toggle('on', p.dataset.e === sel.id); });
      if (tieneFlujo) {
        var ef = sel.flujo ? sel : r.flujo ? r : s.escenarios.find(function (e) { return e.flujo; });
        chartFlujo(document.getElementById('cFlu'), s, ef);
        if (ef !== sel) main.querySelectorAll('#flujo .pill, #sostenibilidad .pill').forEach(function (p) { p.classList.toggle('on', p.dataset.e === ef.id); });
        document.getElementById('sostEsc').innerHTML = (ef !== sel ? 'El escenario ' + esc(NOMBRE_ESC[sel.id].toLowerCase()) + ' no tiene flujo anual publicado; se muestra el ' + esc(NOMBRE_ESC[ef.id].toLowerCase()) + '. ' : '') + 'Calculado con las tablas de balance corriente del estudio.';
        document.getElementById('sostBox').innerHTML = sostenibilidad(s, ef);
      }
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
    charts.forEach(function (c) { c.dispose(); }); charts = []; FUENTES = [];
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
