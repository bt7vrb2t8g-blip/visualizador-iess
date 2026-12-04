/* Visualizador de estudios actuariales del IESS — prototipo estático.
   Los datos viven en data/kpis.json (y su copia data/kpis.js); este archivo solo dibuja. */
(function () {
  'use strict';
  var D = window.IESS_DATA;

  var NOMBRE_ESC = { legal: 'Legal', base: 'Base', optimista: 'Optimista', pesimista: 'Pesimista', alternativo: 'Alternativo',
    reforma_integral: 'Reforma integral', reforma_urgente: 'Reforma urgente', reforma_comision: 'Propuesta Comisión' };
  var css = getComputedStyle(document.documentElement);
  function color(id) { return css.getPropertyValue('--s-' + id).trim() || '#888'; }
  var C = { navy: '#233351', azul: '#003f8a', celeste: '#53c1ef', verde: '#007435', ok: '#0a7a32', mal: '#c62828', grid: '#e6eaf0', txt2: '#5a6478' };
  var FONT = '"Open Sans", system-ui, sans-serif';

  // ---------- formato ----------
  // Signo menos tipográfico (−) en todas las cifras negativas.
  // Toda cifra con decimales se muestra con dos, redondeando desde el 5 hacia arriba (1,005 → 1,01).
  function red(v, d) { var a = Math.abs(v), t = String(a), r = t.indexOf('e') >= 0 ? Math.round(a * Math.pow(10, d)) / Math.pow(10, d) : Number(Math.round(Number(t + 'e' + d)) + 'e-' + d); return v < 0 ? -r : r; }
  var nf = function (d) { d = d > 0 ? 2 : 0; var f = new Intl.NumberFormat('es-EC', { minimumFractionDigits: d, maximumFractionDigits: d }); return { format: function (v) { var r = red(v, d); return f.format(r === 0 ? 0 : r).replace('-', '−'); } }; };
  function usd(v, compact) {
    if (v == null) return '—';
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e9) return s + 'USD ' + nf(2).format(a / 1e9) + ' mil millones';
    if (a >= 1e6) return s + 'USD ' + nf(2).format(a / 1e6) + ' millones';
    return s + 'USD ' + nf(a % 1 ? 2 : 0).format(a);
  }
  function pct(v, d) { return v == null ? '—' : nf(d == null ? 2 : d).format(v) + '%'; }
  function esc(str) { return String(str).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function escRef(s) { return s.escenarios.find(function (e) { return e.id === 'base'; }) || s.escenarios.find(function (e) { return e.id === 'legal'; }); }
  function actuales(s) { return s.escenarios.filter(function (e) { return e.id.indexOf('reforma') !== 0; }); }
  function estado(s) {
    var def = actuales(s).filter(function (e) { return e.balance_actuarial < 0; }).length, n = actuales(s).length;
    if (def === 0) return { ok: true, txt: 'Superávit en todos los escenarios' };
    if (def === n) return { ok: false, txt: 'Déficit en todos los escenarios actuales' };
    return { ok: false, txt: 'Déficit en ' + def + ' de ' + n + ' escenarios actuales' };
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
    if (movil() !== eraMovil) { eraMovil = movil(); var y = window.scrollY; if (FS) ir(); else router(); window.scrollTo(0, y); return; }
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

  // ---------- vistas ----------
  var main = document.getElementById('main');
  // Quita referencias a páginas o tablas del PDF (p. 57, pp. 3-4, t. 9.1) de los textos.
  function sinPag(t) { return String(t == null ? '' : t).replace(/\s*\((?:p|pp|pág|t)\.\s?[\d.,–\- ]+\)/gi, '').replace(/\s*\b(?:p|pp|pág)\.\s?\d+[\d–\-]*\.?\s*$/i, ''); }
  function fin(s) { return parseInt(s.horizonte.slice(5, 9), 10); }
  // Decimales de una prima: los mismos que publica el estudio (mínimo 2).
  function d2() { return 2; }
  // Cesantía es de cuentas individuales: la prima de equilibrio no aplica.
  var NO_APLICA = 'No aplica';
  function sinPrima(s) { return s && s.id === 'ces'; }
  // eje: en las marcas de los ejes las cifras redondas van sin decimales.
  function compact(v, eje) { var a = Math.abs(v), sg = v < 0 ? '−' : '', x = a >= 1e9 ? a / 1e9 : a / 1e6;
    var d = eje && red(x, 2) % 1 === 0 ? 0 : 2;
    return sg + 'USD ' + nf(d).format(x) + (a >= 1e9 ? ' mil M' : ' M'); }

  // Pestañas de seguros: se construyen una vez; al cambiar de seguro la barra se desliza,
  // al pasar el mouse aparece un resumen y se puede navegar con las flechas del teclado.
  // Nombres cortos para el menú en pantallas angostas
  // Siglas del menú, en el orden del formato de la DAIE
  var CORTO = { ivm: 'IVM', sal: 'SGSIF', ssc: 'SSC', rtr: 'SGRT', ces: 'CES', des: 'DES' }, ORDEN_MENU = ['ivm', 'sal', 'ssc', 'rtr', 'ces', 'des'];
  var tabPop = null;
  function resumenTab(s) {
    var r = escRef(s), st = estado(s), y = r.ultimo_anio_reserva_positiva;
    return '<div class="tp-t">' + esc(s.nombre) + ' <span class="badge ' + (st.ok ? 'ok' : 'mal') + '">' + (st.ok ? '✓ Superávit' : '⚠ Déficit') + '</span></div>' +
      '<div class="tp-r"><span>Reserva alcanza</span><b class="' + (y == null ? 'ok' : 'mal') + '">' + (y == null ? 'hasta ' + fin(s) + '+' : 'hasta ' + y) + '</b></div>' +
      '<div class="tp-r"><span>Balance actuarial</span><b class="' + (r.balance_actuarial < 0 ? 'mal' : 'ok') + '">' + compact(r.balance_actuarial) + '</b></div>' +
      '<div class="tp-n">Escenario ' + NOMBRE_ESC[r.id].toLowerCase() + ' · clic para ver el detalle</div>';
  }
  function tabs(actual) {
    var nav = document.getElementById('tabs');
    var items = D.seguros.slice().sort(function (a, b) { return ORDEN_MENU.indexOf(a.id) - ORDEN_MENU.indexOf(b.id); });
    if (!nav.dataset.listo) {
      nav.dataset.listo = '1';
      nav.setAttribute('role', 'tablist');
      // Dos grupos: resultados de cada seguro y reformas propuestas
      nav.innerHTML = '<div class="grupo"><span class="grupo-t">Resultados por seguro</span><div class="grupo-l">' + items.map(function (s) {
        var st = estado(s);
        return '<a href="#' + s.id + '" role="tab" data-id="' + s.id + '" title="' + esc(s.nombre_largo) + '"><span class="st ' + (st.ok ? '' : 'mal') + '"></span>' + esc(CORTO[s.id] || s.nombre) + '</a>';
      }).join('') + '</div></div><span class="grupo-sep" aria-hidden="true"></span><div class="grupo"><span class="grupo-t">Reformas propuestas</span><div class="grupo-l">' +
        REFORMAS.map(function (r) { return '<a href="#' + r.id + '" role="tab" data-id="' + r.id + '" class="ref" title="' + esc(r.nombre) + '"><span class="st rf"></span>' + esc(r.corto) + '</a>'; }).join('') +
        '</div></div><span class="tab-ind" aria-hidden="true"></span>';
      tabPop = document.createElement('div'); tabPop.className = 'tab-pop'; tabPop.setAttribute('role', 'tooltip'); document.body.appendChild(tabPop);
      var oculta = null;
      var muestra = function (a) {
        clearTimeout(oculta);
        var s = items.find(function (x) { return x.id === a.dataset.id; });
        var r = REFORMAS.find(function (x) { return x.id === a.dataset.id; });
        tabPop.innerHTML = s ? resumenTab(s) : '<div class="tp-t">' + esc(r.nombre) + '</div><div class="tp-n" style="margin-top:4px">' + esc(r.lema) + '</div>';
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

  // =====================================================================
  // Vista de cada seguro con el formato de la DAIE: Comparación / Resultados
  // =====================================================================
  var RES = window.IESS_RES = window.IESS_RES || {};
  var FS = null; // estado de la vista del seguro abierto
  var GRUPOS = { diagnostico: 'Diagnóstico', reforma_integral: 'Reforma integral', reforma_urgente: 'Reforma urgente', reforma_comision: 'Propuesta Comisión' };
  var PEST = [['resumen', 'Resumen'], ['escenario', 'Escenario'], ['balance', 'Balance actuarial'], ['dinamico', 'Balance dinámico'], ['corriente', 'Balance corriente'], ['ingresos', 'Ingresos'], ['egresos', 'Egresos'], ['comparacion', 'Comparación']];
  var METRICAS = [['balance', 'Balance actuarial'], ['prima', 'Prima de equilibrio'], ['anios', 'Años de reserva'], ['impacto', 'Impacto frente al escenario '], ['cobertura', 'Cobertura actuarial']];

  function cargaRes(id, cb) {
    if (RES[id]) return cb();
    var sc = document.createElement('script'); sc.src = 'data/res_' + id + '.js';
    sc.onload = cb; sc.onerror = function () { main.innerHTML = '<p class="cargando">No se pudieron cargar los resultados de este seguro.</p>'; };
    document.head.appendChild(sc);
  }
  // Datos de un escenario detallado (incluye las variantes de las reformas de IVM)
  function nomEsc(x) { return x.variante || NOMBRE_ESC[x.id] || x.id; }
  function busca(bal, re) { var r = bal.find(function (b) { return re.test(b[0]); }); return r ? r[1] : null; }
  function resumenEsc(s, x) {
    var b = x.balance, c = x.tablas.cor_total, k = c.cols.indexOf('Balance capitalizado'), neg = null, ult = null;
    c.anios.forEach(function (a, i) { var v = c.datos[i][k]; if (v == null) return; if (v < 0 && neg == null) neg = a; if (v >= 0 && neg == null) ult = a; });
    var d = x.tablas.din_total, r0 = d.datos[0][d.cols.indexOf('Reserva inicial')];
    if (r0 == null) r0 = c.datos[0][k];
    var act = busca(b, /^(Total activo actuarial|Activo actuarial|Activo)$/i), pas = busca(b, /^(Total pasivo actuarial|Pasivo actuarial|Pasivo)$/i);
    return { x: x, nombre: nomEsc(x), balance: busca(b, /^(Balance actuarial|Superávit actuarial|Déficit actuarial)$/i), activo: act, pasivo: pas,
      cobertura: act != null && pas ? act / pas * 100 : null, reserva: r0, prima: x.prima, primerNeg: neg, ultimo: neg == null ? fin(s) : ult,
      anios: neg == null ? fin(s) - 2024 : neg - 2025,
      vuelve: neg != null && c.datos[c.datos.length - 1][k] >= 0 ? c.anios.filter(function (a, i) { return a > neg && c.datos[i][k] >= 0 && c.datos.slice(i).every(function (r) { return r[k] >= 0; }); })[0] : null };
  }
  function refEsc(s) { var r = escRef(s); return RES[s.id].escenarios.find(function (x) { return x.id === r.id; }); }
  function principales(s) { return s.escenarios.map(function (e) { return RES[s.id].escenarios.find(function (x) { return x.id === e.id; }); }).filter(Boolean); }
  // Íconos lineales en blanco y negro para las tarjetas del Resumen.
  var ICONOS = {
    balanza: '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z"/>',
    pastel: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
    sube: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    baja: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
    monedas: '<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6M5 10v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-4M5 14v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-4"/>',
    calOk: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 15.5l2 2 4-4"/>',
    calNo: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M10 13.5l4 4M14 13.5l-4 4"/>',
    porc: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
    compara: '<path d="M4 20h16"/><rect x="5" y="9" width="4" height="11"/><rect x="15" y="4" width="4" height="16"/><path d="M10.5 7.5h3M12.5 5.5l2 2-2 2"/>',
    linea: '<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/><circle cx="7" cy="15" r="1"/><circle cx="11" cy="10" r="1"/><circle cx="14" cy="13" r="1"/><circle cx="19" cy="6" r="1"/>',
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    medidor: '<path d="M3.5 17a9 9 0 1 1 17 0"/><path d="M12 13l4-5"/><circle cx="12" cy="14" r="1.6"/>'
  };
  function icono(n) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + (ICONOS[n] || '') + '</svg>'; }
  function money(v, u) { return v == null ? '—' : nf(2).format(u === 'USD' ? v : v / 1e6); }
  function uLabel(u) { return u === 'USD' ? 'USD' : 'millones USD'; }

  function setHash() {
    var h = '#' + FS.seg + '/' + FS.modo + (FS.modo === 'resultados' ? '/' + FS.esc + '/' + FS.pest : '');
    try { if (location.hash !== h) history.replaceState(null, '', h); } catch (e) { /* algunos visores no permiten cambiar la dirección */ }
  }
  // Cambio hecho con un botón o selector: primero se actualiza la dirección y luego se redibuja.
  // LEER_URL indica si la vista debe tomar el modo, escenario y pestaña de la dirección (solo al abrir o navegar).
  var LEER_URL = true;
  function ir() { setHash(); LEER_URL = false; router(); LEER_URL = true; }
  function btns(lista, actual, attr, cls) {
    return lista.map(function (o) { return '<button class="' + (cls || 'pill') + (o[0] === actual ? ' on' : '') + '" data-' + attr + '="' + esc(o[0]) + '">' + esc(o[1]) + '</button>'; }).join('');
  }

  // ---------- descarga en Excel de cada gráfico o tabla ----------
  // Genera un .xlsx real en el navegador (zip sin compresión), sin librerías externas.
  var CRC = (function () { var t = [], c; for (var n = 0; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(archivos) {
    var enc = new TextEncoder(), partes = [], central = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    archivos.forEach(function (f) {
      var nom = enc.encode(f[0]), dat = enc.encode(f[1]), crc = crc32(dat);
      var comun = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(dat.length), u32(dat.length), u16(nom.length), u16(0));
      var loc = new Uint8Array([].concat(u32(0x04034b50), comun)); partes.push(loc, nom, dat);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), comun, u16(0), u16(0), u16(0), u32(0), u32(off))), nom);
      off += loc.length + nom.length + dat.length;
    });
    var tam = central.reduce(function (s, x) { return s + x.length; }, 0);
    var fin = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(archivos.length), u16(archivos.length), u32(tam), u32(off), u16(0)));
    return new Blob(partes.concat(central, [fin]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xmlEsc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function colL(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  // filas: arreglo de arreglos; los números quedan como números (con dos decimales en el formato), el resto como texto.
  // negrita: índices de filas que van en negrita (títulos y encabezados).
  function libroXlsx(hoja, filas, negrita) {
    // Columnas de años (Año, primer año negativo, años de reserva…) van sin decimales
    var anios = (filas[negrita[negrita.length - 1]] || []).map(function (h) { return /^(año|años de reserva)$|año con reserva/i.test(String(h)); }), anchos = [];
    filas.forEach(function (f, r) { if (negrita.indexOf(r) >= 0 && f.length === 1) return; f.forEach(function (v, i) { var l = String(v == null ? '' : typeof v === 'number' ? nf(2).format(v) : v).length; anchos[i] = Math.min(60, Math.max(anchos[i] || 8, l + 2)); }); });
    var sd = filas.map(function (f, r) {
      return '<row r="' + (r + 1) + '">' + f.map(function (v, i) {
        var ref = colL(i) + (r + 1), st = negrita.indexOf(r) >= 0 ? ' s="2"' : '';
        if (v == null || v === '') return '';
        if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + (st || (anios[i] ? '' : ' s="1"')) + '><v>' + v + '</v></c>';
        return '<c r="' + ref + '" t="inlineStr"' + st + '><is><t xml:space="preserve">' + xmlEsc(v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zip([
      ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xmlEsc(hoja.slice(0, 31)) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', X + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
      ['xl/worksheets/sheet1.xml', X + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + anchos.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (w || 10) + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + sd + '</sheetData></worksheet>']
    ]);
  }
  // Registro de descargas de la vista actual: cada botón "Excel" apunta a una función que arma sus filas.
  var XL = {}, ESCN = '', XSEG = null; // XSEG: seguro de la vista actual (null en «Todos los seguros»)
  function xlBtn(titulo, datos) {
    var id = 'x' + Object.keys(XL).length;
    XL[id] = { titulo: titulo, datos: datos };
    return '<button type="button" class="xl-btn" data-xl="' + id + '" title="Descargar estos datos en Excel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0l-5-5m5 5l5-5M4 19h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Excel</button>';
  }
  function cabCard(titulo, datos, h2) { return '<div class="card-cab"><h2>' + (h2 || esc(titulo)) + '</h2>' + xlBtn(titulo, datos) + '</div>'; }
  function nombreArchivo(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 140) + '.xlsx'; }
  main.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-xl]'); if (!b || !XL[b.dataset.xl]) return;
    var x = XL[b.dataset.xl], d = x.datos(), s = XSEG || { nombre: 'Todos los seguros', nombre_largo: 'Todos los seguros' };
    var filas = [[x.titulo], [s.nombre_largo + (d.escenario ? ' · Escenario: ' + d.escenario : '')], [d.nota || ''], []].concat([d.cab], d.filas);
    var blob = libroXlsx(x.titulo.replace(/[\\\/?*\[\]:]/g, ' '), filas, [0, 4]);
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombreArchivo(s.nombre + ' ' + (d.escenario || '') + ' ' + x.titulo);
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  });
  // Filas de una tabla anual en la unidad elegida
  function datosSerie(t, u, cols, escNombre) {
    cols = cols || t.cols.map(function (c, i) { return i; });
    var d = u === 'USD' ? 1 : 1e6;
    return function () { return { escenario: escNombre, nota: 'Cifras en ' + uLabel(u) + '.', cab: ['Año'].concat(cols.map(function (i) { return t.cols[i]; })),
      filas: t.anios.map(function (a, r) { return [a].concat(cols.map(function (i) { var v = t.datos[r][i]; return v == null ? null : Math.round(v / d * 100) / 100; })); }) }; };
  }

  function vistaFondo(s, partes) {
    XSEG = s;
    if (!RES[s.id]) { main.innerHTML = '<p class="cargando">Cargando resultados…</p>'; return cargaRes(s.id, function () { router(); }); }
    var todos = RES[s.id].escenarios;
    if (!FS || FS.seg !== s.id) FS = { seg: s.id, modo: 'comparacion', esc: escRef(s).id, pest: 'resumen', unidad: 'M', metrica: 'balance' };
    if (!LEER_URL) partes = [];
    if (partes[0]) FS.modo = ['comparacion', 'resultados'].indexOf(partes[0]) >= 0 ? partes[0] : 'comparacion';
    if (partes[1] && todos.some(function (x) { return x.id === partes[1]; })) FS.esc = partes[1];
    if (partes[2] && PEST.some(function (p) { return p[0] === partes[2]; })) FS.pest = partes[2];
    setHash();
    main.innerHTML = '<h1>' + esc(s.nombre_largo) + '</h1><p class="titular">' + esc(s.titular) + '</p>' +
      '<div class="modos" role="tablist">' + btns([['comparacion', 'Comparación'], ['resultados', 'Resultados']], FS.modo, 'modo', 'modo') + '</div><div id="vistaModo"></div>' +
      '<div class="foot">' + esc(s.financiamiento) + ' · Horizonte ' + s.horizonte + '. Cifras de las tablas de balance actuarial, balance dinámico y balance corriente del estudio actuarial con corte al 31 de diciembre de 2024.</div>';
    main.querySelectorAll('[data-modo]').forEach(function (b) { b.addEventListener('click', function () { FS.modo = b.dataset.modo; ir(); }); });
    var dest = document.getElementById('vistaModo');
    if (FS.modo === 'comparacion') vistaComparacion(s, dest);
    else vistaResultados(s, dest);
  }

  // ---------------- Comparación ----------------
  function vistaComparacion(s, dest) {
    var P = principales(s).map(function (x) { return resumenEsc(s, x); }), ref = resumenEsc(s, refEsc(s)), nRef = NOMBRE_ESC[ref.x.id].toLowerCase();
    var sup = P.filter(function (p) { return p.balance >= 0; });
    var hayNeg = P.some(function (p) { return p.primerNeg; });
    var imp = function (p) { return p.balance == null || !ref.balance ? null : (p.balance - ref.balance) / Math.abs(ref.balance) * 100; };
    var cards = [
      ['Escenarios analizados', String(P.length), 'del estudio actuarial'],
      ['Escenarios con superávit', String(sup.length), sup.length ? sup.map(function (p) { return p.nombre; }).join(', ') : 'ninguno'],
      [(ref.balance < 0 ? 'Déficit' : 'Superávit') + ' del escenario ' + nRef, compact(ref.balance), 'balance actuarial a valor presente'],
      ['Primer año sin reserva (escenario ' + nRef + ')', ref.primerNeg ? String(ref.primerNeg) : 'No se agota', ref.primerNeg ? 'la reserva se vuelve negativa' : 'hasta ' + fin(s)]
    ];
    var datosEsc = function (cols) { return function () { return { nota: 'Balance actuarial en millones USD; prima en % de la masa salarial; cobertura = activo actuarial ÷ pasivo actuarial; impacto frente al escenario ' + nRef + '.',
      cab: ['Escenario', 'Balance actuarial (millones USD)', 'Cobertura actuarial (%)', 'Último año con reserva positiva', 'Primer año con reserva negativa', 'Años de reserva', 'Prima de equilibrio (%)', 'Impacto (%)', 'Diagnóstico en el horizonte de análisis'],
      filas: P.map(function (p) { var i = imp(p), r2 = function (v) { return v == null ? null : Math.round(v * 100) / 100; };
        return [p.nombre, r2(p.balance / 1e6), r2(p.cobertura), p.ultimo, p.primerNeg || 'No se produce', p.anios, p.prima == null && sinPrima(s) ? NO_APLICA : p.prima, r2(i), p.balance < 0 ? 'Deficitario' : 'Superavitario']; }) }; }; };
    // Cesantía (cuentas individuales) no tiene prima de equilibrio: esa métrica no se ofrece
    var mets = METRICAS.filter(function (m) { return m[0] !== 'prima' || P.some(function (p) { return p.prima != null; }); });
    if (!mets.some(function (m) { return m[0] === FS.metrica; })) FS.metrica = 'balance';
    var tBal = hayNeg ? 'Balance actuarial y agotamiento de reservas' : 'Balance actuarial por escenario';
    dest.innerHTML =
      '<div class="grid g4">' + cards.map(function (c, i) { return '<div class="card kpi ' + (i === 2 ? (ref.balance < 0 ? 'mal' : 'ok') : i === 3 ? (ref.primerNeg ? 'mal' : 'ok') : 'neu') + '"><div class="q">' + esc(c[0]) + '</div><div class="big' + (i === 2 ? (ref.balance < 0 ? ' mal' : ' ok') : '') + '">' + esc(c[1]) + '</div><div class="s">' + esc(c[2]) + '</div></div>'; }).join('') + '</div>' +
      '<div class="card" style="margin-top:16px">' + cabCard(tBal, datosEsc()) + '<p class="sub">' + (hayNeg ? 'Barras: balance actuarial (mil millones USD, eje izquierdo). Puntos: primer año con reserva negativa (eje derecho).' : 'Balance actuarial en mil millones USD. En ningún escenario la reserva se vuelve negativa dentro del horizonte.') + '</p><div id="cBalAg" class="chart"></div></div>' +
      '<div class="card" style="margin-top:16px">' + cabCard('Comparación de indicadores', datosEsc()) + '<div class="esc-sel" id="metSel">' + btns(mets.map(function (m) { return [m[0], m[0] === 'impacto' ? m[1] + nRef : m[1]]; }), FS.metrica, 'met') + '</div><p class="sub" id="metNota"></p><div id="cMet" class="chart sm"></div></div>' +
      '<div class="card" style="margin-top:16px">' + cabCard('Matriz comparativa de resultados', datosEsc()) + '<div class="tabla-scroll"><table class="datos matriz"><thead><tr><th>Escenario</th><th>Balance (millones USD)</th><th>Cobertura</th><th>Último año positivo</th><th>Primer año negativo</th><th>Prima</th><th>Impacto</th><th class="th2">Diagnóstico en el<br>horizonte de análisis</th></tr></thead><tbody>' +
      P.map(function (p) { var i = imp(p); return '<tr><td><span class="esc-dot" style="background:' + color(p.x.id) + '"></span><b>' + esc(p.nombre) + '</b></td><td class="num ' + (p.balance < 0 ? 'mal' : 'ok') + '">' + money(p.balance, 'M') + '</td><td class="num">' + pct(p.cobertura) + '</td><td class="num">' + (p.primerNeg ? p.ultimo : 'Después de ' + p.ultimo) + '</td><td class="num">' + (p.primerNeg || 'No se produce') + '</td><td class="num">' + (p.prima != null ? pct(p.prima, d2(p.prima)) : sinPrima(s) ? NO_APLICA : '—') + '</td><td class="num">' + (i == null ? '—' : (i > 0 ? '+' : '') + pct(i)) + '</td><td class="' + (p.balance < 0 ? 'mal' : 'ok') + '">' + (p.balance < 0 ? 'Deficitario' : 'Superavitario') + '</td></tr>'; }).join('') +
      '</tbody></table></div><p class="fuente" style="margin-top:8px">Cobertura actuarial = activo actuarial ÷ pasivo actuarial. Impacto = variación del balance actuarial frente al escenario ' + nRef + '. Años de reserva = años hasta que la reserva se vuelve negativa (horizonte completo si no ocurre).</p></div>';
    // Gráfico de balance y año de agotamiento
    var c = mk(document.getElementById('cBalAg')), nm = P.map(function (p) { return p.nombre; });
    c.setOption(Object.assign({}, base, {
      grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var p = P[ps[0].dataIndex]; return '<b>' + esc(p.nombre) + '</b><br>Balance actuarial: <b>' + usd(p.balance) + '</b><br>Primer año con reserva negativa: <b>' + (p.primerNeg || 'no se produce') + '</b>' + (p.balance >= 0 ? '<br>Resultado: <b>Superávit</b>' : ''); } }),
      xAxis: Object.assign(axisCat(nm), { axisLabel: { color: C.txt2, interval: 0, fontSize: movil() ? 10 : 11.5, rotate: movil() && nm.length > 4 ? 45 : 0, width: movil() ? (nm.length > 4 ? 80 : 54) : 100, overflow: movil() && nm.length > 4 ? 'truncate' : 'break', lineHeight: 13 } }),
      yAxis: [Object.assign(axisY(function (v) { return nf(0).format(v) + (movil() ? '' : ' mil M'); }), {}),
        { type: 'value', show: hayNeg, min: 2024, max: fin(s) + 2, splitLine: { show: false }, axisLabel: { color: C.txt2, formatter: String, showMaxLabel: false } }],
      series: [{ type: 'bar', barMaxWidth: 40, data: P.map(function (p) { return { value: p.balance / 1e9, itemStyle: p.balance < 0 ? { color: '#fff', borderColor: color(p.x.id), borderWidth: 1.5, borderRadius: [0, 0, 4, 4] } : { color: color(p.x.id), borderRadius: [4, 4, 0, 0] } }; }) },
        { type: 'scatter', yAxisIndex: 1, symbolSize: 13, itemStyle: { color: C.navy, borderColor: '#fff', borderWidth: 2 }, data: P.map(function (p) { return p.primerNeg || null; }),
          label: { show: true, position: 'top', color: C.navy, fontWeight: 700, fontSize: 11.5, formatter: function (q) { return q.value; } } }]
    }));
    function pintaMet() {
      var m = FS.metrica, val = function (p) { return m === 'balance' ? (p.balance == null ? null : p.balance / 1e9) : m === 'prima' ? p.prima : m === 'anios' ? p.anios : m === 'impacto' ? imp(p) : p.cobertura; };
      var fmt = function (v) { return v == null ? 'No aplica' : m === 'balance' ? (v < 0 ? '−' : '') + 'USD ' + nf(2).format(Math.abs(v)) + ' mil M' : m === 'anios' ? nf(0).format(v) + ' años' : m === 'impacto' ? (v > 0 ? '+' : '') + pct(v, 2) : m === 'cobertura' ? 'Por cada $100 que se deben pagar, el activo actuarial ' + (v < 100 ? 'solo ' : '') + 'cubre $' + nf(2).format(v) + '.' : pct(v, 2); };
      // En cobertura la frase va sobre cada barra, para que se lea completa también en celular.
      var cob = m === 'cobertura';
      var notas = { balance: 'Balance actuarial a valor presente, en mil millones USD.', prima: 'Aporte que haría falta cobrar (% de la masa salarial).', anios: 'Años desde 2025 hasta que la reserva se vuelve negativa.', impacto: 'Variación del balance actuarial frente al escenario ' + nRef + '.', cobertura: 'Activo actuarial ÷ pasivo actuarial: qué parte de lo que se debe pagar está cubierta.' };
      // Solo cobertura e impacto llevan una nota visible sobre el gráfico, que explica cómo se calculan.
      var explica = { cobertura: 'Cómo se calcula: activo actuarial ÷ pasivo actuarial. Muestra qué parte de lo que el seguro debe pagar está cubierta.',
        impacto: 'Cómo se calcula: (balance actuarial del escenario − balance actuarial del escenario ' + nRef + ') ÷ valor absoluto del balance del escenario ' + nRef + '. Un valor positivo indica que el balance mejora frente al escenario ' + nRef + '; uno negativo, que empeora.' };
      var nota = document.getElementById('metNota');
      nota.textContent = explica[m] || notas[m]; nota.classList.toggle('sub-ok', !!explica[m]);
      var el = document.getElementById('cMet'), ch = charts.find(function (k) { return k.getDom() === el; }) || mk(el);
      var conDato = P.filter(function (p) { return val(p) != null; });
      el.style.height = Math.max(220, conDato.length * (cob ? (movil() ? 66 : 56) : 40) + 40) + 'px'; ch.resize();
      ch.setOption(Object.assign({}, base, {
        grid: { left: 8, right: cob ? 16 : movil() ? 92 : 130, top: cob ? (movil() ? 34 : 22) : 6, bottom: 24, containLabel: true },
        tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (q) { var p = conDato[q.dataIndex]; return '<b>' + esc(p.nombre) + '</b><br>' + fmt(val(p)); } }),
        yAxis: Object.assign(catY(conDato.map(function (p) { return p.nombre; })), { inverse: true }),
        xAxis: Object.assign(axisY(function (v) { return nf(0).format(v); }), { splitNumber: movil() ? 2 : 4 }),
        series: [{ type: 'bar', barMaxWidth: 20, data: conDato.map(function (p) { var v = val(p); return { value: v, itemStyle: v < 0 ? { color: '#fff', borderColor: color(p.x.id), borderWidth: 1.5, borderRadius: [4, 0, 0, 4] } : { color: color(p.x.id), borderRadius: [0, 4, 4, 0] } }; }),
          label: cob ? { show: true, position: [0, -3], align: 'left', verticalAlign: 'bottom', width: Math.max(120, el.clientWidth - (movil() ? 110 : 190)), overflow: 'break', lineHeight: 14, color: '#1d2433', fontSize: movil() ? 11 : 11.5, formatter: function (q) { return fmt(q.value); } } : { show: true, position: 'right', color: '#1d2433', fontSize: 11.5, formatter: function (q) { return fmt(q.value); } } }]
      }), true);
      document.querySelectorAll('#metSel [data-met]').forEach(function (b) { b.classList.toggle('on', b.dataset.met === m); });
    }
    document.querySelectorAll('#metSel [data-met]').forEach(function (b) { b.addEventListener('click', function () { FS.metrica = b.dataset.met; pintaMet(); }); });
    pintaMet();
  }
  // Suma, para cada año, las columnas de ingresos y de egresos del balance corriente tal como las publica el estudio.
  // En SGRT y SSC se usan solo las columnas que el estudio resta en su balance corriente, para que
  // ingresos menos egresos coincida con ese balance (SGRT no descuenta el gasto administrativo; SSC no suma el aporte estatal).
  var FUERA_IE = { rtr: ['Gasto administrativo'], ssc: ['Aporte estatal'] };
  function ingEgr(t, seg) {
    var ING = /^(Aporte|Contribución|Excedente|Transferencia)/i, EGR = /^(Beneficios|Gasto)/i, fuera = FUERA_IE[seg] || [];
    var ci = [], ce = [];
    t.cols.forEach(function (c, j) { if (fuera.indexOf(c) >= 0) return; if (ING.test(c)) ci.push(j); else if (EGR.test(c)) ce.push(j); });
    var suma = function (r, js) { return js.reduce(function (a, j) { return a + (r[j] || 0); }, 0); };
    var filas = t.anios.map(function (a, i) { return i; }).filter(function (i) { return t.anios[i] > 2024; });
    return { titulo: 'Ingresos y egresos corrientes', cols: ['Ingresos', 'Egresos'], anios: filas.map(function (i) { return t.anios[i]; }),
      datos: filas.map(function (i) { return [suma(t.datos[i], ci), suma(t.datos[i], ce)]; }),
      ing: ci.map(function (j) { return t.cols[j]; }), egr: ce.map(function (j) { return t.cols[j]; }) };
  }

  // ---------------- Resultados ----------------
  function vistaResultados(s, dest) {
    var todos = RES[s.id].escenarios, x = todos.find(function (e) { return e.id === FS.esc; }) || refEsc(s);
    var grupos = []; todos.forEach(function (e) { if (grupos.indexOf(e.grupo) < 0) grupos.push(e.grupo); });
    var enGrupo = todos.filter(function (e) { return e.grupo === x.grupo; });
    dest.innerHTML =
      '<div class="card filtros"><label>Resultado<select id="selGrupo">' + grupos.map(function (g) { return '<option value="' + g + '"' + (g === x.grupo ? ' selected' : '') + '>' + GRUPOS[g] + '</option>'; }).join('') + '</select></label>' +
      '<label>Escenario seleccionado<select id="selEsc">' + enGrupo.map(function (e) { return '<option value="' + e.id + '"' + (e === x ? ' selected' : '') + '>' + esc(nomEsc(e)) + '</option>'; }).join('') + '</select></label>' +
      '<div class="unidad"><span class="l">Unidad</span>' + btns([['M', 'Millones USD'], ['USD', 'USD']], FS.unidad, 'u') + '</div>' +
      '<p class="sub">' + enGrupo.length + (enGrupo.length === 1 ? ' escenario disponible' : ' escenarios disponibles') + ' en este resultado</p></div>' +
      '<div class="subtabs" role="tablist">' + btns(PEST, FS.pest, 'p', 'stab') + '</div><div id="detalle"></div>';
    document.getElementById('selGrupo').addEventListener('change', function () { var g = this.value; var p = todos.find(function (e) { return e.grupo === g && !e.variante; }) || todos.find(function (e) { return e.grupo === g; }); FS.esc = p.id; ir(); });
    document.getElementById('selEsc').addEventListener('change', function () { FS.esc = this.value; ir(); });
    dest.querySelectorAll('[data-u]').forEach(function (b) { b.addEventListener('click', function () { FS.unidad = b.dataset.u; ir(); }); });
    dest.querySelectorAll('[data-p]').forEach(function (b) { b.addEventListener('click', function () { FS.pest = b.dataset.p; ir(); }); });
    var act = dest.querySelector('.stab.on'); if (act) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    detalle(s, x, document.getElementById('detalle'));
  }

  function tablaHTML(t, u, cols) {
    cols = cols || t.cols.map(function (c, i) { return i; });
    var conT = /^din/.test(t.clave || '');
    return '<div class="tabla-scroll alta"><table class="datos serie"><thead><tr><th>Año</th>' + cols.map(function (i) { return '<th>' + esc(t.cols[i]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      t.anios.map(function (a, r) { return '<tr><td>' + a + '</td>' + cols.map(function (i) { var v = t.datos[r][i]; return '<td class="num' + (v < 0 ? ' mal' : '') + '">' + money(v, u) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function chartSerie(el, t, series, u, tipo) {
    // Con muchos años se agrega un deslizador para acotar el rango que se ve.
    var c = mk(el), d = u === 'USD' ? 1 : 1e6, zoom = t.anios.length > 12;
    c.setOption(Object.assign({}, base, {
      grid: { left: 8, right: 14, top: 34, bottom: (series.length > 1 ? 48 : 24) + (zoom ? 34 : 0), containLabel: true },
      dataZoom: zoom ? [{ type: 'slider', xAxisIndex: 0, bottom: series.length > 1 ? 30 : 6, height: 22, brushSelect: false, showDetail: true, borderColor: '#d5dbe5', fillerColor: 'rgba(0,63,138,0.12)', handleStyle: { color: C.azul, borderColor: C.azul }, moveHandleSize: 5, textStyle: { color: C.txt2, fontSize: 11 }, dataBackground: { lineStyle: { color: '#b9c4d4' }, areaStyle: { color: '#e6ebf2' } } }] : undefined,
      legend: series.length > 1 ? { bottom: 0, textStyle: { color: C.txt2, fontSize: 11.5 } } : undefined,
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b><br>' + ps.map(function (p) { return p.marker + esc(p.seriesName) + ': <b>' + (p.value == null ? '—' : nf(2).format(p.value)) + '</b> ' + uLabel(u); }).join('<br>'); } }),
      xAxis: Object.assign(axisCat(t.anios.map(String)), { axisLabel: { color: C.txt2, hideOverlap: true } }),
      yAxis: Object.assign(axisY(function (v) { return nf(0).format(v); }), { name: uLabel(u), nameTextStyle: { color: C.txt2, fontSize: 10.5, align: 'left' } }),
      series: series.map(function (sr) {
        var k = t.cols.indexOf(sr.col), linea = sr.tipo === 'line';
        return { name: sr.nombre || sr.col, type: linea ? 'line' : 'bar', barMaxWidth: 64, barCategoryGap: '30%', smooth: false, symbol: 'none', lineStyle: { width: 2.5, color: sr.color }, z: linea ? 3 : 2,
          itemStyle: { color: sr.color || C.azul },
          // Como en el formato de la DAIE: las barras negativas van en blanco con borde.
          data: t.datos.map(function (r) { var v = r[k] == null ? null : r[k] / d, col = sr.color || C.azul; return linea || v == null || v >= 0 ? v : { value: v, itemStyle: { color: '#fff', borderColor: col, borderWidth: 1.5 } }; }) };
      })
    }));
  }
  // Explicación breve de los tres balances, según el modelo actuarial del estudio (ecuaciones 7.12 a 7.14).
  function notaBalances(act) {
    var it = { balance: ['Balance actuarial', 'Es la reserva inicial más el valor presente de los ingresos futuros, menos el valor presente de los egresos futuros, calculado al 31 de diciembre de 2024 para todo el horizonte. Si es positivo hay superávit; si es negativo, déficit.'],
      dinamico: ['Balance dinámico', 'Es el mismo cálculo del balance actuarial, pero hecho hasta cada año del horizonte. Muestra cómo cambia el resultado año a año; el último año coincide con el balance actuarial.'],
      corriente: ['Balance corriente', 'Es lo que ingresa menos lo que sale en cada año, sin contar la reserva.'],
      capitalizado: ['Balance capitalizado (reserva)', 'Es la reserva proyectada de cada año: la reserva del año anterior con sus rendimientos, más el balance corriente del año. Cuando es negativo, la reserva se agotó.'] }[act];
    return '<div class="card nota-bal"><div class="nb-tit">¿Qué es el ' + it[0].replace(/ \(reserva\)$/, '').replace(/^B/, 'b') + '?</div><p>' + it[1] + '</p></div>';
  }
  function bloque(t, u, series, nota) {
    var id = 'g' + Math.random().toString(36).slice(2, 8);
    // Si el estudio publica la tabla con todos sus valores en cero, se dice en lugar de dibujar un gráfico vacío.
    var ceros = series.every(function (sr) { var k = t.cols.indexOf(sr.col); return t.datos.every(function (r) { return !r[k]; }); });
    return { html: '<div class="card bloque">' + cabCard(t.titulo, datosSerie(t, u, null, ESCN)) + (nota && !ceros ? '<p class="sub">' + nota + '</p>' : '') +
      (ceros ? '<p class="cero">En el estudio actuarial todos los valores de esta tabla son 0,00 para este escenario.</p>' : '<div id="' + id + '" class="chart sm"></div>') +
      '<details class="mas"><summary>Ver tabla (' + uLabel(u) + ')</summary>' + tablaHTML(t, u) + '</details></div>', pinta: function () { if (!ceros) chartSerie(document.getElementById(id), t, series, u); } };
  }
  function ultimaTotal(t) { return t.cols[t.cols.length - 1]; }

  function detalle(s, x, el) {
    var u = FS.unidad, R = resumenEsc(s, x), ref = resumenEsc(s, refEsc(s)), T = x.tablas, out = [], pend = [];
    var add = function (b) { out.push(b.html); pend.push(b.pinta); };
    var nRef = NOMBRE_ESC[ref.x.id].toLowerCase();
    ESCN = nomEsc(x);
    var titulo = '<h2 class="det-t">' + esc(PEST.find(function (p) { return p[0] === FS.pest; })[1]) + ' · <span>' + esc(nomEsc(x)) + '</span></h2>';
    if (FS.pest === 'resumen') {
      var imp = ref.balance ? (R.balance - ref.balance) / Math.abs(ref.balance) * 100 : null;
      var k = [['Balance actuarial', money(R.balance, u), uLabel(u), R.balance < 0 ? 'mal' : 'ok'], ['Cobertura actuarial', pct(R.cobertura, 1), 'activo ÷ pasivo', R.cobertura < 100 ? 'mal' : 'ok'],
        ['Activo actuarial', money(R.activo, u), uLabel(u)], ['Pasivo actuarial', money(R.pasivo, u), uLabel(u)], ['Reserva inicial', money(R.reserva, u), uLabel(u)],
        ['Último año con reserva positiva', R.primerNeg ? String(R.ultimo) : { pre: 'Después de', v: String(R.ultimo) }, R.primerNeg ? '' : 'la reserva no se agota en el horizonte'], ['Primer año con reserva negativa', R.primerNeg ? String(R.primerNeg) : 'No se produce', R.primerNeg ? (R.vuelve ? 'vuelve a ser positiva en ' + R.vuelve : '') : 'en el horizonte de análisis', R.primerNeg ? 'mal' : 'ok'],
        ['Prima de equilibrio', R.prima != null ? pct(R.prima, d2(R.prima)) : sinPrima(s) ? NO_APLICA : 'No aplica', R.prima != null ? '% de la masa salarial' : sinPrima(s) ? 'no aplica a cuentas individuales' : 'el estudio no la publica para este escenario'],
        ['Impacto frente al escenario ' + nRef, imp == null ? '—' : (imp > 0 ? '+' : '') + pct(imp, 1), 'variación del balance actuarial'], ['Tasa actuarial', '6,25%', ''], ['Horizonte', (fin(s) - 2024) + ' años', s.horizonte], R.cobertura >= 100 ? ['Brecha de cobertura', 'Sin brecha', 'el activo cubre todo el pasivo', 'ok'] : ['Brecha de cobertura', pct(100 - R.cobertura, 1), 'parte del pasivo sin cubrir', 'mal']];
      var ICS = ['balanza', 'pastel', 'sube', 'baja', 'monedas', 'calOk', 'calNo', 'porc', 'compara', 'linea', 'reloj', 'medidor'];
      out.push('<div class="grid g4 kpi-ic">' + k.map(function (c, i) { return '<div class="card kpi ' + (c[3] || 'neu') + '"><div class="q">' + esc(c[0]) + '</div><span class="ic" aria-hidden="true">' + icono(ICS[i]) + '</span><div class="big ' + (c[3] || '') + '">' + (c[1].pre ? '<span class="pre">' + esc(c[1].pre) + '</span> ' + esc(c[1].v) : esc(c[1])) + '</div><div class="s">' + esc(c[2]) + '</div></div>'; }).join('') + '</div>');
      var idAP = 'gAP';
      var dU = u === 'USD' ? 1 : 1e6, r2 = function (v) { return v == null ? null : Math.round(v / dU * 100) / 100; };
      out.push('<div class="card" style="margin-top:16px">' + cabCard('Activo y pasivo actuarial', function () { return { escenario: ESCN, nota: 'Valor presente al 31 de diciembre de 2024, ' + uLabel(u) + '.', cab: ['Concepto', uLabel(u)], filas: [['Activo actuarial', r2(R.activo)], ['Pasivo actuarial', r2(R.pasivo)], ['Balance actuarial', r2(R.balance)]] }; }) + '<p class="sub">Valor presente al 31 de diciembre de 2024, ' + uLabel(u) + '.</p><div id="' + idAP + '" class="chart sm"></div></div>');
      pend.push(function () {
        var c = mk(document.getElementById(idAP)), d = u === 'USD' ? 1 : 1e6;
        var data = [['Activo actuarial', R.activo, C.azul], ['Pasivo actuarial', R.pasivo, '#d9534f'], ['Balance actuarial', R.balance, R.balance < 0 ? '#fff' : '#2e8b57']];
        c.setOption(Object.assign({}, base, { grid: { left: 8, right: movil() ? 96 : 150, top: 10, bottom: 24, containLabel: true },
          tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (q) { return '<b>' + data[q.dataIndex][0] + '</b><br>' + usd(data[q.dataIndex][1]); } }),
          yAxis: Object.assign(catY(data.map(function (r) { return r[0]; })), { inverse: true }), xAxis: Object.assign(axisY(function (v) { return nf(0).format(v); }), { splitNumber: movil() ? 2 : 4, axisLabel: { show: !movil(), color: C.txt2 } }),
          series: [{ type: 'bar', barMaxWidth: 28, data: data.map(function (r) { return { value: r[1] / d, itemStyle: { color: r[2], borderColor: r[1] < 0 ? C.azul : undefined, borderWidth: r[1] < 0 ? 1.5 : 0, borderRadius: r[1] < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0] } }; }),
            label: { show: true, position: 'right', fontSize: 11.5, color: '#1d2433', formatter: function (q) { return money(data[q.dataIndex][1], u); } } }] }));
      });
    } else if (FS.pest === 'escenario') {
      var e = s.escenarios.find(function (q) { return q.id === x.id; });
      var filas = [['Resultado', GRUPOS[x.grupo]], ['Escenario', nomEsc(x)]];
      if (e) filas.push(['Supuesto', sinPag(e.descripcion) + (e.nota ? ' ' + sinPag(e.nota) : '')]);
      else filas.push(['Supuesto', 'Variante del escenario de ' + GRUPOS[x.grupo].toLowerCase() + ': ' + nomEsc(x).charAt(0).toLowerCase() + nomEsc(x).slice(1) + '.']);
      filas.push(['Tasa actuarial', '6,25%'], ['Horizonte', s.horizonte], ['Reserva inicial', money(R.reserva, u) + ' ' + uLabel(u)], ['Prima de equilibrio', R.prima != null ? pct(R.prima, d2(R.prima)) : sinPrima(s) ? 'No aplica (cuentas individuales)' : 'No aplica'], ['Financiamiento', s.financiamiento]);
      out.push('<div class="card">' + cabCard('Parámetros del escenario', function () { return { escenario: ESCN, cab: ['Parámetro', 'Valor'], filas: filas }; }) + '<table class="datos param"><tbody>' + filas.map(function (f) { return '<tr><th>' + esc(f[0]) + '</th><td>' + esc(f[1]) + '</td></tr>'; }).join('') + '</tbody></table></div>');
    } else if (FS.pest === 'balance') {
      out.push(notaBalances('balance'));
      var dB = u === 'USD' ? 1 : 1e6;
      out.push('<div class="card">' + cabCard('Balance actuarial', function () { return { escenario: ESCN, nota: 'Valor actuarial presente al 31 de diciembre de 2024, ' + uLabel(u) + '.', cab: ['Componente', uLabel(u)], filas: x.balance.map(function (b) { return [b[0], b[1] == null ? null : Math.round(b[1] / dB * 100) / 100]; }) }; }) + '<p class="sub">Valor actuarial presente al 31 de diciembre de 2024, ' + uLabel(u) + '.</p><table class="datos componentes"><thead><tr><th>Componente</th><th>' + (u === 'USD' ? 'USD' : 'Millones USD') + '</th></tr></thead><tbody>' +
        x.balance.map(function (b) { var fuerte = /^(Total|Activo|Pasivo|Balance|Superávit|Déficit|Reserva inicial)/i.test(b[0]); return '<tr class="' + (fuerte ? 'fuerte' : '') + '"><td>' + esc(b[0]) + '</td><td class="num' + (b[1] < 0 ? ' mal' : '') + '">' + money(b[1], u) + '</td></tr>'; }).join('') + '</tbody></table></div>');
    } else if (FS.pest === 'dinamico') {
      out.push(notaBalances('dinamico'));
      Object.keys(T).filter(function (k) { return /^din/.test(k); }).forEach(function (k) {
        var t = T[k]; t.clave = k;
        var ser = k === 'din_total' ? [{ col: 'Balance actuarial', nombre: 'Balance actuarial (V_T)' }] : [{ col: ultimaTotal(t) }];
        add(bloque(t, u, ser, k === 'din_total' ? 'Valor presente acumulado hasta cada año. El último año corresponde al balance actuarial del escenario.' : 'Valor presente acumulado hasta cada año.'));
      });
    } else if (FS.pest === 'corriente') {
      var t = T.cor_total; t.clave = 'cor_total';
      out.push(notaBalances('corriente'));
      add(bloque(t, u, [{ col: 'Balance corriente', nombre: 'Balance corriente (ingresos − egresos del año)' }], 'Resultado de cada año: lo que ingresa menos lo que sale.'));
      out.push(notaBalances('capitalizado'));
      add({ html: '<div class="card bloque">' + cabCard('Balance capitalizado (reserva)', datosSerie(t, u, [t.cols.indexOf('Balance capitalizado')], ESCN)) + '<div id="gCap" class="chart sm"></div><details class="mas"><summary>Ver tabla (' + uLabel(u) + ')</summary>' + tablaHTML(t, u, [t.cols.indexOf('Balance capitalizado')]) + '</details></div>', pinta: function () { chartSerie(document.getElementById('gCap'), t, [{ col: 'Balance capitalizado', nombre: 'Balance capitalizado' }], u); } });
    } else if (FS.pest === 'ingresos' || FS.pest === 'egresos') {
      var pref = FS.pest === 'ingresos' ? /_ing/ : /_gas/;
      var ks = Object.keys(T).filter(function (k) { return pref.test(k); }).sort(function (a, b) { return (a.indexOf('cor') === 0 ? 0 : 1) - (b.indexOf('cor') === 0 ? 0 : 1); });
      if (!ks.length) {
        // Sin tabla de desglose: se toma la columna de aportes de los balances
        ['cor_total', 'din_total'].forEach(function (k) {
          var t = T[k], col = t.cols.find(function (c) { return /^Aporte/i.test(c); });
          var tt = k === 'cor_total' ? 'Aportes del balance corriente' : 'Aportes del balance dinámico (valor presente acumulado)';
          add({ html: '<div class="card bloque">' + cabCard(tt, datosSerie(t, u, [t.cols.indexOf(col)], ESCN)) + '<div id="gI' + k + '" class="chart sm"></div><details class="mas"><summary>Ver tabla (' + uLabel(u) + ')</summary>' + tablaHTML(t, u, [t.cols.indexOf(col)]) + '</details></div>', pinta: function () { chartSerie(document.getElementById('gI' + k), t, [{ col: col }], u); } });
        });
        out.unshift('<p class="sub sub-ok">El estudio de este seguro no tiene una tabla aparte de ingresos. En sus tablas de balance corriente y balance dinámico el ingreso proyectado es el aporte, y de ahí se toman estos valores.</p>');
      }
      ks.forEach(function (k) { var t = T[k]; t.clave = k; add(bloque(t, u, [{ col: ultimaTotal(t) }], /^din/.test(k) ? 'Valor presente acumulado hasta cada año.' : 'Valores de cada año.')); });
    } else if (FS.pest === 'comparacion') {
      var tabla = function (lista, tit) {
        var filas = lista[0].balance.map(function (b) { return b[0]; });
        var dC = u === 'USD' ? 1 : 1e6, valor = function (e, f, i) { var b = e.balance[i]; return b && b[0] === f ? b[1] : busca(e.balance, new RegExp('^' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')); };
        return '<div class="card" style="margin-bottom:16px">' + cabCard(tit, function () { return { nota: 'Componentes del balance actuarial, ' + uLabel(u) + '.', cab: ['Componente'].concat(lista.map(nomEsc)), filas: filas.map(function (f, i) { return [f].concat(lista.map(function (e) { var v = valor(e, f, i); return v == null ? null : Math.round(v / dC * 100) / 100; })); }) }; }) + '<p class="sub">Componentes del balance actuarial, ' + uLabel(u) + '.</p><div class="tabla-scroll"><table class="datos comp"><thead><tr><th>Componente</th>' + lista.map(function (e) { return '<th' + (e === x ? ' class="sel"' : '') + '>' + esc(nomEsc(e)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          filas.map(function (f, i) { var fuerte = /^(Total|Activo|Pasivo|Balance|Superávit|Déficit|Reserva inicial)/i.test(f); return '<tr class="' + (fuerte ? 'fuerte' : '') + '"><td>' + esc(f) + '</td>' + lista.map(function (e) { var b = e.balance[i], v = b && b[0] === f ? b[1] : busca(e.balance, new RegExp('^' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')); return '<td class="num' + (v < 0 ? ' mal' : '') + (e === x ? ' sel' : '') + '">' + money(v, u) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></div>';
      };
      out.push(tabla(principales(s), 'Comparación general (escenarios del estudio)'));
      var g = RES[s.id].escenarios.filter(function (e) { return e.grupo === x.grupo; });
      if (g.length > 1) out.push(tabla(g, 'Comparación interna (' + GRUPOS[x.grupo].toLowerCase() + ')'));
      // Ingresos y egresos corrientes de cada año del escenario (columnas del balance corriente del estudio).
      if (T.cor_total) {
        var ie = ingEgr(T.cor_total, s.id);
        add({ html: '<div class="card bloque">' + cabCard('Ingresos y egresos corrientes', datosSerie(ie, u, null, ESCN)) +
          '<p class="sub sub-ok">Lo que ingresa y lo que sale cada año según el balance corriente del estudio, en ' + uLabel(u) + '. Ingresos: ' + esc(ie.ing.join(', ').toLowerCase()) + '. Egresos: ' + esc(ie.egr.join(', ').toLowerCase()) + '.</p>' +
          '<div id="cIE" class="chart"></div><details class="mas"><summary>Ver tabla (' + uLabel(u) + ')</summary>' + tablaHTML(ie, u) + '</details></div>',
          pinta: function () { chartSerie(document.getElementById('cIE'), ie, [{ col: 'Ingresos', nombre: 'Ingresos', color: C.azul }, { col: 'Egresos', nombre: 'Egresos', color: C.celeste }], u); } });
      }
    }
    el.innerHTML = titulo + out.join('');
    pend.forEach(function (f) { f(); });
  }

  // =====================================================================
  // Reformas propuestas: integral, urgente y de la Comisión (por seguro)
  // =====================================================================
  var REF = window.IESS_REF || [];
  var REFORMAS = [
    { id: 'ri', esc: 'reforma_integral', nombre: 'Reforma integral', corto: 'Integral',
      lema: 'Cambios estructurales que propone cada estudio actuarial para la sostenibilidad de largo plazo del seguro.' },
    { id: 'ru', esc: 'reforma_urgente', nombre: 'Reforma urgente', corto: 'Urgente',
      lema: 'Medidas más acotadas y de aplicación inmediata, para el caso de que no se lleve a cabo la reforma integral.' },
    { id: 'rc', esc: 'reforma_comision', nombre: 'Propuesta de la Comisión', corto: 'Comisión',
      lema: 'Parámetros de la Comisión Interdisciplinaria (2023) simulados por la DAIE en el estudio del IVM.' }
  ];
  var RF = { ri: 'todos', ru: 'todos', rc: 'ivm' }; // seguro elegido en cada reforma
  function mill(v) { return (v < 0 ? '−' : '') + 'USD ' + nf(2).format(Math.abs(v) / 1e6) + ' millones'; }
  function reservaTxt(R, s) {
    var c = R.x.tablas.cor_total, k = c.cols.indexOf('Balance capitalizado'), negs = [];
    c.anios.forEach(function (a, i) { if (c.datos[i][k] < 0) negs.push(a); });
    var ultimo = c.datos[c.datos.length - 1][k];
    if (!negs.length) return { ok: true, txt: 'Se mantiene positiva todo el horizonte (hasta ' + fin(s) + ').', corto: 'No se agota', sub: 'hasta ' + fin(s) };
    if (ultimo >= 0) { var vuelve = c.anios.filter(function (a, i) { return a > negs[negs.length - 1] && c.datos[i][k] >= 0; })[0];
      return { ok: true, txt: 'Es negativa entre ' + negs[0] + ' y ' + negs[negs.length - 1] + ' y vuelve a ser positiva en ' + vuelve + '.', corto: 'Positiva desde ' + vuelve, sub: 'negativa entre ' + negs[0] + ' y ' + negs[negs.length - 1] }; }
    return { ok: false, txt: 'Se agota en ' + negs[0] + '.', corto: 'Se agota en ' + negs[0], sub: 'la reserva se vuelve negativa' };
  }
  function selTodos(rf, actual) { return '<button class="pill pill-todos' + (actual === 'todos' ? ' on' : '') + '" data-rseg="todos">Todos los seguros</button>'; }
  // Una misma reforma en todos los seguros que la proponen, lado a lado.
  function vistaTodos(rf, disp) {
    var falta = disp.filter(function (id) { return !RES[id]; });
    if (falta.length) { main.innerHTML = '<p class="cargando">Cargando resultados…</p>'; return cargaRes(falta[0], function () { router(); }); }
    ESCN = rf.nombre; XSEG = null;
    var filas = disp.map(function (id) {
      var s = D.seguros.find(function (q) { return q.id === id; }), xR = RES[id].escenarios.find(function (e) { return e.id === rf.esc; });
      var R = resumenEsc(s, xR), B = resumenEsc(s, refEsc(s)), info = REF.find(function (r) { return r.reforma === rf.esc && r.seguro === id; });
      return { id: id, s: s, R: R, B: B, nB: NOMBRE_ESC[B.x.id], res: reservaTxt(R, s), resB: reservaTxt(B, s), med: info ? info.medidas.length : 0, busca: info ? info.que_busca : '' };
    });
    var sup = filas.filter(function (f) { return f.R.balance >= 0; }).length, okRes = filas.filter(function (f) { return f.res.ok; }).length;
    var nMed = filas.reduce(function (t, f) { return t + f.med; }, 0);
    var cards = [['Seguros en superávit con la reforma', sup + ' de ' + filas.length, 'balance actuarial positivo', sup === filas.length ? 'ok' : 'mal'],
      ['Reservas que no se agotan', okRes + ' de ' + filas.length, 'hasta el final de cada horizonte', okRes === filas.length ? 'ok' : 'mal'],
      ['Seguros con déficit sin la reforma', filas.filter(function (f) { return f.B.balance < 0; }).length + ' de ' + filas.length, 'en su escenario de referencia'], ['Medidas en total', String(nMed), 'sumando todos los seguros']];
    var pr = function (v) { return v == null ? '—' : pct(v, d2(v)); };
    var tabla = '<div class="tabla-scroll"><table class="datos todos-t"><thead><tr><th>Seguro</th><th>Escenario de referencia</th><th>Balance sin la reforma</th><th>Balance con la reforma</th><th>Reserva con la reforma</th><th>Prima de equilibrio</th><th>Medidas</th></tr></thead><tbody>' +
      filas.map(function (f) { return '<tr><th><a href="#' + rf.id + '/' + f.id + '" data-ir="' + f.id + '">' + esc(f.s.nombre) + '</a></th><td>' + esc(f.nB) + '</td><td class="num' + (f.B.balance < 0 ? ' mal' : '') + '">' + compact(f.B.balance) + '</td><td class="num' + (f.R.balance < 0 ? ' mal' : ' ok') + '"><b>' + compact(f.R.balance) + '</b></td><td>' + esc(f.res.corto) + '</td><td class="num">' + (sinPrima(f.s) && f.B.prima == null && f.R.prima == null ? NO_APLICA : pr(f.B.prima) + ' → <b>' + pr(f.R.prima) + '</b>') + '</td><td class="num">' + f.med + '</td></tr>'; }).join('') + '</tbody></table></div>';
    var mini = filas.map(function (f) { return '<div class="card mini-ref"><div class="mini-cab"><b>' + esc(f.s.nombre) + '</b><a href="#' + rf.id + '/' + f.id + '" data-ir="' + f.id + '">Ver detalle →</a></div><p class="mini-busca">' + esc(f.busca) + '</p><div id="mini_' + f.id + '" class="chart mini"></div><p class="mini-res"><span class="' + (f.res.ok ? 'ok' : 'mal') + '">Reserva: ' + esc(f.res.corto.toLowerCase()) + '</span></p></div>'; }).join('');
    main.innerHTML = '<h1>' + esc(rf.nombre) + ' · <span class="h1-seg">Todos los seguros</span></h1><p class="titular">' + esc(rf.lema) + '</p>' +
      '<div class="esc-sel seg-sel">' + selTodos(rf, 'todos') + disp.map(function (id) { return D.seguros.find(function (q) { return q.id === id; }); }).map(function (q) { return '<button class="pill" data-rseg="' + q.id + '">' + esc(q.nombre) + '</button>'; }).join('') + '</div>' +
      (rf.id === 'ru' ? '<p class="nota-ref">El estudio de Salud plantea una sola reforma; está en Reforma integral.</p>' : '') +
      '<div class="grid g4 kpis-ref" style="margin-top:14px">' + cards.map(function (c) { return '<div class="card kpi ' + (c[3] || 'neu') + '"><div class="q">' + esc(c[0]) + '</div><div class="big ' + (c[3] || '') + '">' + esc(c[1]) + '</div><div class="s">' + esc(c[2]) + '</div></div>'; }).join('') + '</div>' +
      '<div class="card" style="margin-top:16px">' + cabCard('Resultados por seguro', function () { return { escenario: rf.nombre + ' · todos los seguros', nota: 'Balance actuarial a valor presente al 31 de diciembre de 2024, en millones USD. Prima de equilibrio en % de la masa salarial.', cab: ['Seguro', 'Escenario de referencia', 'Balance sin la reforma (millones USD)', 'Balance con la reforma (millones USD)', 'Reserva con la reforma', 'Prima de equilibrio sin la reforma (%)', 'Prima de equilibrio con la reforma (%)', 'Medidas'],
        filas: filas.map(function (f) { return [f.s.nombre, f.nB, Math.round(f.B.balance / 1e4) / 100, Math.round(f.R.balance / 1e4) / 100, f.res.corto + ' (' + f.res.sub + ')', f.B.prima == null && sinPrima(f.s) ? NO_APLICA : f.B.prima, f.R.prima == null && sinPrima(f.s) ? NO_APLICA : f.R.prima, f.med]; }) }; }) + tabla + '</div>' +
      '<h2 class="section-t">Balance actuarial antes y después, por seguro</h2><div class="grid g3 minis">' + mini + '</div>';
    main.querySelectorAll('[data-rseg]').forEach(function (b) { b.addEventListener('click', function () { RF[rf.id] = b.dataset.rseg; location.hash = rf.id + '/' + b.dataset.rseg; }); });
    main.querySelectorAll('[data-ir]').forEach(function (a) { a.addEventListener('click', function () { RF[rf.id] = a.dataset.ir; }); });
    filas.forEach(function (f) {
      var col = color(rf.esc), d = [[f.nB, f.B.balance, '#9aa5b8'], [rf.corto === 'Comisión' ? 'Propuesta' : 'Con la reforma', f.R.balance, col]];
      var c = mk(document.getElementById('mini_' + f.id));
      c.setOption(Object.assign({}, base, { grid: { left: 6, right: 12, top: 26, bottom: 6, containLabel: true },
        tooltip: Object.assign({}, base.tooltip, { trigger: 'item', formatter: function (q) { return '<b>' + esc(d[q.dataIndex][0]) + '</b><br>' + compact(d[q.dataIndex][1]); } }),
        xAxis: axisCat(d.map(function (r) { return r[0]; })), yAxis: Object.assign(axisY(function (v) { return compact(v * 1e6, true).replace('USD ', ''); }), { splitNumber: 3 }),
        series: [{ type: 'bar', barMaxWidth: 44, data: d.map(function (r) { var v = r[1] / 1e6; return { value: v, itemStyle: v < 0 ? { color: '#fff', borderColor: r[2], borderWidth: 1.5 } : { color: r[2] } }; }),
          label: { show: true, position: 'top', fontSize: 11, color: '#1d2433', formatter: function (q) { return compact(d[q.dataIndex][1]); } },
          markLine: { silent: true, symbol: 'none', data: [{ yAxis: 0 }], lineStyle: { color: '#8a94a6' }, label: { show: false } } }] }));
    });
    document.title = rf.nombre + ' · Todos los seguros · Estudios actuariales IESS 2024';
  }
  function vistaReforma(rf, partes) {
    var disp = REF.filter(function (r) { return r.reforma === rf.esc; }).map(function (r) { return r.seguro; }).sort(function (a, b) { return ORDEN_MENU.indexOf(a) - ORDEN_MENU.indexOf(b); });
    var ops = disp.length > 1 ? ['todos'].concat(disp) : disp;
    var segId = partes[0] && ops.indexOf(partes[0]) >= 0 ? partes[0] : (ops.indexOf(RF[rf.id]) >= 0 ? RF[rf.id] : ops[0]);
    RF[rf.id] = segId;
    var h = '#' + rf.id + '/' + segId; if (location.hash !== h) { try { history.replaceState(null, '', h); } catch (e) { /* visor sin permiso */ } }
    if (segId === 'todos') return vistaTodos(rf, disp);
    var s = D.seguros.find(function (q) { return q.id === segId; }); XSEG = s;
    if (!RES[segId]) { main.innerHTML = '<p class="cargando">Cargando resultados…</p>'; return cargaRes(segId, function () { router(); }); }
    var info = REF.find(function (r) { return r.reforma === rf.esc && r.seguro === segId; });
    var xR = RES[segId].escenarios.find(function (e) { return e.id === rf.esc; });
    var R = resumenEsc(s, xR), B = resumenEsc(s, refEsc(s)), nB = NOMBRE_ESC[B.x.id].toLowerCase();
    var resR = reservaTxt(R, s), resB = reservaTxt(B, s);
    ESCN = rf.nombre;
    var pal = rf.id === 'rc' ? 'propuesta' : 'reforma';
    // ----- tarjetas -----
    var dif = R.balance - B.balance;
    var cards = [
      ['Balance actuarial con la ' + pal, compact(R.balance), 'escenario ' + nB + ': ' + compact(B.balance), R.balance < 0 ? 'mal' : 'ok'],
      ['Reserva con la ' + pal, resR.corto, resR.sub, resR.ok ? 'ok' : 'mal'],
      R.prima != null ? ['Prima de equilibrio', pct(R.prima, d2(R.prima)), 'escenario ' + nB + ': ' + (B.prima != null ? pct(B.prima, d2(B.prima)) : '—')]
        : ['Cambio en el balance', (dif > 0 ? '+' : '') + compact(dif), 'frente al escenario ' + nB, dif < 0 ? 'mal' : 'ok'],
      ['Medidas', String(info.medidas.length), 'que componen la propuesta']
    ];
    var p = info.prima;
    // ----- medidas -----
    var nM = info.medidas.length;
    var fichaMed = function (i) { var m = info.medidas[i];
      return '<div class="medida"><div class="mcab"><span class="num">' + (i + 1) + '</span><b>' + esc(m[0]) + '</b></div>' +
        '<dl><dt>Situación actual</dt><dd>' + esc(m[1]) + '</dd><dt>Cambio propuesto</dt><dd>' + esc(m[2]) + '</dd><dt>Efecto esperado</dt><dd>' + esc(m[3]) + '</dd></dl></div>'; };
    var med = '<label class="med-lab" for="medSel">Elija una medida</label><select id="medSel" class="med-sel-l">' + info.medidas.map(function (m, i) { return '<option value="' + i + '">' + (i + 1) + '. ' + esc(m[0]) + '</option>'; }).join('') + '</select>' +
      '<div id="medFicha">' + fichaMed(0) + '</div>' +
      (nM > 1 ? '<div class="med-nav"><button type="button" class="ver-mas" data-mpaso="-1">← Anterior</button><span id="medPos">1 de ' + nM + '</span><button type="button" class="ver-mas" data-mpaso="1">Siguiente →</button></div>' : '');
    var sel = disp.length > 1 ? '<div class="esc-sel seg-sel">' + selTodos(rf, segId) + disp.map(function (id) { return D.seguros.find(function (q) { return q.id === id; }); }).map(function (q) { return '<button class="pill' + (q.id === segId ? ' on' : '') + '" data-rseg="' + q.id + '">' + esc(q.nombre) + '</button>'; }).join('') + '</div>' : '';
    var nota = rf.id === 'ru' ? '<p class="nota-ref">El estudio de Salud plantea una sola reforma; está en Reforma integral.</p>' : rf.id === 'rc' ? '<p class="nota-ref">La Comisión solo hizo una propuesta para el IVM.</p>' : '';
    var cPrima = p ? '<div class="card" style="margin-top:16px">' + cabCard('Subida gradual de la prima', function () {
        return { escenario: rf.nombre, nota: 'Prima de aporte en % de la masa salarial (tabla ' + p.tabla + ' del estudio).', cab: ['Año', 'Trabajador (%)', 'Empleador (%)'].concat(p.estado.some(function (v) { return v != null; }) ? ['Estado (%)'] : []).concat(['Total (%)']),
          filas: p.anios.map(function (a, i) { return [a, p.trabajador[i], p.empleador[i]].concat(p.estado.some(function (v) { return v != null; }) ? [p.estado[i]] : []).concat([p.total[i]]); }) }; }) +
      '<p class="sub">Prima de aporte en % de la masa salarial, por quién la paga.</p><div id="rPrima" class="chart sm"></div></div>' : '';
    main.innerHTML = '<h1>' + esc(rf.nombre) + (disp.length > 1 ? ' · <span class="h1-seg">' + esc(s.nombre) + '</span>' : '') + '</h1><p class="titular">' + esc(rf.lema) + '</p>' + sel + nota +
      '<div class="grid g4 kpis-ref" style="margin-top:14px">' + cards.map(function (c) { return '<div class="card kpi ' + (c[3] || 'neu') + '"><div class="q">' + esc(c[0]) + '</div><div class="big ' + (c[3] || '') + '">' + esc(c[1]) + '</div><div class="s">' + esc(c[2]) + '</div></div>'; }).join('') + '</div>' +
      '<div class="card" style="margin-top:16px">' + cabCard('Medidas de la propuesta', function () { return { escenario: rf.nombre, cab: ['N.º', 'Medida', 'Situación actual', 'Cambio propuesto', 'Efecto esperado'], filas: info.medidas.map(function (m, i) { return [i + 1, m[0], m[1], m[2], m[3]]; }) }; }) +
      '<p class="sub sub-ok">' + esc(info.que_busca) + '</p><div class="med-sel">' + med + '</div></div>' +
      '<h2 class="section-t">Resultados de la ' + pal + '</h2>' +
      '<div class="card" style="margin-top:16px">' + cabCard('Reserva con y sin la ' + pal, function () {
        var c1 = R.x.tablas.cor_total, c2 = B.x.tablas.cor_total, k1 = c1.cols.indexOf('Balance capitalizado'), k2 = c2.cols.indexOf('Balance capitalizado');
        return { escenario: rf.nombre + ' y escenario ' + nB, nota: 'Balance capitalizado (reserva) de cada año, en millones USD.', cab: ['Año', rf.nombre + ' (millones USD)', 'Escenario ' + nB + ' (millones USD)'],
          filas: c1.anios.map(function (a, i) { var j = c2.anios.indexOf(a); return [a, Math.round(c1.datos[i][k1] / 1e4) / 100, j >= 0 ? Math.round(c2.datos[j][k2] / 1e4) / 100 : null]; }) }; }) +
      '<p class="sub sub-ok">Nota: la reserva es capitalizada; corresponde al balance capitalizado de cada año del estudio, en millones USD.</p><div id="rRes" class="chart"></div></div>' + cPrima +
      '<p class="ir-res"><a href="#' + segId + '/resultados/' + rf.esc + '/resumen">Ver todas las tablas de este escenario en Resultados →</a></p>' +
      '<div class="foot">' + esc(s.nombre_largo) + ' · Horizonte ' + s.horizonte + '. Textos y cifras del estudio actuarial con corte al 31 de diciembre de 2024.</div>';
    var medAct = 0, verMed = function (k) {
      medAct = (k + nM) % nM; document.getElementById('medFicha').innerHTML = fichaMed(medAct);
      document.getElementById('medSel').value = String(medAct);
      var ps = document.getElementById('medPos'); if (ps) ps.textContent = (medAct + 1) + ' de ' + nM; };
    document.getElementById('medSel').addEventListener('change', function (e) { verMed(+e.target.value); });
    main.querySelectorAll('[data-mpaso]').forEach(function (b) { b.addEventListener('click', function () { verMed(medAct + +b.dataset.mpaso); }); });
    main.querySelectorAll('[data-rseg]').forEach(function (b) { b.addEventListener('click', function () { RF[rf.id] = b.dataset.rseg; location.hash = rf.id + '/' + b.dataset.rseg; }); });
    // gráfico de reserva
    var c1 = R.x.tablas.cor_total, c2 = B.x.tablas.cor_total, k1 = c1.cols.indexOf('Balance capitalizado'), k2 = c2.cols.indexOf('Balance capitalizado');
    var anios = c1.anios.map(String), cr = mk(document.getElementById('rRes'));
    // Igual que en los demás gráficos: las barras bajo cero van en blanco con borde del color de la serie.
    var neg = function (v, col) { return v >= 0 ? v : { value: v, itemStyle: { color: '#fff', borderColor: col, borderWidth: 1.5 } }; };
    cr.setOption(Object.assign({}, base, {
      grid: { left: 8, right: 16, top: 30, bottom: anios.length > 12 ? 84 : 50, containLabel: true }, legend: { bottom: 0, textStyle: { color: C.txt2, fontSize: 12 } },
      dataZoom: anios.length > 12 ? [{ type: 'slider', xAxisIndex: 0, bottom: 30, height: 22, brushSelect: false, showDetail: true, borderColor: '#d5dbe5', fillerColor: 'rgba(0,63,138,0.12)', handleStyle: { color: C.azul, borderColor: C.azul }, moveHandleSize: 5, textStyle: { color: C.txt2, fontSize: 11 }, dataBackground: { lineStyle: { color: '#b9c4d4' }, areaStyle: { color: '#e6ebf2' } } }] : undefined,
      tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { return '<b>' + ps[0].axisValue + '</b><br>' + ps.map(function (q) { return q.marker + esc(q.seriesName) + ': <b>' + (q.value == null ? '—' : nf(2).format(q.value)) + '</b> millones USD'; }).join('<br>'); } }),
      xAxis: Object.assign(axisCat(anios), { axisLabel: { color: C.txt2, hideOverlap: true } }),
      yAxis: Object.assign(axisY(function (v) { return nf(0).format(v); }), { name: 'millones USD', nameTextStyle: { color: C.txt2, fontSize: 10.5, align: 'left' } }),
      series: [
        { name: rf.nombre, type: 'bar', barGap: '10%', barCategoryGap: '30%', barMaxWidth: 48, itemStyle: { color: color(rf.esc) }, data: c1.datos.map(function (r) { return neg(r[k1] / 1e6, color(rf.esc)); }) },
        { name: 'Escenario ' + nB, type: 'bar', barCategoryGap: '30%', barMaxWidth: 48, itemStyle: { color: '#9aa5b8' }, data: c1.anios.map(function (a) { var j = c2.anios.indexOf(a); return j >= 0 ? neg(c2.datos[j][k2] / 1e6, '#9aa5b8') : null; }) }
      ]
    }));
    if (p) {
      var cp = mk(document.getElementById('rPrima')), conE = p.estado.some(function (v) { return v; });
      var serie = function (nom, arr, col) { return { name: nom, type: 'bar', stack: 'p', barMaxWidth: 34, itemStyle: { color: col }, data: arr }; };
      cp.setOption(Object.assign({}, base, {
        grid: { left: 8, right: 16, top: 24, bottom: 40, containLabel: true }, legend: { bottom: 0, textStyle: { color: C.txt2, fontSize: 12 } },
        tooltip: Object.assign({}, base.tooltip, { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (ps) { var i = ps[0].dataIndex; return '<b>' + ps[0].axisValue + '</b><br>' + ps.map(function (q) { return q.marker + q.seriesName + ': <b>' + pct(q.value) + '</b>'; }).join('<br>') + '<br>Total: <b>' + pct(p.total[i]) + '</b>'; } }),
        xAxis: axisCat(p.anios.map(String)), yAxis: axisY(function (v) { return nf(Math.max.apply(null, p.total) < 5 ? 1 : 0).format(v) + '%'; }),
        series: [serie('Trabajador', p.trabajador, C.celeste), serie('Empleador', p.empleador, C.azul)].concat(conE ? [serie('Estado', p.estado, C.verde)] : [])
      }));
    }
    document.title = rf.nombre + ' · ' + s.nombre + ' · Estudios actuariales IESS 2024';
  }

  var VISTA = '';
  // Las cifras grandes de las tarjetas van en una sola línea: si no caben, se achica la letra hasta que entren.
  function ajustaCifras() {
    document.querySelectorAll('.kpi .big, .seg-card .big').forEach(function (b) {
      b.style.fontSize = ''; b.style.whiteSpace = 'nowrap';
      var fs = parseFloat(getComputedStyle(b).fontSize);
      while (b.scrollWidth > b.clientWidth + 1 && fs > 12) { fs -= 0.5; b.style.fontSize = fs + 'px'; }
      if (b.scrollWidth > b.clientWidth + 1) b.style.whiteSpace = '';
    });
  }
  var ajPend = 0, pideAjuste = function () { if (!ajPend) ajPend = requestAnimationFrame(function () { ajPend = 0; ajustaCifras(); }); };
  new MutationObserver(pideAjuste).observe(main, { childList: true, subtree: true });
  window.addEventListener('resize', pideAjuste);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(pideAjuste);
  function router() {
    charts.forEach(function (c) { c.dispose(); }); charts = []; XL = {};
    var partes = (location.hash || '').slice(1).split('/');
    var rf = REFORMAS.find(function (r) { return r.id === partes[0]; });
    if (rf) { tabs(rf.id); FS = null; vistaReforma(rf, partes.slice(1)); if (VISTA !== rf.id) window.scrollTo(0, 0); VISTA = rf.id; return; }
    var s = D.seguros.find(function (x) { return x.id === partes[0]; }) || D.seguros[0];
    tabs(s.id);
    var mismo = FS && FS.seg === s.id;
    if (s.id !== partes[0]) partes = [s.id];
    vistaFondo(s, partes.slice(1));
    if (!mismo || VISTA !== s.id) window.scrollTo(0, 0);
    VISTA = s.id;
    document.title = s.nombre + ' · ' + 'Estudios actuariales IESS 2024';
  }
  window.addEventListener('hashchange', router);
  router();
})();
