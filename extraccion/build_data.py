import json,re
S=json.load(open('/tmp/work/series.json'))
num=r'-?\d{1,3}(?:\.\d{3})*,\d+'
def val(s): return float(s.replace('.','').replace(',','.'))
def pages(doc): return open(f'/tmp/work/txt/{doc}.txt',encoding='utf-8',errors='ignore').read().split('\f')
# IVM population table 9.1 p266
ivm_pop=[]
for line in pages('IVM')[265].split('\n'):
    m=re.match(r'\s*(20[2-6]\d)\s+(.*)$',line)
    if m:
        n=[val(x) for x in re.findall(num,m.group(2))]
        if len(n)>=9:
            act=n[1]; pen=n[3]+n[4]+n[5]+n[7]+n[8]
            ivm_pop.append({'anio':int(m.group(1)),'afiliados':round(act),'pensionistas':round(pen),'soporte':round(act/pen,2)})
ssc_pop=[]
for line in pages('SSC')[235].split('\n'):
    m=re.match(r'\s*(20[2-6]\d)\s+(.*)$',line)
    if m:
        n=[val(x) for x in re.findall(num,m.group(2))]
        if len(n)>=7:
            ssc_pop.append({'anio':int(m.group(1)),'afiliados':round(n[0]),'pensionistas':round(n[2]+n[3]+n[5]+n[6])})
def serie(doc,esc):
    v=S[doc][esc]; return {'tabla':v['tabla'],'pagina':v['pagina'],'valores':{int(k):x for k,x in v['serie'].items()}}
def esc(id,nombre,desc,balance,ultimo,prima,pag,doc,nota=None):
    e={'id':id,'nombre':nombre,'descripcion':desc,'balance_actuarial':balance,'ultimo_anio_reserva_positiva':ultimo,'prima_suficiente':prima,'fuente_pagina':pag}
    if nota: e['nota']=nota
    if id in S.get(doc,{}): e['reservas']=serie(doc,id)
    return e
D={'meta':{'titulo':'Estudios actuariales del IESS','fecha_corte':'2024-12-31','elaborado_por':'Dirección Actuarial, de Investigación y Estadística (DAIE) del IESS',
 'nota':'Cifras extraídas de los estudios actuariales publicados con corte al 31 de diciembre de 2024. "p." indica la página del archivo PDF. Las reservas proyectadas son valores corrientes (balance capitalizado) de las tablas de balance corriente de cada estudio; el balance actuarial está a valor presente.',
 'generado':'2026-12-02'},
 'escenarios_orden':['legal','base','optimista','pesimista','alternativo','reforma_integral','reforma_urgente','reforma_comision'],
 'seguros':[]}
D['seguros'].append({'id':'ivm','sigla':'IVM','nombre':'Invalidez, Vejez y Muerte','nombre_largo':'Seguro de Invalidez, Vejez, Discapacidad y Muerte (pensiones)','pdf':'IESS_IVM_estudio_actuarial_2024.pdf','horizonte':'2025–2064 (40 años)',
 'financiamiento':'Reparto con prima media nivelada (sistema de beneficio definido)',
 'titular':'Con las reglas actuales, la reserva de pensiones se agota antes de 2033.','resumen':'Es el seguro de pensiones. En todos los escenarios con las reglas actuales la reserva se agota entre 2025 y 2032; solo la reforma integral evita el déficit en el horizonte de 40 años.',
 'prima_vigente':{'valor':11.06,'etiqueta':'Aporte vigente de dependientes (media geométrica)','pagina':54},
 'escenarios':[
  esc('optimista','Optimista','Reserva inicial = patrimonio contable (USD 10.412 millones) y el Estado paga íntegramente su 40 %.',-109377782767.84,2032,25.10,54,'IVM'),
  esc('base','Base','Reserva inicial depurada (USD 5.392 millones, sin deuda del Gobierno ni propiedad y equipo) y el Estado paga parcialmente y con rezago.',-168543902810.38,2028,32.83,54,'IVM'),
  esc('pesimista','Pesimista','Igual al base, pero el Estado no contribuye con el 40 % de las pensiones.',-250351955294.05,2025,43.51,54,'IVM'),
  esc('legal','Legal','El Estado paga íntegra y oportunamente el 40 % de las pensiones y el plan de pagos de la deuda (2027–2036).',-110951978530.51,2031,25.31,54,'IVM'),
  esc('reforma_integral','Reforma integral','Medidas estructurales: ajustes paramétricos automáticos, prima tripartita, cambios de elegibilidad.',12399398235.28,None,24.31,54,'IVM','Reserva positiva hasta 2064. Prima tripartita: 14,59 % trabajadores y empleadores + 9,72 % Estado (p. 57).'),
  esc('reforma_urgente','Reforma urgente','Medidas de alivio inmediato para la liquidez de corto plazo.',-29092215433.32,2038,28.63,54,'IVM'),
  esc('reforma_comision','Propuesta Comisión','Parámetros de la Comisión Interdisciplinaria para la reforma de pensiones (2023), actualizados.',-26657055254.90,2036,23.59,54,'IVM')],
 'indicadores':[
  {'etiqueta':'Pensionistas SGO a dic-2024','valor':740295,'formato':'entero','pagina':220},
  {'etiqueta':'USD de patrimonio por USD de pensiones (2024)','valor':1.74,'formato':'decimal','pagina':57}],
 'composicion_prima':{'titulo':'¿Para qué se necesita la prima de equilibrio? (escenario base)','pagina':56,'unidad':'% de la masa salarial',
   'items':[{'etiqueta':'Doce pensiones','valor':28.51},{'etiqueta':'Décima tercera pensión','valor':2.38},{'etiqueta':'Décima cuarta pensión','valor':1.80},{'etiqueta':'Auxilio de funerales','valor':0.14}]},
 'demografia':{'titulo':'Afiliados activos y pensionistas proyectados (SGO)','tabla':'9.1','pagina':266,'serie':ivm_pop},
 'hallazgos':[
  {'texto':'Con las reglas actuales, cada punto porcentual adicional de aporte posterga el inicio del déficit unos dos años.','pagina':57},
  {'texto':'El gasto estatal en pensiones pasaría de 1,36 % del PIB (promedio 2012–2024) a 8,78 % en 2064.','pagina':57},
  {'texto':'La relación afiliados/pensionista cae de 4,31 en 2024 a 1,11 en 2064; bajo 3 se considera crítico.','pagina':59},
  {'texto':'El régimen del Trabajo No Remunerado del Hogar (TNRH) es superavitario en los escenarios base y legal.','pagina':55}]})
D['seguros'].append({'id':'sal','sigla':'SAL','nombre':'Salud','nombre_largo':'Seguro General de Salud Individual y Familiar','pdf':'IESS_SAL_estudio_actuarial_2024.pdf','horizonte':'2025–2034 (10 años)',
 'financiamiento':'Reparto; prima media general sobre la masa salarial',
 'titular':'Sin el aporte del Estado, el fondo de salud ya no tiene reserva.','resumen':'Solo el escenario legal (patrimonio contable y Estado al 100 %) es superavitario. Con la reserva real administrada por el BIESS y sin aporte del Estado, el fondo ya no tiene reserva positiva después de 2024.',
 'prima_vigente':{'valor':5.16,'etiqueta':'Aporte vigente (empleador, tabla 9.41)','pagina':321},
 'escenarios':[
  esc('legal','Legal','Reserva inicial = patrimonio contable (USD 11.613 millones); el Estado cumple el 100 % de su obligación.',11774415574.25,None,4.71,22,'SAL','Reserva positiva más allá de 2034.'),
  esc('base','Base','Reserva inicial = fondo administrado por el BIESS (USD 286 millones); el Estado aporta 0 %.',-8428225798.92,2024,7.56,23,'SAL'),
  esc('alternativo','Alternativo','Estado aporta 10,94 % de la masa pensional y 0,72 % de la masa salarial para hijos menores de 18 años.',-320851472.70,2031,7.56,23,'SAL'),
  esc('pesimista','Pesimista','Reserva inicial de USD 0 y el Estado aporta 0 %.',-8714233432.31,2024,7.56,24,'SAL'),
  esc('reforma_integral','Reforma integral','Prima tripartita gradual desde 5,16 % (2027) hasta 12,37 % (2034).',292235505.48,None,None,345,'SAL','Reserva negativa entre 2025 y 2033; vuelve a ser positiva en 2034.')],
 'indicadores':[
  {'etiqueta':'Patrimonio contable dic-2024 (USD)','valor':11613209021.04,'formato':'usd','pagina':22},
  {'etiqueta':'Fondo administrado por el BIESS dic-2024 (USD)','valor':286007633.39,'formato':'usd','pagina':21},
  {'etiqueta':'Deuda del Estado por salud 2006–2024 (USD)','valor':5641856568.28,'formato':'usd','pagina':320},
  {'etiqueta':'Cumplimiento del Estado en ese periodo','valor':6.57,'formato':'pct','pagina':320}],
 'composicion_prima':{'titulo':'Composición de la prima media de equilibrio (escenario base)','pagina':23,'unidad':'% de la masa salarial',
   'items':[{'etiqueta':'Afiliados activos','valor':3.68},{'etiqueta':'Jubilados','valor':2.03},{'etiqueta':'Viudedad (montepío)','valor':0.76},{'etiqueta':'Hijos menores de 18 de afiliados','valor':0.72},{'etiqueta':'Cónyuges de afiliados','valor':0.16},{'etiqueta':'Cónyuges de pensionistas','valor':0.15},{'etiqueta':'Orfandad (montepío)','valor':0.069}]},
 'gradualidad':{'titulo':'Reforma integral: aumento gradual de la prima','pagina':321,'serie':[
   {'anio':2027,'trabajador':0,'empleador':5.16,'estado':0},{'anio':2028,'trabajador':1.33,'empleador':3.42,'estado':1.44},{'anio':2029,'trabajador':1.55,'empleador':3.99,'estado':1.68},{'anio':2030,'trabajador':1.77,'empleador':4.56,'estado':1.92},{'anio':2031,'trabajador':1.99,'empleador':5.13,'estado':2.16},{'anio':2032,'trabajador':2.21,'empleador':5.70,'estado':2.40},{'anio':2033,'trabajador':2.43,'empleador':6.27,'estado':2.64},{'anio':2034,'trabajador':2.65,'empleador':6.84,'estado':2.88}]},
 'hallazgos':[
  {'texto':'El patrimonio contable (USD 11.613 millones) no es el patrimonio real: la auditoría de facturación tiene unos 5 años de retraso.','pagina':21},
  {'texto':'El Estado solo ha abonado el 6,57 % de lo adeudado por atención a jubilados entre 2006 y 2024.','pagina':320},
  {'texto':'Jubilados y enfermedades catastróficas absorben en promedio el 26,29 % del ingreso del fondo.','pagina':318},
  {'texto':'Las prestaciones a hijos menores de 18 años de afiliados se entregan sin financiamiento específico.','pagina':19}]})
D['seguros'].append({'id':'rtr','sigla':'RTR','nombre':'Riesgos del Trabajo','nombre_largo':'Seguro General de Riesgos del Trabajo','pdf':'IESS_RTR_estudio_actuarial_2024.pdf','horizonte':'2025–2064 (40 años)',
 'financiamiento':'Capitalización colectiva, beneficio definido y prima media general',
 'titular':'Superávit en todos los escenarios: cobra más de lo que necesita.','resumen':'Superavitario en todos los escenarios. La prima suficiente (0,15 %–0,27 %) es menor que la vigente, por lo que el estudio propone trasladar el excedente al seguro de pensiones.',
 'prima_vigente':{'valor':0.38,'etiqueta':'Aporte patronal vigente desde 2021','pagina':24},
 'escenarios':[
  esc('legal','Legal','El Estado aporta el 40 % para el pago de pensiones.',3612096430.63,None,0.19,26,'RTR'),
  esc('base','Base','El Estado aporta el 26,28 % (promedio observado 2012–2024).',3394803995.19,None,0.22,26,'RTR'),
  esc('pesimista','Pesimista','El Estado no contribuye para el pago de pensiones.',2978590787.95,None,0.27,26,'RTR'),
  esc('reforma_integral','Reforma integral','Aporte sobre décimos, fondos de reserva y utilidades; Estado al 100 %; tasa 0,20 %.',2682046761.60,None,0.15,26,'RTR'),
  esc('reforma_urgente','Reforma urgente','Estado no aporta; aporte sobre décimos; tasa 0,25 %.',2195834019.95,None,0.25,26,'RTR')],
 'indicadores':[
  {'etiqueta':'Reserva inicial dic-2024 (USD)','valor':1999225765.05,'formato':'usd','pagina':26},
  {'etiqueta':'Fondos administrados por el BIESS (USD)','valor':1892693533.61,'formato':'usd','pagina':27},
  {'etiqueta':'Rendimiento neto de esos fondos','valor':10.06,'formato':'pct','pagina':27},
  {'etiqueta':'Porción invertida en créditos quirografarios','valor':44.92,'formato':'pct','pagina':27}],
 'hallazgos':[
  {'texto':'La reserva crece en todos los escenarios: no hay agotamiento en el horizonte 2025–2064.','pagina':26},
  {'texto':'Entre 2017 y 2019 se desinvirtieron USD 35,5 millones, sin un plan de inversiones ni estudios de liquidez.','pagina':27},
  {'texto':'Faltan las cédulas de los causantes de 304 pensiones de orfandad y 338 de viudedad (2014–2022).','pagina':27}]})
D['seguros'].append({'id':'ssc','sigla':'SSC','nombre':'Seguro Social Campesino','nombre_largo':'Seguro Social Campesino','pdf':'IESS_SSC_estudio_actuarial_2024.pdf','horizonte':'2025–2044 (20 años)',
 'financiamiento':'Régimen especial solidario financiado por familias campesinas, afiliados del SGO y el Estado',
 'titular':'Déficit en todos los escenarios actuales; las reformas lo corrigen.','resumen':'Deficitario en los cuatro escenarios actuales; la reserva se agota entre 2028 y 2043. Las dos reformas propuestas generan superávit y reservas positivas hasta 2044.',
 'prima_vigente':{'valor':2.60,'etiqueta':'Aporte vigente de las familias campesinas','pagina':30},
 'escenarios':[
  esc('optimista','Optimista','Reserva = patrimonio contable; Estado paga parcialmente sus obligaciones.',-119787806.79,2043,4.27,30,'SSC'),
  esc('base','Base','Reserva ajustada por deudas; Estado paga parcialmente (58,40 % del 0,30 % y 70,78 % del aporte fijo).',-1744781727.00,2031,26.88,30,'SSC'),
  esc('pesimista','Pesimista','El Estado no aporta sus obligaciones legales.',-3066919050.47,2028,45.28,30,'SSC'),
  esc('legal','Legal','El Estado aporta completo y a tiempo el 0,30 % y su contribución fija.',-1404690996.25,2033,22.15,30,'SSC'),
  esc('reforma_integral','Reforma integral','Aumento y redistribución de la prima, reserva mínima, ampliación de afiliación, revalorización de pensiones.',873249101.98,None,None,33,'SSC','Reserva positiva más allá de 2044.'),
  esc('reforma_urgente','Reforma urgente','Más años de aporte para jubilarse y ajuste de las fuentes de ingreso.',826771454.81,None,None,33,'SSC','Reserva positiva más allá de 2044.')],
 'nota_prima':'La prima suficiente es la que deberían aportar las familias campesinas si el Estado cubre la atención médica de jubilados y enfermedades catastróficas (tabla 1.2). Si la financiaran el SGO y el Estado, bastaría entre 0,98 % y 1,30 % de la masa salarial (tabla 1.3).',
 'demografia':{'titulo':'Jefes de familia afiliados y pensionistas proyectados','tabla':'9.1','pagina':236,'serie':ssc_pop},
 'indicadores':[],
 'hallazgos':[
  {'texto':'Si las familias no pueden pagar, la prima suficiente repartida entre SGO y Estado sería de 0,98 % a 1,30 % de la masa salarial.','pagina':30},
  {'texto':'Ambas reformas (integral y urgente) llevan al fondo a superávit actuarial y reservas positivas hasta 2044.','pagina':33}]})
D['seguros'].append({'id':'ces','sigla':'CES','nombre':'Cesantía','nombre_largo':'Seguro de Cesantía General y Adicional','pdf':'IESS_CES_estudio_actuarial_2024.pdf','horizonte':'2025–2064 (40 años)',
 'financiamiento':'Cuentas individuales (aporte personal de 2 %)',
 'titular':'Fondo sostenible, pero 3 de cada 4 cuentas tienen menos de USD 1.000.','resumen':'Superavitario en términos actuariales en todos los escenarios. Su reto es la suficiencia: el 74,4 % de las cuentas tiene menos de USD 1.000.',
 'prima_vigente':{'valor':2.00,'etiqueta':'Aporte personal vigente','pagina':21},
 'escenarios':[
  esc('legal','Legal','Tasa pasiva referencial 6,24 % para las cuentas individuales.',5643127556.90,None,None,22,'CES','Superávit financiero al 2064: USD 681,8 millones.'),
  esc('pesimista','Pesimista','Tasa pasiva 6,74 %: se paga más a las cuentas de lo que rinde el fondo.',4387600982.52,None,None,22,'CES','Déficit financiero al 2064: USD -1.055,9 millones.'),
  esc('optimista','Optimista','Tasa pasiva 5,74 %.',6795224521.92,None,None,22,'CES','Superávit financiero al 2064: USD 2.258,6 millones.'),
  esc('reforma_integral','Reforma integral','Medidas de la reforma integral del IVM más las de cesantía; aporte promedio 2,31 %.',12902798896.99,None,None,23,'CES'),
  esc('reforma_urgente','Reforma urgente','Medidas de la reforma urgente del IVM más las de cesantía.',7035097053.20,None,None,23,'CES')],
 'indicadores':[
  {'etiqueta':'Saldo de cuentas individuales dic-2024 (USD)','valor':11039612679.21,'formato':'usd','pagina':22},
  {'etiqueta':'Diferencia por conciliar (USD)','valor':2499515214.11,'formato':'usd','pagina':24},
  {'etiqueta':'Cuentas con menos de USD 1.000','valor':74.40,'formato':'pct','pagina':25},
  {'etiqueta':'Cuentas con menos de USD 80','valor':2353049,'formato':'entero','pagina':25}],
 'hallazgos':[
  {'texto':'Los estados financieros registran USD 11.040 millones por pagar, pero la base de datos operativa registra USD 8.540 millones: USD 2.500 millones por conciliar.','pagina':24},
  {'texto':'Hay USD 120,4 millones en cuentas de personas fallecidas.','pagina':25},
  {'texto':'Reducir el aporte de 3 % a 2 % (al crear el Seguro de Desempleo) no amenaza la sostenibilidad, pero sí la suficiencia de la prestación.','pagina':24}]})
D['seguros'].append({'id':'des','sigla':'DES','nombre':'Desempleo','nombre_largo':'Seguro de Desempleo','pdf':'IESS_DES_estudio_actuarial_2024.pdf','horizonte':'2025–2064 (40 años)',
 'financiamiento':'Fondo solidario con aporte de 0,50 % de la materia gravada',
 'titular':'Superávit amplio: el aporte vigente triplica lo necesario.','resumen':'Superavitario en todos los escenarios: la recaudación supera holgadamente las prestaciones. El estudio propone optimizar la prima o redistribuir el excedente a otros seguros.',
 'prima_vigente':{'valor':0.50,'etiqueta':'Tasa de aporte vigente','pagina':18},
 'escenarios':[
  esc('legal','Legal','Normativa vigente: 24 aportes (6 continuos), 60 días cesante, 5 pagos de 70 % del SBU.',4232366345.71,None,0.161,19,'DES'),
  esc('reforma_integral','Reforma integral','Tasa 0,35 %; 30 días de espera; pagos de 70 % a 50 % del salario promedio; cubre aportes a IVM y Salud.',2008947081.80,None,0.338,19,'DES'),
  esc('reforma_urgente','Reforma urgente','Tasa 0,20 %; mismos requisitos; cubre aporte a IVM y Salud sobre 1 SBU.',2205371524.12,None,0.183,19,'DES')],
 'indicadores':[
  {'etiqueta':'Reserva inicial dic-2024 (USD)','valor':1881985494.99,'formato':'usd','pagina':19}],
 'hallazgos':[
  {'texto':'La prima suficiente del escenario legal (0,161 %) es menos de un tercio de la tasa vigente (0,50 %).','pagina':19},
  {'texto':'Se recomienda crear una reserva de contingencia con los excedentes y evaluarla cada cinco años.','pagina':22}]})
D['hipotesis']={'pagina_ivm':51,'items':[{'etiqueta':'Tasa actuarial','valor':6.25},{'etiqueta':'Tasa pasiva referencial','valor':6.24},{'etiqueta':'Crecimiento del PIB','valor':2.87},{'etiqueta':'Crecimiento del SBU','valor':2.43},{'etiqueta':'Crecimiento salarial','valor':2.13},{'etiqueta':'Inflación promedio','valor':1.55}]}
json.dump(D,open('/tmp/work/site/data/kpis.json','w'),ensure_ascii=False,indent=1)
open('/tmp/work/site/data/kpis.js','w').write('// Generado desde data/kpis.json. No editar a mano.\nwindow.IESS_DATA = '+json.dumps(D,ensure_ascii=False)+';\n')
print(len(ivm_pop),ivm_pop[0],ivm_pop[-1],len(ssc_pop),ssc_pop[0])
