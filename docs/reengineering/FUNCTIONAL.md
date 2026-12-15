# Resolución funcional · 14 de diciembre de 2026, Chile

Base cf99d4e44c82dabd22cf4a41a6931ba5645d3f8a. Rama reengineering/core-v2. AWS suspendido. Solo lecturas públicas permitidas, Git autorizado y escritura aislada en SQLite y HTTP local. Sin cambios en AppDeploy, llamadas de IA de pago ni accesos a cuentas de usuarios.

## Resultado verificado

Se leyeron o intentaron 380 URL distintas de una muestra de 127 entradas iniciales y sus enlaces. No se leyó todo el universo registrado. De 256 identidades de candidatos, incluidas las secundarias y sin ubicación, quedaron 160 en evidencia, una vencida y una en cuarentena por territorio complementario. Hubo 94 envíos únicos, 94 recibos y 94 fichas confirmadas en catálogo local, sin discrepancias locales. El analizador privado de v99 aceptó las 94 individualmente. Cero escrituras en la aplicación oficial. Las 94 corresponden a 92 fichas de Computrabajo y dos de Chiletrabajos. Cuatro tenían fecha de origen del 14 de diciembre, tres en Angol y una en Victoria. Las restantes tenían fecha anterior y cierre declarado posterior a la comprobación. La señal de postulación y el plazo publicado no demuestran que un empleador siga contratando.

P26 mostró 94/95 en la cohorte de aprobaciones iniciales, porque la exclusión de Los Ángeles por el contrato primario se aplicó después de aprobar. No equivale a 94/256 ni a conversión en producción. Los 161 pendientes incluyen la cuarentena. La coincidencia de texto y empleador dentro de una comuna retuvo doce posibles duplicados. No hay certificación de unicidad entre empleadores y agregadores.

| Comuna | Identidades con comuna asignada | Visibles en aislamiento |
|---|---:|---:|
| Angol | 46 | 15 |
| Collipulli | 31 | 15 |
| Ercilla | 6 | 0 |
| Los Sauces | 2 | 0 |
| Lumaco | 1 | 1 |
| Mulchén | 23 | 15 |
| Nacimiento | 25 | 11 |
| Negrete | 7 | 3 |
| Purén | 11 | 6 |
| Renaico | 4 | 0 |
| Traiguén | 16 | 12 |
| Victoria | 27 | 16 |

Se compararon los resultados con las fichas originales, sin contar una búsqueda como una oferta. Ercilla, Los Sauces y Renaico tienen registros por corroborar. El primer recorrido reducido confirmó 41. Se amplió en 80 fichas y se retuvieron cuatro tras el contraste manual. El resultado definitivo procede de una base aislada nueva. No sumar ejecuciones. Cada entrada visible de FIELD.json conserva huella del cuerpo público y enlace, no constituye una autorización de publicación.

Las pruebas de regresión dieron 41 + 35 casos Python, 2 de gateway y 20 de runtime, 98 en total. Chromium verificó los dos paneles en las cinco ventanas, tanto en la prueba actual de 256 identidades como en una reproducción histórica de 311. Se comprobó restauración lógica y claves foráneas en esa reproducción. No acredita integración operativa de P26. Las 311 históricas no se mezclaron con el resultado de campo.

## Qué se corrigió y qué sigue abierto

| Fuente | Causa y cambio aplicado | Comprobación y límite |
|---|---|---|
| Computrabajo | En las fichas estructuradas el campo de localidad podía ser la región. Se lee la ubicación junto al encabezado y se comprueba el identificador de la acción de postulación en el dominio del candidato. Cuando falta JSON-LD se retiene el encabezado sin fabricar fechas. | En las 12 primeras páginas, el recuento independiente de enlaces en article h2 dio 128 URL distintas. Las 128 entraron en la cola y se recuperaron. Sobre los mismos originales, cf99d4e devolvió 110 filas, 0 comunas válidas y 6 señales de postulación. Ahora son 128 filas, 128 comunas del encabezado y 128 acciones vinculadas, 110 fechas. Ninguna postulación enviada. No se extrapola a todas las páginas. |
| Chiletrabajos | Enlaces con parámetros repetían el trabajo. Se conserva la identidad numérica y se amplían las consultas por localidad. | 63 candidatos, dos de Victoria visibles localmente. La ayuda de búsqueda no acredita la comuna. El host sin www de un enlace Gemini devolvió 403, se respetó. |
| Trabajando.cl | Las bolsas de empleadores presentan referencias en JSON de Nuxt. Se resuelve el índice de cada campo sin ejecutar scripts. | CMPC 6151630 en Mininco, R&Q 6150933 y 6150919 en Angol y una de abc en Traiguén. Sin vigencia final acreditada. La ruta genérica ensayada de detalle no confirmó la oferta. |
| beBee | La ruta antigua de Angol dio 410. Se incorporaron las páginas públicas de localidad del sitio de Chile y sus fichas. | 31 candidatos de la muestra. Se retienen para verificar origen y republicaciones, incluidos seis en Ercilla. |
| Jooble | Enlace individual /jdp/ y fecha sin desplazamiento horario. | 18 candidatos. Se conserva el día declarado. Sin atribuir hora exacta ni autorizar cierre ambiguo. |
| BNE | La ruta de listado dio 404. La portada /home/ expone tarjetas y enlaces /ofertas/. | Se probaron tres detalles. El HTML público no acreditó la ficha laboral. Las cinco tarjetas de portada no prueban cobertura local. |
| Indeed | En Purén el HTML servido no dio enlaces viewjob ni claves de aviso utilizables. | Se consultaron las fuentes directas y alternativas de la zona. Sin equivalencia acreditada con Indeed. |
| Laborum | La página general y una ficha de Collipulli entregaron una aplicación sin información individual extraíble por el lector. | Pendiente fuente autorizada o detalle original. |
| Opción Empleo | Desafío de navegador bajo HTTP 200. | Se registra como bloqueo y se pospone la visita. Sin eludir controles. |
| Empleos Públicos | El lector de acceso público detuvo dos rutas con 403. | Se consultaron municipios, salud e INDAP por separado. No se atribuye al servidor una denegación que también puede proceder del control de robots. |
| SENCE | El directorio OMIL identifica oficinas, no vacantes. | Se utilizó la ruta oficial de OMIL sin importar contactos como ofertas. |
| INDAP | El índice mezclaba concursos. Se añadió la sección técnica PRODESAL/PDTI y dos páginas siguientes. | Ninguna coincidencia territorial inequívoca en los enlaces examinados. |

**Municipios y empresas.** En core_v2/readers.py, visit sigue adjuntos, avisos OMIL, noticias de convocatoria e imágenes del mismo host con límite de profundidad. El límite anterior de 8 MB descartaba dos bases de Collipulli. Solo para PDF se amplió a 24 MB en la lectura pública. Dos PDF escaneados de 13 páginas, 9.802.476 y 9.860.160 bytes, pasaron a OCR serial y se recuperaron dos cargos, profesional PDTI y ejecutivo de atención a empresas OMIL. Las fechas de decreto y plazos relativos no acreditan una publicación vigente. Se conserva el texto en review privado. En este entorno solo se dispuso del modelo inglés. En Renaico se obtuvo texto de un PDF y en Mulchén seis cargos sin completar todos los campos. No hay acreditación de extracción municipal completa en las doce comunas.

La ruta de R&Q y la de abc proceden de sus webs corporativas. Se corroboró la derivación oficial de CMPC a su portal CSOD. La búsqueda de Arauco mostró 50 enlaces y la muestra de fichas no acreditó una oportunidad local. Se identificaron empleadores como Grupo JCS en Coihue, SERFOCOL y empresas de comercio y servicios en las fichas públicas. No se acreditó un canal de Braiven. No se equiparó con Brayben. Los accesos probados de Adecco y Sodexo se detuvieron con 403. No se atribuye a esos portales el contenido hallado en agregadores.

**Muestreo manual.** Se contrastaron el encabezado, el control de postulación y la descripción con el resultado. La cajera de Victoria menciona el cruce Traiguén y las dos fichas de Grupo JCS señalan base Coihue, Negrete, aunque admitan residencia en otras comunas. Se mantuvieron esas ubicaciones. Tras observar dos avisos de transporte cuyo título describe residencia y dos anuncios para una misma zona de tres comunas se impidió su paso automático. El recuento final excluye los cuatro. Ver FIELD.json para enlaces y SHA-256 de fuentes públicas. No contiene textos de OCR, secretos, identificadores de usuarios ni recibos.

## Procesamiento y entrega

- A y C. deploy/sources.json pasó de 165 a 196 entradas. La cola incorpora hijos del mismo host, normaliza localidades, conserva fechas de origen y vuelve a leer fichas con candidato cada seis horas y otras páginas secundarias cada día. La mayoría de listados registrados se vuelven a visitar a los 30 minutos. El modo de lecturas exclusivas sigue apagado por defecto. No se ejecutó un segundo rastreador permanente.
- B. La revisión por huella evita repetir OCR útil. Los documentos anteriores y sus versiones no prueban vigencia. El canal de subida privada conserva su propio límite. Las observaciones de documentos y los registros históricos quedan separados.
- D. El analizador v99 rechazaba cinco lotes de 44. En 102 filas históricas, seis no validaban individualmente y ocho válidas estaban en lotes rechazados. El parche de core_v2/runtime/overlay.py separa rechazos, impide contar un rechazo como aceptación o visibilidad, retiene identidades ambiguas y continúa ante HTTP 400 y errores documentales. deploy/check-v99.cjs ejercita el analizador real desconectado del SDK. No se volvieron a importar lotes antiguos. La causa exacta de cada 400 oficial requiere su traza privada.
- Gemini. core_v2/transfer.py leyó main de motor-rastreo-gemini en 975a10457441c5b3b017ae242a41497f6b8848ac, output/trabajo_cerca_review_queue_v2.json. 53 + 9 entradas principales, 60 identidades, todas pendientes de original. Dos entregas por el API privado local separadas por reinicio dieron el mismo acuse, sin errores de fila. Se programaron 49 URL de detalle. La transferencia se ensayó separada de la cohorte territorial. El acceso Git de esta sesión no corrige por sí mismo el 401 del entorno oficial.
- ChatGPT. Se añadió recepción de exportación aprobada por entrada estándar, validada por automation/stage_chatgpt_handoff.py. Último lote observado en el índice local del 1 de diciembre. Los workflows QA no producen ofertas. No se recibió una nueva salida autenticada. No se fabricó una.
- Las pruebas de seis entradas con reinicio usaron una ficha real de C y archivos de los demás productores. A, D, ChatGPT y Gemini quedaron en evidencia, B en OCR, C lista. Ello verifica transporte, no continuidad de productores. El monitor emitió resource_alarm con el disco de laboratorio sobre el 90%.
- Publicación. El adaptador preparado deploy/core-link.ts comprueba el identificador de Computrabajo y el cierre civil de Chile. core_v2/runtime/catalog.py contrasta identidad, recibo, título, empresa, detalle y catálogo estable. core_v2/store.py retiene entregas previas y coincidencias de texto del mismo empleador y comuna. Una respuesta incierta solo habilita consulta de recibo. Los estados de la base oficial y sus discrepancias históricas no se corrigieron en producción.

## Reproducción en aislamiento

Desde la raíz, con las dependencias existentes de Core V2, poppler, Tesseract, Node, esbuild y Chromium. Usar carpetas nuevas y mantener fuera de Git los originales. La primera orden es una lectura pública opcional, solo si no existe otro lector activo de ese host. Las capturas de otra fecha producirán cifras distintas.

```bash
python -m core_v2.field capture /tmp/tc-ct cl.computrabajo.com 100
python -m core_v2.field /tmp/tc-local /tmp/tc-ct
TC_CURRENT=1 bash core_v2/accept_ui.sh /tmp/tc-local/core.db
bash core_v2/verify.sh "$GEMINI_ARCHIVE"
bash core_v2/runtime/check.sh "$V99_PRIVATE" "$GEMINI_ARCHIVE"
python core_v2/runtime/overlay.py "$V99_PRIVATE" /tmp/tc-private
node deploy/check-v99.cjs /tmp/tc-private /tmp/tc-local/parser-input.json
```

El último comando requiere al menos una oferta local visible. Para repetir una captura se emplean pares SHA256(URL) y SHA256(URL).json con url, status y, en las nuevas capturas, sha256 del cuerpo. La orden field admite varias carpetas. Para incorporar nuevos detalles ya descubiertos a una prueba previa usar `python -m core_v2.field extend /tmp/tc-local /tmp/tc-ct /tmp/otros-originales`. Las carpetas con archivos privados, el backend y las credenciales no se distribuyen. No ejecutar este procedimiento sobre volúmenes oficiales. El archivo parser-input.json no es un lote aprobado.

Para el ingreso privado, configurar TC_ORIGIN y TC_ENGINE_KEY mediante el gestor seguro del ejecutor, con una clave distinta por emisor. Ejecutar `python -m core_v2.transfer GEMINI` con acceso Git de lectura o `python -m core_v2.transfer CHATGPT < "$EXPORT_APROBADO"` con una salida nueva. Repetir la misma carga conserva el identificador. Un resultado review requiere revisar las filas. No iniciar la ventana de sombra con archivos reproducidos.

## P26 y autorización consolidada

core_v2/inputs.py, core_v2/metrics.py, appdeploy_staging_ui/src/core-v2-metrics.tsx y core_v2/browser.cjs. La metodología v2.2 separa errores, lecturas sin acreditación territorial y fechas civiles de hoy y ayer dentro de la cohorte de ingreso. No representan 24 o 48 horas exactas. Se conserva el corte de 24 h, 48 h, 7 días, 30 días e histórico. Los conteos de candidatos pueden incluir documentos, agregadores y registros sin comuna. La cobertura de fuentes y las comunas con visibilidad aislada son mediciones diferentes. No se consideró el host del empleador como prueba de lugar de trabajo.

La única intervención externa pendiente debe reunir el acceso de solo lectura a Contents de motor-rastreo-gemini para la identidad del ejecutor (TC_GEMINI_CONTENTS_READ para el parche v99), una salida nueva del productor ChatGPT y permiso de entrega, entradas autorizadas de A–D con sus claves separadas, recibos y trazas D, consulta de catálogo y agregados autorizados de administración, comercial, campañas, publicidad, usuarios, navegación y notificaciones. Para el enlace privado se requieren TC_SHADOW_ORIGIN, TC_INPUT_<motor>, TC_METRICS_ORIGIN, TC_METRICS_TOKEN y TC_BRIDGE_KEY bajo custodia externa. Los permisos de fuentes restringidas deben provenir de sus titulares. No enviar secretos por chat ni incluirlos en el repositorio.

La habilitación oficial del parche necesita autorización expresa separada de cualquier gasto. P26 y la certificación de autonomía permanecen abiertas. No se inició el período de sombra. Para revertir el trabajo local, conservar las bases aisladas para comparación, desactivar el lector y utilizar la revisión base en un directorio separado. No hay datos oficiales que revertir.
