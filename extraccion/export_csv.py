import json, csv, os
D = json.load(open('/tmp/work/site/data/kpis.json'))
out = '/tmp/work/repo/datos'
os.makedirs(out, exist_ok=True)

def w(name, header, rows):
    with open(f'{out}/{name}.csv', 'w', newline='', encoding='utf-8') as f:
        cw = csv.writer(f)
        cw.writerow(header)
        for r in rows:
            cw.writerow(['' if v is None else v for v in r])

m = D['meta']
w('meta', ['clave', 'valor'], [[k, v] for k, v in m.items()])
w('hipotesis', ['etiqueta', 'valor', 'pagina'], [[i['etiqueta'], i['valor'], D['hipotesis']['pagina_ivm']] for i in D['hipotesis']['items']])
w('seguros', ['id', 'sigla', 'nombre', 'nombre_largo', 'pdf', 'horizonte', 'financiamiento', 'titular', 'resumen',
              'prima_vigente', 'prima_vigente_etiqueta', 'prima_vigente_pagina', 'nota_prima'],
  [[s['id'], s['sigla'], s['nombre'], s['nombre_largo'], s['pdf'], s['horizonte'], s['financiamiento'], s['titular'], s['resumen'],
    s['prima_vigente']['valor'], s['prima_vigente']['etiqueta'], s['prima_vigente']['pagina'], s.get('nota_prima')] for s in D['seguros']])
w('escenarios', ['seguro', 'escenario', 'nombre', 'descripcion', 'balance_actuarial', 'ultimo_anio_reserva_positiva', 'prima_suficiente', 'pagina', 'nota'],
  [[s['id'], e['id'], e['nombre'], e['descripcion'], e['balance_actuarial'], e['ultimo_anio_reserva_positiva'], e['prima_suficiente'], e['fuente_pagina'], e.get('nota')]
   for s in D['seguros'] for e in s['escenarios']])
w('reservas', ['seguro', 'escenario', 'anio', 'reserva_usd', 'tabla', 'pagina'],
  [[s['id'], e['id'], y, v, e['reservas']['tabla'], e['reservas']['pagina']]
   for s in D['seguros'] for e in s['escenarios'] if 'reservas' in e for y, v in e['reservas']['valores'].items()])
w('indicadores', ['seguro', 'etiqueta', 'valor', 'formato', 'pagina'],
  [[s['id'], i['etiqueta'], i['valor'], i['formato'], i['pagina']] for s in D['seguros'] for i in s.get('indicadores', [])])
w('hallazgos', ['seguro', 'texto', 'pagina'], [[s['id'], h['texto'], h['pagina']] for s in D['seguros'] for h in s['hallazgos']])
w('composicion_prima', ['seguro', 'titulo', 'unidad', 'pagina', 'etiqueta', 'valor'],
  [[s['id'], c['titulo'], c['unidad'], c['pagina'], i['etiqueta'], i['valor']] for s in D['seguros'] if (c := s.get('composicion_prima')) for i in c['items']])
w('demografia', ['seguro', 'titulo', 'tabla', 'pagina', 'anio', 'afiliados', 'pensionistas'],
  [[s['id'], d['titulo'], d['tabla'], d['pagina'], r['anio'], r['afiliados'], r['pensionistas']] for s in D['seguros'] if (d := s.get('demografia')) for r in d['serie']])
w('gradualidad', ['seguro', 'titulo', 'pagina', 'anio', 'trabajador', 'empleador', 'estado'],
  [[s['id'], g['titulo'], g['pagina'], r['anio'], r['trabajador'], r['empleador'], r['estado']] for s in D['seguros'] if (g := s.get('gradualidad')) for r in g['serie']])
print(sorted(os.listdir(out)))
