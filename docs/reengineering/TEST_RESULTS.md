## [Vigencia del 15 de diciembre de 2026](VIGENCIA.md)

49 pruebas Python del núcleo, 35 de automatización, 19 TypeScript del entorno local. Pasaron. Dos paneles y cinco ventanas con 318 identidades de trabajo. El validador v99 aceptó 67 filas separadas sin SDK. No se ejecutó publicación oficial.

### Antecedentes anteriores al reproceso

## [Continuidad funcional del 15 de diciembre](CIERRE_FUNCIONAL.md)

103 casos aprobados, dos fichas visibles únicamente en aislamiento. Ver evidencias por cohorte.

## Historial sin vigencia operativa

## [Resolución funcional](FUNCTIONAL.md) · 15-12-2026 UTC

98 pruebas aprobadas. 128 de 128 fichas Computrabajo recuperadas. 94 recibos y visibilidades locales en nueve comunas. P26 verificado solo en laboratorio.

Antecedentes anteriores a esta orden

## [Puesta en marcha](PUESTA_EN_MARCHA.md) · 15-12-2026 UTC

Se verificaron ZIP original, SHA del archivo Docker, manifiesto, imagen AMD64 y los 11 archivos destinados al host. Se rechazaron alteraciones de commit, instalador e imagen. Compose validado sin levantar servicio. Las 12 consultas públicas de Chiletrabajos respondieron 200 y devolvieron 128 enlaces distintos numerados antes de filtrar. No se identificó un detalle nuevo elegible en el filtro territorial. No se acredita cobertura efectiva ni se repitieron pruebas de laboratorio.

## Orden 3 · [Estado vigente y procedimiento](ORDER3.md)

94 regresiones aprobadas, prueba adicional del contrato de cambios. Se procesaron 14 PDF y dos fichas de Victoria. Restauración confirmada. El chequeo TypeScript global no pasa. El reporte corregido acredita dos preparaciones y cero eventos sent. Ver O3_EVIDENCE.json.

Antecedentes previos

## Orden 2 · 2026-12-14 · [Registro vigente](ORDER2.md)

90 aprobadas (33 + 35 Python, 2 + 20 Node). Dos casos complementarios en loopback y prueba de reinicio de los seis canales. Evidencia agregada en O2_EVIDENCE.json. Sin certificación de producción.

Lo que sigue es antecedente histórico.

# Pruebas reproducibles

> Corte 99f2639 · [Integración ejecutable y condiciones actuales](INTEGRATION.md). Este documento prevalece sobre las instrucciones de ejecución y límites anteriores. NO-GO.

> Actualización ae24887 · NO-GO. Prevalecen [resultados y límites](CONTINUATION_45ccb27.md) y [prueba aislada deshabilitada](SDK_ISOLATED.md). La API ensamblada lee la proyección incremental. No se certificó el SDK desplegado.


Desde la raíz del checkout. Python 3.12 con requirements-test.txt, Node 24, Chromium, pdftotext, Tesseract con inglés y DejaVu Sans. El archivo Gemini es una copia histórica externa. No incluirlo ni subir bases al repositorio.

~~~bash
WORK=$(mktemp -d)
python -m venv "$WORK/venv"
. "$WORK/venv/bin/activate"
python -m pip install -r core_v2/requirements-test.txt
cp core_v2/package.json "$WORK/"
npm install --prefix "$WORK"
git init -q "$WORK/gemini"
git -C "$WORK/gemini" fetch --depth 1 https://github.com/mrvvergara-afk/motor-rastreo-gemini.git e7fa9aa862a6202a8e1c0c48e85525f47fe58d80
git -C "$WORK/gemini" show FETCH_HEAD:output/trabajo_cerca_review_queue_v2.json > "$WORK/input.json"
NODE_PATH="$WORK/node_modules" bash core_v2/verify.sh "$WORK/input.json"
~~~

La ejecución verificada empleó las herramientas disponibles y dependencias temporales externas. Resultado en verification.txt. Se corrigieron fallos iniciales de dependencias, repetición idéntica frente a observación adicional, identidad nativa, confirmación sin review explícito y reenvío de lotes históricos. Se validaron 20 pruebas V2, 35 pruebas de compatibilidad, dos pruebas Node de políticas, el contrato ejecutivo anterior, las dos rutas con dependencias simuladas, tipos de las vistas nuevas y compilación sintáctica de los cuatro puntos de integración. La prueba de Chromium monta CoreMetrics en sus dos vistas sobre la base restaurada, sin suplantar autenticación de AppDeploy. No se ejecutó la aplicación oficial.

## P26.6-runtime · 1857189

Con NODE_PATH apuntando a node_modules y las dependencias de laboratorio, ejecutar desde la raíz.

~~~bash
bash core_v2/runtime/check.sh "$COPIA_PRIVADA_V99"
bash core_v2/verify.sh "$GEMINI_HISTORICO"
~~~

check.sh requiere los 186 archivos del manifiesto y sdk.d.ts de referencia. Se verificaron los hashes y se empaquetaron backend y UI con dependencias externas. Se comprobó tipado estricto de los módulos de runtime contra esa referencia. No equivale a compilar dentro de AppDeploy. Pasaron 8 pruebas Node de runtime, las verificaciones de parseMulchenRoles, adaptEngine y usefulFromAudits de la copia, proyección de seis hechos de prueba, aislamiento y ambas vistas en Chromium. La API privada de v99 no se ejecutó en el servicio.

verify.sh pasó 24 pruebas Python del núcleo, 35 de compatibilidad y 2 Node, gateway, contratos previos, TypeScript de panel, Chromium en cinco ventanas y restauración lógica. Copia completa con 434 observaciones, 311 identidades, 300 pendientes, 11 vencidas y 59/205 lecturas útiles. Visibilidad y conversión sin dato. Las pruebas con recibos construidos y catálogo de prueba no son resultados de publicación.

Se corrigieron tres incidencias en la verificación. Faltaba el JSON referenciado por house-autonomy, se recuperó la versión exacta. La vía incremental omitía revisar los lotes anteriores y dejaba 24 listos, ahora retiene los 24. Al cambiar de histórico a operativo podía verse un dato viejo, ahora se exige coincidencia de perfil y ventana y el navegador espera la respuesta seleccionada. Un ensayo de orden inverso con el mismo cargo y empleador activó la protección de duplicados, se distinguieron los empleadores para comprobar dos ofertas independientes. Resultado incremental final de A y D con 225 observaciones, 211 identidades, 208 retenidas, 3 vencidas y cero envíos. Segunda pasada sin nuevos lotes.
