# Trabajo Cerca · corrección de vigencia · 15 de diciembre de 2026

**67 ofertas superaron la entrega y la conciliación en aislamiento. NO-GO para publicación oficial.** La autorización de escritura sigue ausente. La referencia fue el espejo completo de GitHub a las 06:35:55 UTC, 238 identidades laborales entre 240 elementos, más 115 filas de lotes D y ChatGPT. No demuestra ausencia de altas posteriores. Las últimas lecturas de las 67 se hicieron entre las 14:35:53 y las 14:45:49 UTC. La primera evidencia deja de ser suficiente a las 15:35:53 UTC. El paquete exige renovación antes de uso. No se postuló ni se inició sesión en los portales.

## Resultados verificables

[VIGENCIA.json](VIGENCIA.json) guarda hora Unix, huellas, decisiones, conflictos y resultados. Los IDs de referencia son resúmenes criptográficos. El lote con enlaces individuales se entrega aparte dentro del ZIP y queda fuera de GitHub. El campo release permanece en false.

| Población | URL | Señal positiva al corte | Visibles en destino local |
|---|---:|---:|---:|
| Computrabajo retenidas |92|90|41|
| Computrabajo adicionales |59|45|13|
| Indeed |59|40|11|
| Chiletrabajos originales |2|2|2|
| SERFONAC |11|3|0|
| 109 registros recuperados |104|0|0|
| Total |327|180|67|

Las 92 iniciales dejaron 42 revisiones semánticas, siete coincidencias posibles en catálogo o lote, una redirección y una ubicación múltiple además de las 41 aceptadas en laboratorio. Entre las 59 adicionales hubo 29 revisiones semánticas, tres coincidencias previas, diez conflictos territoriales y cuatro empleadores insuficientes. En Indeed hubo cuatro 404 y dos respuestas sin ficha única. Las tres SERFONAC con base laboral y control acreditados tienen coincidencias previas. Las 109 observaciones originales corresponden a 104 URL. Entre ellas hay 45 observaciones de agregadores que requieren confirmación empresarial. No se sumaron las 311 históricas.

318 originales produjeron una identidad evaluable en SQLite. 250 mostraron un control habilitado. Al terminar quedaron 250 en evidencia, una vencida y 67 visibles en el catálogo de prueba. Los dos valores 250 miden cosas distintas. Los 67 recibos e identificadores locales fueron únicos. El lote cubre Angol 20, Victoria 13, Nacimiento 9, Traiguén 8, Collipulli 7, Mulchén 4, Negrete 4, Purén 1 y Lumaco 1. No hubo material suficiente para incorporar Ercilla, Los Sauces o Renaico. Siete fechas de hoy y 30 de ayer corresponden al conjunto de 318, no al lote. Sólo una oferta del lote tiene fecha de ayer y ninguna de hoy. Los días civiles de Santiago se separan de horas exactas.

## Cambios y límites

- En core_v2/readers.py, assess evalúa la fecha original, el anuncio individual, el empleador, la ubicación, el control de postulación y los avisos de cierre. El plazo uniforme se guarda en portal_expiry. employer_deadline exige un cierre explícito reconocible. El lector conserva la expiración de la fuente como límite conservador. Un cierre no reconocido exige revisión si contradice la ficha. La confianza distingue observación y corroboración. El lote exige dos lecturas coherentes separadas entre cinco minutos y 24 horas. Las capturas pueden provenir de cachés del proveedor. No prueban que un candidato pueda finalizar la postulación.
- El coordinador vuelve a consultar detalles pendientes a los 15 minutos y positivos a los 50. La disponibilidad y la carga pueden retrasarlos. El permiso local de envío dura como máximo una hora. Si caduca antes de enviar vuelve a evidencia. Un envío incierto continúa por recibo. Los conflictos de identidad se retienen. El adaptador firmado usa un horizonte interno cuando falta el cierre y no inventa fecha_cierre. El verificador público aislado de una sola lectura sigue solicitando corroboración.
- El lector C sigue las fichas de Indeed identificadas por jk, contrasta la etiqueta canónica, reconoce el control empresarial y el propio del portal. La conciliación verifica jk, recibo, detalle e identidad. SERFONAC valida la base declarada en la descripción y el botón de la misma oferta. La residencia en varias ciudades y un título de ruta no prueban lugar único.
- El registro pasa de 196 a 200 por cuatro entradas específicas. La página corporativa de Talentfinder mostró 20 tarjetas sin localidad objetivo identificada. Los índices empresariales de Trabajando para R&Q y abc aportaron dos tarjetas de Angol y una de Traiguén sin acreditar por sí solas una postulación. La consulta institucional de Renaico condujo a las bases. Los 53 intentos adicionales del archivo de evidencia incluyen búsquedas por localidades, documentos, empresas y respuestas fallidas. No constituyen una nueva medición de cobertura del registro completo.
- El OCR en español de Renaico recuperó cuatro cargos con cierre el 24 de noviembre a las 14 h. En Victoria la modificación explícita del proceso PRLAC extendió la recepción en Oficina de Partes hasta el 30 de noviembre a las 14 h. El cambio de entrevistas no reabre postulaciones. Negrete publicó el concurso de Director(a) de Control el 25 de noviembre con cierre el 9 de diciembre a las 14 h. No se generalizaron esos calendarios a otras bases.
- En A, C, D y las entradas externas compatibles se programa el original sin duplicar su URL. B incorpora la lectura documental y las enmiendas. La lectura Git de Gemini devolvió 62 registros procesados localmente, sin errores de entrada, y 54 originales programados. No se acreditó continuidad de ningún motor. La ruta CHATGPT-REVIEW permanece sujeta a autorización de inferencia. No se cargaron exportaciones antiguas como producción nueva.
- La versión v2.4 de métricas conserva los paneles, fórmulas, cortes y denominadores. El grupo C en la prueba identifica al lector que reprocesó las fichas. No se atribuye el descubrimiento a los seis motores. La cifra técnica ahora representa detecciones del patrón y se distingue de la retención exclusiva por dicho patrón. Los datos operativos y comerciales oficiales siguen sin certificación P26.

## Reproducción privada

Desde la raíz con las dependencias de core_v2/requirements-test.txt y core_v2/package.json, NODE_PATH apuntando a node_modules y Chromium disponible. El lote de entrega es un sobre de prueba. No enviarlo como lote masivo. El importador procesa una identidad por transacción. Las capturas originales y la copia privada de v99 no se publican.

```bash
python -m unittest discover -s core_v2 -t .
python core_v2/runtime/overlay.py "$V99_PRIVATE" "$NEW_PRIVATE_COPY"
node core_v2/runtime/validate-batch.cjs "$NEW_PRIVATE_COPY" lote/batch.json
python -m core_v2.recheck --renew lote/batch.json lectura1
# Segunda lectura después de al menos cinco minutos, sólo si el proveedor permite continuar.
python -m core_v2.recheck --renew lote/batch.json lectura2
python -m core_v2.recheck lote/renovar.json "$MIRROR" "$AUTOMATION" salida_nueva
TC_CURRENT=1 bash core_v2/accept_ui.sh salida_nueva/core.db
```

La renovación cubre la preselección. El reproceso completo usa un manifiesto con groups de URL por cohorte y captures con directorios de originales. Cada cuerpo se nombra con SHA-256 de URL y metadatos .json con url, status y at. AUTOMATION contiene índices y lotes de la rama principal. La validación offline prueba el parser en el instante de captura y el rechazo al caducar. No invoca el SDK. El contraste final requiere core_v2.closing.fresh_comparison con el sobre renovado y una segunda sincronización oficial completa, posterior a todas las lecturas y de menos de 15 minutos. Cualquier diferencia o recibo pendiente impide liberar la identidad.

## Intervención externa consolidada

1. Facilitar por canales seguros el corte oficial contemporáneo y los recibos privados pendientes. Habilitar en el entorno de ejecución las claves por productor y la firma privada Core. Verificar una ejecución nueva de cada motor y la correspondencia con usuarios, publicidad, campañas, navegación y notificaciones mediante agregados autorizados. No enviar secretos por chat.
2. Para Gemini conceder al servicio Contents de lectura sobre mrvvergara-afk/motor-rastreo-gemini en main para output/trabajo_cerca_review_queue_v2.json. Para ChatGPT habilitar entrega periódica autorizada o aprobar expresamente modelo y presupuesto antes de activar inferencia. No se autorizaron gastos.
3. BNE y Empleos Públicos requieren distribución institucional o fichas originales accesibles, Laborum un feed o integración de su aplicación dinámica y Opción Empleo acceso autorizado de distribución. CMPC necesita acceso de lectura a vacantes de Cornerstone o exportación empresarial. Braiven requiere identificación de su canal oficial y acceso autorizado. Las alternativas públicas ensayadas no demostraron equivalencia. No se sorteó ningún desafío.
4. Sólo con autorización independiente aplicar la copia privada ensamblada, verificar recepción y consulta pública por identidad y detener ante discrepancias. Mantener el emisor suspendido hasta entonces. Para revertir, detener la transferencia, conservar SQLite y recibos, restaurar el paquete anterior y conciliar antes de reanudar. No revertir con borrados. AWS permanece suspendido.
