# Visualizador de estudios actuariales del IESS (prototipo)

Sitio web estático con los resultados principales de los estudios actuariales del IESS
con corte al 31 de diciembre de 2024 (IVM, Salud, Riesgos del Trabajo, Seguro Social
Campesino, Cesantía y Desempleo). Prototipo no oficial.

**🔗 Ver el visualizador: https://bt7vrb2t8g-blip.github.io/visualizador-iess/**

## Cómo funciona

```
datos/*.csv  ──►  R/generar_datos.R  ──►  sitio/data/kpis.json + kpis.js  ──►  sitio/ (HTML + gráficos)
```

1. **`datos/`**: tablas CSV con las cifras (escenarios, reservas proyectadas, indicadores,
   hallazgos, etc.). Cada fila indica la página del PDF de origen.
2. **`R/generar_datos.R`**: lee los CSV, calcula los indicadores derivados (p. ej. afiliados
   por pensionista), valida los datos y escribe `sitio/data/kpis.json` y `sitio/data/kpis.js`.
3. **`sitio/`**: el visualizador (HTML, CSS y JavaScript con ECharts incluido). No contiene cifras:
   todo lo lee de `sitio/data/`.
4. **GitHub Actions** (`.github/workflows/publicar.yml`): en cada cambio a la rama `main`
   ejecuta el script de R y publica `sitio/` en GitHub Pages.

## Cambiar los datos

- Editar los CSV de `datos/` y hacer *commit*: la publicación se actualiza sola en 1–2 minutos.
- Para conectar el procesamiento propio (bases del IESS, proyecciones), reemplazar la sección
  **"1. LECTURA"** de `R/generar_datos.R` por la lectura y cálculo desde las bases. Mientras se
  entreguen las mismas tablas, el diseño no cambia.

## Probar en la computadora

```r
# desde la raíz del repositorio, en R o RStudio
install.packages("jsonlite")
source("R/generar_datos.R")
```

Luego abrir `sitio/index.html` en el navegador.

## Fuentes

Estudios actuariales elaborados por la Dirección Actuarial, de Investigación y Estadística del
IESS, con fecha de valuación 2024-12-31. "p." indica la página del archivo PDF.
