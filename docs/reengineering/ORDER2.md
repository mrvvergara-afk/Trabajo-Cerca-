# Trabajo Cerca · Orden 2 · 14 de diciembre de 2026

**GO para validación local aislada. NO-GO para migración y producción.** Esta orden reemplaza cualquier dependencia obligatoria del SDK en los documentos anteriores. Base e97b39af9a18bce2011249a71432f8f938c17b9d. El adaptador nativo se conserva como opción. El servicio no lo carga.

## Operación e instalación

Un proceso Linux por volumen local. El coordinador obtiene flock, usa conexiones SQLite WAL por trabajador con BEGIN IMMEDIATE y arrendamientos recuperables. Los seis bucles ejecutan lectura, cola, publicación, conciliación, proyección y copia. GitHub conserva código. AppDeploy conserva aplicación y catálogo. Cada perfil usa un volumen propio. No importar la base histórica como autoridad. Los archivos de ejecución no se suben al repositorio.

```sh
# Desde la raíz, en un host de ensayo autorizado con Docker Engine y Compose v2.
# Crear el secreto fuera del árbol. En Linux sin remapeo de usuarios
sudo install -d -m 700 /etc/trabajo-cerca
sudo python3 deploy/keys.py /etc/trabajo-cerca/keys.json
sudo chown 10001:10001 /etc/trabajo-cerca/keys.json
sudo chmod 0400 /etc/trabajo-cerca/keys.json
docker compose --env-file deploy/example.env -p tc-shadow -f deploy/compose.yaml config -q
docker compose --env-file deploy/example.env -p tc-shadow -f deploy/compose.yaml up --build -d
curl --fail http://127.0.0.1:18080/health
docker compose -p tc-shadow --env-file deploy/example.env -f deploy/compose.yaml logs --tail 40
```

Con rootless usar el UID mapeado de 10001. Estado en /data, segundo volumen /backup, raíz de solo lectura, logs rotados 3 × 5 MB. No exponer 8080 ni el demonio Docker a Internet. Health confirma actividad de bucles durante 180 s, no cobertura ni salud de proveedores. Alertar por reinicios, 503, discos al 75%, copia de más de 25 h, ejecución ausente por productor, edad creciente y recibos sin conciliar. Sin host permanente el servicio no continúa tras esta sesión.

Por defecto TC_READS=off y TC_MODE=shadow. No hay envío en sombra. Para rastreo independiente, retirar primero la misma planificación anterior, recortar deploy/sources.json a orígenes autorizados, reconstruir y fijar TC_READS=exclusive. Revisar enlaces derivados ya persistidos antes de retirar permisos. Un cambio de dominio exige desactivar lecturas hasta verificar el inventario. Lectores sin navegador, con robots, HTTPS, pausas y sin redirección. Limitar salida por red a destinos públicos permitidos. No seguir redirecciones, solicitar canal oficial o entrega documental si hay bloqueo. No se garantiza acceso a BNE, Braiven, redes sociales, portales dinámicos ni a cada una de las 165 entradas. Registro inicial A 17 y D 148, doce comunas. B procesa documentos y C detalles. Temuco y Los Ángeles son complementarias. Prioridad por fecha civil de Chile, sin inventar hora para avisos fechados solo por día.

## Productores y métricas

Instalar Python 3.12, Node 24, Poppler, Tesseract spa/eng y Chromium si se ejecutan pruebas fuera del contenedor. Para pruebas del paquete desde la raíz

```sh
python -m pip install -r core_v2/requirements-test.txt
npm install --prefix core_v2 --no-audit --no-fund
export NODE_PATH="$PWD/core_v2/node_modules"
bash deploy/verify.sh
```

El cliente se llama desde cada productor al cerrar una ejecución. TC_ORIGIN es la raíz HTTPS privada o http://127.0.0.1:18080. TC_ENGINE_KEY contiene solo la clave del emisor. Usar almacén de secretos, TLS y filtro de red en la pasarela. Nunca colocar la clave en el navegador. No requiere API de IA para reenviar una salida ya autorizada. El servicio no ejecuta generaciones pagadas. Para extracción original de ChatGPT y Gemini se necesitan respectivamente salida autorizada actual y permiso de lectura del productor correcto, subsanar el 401 sin ampliar privilegios.

```sh
python -m core_v2.producer A < ejecucion.json
```

POST /v2/input/{A,B,C,D,CHATGPT,GEMINI} con Bearer, JSON { "run": "identificador-estable", "items": [...] }, 1–100 elementos y hasta 2 MB. A url/title_hint, B url/title/company/commune, C url/detailTitle, D fila territorial de classify, CHATGPT url_original/cargo/empresa/comunas y GEMINI url_directa/cargo/empresa/comuna_real. Para originales añadir html y status 200. Para PDF o imagen, depositar previamente el binario en /data/documents/<sha256> y enviar url, authorized=true, status=200, kind=pdf o image, document_sha256. Restringir esta operación al suministrador autorizado. El texto para revisión se guarda en /data/review. La lectura no aprueba por sí sola.

La misma ejecución y contenido devuelven el acuse persistente, con huella, errores y estados por elemento. Reutilizar exactamente la entrada ante timeout. Otro contenido con la misma clave da 400. processed solo confirma tramitación. review requiere corregir y emitir una ejecución nueva. El estado de la oferta puede seguir en evidencia, OCR o restricción. El productor elimina la necesidad de un segundo rastreo. Falta instalar el envío en cada origen oficial.

GET /api/admin/core-v2/metrics?window=24h&history=0 con clave metrics. También 48h, 7d, 30d, all. El servicio etiqueta shadow o isolated. Perfil histórico separado. Ventanas por cohorte, denominador y evidencia en la respuesta. El proyector Node ingiere archivos atómicos /data/metrics/*.json de hasta 16 MiB, con source, seq, at en segundos UTC, records y completeStock. Usar exportaciones mínimas, sin identificadores personales en authorized_audience, solo users y navigation agregados. Fuentes y campos en runtime/v99.ts e integration.sh. El cursor de hechos y los recibos evitan contar dos veces. Archivo diario y conservación de proyecciones de 30 días según runtime/incremental.ts. La consulta de detalle histórico sigue siendo proporcional a la cohorte. No se ha certificado capacidad para historiales ilimitados. En sombra, recepción y conversión públicas sin datos permanecen nulas. Costos y disponibilidad requieren mediciones autorizadas. No inferirlos del health.

## Ensayo aislado

```sh
python -m core_v2.accept_real /tmp/tc-ensayo-nuevo https://www.chiletrabajos.cl/trabajo/ingeniero-civil-3948118 Temuco
TC_CURRENT=1 bash core_v2/accept_ui.sh /tmp/tc-ensayo-nuevo/core.db
```

La oferta puede cambiar o vencer. En tal caso usar otra ficha individual vigente verificable. La segunda admisión usa la misma captura. El destino HTTP reside en loopback, con almacén de catálogo distinto, sin otra autoridad operativa. Verifica recepción, detalle, manifiesto, unicidad y restauración. No es AppDeploy. Para repetir la campaña privada, desde el repositorio completo y con insumos autorizados, usar directorios nuevos

```sh
python -m core_v2.shadow HIST.db --gemini GEMINI.json
python -m core_v2.replay HIST.db CACHE SALIDA
python -m core_v2.recovery HIST.db CACHE REVISION
python -m core_v2.accept_inputs GEMINI.json CACHE/HASH_URL_DE_FICHA
bash core_v2/verify.sh GEMINI.json
bash core_v2/runtime/check.sh DIRECTORIO_V99 GEMINI.json
```

CACHE conserva binarios por SHA256 de la URL y archivo lateral .json con url y status. replay es offline salvo opción explícita --read-authorized para recuperar faltantes. Usarla solo con historia interna de orígenes permitidos. El corte original limitó a 6 MB y el lector empaquetado admite 8 MB. No presupone que nuevas lecturas reproducirán el mismo corte. No se incluyen backend privado, exportaciones, anuncios íntegros, tokens ni datos de usuarios.

## Puente de catálogo y control de acceso

Aplicación trabajo-cerca-laboratorio-3ojgro, snapshot 1797036931742 v99. En la copia verificada, backend/index.ts:3322 admite Motor C mediante identidad GitHub, 3341 importa como administrador, 3675 recibe revisión. GET /api/listings en 3833 puede devolver contingencia parcial. Identidades, detalle y resumen en 3874, 3891 y 3893. close/manage/delete en 4233, 4249 y 4265 requieren autorización de titular. No se reutilizan como vía de servicio. backend/chatgpt-direct-import.ts:21–109 valida el esquema, 208–216 puede devolver 400 y 339–345 agrupa creación y cambio de catálogo. Esto no identifica por sí solo la causa de los 400 previos. La lista LOCAL de v99 admite solo las doce comunas. No enviar categorías complementarias por ese canal.

El ensamblador core_v2/runtime/overlay.py verifica las huellas del manifiesto y genera una copia local con deploy/core-link.ts, la ruta de administración y ambas vistas. El cliente Python está limitado a loopback. No hay ruta de producción activa. El contrato propuesto usa TLS privado y HMAC-SHA256 bajo TC_BRIDGE_KEY de al menos 32 caracteres, X-Core-Time en segundos ±60 y X-Core-Signature hexadecimal sobre método, ruta, tiempo y SHA256 del cuerpo separados por saltos de línea. JSON canónico UTF-8 ordenado. Rechazar discrepancias y claves reutilizadas con otro contenido. Una oferta por solicitud, POST /v2/offers/{id} con id y offer. Recibo transaccional tc_core_receipts asociado a la alta y a public_feed_changes. GET /v2/receipts/{id} devuelve id, public_id y receipt. Una pérdida de respuesta solo permite consultar. No volver a despachar por ausencia. Ante conflicto, detener esa identidad y revisar el catálogo y recibo original. GET /v2/catalog, /listings/{id} y /v2/version verifican proyección, detalle y versión estable. Comprobar también la ruta pública anónima en la futura prueba autorizada. No se habilitaron altas externas, edición ni bajas. Antes de activar cambios de vigencia o retiro se requiere vínculo del public_id con el recibo del Core, versión esperada, motivo, control de titularidad y actualización atómica de la proyección. No tocar ofertas de terceros.

El proxy GET /api/admin/core-v2/metrics exige sesión y lista administrativa, TC_METRICS_ORIGIN HTTPS y TC_METRICS_TOKEN. Rechaza datos de laboratorio y sombra. Como todavía no hay modo operational habilitado, instalar el parche ahora daría indisponibilidad explícita. La compilación local del parche no demuestra compatibilidad del router, secretos, transacciones, permisos ni recibos reales. No se ejecutó el SDK real. Su prueba como persistencia del núcleo es opcional.

## Evidencia y aceptación

| Control | Resultado y límite |
|---|---|
| Regresión | 33 Python Core, 35 automatización, 2 Node de políticas, 20 Node de contratos, 90 en total. Se preservan las 85 anteriores. verify.sh y runtime/check.sh con copia privada. El subconjunto deploy/verify.sh se ejecutó aparte, sin sumarlo. |
| Instalación | Docker con imágenes base fijadas, Compose validado. La construcción por etapas corrigió permisos de los archivos. La reconstrucción limpia completa final no se pudo certificar por espacio del controlador VFS. En la segunda prueba se montó el código actualizado en solo lectura sobre la imagen de ensayo. El último ajuste OMIL se verificó fuera de Docker. |
| Continuidad | Contenedor sin red, UID 10001, health, parada y reinicio con integridad ok. Misma entrada duplicada, una identidad y una observación. Copia online con SHA256, restauración en archivo nuevo y comprobación de claves externas. Ocho escritores, 160 intentos y 40 claves con reinicio en copia. No es prueba de alta disponibilidad. |
| Seis canales | accept_inputs.py probó el daemon real en sombra y repitió el envío tras reiniciar. A, D, CHATGPT y GEMINI en evidencia, B con documento en revisión OCR, C listo. Una observación por canal, acuses idénticos. Muestras conservadas y original público, sin seis emisores continuos. |
| Catálogo aislado | Dos ensayos independientes, una identidad, un recibo y una visible por ensayo. Conversión 1/1 por cohorte local, sin extrapolación. Visibilidad oficial desconocida. Angol 3944317 retenida por lote anterior. |
| Métricas | Chromium verificó Administración y Ejecutivo en las cinco ventanas sobre Temuco y por separado sobre 311 identidades históricas. 16 entradas de prueba de telemetría y negocio con reinicio. Sin certificación de perfiles privados, costos ni campañas en vivo. |
| Sombra | Ensayo acotado sin escrituras oficiales. No se midió una semana continua ni se certificó ejecución externa. |
| Pendientes | 311 clasificaciones con causa. 270 en evidencia y 30 OCR al inicio, 11 vencidas. 266 respuestas 200 entre 300. 92 vinculadas a lotes previos, 28 tienen como causa principal el recibo pendiente. Son dimensiones solapadas. 14 PDF útiles, tres huellas coincidentes y once sin referencia. 26 cargos extraídos de 17 avisos OMIL. Ninguna alta histórica automática. |

Originales de ensayos complementarios, fecha original y SHA256 de respuesta

- [Quinsac Ltda., Asistente de Contabilidad, Administración y Gestión, Los Ángeles](https://www.chiletrabajos.cl/trabajo/asistente-de-contabilidad-administracion-y-gestion-3948229), 2026-12-14. b9164703316b787820d1cbc9c65cb2b3086e959fc8c3bf4072ef9ace819d4ab1. Lectura directa, latencia de detección a visibilidad local aproximada 45 ms.
- [GTI CONSULTORES LTDA, Ingeniero Civil, Temuco](https://www.chiletrabajos.cl/trabajo/ingeniero-civil-3948118), 2026-12-13. 23d0acba6fa8cdab02b669fe3e138f5b21e784fa4a3532a7fb88b935dc164cc2. Original recuperado y reutilizado desde caché, 28 ms en la repetición. La localidad consta en la descripción. Ninguno acredita conversión en las doce comunas.

O2_EVIDENCE.json contiene los agregados de revisión y la medición de sombra. El conjunto previo registró 59 fuentes útiles de 205, 177 intentadas y 66 bloqueadas, con 434 observaciones de 311 identidades. El nuevo ensayo reprodujo 286 URL canónicas de evidencia, no las mismas fuentes de descubrimiento. 252 respuestas 200 y 109 URL útiles, 118 identidades, 93 en evidencia, 14 documentales y 11 vencidas. 0 en http significa sin código numérico del origen. Una observación por identidad en ese ensayo no demuestra ausencia global de duplicados. La antigüedad local se inicia al admitir la copia, no mide espera histórica. No calcular una mejora porcentual entre estas poblaciones. El espejo anterior con 56 coincidencias, 17 ausencias y tres discrepancias territoriales es antecedente informado, no estado actual del catálogo.

## Alojamiento y costo

Preferir VM Linux existente de operación permanente con disco local, administración de secretos y respaldo independiente si cumple lo anterior. No se acreditó una disponible ni costo marginal cero. Para piloto propongo AWS Lightsail Linux con IPv4 pública en EE. UU. Este, 2 vCPU, 4 GB, 80 GB SSD y 4 TB de transferencia, USD 24/mes según [tarifa oficial](https://aws.amazon.com/lightsail/pricing/) consultada el 14-12-2026. Instantáneas a USD 0,05/GB-mes. Ejemplo con 20 GB facturables, USD 25/mes antes de impuestos, excesos, custodia externa y proveedores de IA. No es un tope contractual. Verificar localidad de datos antes de transferencias. Alternativa mínima de ensayo con OCR serial, 2 vCPU, 2 GB, 60 GB SSD y 3 TB por USD 12/mes más copias. Sin contratación ni gasto autorizado.

Medición de reproducción local de 49.645.642 bytes en 30,86 s, RSS máximo del proceso Python 53.268 KiB y 5.090.856 bytes en volumen al corte. Excluye procesos OCR, caché, Docker y red. No es un mínimo certificado. 48 rondas diarias del mismo volumen equivaldrían a unos 71,5 GB/30 días de cuerpos sin compresión. La política real depende de errores, enlaces, documentos y frecuencia. Reservar al menos tres veces el tamaño de la base para copia, WAL y restauración, aparte de documentos y SO. No se justifica PostgreSQL por la prueba local. Host único sin failover.

## Copia, actualización, migración y reversión

1. No iniciar migración hasta probar seis productores en vivo, una oferta principal completa, flujo de actualización y baja, métricas privadas contra origen y protección del catálogo. Cerrar fallos D, Gemini y falta de lotes ChatGPT con ejecuciones verificables. No usar conteos históricos como aceptación.
2. En host autorizado arrancar solo en sombra, con los disparadores previos como única fuente de entrada. Comparar las mismas cohortes, fuentes, territorios, errores y latencias. Sin duplicar rastreos. Autorizar por separado el cambio en v99 y la habilitación del transporte externo. Detener el publicador anterior antes de habilitar otro. Mantener la lista de retenciones actualizada con lotes y recibos antes de cada corte.
3. Se hace copia SQLite diaria con checksum en /backup. Replicar cifrada fuera del host con política autorizada, incluyendo documentos y revisiones por separado. Conservar siete diarias y cuatro semanales como política propuesta. El código no purga archivos. Verificar espacio y restauración antes de retirar copias. RPO propuesto de 24 h sin pérdida inadvertida de envíos, RTO objetivo 2 h, ninguno certificado.
4. Antes de actualizar, suspender entradas y envíos, registrar imagen anterior por digest y copiar la base con python -m core_v2.backup /data/core.db /backup/pre.db desde el contenedor. Guardar el SHA256 devuelto. Detener el servicio, probar la imagen con otra copia y luego sustituir imagen preservando volúmenes. Nunca usar down -v.
5. Para revertir, detener primero el nuevo proceso, aislar su volumen y preservar eventos posteriores. En un volumen limpio ejecutar python -m core_v2.backup /backup/pre.db /data/core.db SHA256_ESPERADO, restaurar anexos y permisos 10001 y arrancar imagen previa sin lecturas ni envío. Verificar integridad, acuses y catálogo externo antes de reanudar. Si se revierte a la aplicación previa, retirar el puente y reactivar un solo publicador tras conciliar los envíos inciertos. Detener ante discrepancias críticas, duplicados o pérdida de eventos. Certificación únicamente tras siete días reales estables después de la migración autorizada.
