# ---------------------------------------------------------------------------
# generar_datos.R
# Lee las tablas de datos/ (CSV) y genera los datos que usa el visualizador:
#   sitio/data/kpis.json  (datos)
#   sitio/data/kpis.js    (los mismos datos, para abrir el sitio sin servidor)
#
# Hoy las tablas CSV contienen las cifras extraídas de los estudios actuariales
# publicados (corte 31-dic-2024). Para conectar el procesamiento propio, basta con
# reemplazar la sección "1. LECTURA" por la lectura y el cálculo desde las bases
# de datos: mientras se entreguen las mismas tablas, el sitio no cambia.
#
# Uso:  Rscript R/generar_datos.R          (desde la raíz del repositorio)
# Requiere: jsonlite
# ---------------------------------------------------------------------------

suppressPackageStartupMessages(library(jsonlite))

dir_datos <- "datos"
dir_salida <- file.path("sitio", "data")

leer <- function(nombre) {
  # "tabla" se lee como texto para no perder ceros: la tabla 10.20 no es la 10.2
  ruta <- file.path(dir_datos, paste0(nombre, ".csv"))
  cab <- names(read.csv(ruta, nrows = 1, check.names = FALSE))
  clases <- if ("tabla" %in% cab) c(tabla = "character") else NA
  read.csv(ruta, encoding = "UTF-8", stringsAsFactors = FALSE, na.strings = "", colClasses = clases)
}

# 1. LECTURA -----------------------------------------------------------------
meta        <- leer("meta")
hipotesis   <- leer("hipotesis")
seguros     <- leer("seguros")
escenarios  <- leer("escenarios")
reservas    <- leer("reservas")
indicadores <- leer("indicadores")
hallazgos   <- leer("hallazgos")
composicion <- leer("composicion_prima")
demografia  <- leer("demografia")
gradualidad <- leer("gradualidad")
flujo       <- leer("flujo")      # ingresos y egresos proyectados (tablas de balance corriente)
historico   <- leer("historico")  # ingresos y egresos contables 2014-2024 (capítulo 5)

# 2. PROCESAMIENTO -----------------------------------------------------------
# Indicadores derivados que se calculan aquí (no vienen del PDF):
#   afiliados activos por cada pensionista (tasa de soporte)
demografia$soporte <- round(demografia$afiliados / demografia$pensionistas, 2)

# Validaciones básicas: si algo no cuadra, el script se detiene y no publica.
stopifnot(
  !anyDuplicated(seguros$id),
  all(escenarios$seguro %in% seguros$id),
  all(paste(reservas$seguro, reservas$escenario) %in% paste(escenarios$seguro, escenarios$escenario)),
  all(!is.na(escenarios$balance_actuarial)),
  all(paste(flujo$seguro, flujo$escenario) %in% paste(escenarios$seguro, escenarios$escenario)),
  # el balance corriente publicado debe ser ingresos - egresos (tolerancia de redondeo)
  all(abs(flujo$ingresos_usd - flujo$egresos_usd - flujo$balance_corriente_usd) < 2),
  all(historico$seguro %in% seguros$id)
)

# 3. ARMADO DEL JSON ---------------------------------------------------------
na_null <- function(x) if (length(x) == 0 || is.na(x)) NULL else x

armar_escenario <- function(e) {
  out <- list(
    id = e$escenario,
    nombre = e$nombre,
    descripcion = e$descripcion,
    balance_actuarial = e$balance_actuarial,
    ultimo_anio_reserva_positiva = if (is.na(e$ultimo_anio_reserva_positiva)) NA else as.integer(e$ultimo_anio_reserva_positiva),
    prima_suficiente = if (is.na(e$prima_suficiente)) NA else e$prima_suficiente,
    fuente_pagina = as.integer(e$pagina)
  )
  if (!is.na(e$nota)) out$nota <- e$nota
  r <- reservas[reservas$seguro == e$seguro & reservas$escenario == e$escenario, ]
  if (nrow(r) > 0) {
    r <- r[order(r$anio), ]
    out$reservas <- list(
      tabla = as.character(r$tabla[nrow(r)]),  # la fila inicial (reserva de 2024) puede venir del resumen ejecutivo
      pagina = as.integer(r$pagina[nrow(r)]),
      valores = setNames(as.list(r$reserva_usd), as.character(r$anio))
    )
  }
  f <- flujo[flujo$seguro == e$seguro & flujo$escenario == e$escenario, ]
  if (nrow(f) > 0) {
    f <- f[order(f$anio), ]
    # Indicadores de sostenibilidad derivados del flujo proyectado (se calculan aquí, no vienen del PDF)
    neg <- f$anio[f$egresos_usd > f$ingresos_usd]
    res0 <- r$reserva_usd[r$anio == min(f$anio) - 1]
    out$flujo <- list(
      tabla = as.character(f$tabla[1]), pagina = as.integer(f$pagina[1]),
      anios = as.integer(f$anio), ingresos = f$ingresos_usd, egresos = f$egresos_usd,
      primer_anio_egresos_mayores = if (length(neg)) as.integer(neg[1]) else NA,
      ingresos_sobre_egresos = round(f$ingresos_usd[1] / f$egresos_usd[1] * 100, 2),
      anios_cubre_reserva = if (length(res0) == 1 && res0 > 0) round(res0 / f$egresos_usd[1], 2) else NA
    )
  }
  out
}

armar_seguro <- function(s) {
  esc <- escenarios[escenarios$seguro == s$id, ]
  out <- list(
    id = s$id, sigla = s$sigla, nombre = s$nombre, nombre_largo = s$nombre_largo,
    pdf = s$pdf, horizonte = s$horizonte, financiamiento = s$financiamiento,
    titular = s$titular, resumen = s$resumen,
    prima_vigente = list(valor = s$prima_vigente, etiqueta = s$prima_vigente_etiqueta,
                         pagina = as.integer(s$prima_vigente_pagina)),
    escenarios = lapply(seq_len(nrow(esc)), function(i) armar_escenario(esc[i, ]))
  )
  if (!is.na(s$nota_prima)) out$nota_prima <- s$nota_prima

  ind <- indicadores[indicadores$seguro == s$id, ]
  out$indicadores <- lapply(seq_len(nrow(ind)), function(i)
    list(etiqueta = ind$etiqueta[i], valor = ind$valor[i], formato = ind$formato[i], pagina = as.integer(ind$pagina[i])))

  co <- composicion[composicion$seguro == s$id, ]
  if (nrow(co) > 0) out$composicion_prima <- list(
    titulo = co$titulo[1], pagina = as.integer(co$pagina[1]), unidad = co$unidad[1],
    items = lapply(seq_len(nrow(co)), function(i) list(etiqueta = co$etiqueta[i], valor = co$valor[i])))

  de <- demografia[demografia$seguro == s$id, ]
  if (nrow(de) > 0) out$demografia <- list(
    titulo = de$titulo[1], tabla = as.character(de$tabla[1]), pagina = as.integer(de$pagina[1]),
    serie = lapply(seq_len(nrow(de)), function(i) {
      fila <- list(anio = as.integer(de$anio[i]), afiliados = de$afiliados[i], pensionistas = de$pensionistas[i])
      if (s$id == "ivm") fila$soporte <- de$soporte[i]
      fila
    }))

  gr <- gradualidad[gradualidad$seguro == s$id, ]
  if (nrow(gr) > 0) out$gradualidad <- list(
    titulo = gr$titulo[1], pagina = as.integer(gr$pagina[1]),
    serie = lapply(seq_len(nrow(gr)), function(i)
      list(anio = as.integer(gr$anio[i]), trabajador = gr$trabajador[i], empleador = gr$empleador[i], estado = gr$estado[i])))

  hi <- historico[historico$seguro == s$id, ]
  if (nrow(hi) > 0) {
    hi <- hi[order(hi$anio), ]
    out$historico <- list(
      tabla_ingresos = as.character(hi$tabla_ingresos[1]), pagina_ingresos = as.integer(hi$pagina_ingresos[1]),
      tabla_egresos = as.character(hi$tabla_egresos[1]), pagina_egresos = as.integer(hi$pagina_egresos[1]),
      anios = as.integer(hi$anio), ingresos = hi$ingresos_usd, egresos = hi$egresos_usd)
  }

  ha <- hallazgos[hallazgos$seguro == s$id, ]
  out$hallazgos <- lapply(seq_len(nrow(ha)), function(i) list(texto = ha$texto[i], pagina = as.integer(ha$pagina[i])))
  out
}

meta_l <- setNames(as.list(meta$valor), meta$clave)
meta_l$generado <- format(Sys.Date())

datos <- list(
  meta = meta_l,
  escenarios_orden = c("legal", "base", "optimista", "pesimista", "alternativo",
                       "reforma_integral", "reforma_urgente", "reforma_comision"),
  seguros = lapply(seq_len(nrow(seguros)), function(i) armar_seguro(seguros[i, ])),
  hipotesis = list(pagina_ivm = as.integer(hipotesis$pagina[1]),
                   items = lapply(seq_len(nrow(hipotesis)), function(i)
                     list(etiqueta = hipotesis$etiqueta[i], valor = hipotesis$valor[i])))
)

# 4. ESCRITURA ---------------------------------------------------------------
dir.create(dir_salida, showWarnings = FALSE, recursive = TRUE)
json <- toJSON(datos, auto_unbox = TRUE, na = "null", null = "null", digits = NA, pretty = FALSE)
writeLines(prettify(json, indent = 1), file.path(dir_salida, "kpis.json"), useBytes = TRUE)
writeLines(c("// Generado por R/generar_datos.R. No editar a mano.",
             paste0("window.IESS_DATA = ", json, ";")),
           file.path(dir_salida, "kpis.js"), useBytes = TRUE)

cat("Datos generados:", nrow(seguros), "seguros,", nrow(escenarios), "escenarios,",
    nrow(reservas), "filas de reservas,",
    nrow(flujo), "de flujo proyectado y", nrow(historico), "de flujo histórico.\n")

# 5. RESULTADOS DETALLADOS POR ESCENARIO ------------------------------------
# Tablas de balance actuarial, balance dinámico y balance corriente de cada escenario
# (datos/resultados/). Se generan en un archivo por seguro (sitio/data/res_<seguro>.js)
# que el sitio carga solo cuando se abre ese seguro.
dir_res <- file.path(dir_datos, "resultados")
leer_res <- function(nombre, clases = NA) {
  read.csv(file.path(dir_res, paste0(nombre, ".csv")), encoding = "UTF-8", stringsAsFactors = FALSE,
           na.strings = "", colClasses = clases)
}
bal_act   <- leer_res("balance_actuarial", c(tabla = "character"))
tab_meta  <- leer_res("tablas", c(tabla = "character"))
variantes <- leer_res("variantes", c(tabla = "character"))

for (sid in seguros$id) {
  ser <- leer_res(paste0("series_", sid))
  ids <- unique(tab_meta$escenario[tab_meta$seguro == sid])
  esc_l <- lapply(ids, function(eid) {
    b <- bal_act[bal_act$seguro == sid & bal_act$escenario == eid, ]
    b <- b[order(b$orden), ]
    m <- tab_meta[tab_meta$seguro == sid & tab_meta$escenario == eid, ]
    m <- m[order(m$orden), ]
    tablas <- lapply(seq_len(nrow(m)), function(i) {
      cols <- strsplit(m$columnas[i], "|", fixed = TRUE)[[1]]
      s <- ser[ser$escenario == eid & ser$clave == m$clave[i], ]
      anios <- sort(unique(s$anio))
      datos <- lapply(anios, function(a) {
        f <- s[s$anio == a, ]
        unname(lapply(cols, function(cn) { v <- f$valor_usd[f$columna == cn]; if (length(v)) v else NA }))
      })
      list(titulo = m$titulo[i], tabla = m$tabla[i], pagina = as.integer(m$pagina[i]),
           cols = cols, anios = as.integer(anios), datos = datos)
    })
    names(tablas) <- m$clave
    v <- variantes[variantes$seguro == sid & variantes$escenario == eid, ]
    e <- escenarios[escenarios$seguro == sid & escenarios$escenario == eid, ]
    list(id = eid,
         grupo = if (nrow(v)) v$grupo else if (grepl("^reforma", eid)) eid else "diagnostico",
         variante = if (nrow(v)) v$nombre else NA,
         prima = if (nrow(v)) v$prima_suficiente else if (nrow(e)) e$prima_suficiente else NA,
         tabla_balance = b$tabla[1], pagina_balance = as.integer(b$pagina[1]),
         balance = unname(lapply(seq_len(nrow(b)), function(i) list(b$componente[i], b$valor_usd[i]))),
         tablas = tablas)
  })
  js <- toJSON(list(escenarios = esc_l), auto_unbox = TRUE, na = "null", null = "null", digits = NA)
  writeLines(c("// Generado por R/generar_datos.R. No editar a mano.",
               paste0("window.IESS_RES = window.IESS_RES || {}; window.IESS_RES.", sid, " = ", js, ";")),
             file.path(dir_salida, paste0("res_", sid, ".js")), useBytes = TRUE)
}
cat("Resultados detallados:", nrow(tab_meta), "tablas de", length(unique(paste(tab_meta$seguro, tab_meta$escenario))), "escenarios.\n")

# 6. REFORMAS: MEDIDAS, RESUMEN Y GRADUALIDAD DE LA PRIMA ------------------------
# Textos breves de cada medida (datos/reformas_medidas.csv), qué busca cada reforma
# (datos/reformas.csv) y la subida gradual de la prima (datos/reformas_primas.csv).
leer_datos <- function(nombre) read.csv(file.path(dir_datos, paste0(nombre, ".csv")), encoding = "UTF-8",
                                        stringsAsFactors = FALSE, na.strings = "")
ref_med <- leer_datos("reformas_medidas")
ref_res <- leer_datos("reformas")
ref_pri <- leer_datos("reformas_primas")
stopifnot(all(paste(ref_med$seguro, ref_med$reforma) %in% paste(ref_res$seguro, ref_res$reforma)),
          all(ref_res$seguro %in% seguros$id))
reformas <- lapply(seq_len(nrow(ref_res)), function(i) {
  r <- ref_res[i, ]
  m <- ref_med[ref_med$seguro == r$seguro & ref_med$reforma == r$reforma, ]
  m <- m[order(m$orden), ]
  p <- ref_pri[ref_pri$seguro == r$seguro & ref_pri$reforma == r$reforma, ]
  p <- p[order(p$anio), ]
  list(seguro = r$seguro, reforma = r$reforma, que_busca = r$que_busca, aporte = r$aporte,
       medidas = unname(lapply(seq_len(nrow(m)), function(k) list(m$medida[k], m$situacion_actual[k], m$cambio_propuesto[k], m$efecto_esperado[k]))),
       prima = if (nrow(p)) list(tabla = p$tabla[1], anios = p$anio, trabajador = p$trabajador,
                                 empleador = p$empleador, estado = p$estado, total = p$total) else NULL)
})
js <- toJSON(reformas, auto_unbox = TRUE, na = "null", null = "null", digits = NA)
writeLines(c("// Generado por R/generar_datos.R. No editar a mano.", paste0("window.IESS_REF = ", js, ";")),
           file.path(dir_salida, "reformas.js"), useBytes = TRUE)
cat("Reformas:", nrow(ref_res), "combinaciones de seguro y reforma,", nrow(ref_med), "medidas.\n")

