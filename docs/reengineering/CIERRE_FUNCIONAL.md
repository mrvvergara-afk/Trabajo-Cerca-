# Trabajo Cerca · corte del 15 de diciembre de 2026

**NO-GO de publicación.** Dos fichas preseleccionadas, ninguna aprobada para el catálogo oficial. AWS suspendido. Sin despliegue, escritura oficial ni llamadas facturables de IA. No se ejecutó el SDK de AppDeploy.

## Conciliación

[COTEJO94.json](COTEJO94.json) conserva las decisiones por índice de FIELD.json, el digest de cada original, la hora de comprobación Unix, los conflictos y la preselección. No tiene la estructura de un lote autorizado. Se consultó main en b271b02a31b092813cb47b444211dc208dbcb11f. El espejo oficial del 15 a las 06:35:55 UTC informa 13 páginas completas, 240 elementos y 238 identidades laborales. Se comprobaron integridad SHA-256, cardinalidad y unicidad de ID. No se leyó el catálogo vivo ni los recibos privados. Los 115 registros de lotes D y ChatGPT no acreditan publicación.

Se volvieron a leer 94 originales. Ninguna coincidencia directa por identificador en el espejo. Ayudante de Cancha/Teclero de Mulchén coincide por empresa, título y comuna. Hay otras seis similitudes para revisión. Entre las 94, 32 tienen algún par potencial. Son indicadores superpuestos. La similitud textual no prueba duplicidad.

En las 92 de Computrabajo, validThrough coincide con publicación más 60 días. Los controles de postulación estaban presentes, sin envío de solicitudes. La regularidad es compatible con vencimiento técnico. No consta una regla oficial ni un cierre explícito de los empleadores que lo confirme. Se excluyó ese dato como prueba suficiente en lectura, despacho y parche v99. Las 94 visibilidades del ensayo anterior se preservan como antecedente.

| Preselección de Empresas Agrotop, Victoria | Publicación original | Expiración que muestra Chiletrabajos |
|---|---|---|
| [Analista de Calidad](https://www.chiletrabajos.cl/trabajo/analista-de-calidad-victoria-temporada-3946561) | 10 dic 2026 | 23 feb 2027 |
| [Auxiliar de Producción](https://www.chiletrabajos.cl/trabajo/auxiliar-de-produccion-victoria-temporada-3946495) | 10 dic 2026 | 23 feb 2027 |

Ambos originales se volvieron a recuperar el día 15. El lugar explícito en la descripción y el título coinciden en Victoria, aunque el dato estructurado indique Temuco o Valdivia. El verificador v99 adaptado y ejecutado sin SDK aceptó ambas y retuvo las otras 92. El destino HTTP local confirmó dos entregas y dos fichas visibles sin discrepancias. Las fechas de expiración son del portal. No hubo confirmación directa del empleador.

## Lectores y colas

[FUENTES196.json](FUENTES196.json) contiene la muestra por ID del registro. Se reutilizaron originales anteriores y se completaron las entradas pendientes. Hay 131 ID con captura anterior y 65 adicionales por hash de URL. Se obtuvieron 190 respuestas 200, cuatro 403, una 404 y un error de resolución. Doce de las 200 mostraban un desafío. Solo 29 entradas devolvieron candidatos al lector en este corte. No equivalen a 29 fuentes con ofertas publicables. La cobertura territorial sigue exigiendo concordancia de lugar.

- Computrabajo. Las segundas páginas anunciadas de Angol, Victoria, Collipulli, Mulchén y Nacimiento dieron 60 enlaces, 59 adicionales en la cola. El 403 de la tercera página de Angol interrumpió esa lectura. No se contabilizaron enlaces como ofertas.
- Indeed. Se recuperaron 59 identidades para revisión mediante las tarjetas con clave, empresa y localidad. La búsqueda de Renaico incluyó Negrete. Se priorizó la ubicación de la ficha. SICOMAQ en Negrete y un cajero externo en Lumaco requieren corroboración.
- SERFONAC. Se consultaron 11 fichas de la bolsa corporativa y se habilitó lectura de encabezado y fecha cuando falla JSON-LD. El conductor Nueva Imperial/Lumaco no se atribuyó exclusivamente a Lumaco. Arauco devolvió resultados ajenos a la búsqueda. La API de CMPC respondió 401 y Braiven no resolvió en el dominio probado. No se identificó un canal alternativo fiable para Braiven.
- BNE y Laborum no aportaron detalles verificables en las respuestas disponibles. Opción Empleo presentó desafíos y Empleos Públicos permaneció restringido. Trabajando.cl conserva la extracción de tarjetas, sin inventar sus plazos. No se acreditó una oferta nueva para Ercilla, Los Sauces o Renaico.
- OCR en español con Tesseract spa. El [documento de Renaico](https://municipalidadrenaico.cl/wp-content/uploads/2026/11/BASES-CONCURSO-PUBLICO.pdf) devolvió cuatro cargos de salvavidas, enfermería, aseo y seguridad. Recepción del 17 al 24 de noviembre a las 14 h, vencida. Las bases de Victoria incluyeron cinco perfiles. El plazo base del 23 al 26 de noviembre cambió al 30 en las modificaciones PRLAC revisadas. No se tomó la entrevista de diciembre como reapertura. El lector retiene las bases para contrastar enmiendas. Los plazos relativos de Collipulli requieren fecha efectiva del llamado.
- [PENDIENTES160.json](PENDIENTES160.json). Se revisaron las 160 identidades del ensayo anterior en modo solo lectura. 109 originales pudieron vincularse de nuevo. Distribución de la causa principal: 44 por original del empleador, 38 sin nueva coincidencia, 23 por similitud, 16 conflictos territoriales, 16 incompletas, nueve retenciones previas, cinco remotas, cuatro sin empresa verificada, tres sin cierre y dos con cambios. Ninguna liberada automáticamente. Los 311 históricos permanecen separados.

## Intervención controlada

El adaptador deploy/portal-evidence.ts y el cambio de interpretación de ubicación del verificador pueden instalarse en el backend v99 sin AWS. core_v2/runtime/overlay.py arma la copia privada completa, que también incluye enlaces de recepción, consulta, cambios, conciliación, baja, telemetría y productores. No activar reenvío sin destino autenticado. El trabajador Python, Tesseract y SQLite requieren un entorno compatible autorizado. No se instalaron en AppDeploy. Las pruebas locales no demuestran inmunidad de los datos de producción.

Para reproducir desde la raíz con las dependencias existentes y originales privados en carpetas nuevas:

```bash
python -m core_v2.closing docs/reengineering/FIELD.json "$MIRROR" "$AUTOMATION" "$CAPTURES" "$REPORT" "$ISOLATED_DB"
python core_v2/runtime/overlay.py "$V99_PRIVATE" "$NEW_PRIVATE_COPY"
bash core_v2/verify.sh "$GEMINI_ARCHIVE"
bash core_v2/runtime/check.sh "$V99_PRIVATE" "$GEMINI_ARCHIVE"
TC_CURRENT=1 bash core_v2/accept_ui.sh "$ISOLATED_DB"
```

CAPTURES requiere cuerpo nombrado por SHA-256 de URL y metadatos .json con url, status y at. AUTOMATION contiene los dos índices y lotes. Para el último control se admite un espejo adicional como último argumento, generado después de revisar las fichas y con antigüedad máxima de 15 minutos. Las fichas con más de una hora quedan excluidas de ese control. El resultado no autoriza enviar. Verificar recibos y catálogo antes de firmar, preservar identidad, consultar recibo ante respuesta incierta y comprobar detalle público tras importación. Ante discrepancia, detener escrituras y restaurar el código previo sin borrar registros.

P26 v2.3 añade fuentes sin intento, efectividad, plazos técnicos, preselección, vigencia al corte y tiempos exactos solo con hora atribuible. Las métricas de catálogo vigente sin respaldo quedan nulas. Chromium verificó Administración y Ejecutivo en cinco ventanas, con 73 identidades del ensayo de fuentes y por separado 311 históricas. La preselección usa su propio denominador de 94. Se aprobaron 46 + 35 pruebas Python y 2 + 20 Node. No se certifican P26 en producción, los seis productores continuos ni autonomía.

**Solicitud externa única.** Se necesita un corte oficial contemporáneo y recibos, identidad GitHub con Contents de lectura en motor-rastreo-gemini para TC_GEMINI_CONTENTS_READ, canales autorizados de fuentes restringidas, entrega A–D y agregados privados de P26. El modo CHATGPT-REVIEW de core_v2.transfer requiere autorización expresa de gasto, modelo y clave aprobados, directorio privado y extracto público autorizado. Está deshabilitado por defecto. No se probó inferencia de pago ni se restableció producción continua. No enviar credenciales por chat ni almacenarlas en Git. Autorizar por separado el despliegue tras verificar la copia y sus permisos.
