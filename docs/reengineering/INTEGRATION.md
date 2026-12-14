# Trabajo Cerca · paquete de integración desde 1713785

**NO-GO para ejecutar en AppDeploy o desplegar.** La validación local es ejecutable. Este corte sustituye las instrucciones anteriores de invocación de probe y el límite anterior de 64 bloques fijos. No se adjuntaron a esta sesión el informe privado adicional ni originales de los documentos pendientes. No se incluyeron en la entrega datos privados, credenciales ni el árbol v99.

## Ejecutar la prueba independiente

Usar Linux con Bash, flock, Python 3.12, Node 24 con node:sqlite, npm, Chromium, fuentes DejaVu, Tesseract con inglés y Poppler con pdftoppm y pdftotext. El ZIP requiere las dependencias declaradas. Instalar en un directorio aparte si no están disponibles. Desde la raíz extraída ejecutar lo siguiente.

~~~bash
D=$(mktemp -d)
python -m venv "$D/venv"
. "$D/venv/bin/activate"
python -m pip install -r core_v2/requirements-test.txt
cp core_v2/package.json "$D/"
npm install --prefix "$D" --include=dev --no-audit --no-fund
export NODE_PATH="$D/node_modules"
export CHROMIUM=/usr/bin/chromium
bash core_v2/runtime/integration.sh
~~~

La instalación inicial puede requerir Internet. La prueba usa datos sintéticos, una base temporal, un doble del SDK con firmas efímeras, el API local y Chromium. No contacta a AppDeploy. Prueba una detección A, una oferta JSON-LD, la validación, el envío a un importador aislado, un acuse de prueba, el rechazo de capturas inconsistentes y la confirmación de lista y detalle locales. Está prohibido interpretar esa confirmación como publicación real.

La verificación ampliada desde el repositorio utiliza check.sh con la copia privada v99 y el archivo Gemini, además de verify.sh con el mismo archivo. No se necesitan esos insumos para la prueba independiente. El parche se aplica únicamente sobre el commit de partida en un checkout limpio. Quien use la rama actual ya tiene los cambios.

## Consumidor de sombra

Sólo desde el checkout completo, que contiene los índices anteriores de D y ChatGPT. El ZIP independiente omite esos índices. Usar un directorio absoluto privado nuevo, modo 0700. No apuntar a una base operativa.

~~~bash
bash core_v2/runtime/run.sh "$BUZON" --once
bash core_v2/runtime/run.sh "$BUZON"
~~~

El segundo comando sondea cada minuto. flock evita otra instancia en el mismo buzón. Detener con SIGINT. Conservar la base y los archivos para reanudación. No se instaló un daemon. Entregar archivos JSON inmutables por renombrado atómico y nombres en orden de secuencia. Solo los productores existentes rastrean. No hay credenciales, solicitudes a proveedores, entregas públicas ni envío de notificaciones en el consumidor.

|Directorio|Contrato|
|---|---|
|jobs|at ISO con zona, engine e items. A recibe referencias url y title_hint, B motor_b_offers, C motor_c_local_candidates, D candidatos de territorial_daily, CHATGPT ofertas de lote y GEMINI filas del catálogo principal. HTML usa url, status y html.|
|documents|Original autorizado de hasta 8 MiB cuyo nombre es el SHA-256 hexadecimal de su contenido. Una entrada DOCUMENT de jobs indica url, status 200, authorized verdadero, kind pdf o image y document_sha256.|
|review|Texto privado para revisión. Nunca publicar o subir a Git. OCR sobre la primera página si el PDF no tiene texto. Una lectura no cambia por sí sola el estado de aprobación.|
|metrics|source igual al nombre de tabla, seq consecutivo por fuente desde 1, at en segundos UTC, records con filas ya comprometidas y completeStock verdadero para inventarios completos. Un lote máximo de 16 MiB. Se rechazan huecos de secuencia.|
|metrics con source authorized_audience|Solo instantáneas agregadas autorizadas. completeStock verdadero, una fila con users como stock único al corte o navigation como eventos del intervalo no solapado. No incluir IDs. Disponible en el modelo histórico local.|

Los 15 adaptadores están en v99.ts. Las fuentes de A, B/C, D, ChatGPT y Gemini son free_public_source_runs, bc_stage_execution_receipts_v1, motor_b_latest, motor_c_local_latest, motor_d_import_receipts, motor_d_bridge_status, chatgpt_import_receipts, chatgpt_bridge_latest y gemini_github_pull_status. Las otras seis son growth_campaigns, growth_advertiser_leads, growth_commercial_events, growth_house_events, notification_preferences y notification_dispatch_log. En notificaciones usar identificadores opacos estables en la exportación privada para deduplicar suscriptores. No enviar contactos.

La integración comprobada usa exportaciones. El enlace nativo requiere invocar consume con el Journal aprobado y el lote confirmado tras el commit de cada fuente. No se activó un emisor real ni se habilitó analítica externa. Los perfiles operativos actuales y los históricos se mantienen separados. Un error de lote se registra como rechazo y debe resolverse antes de interpretar el corte. Los indicadores de disponibilidad, costos y conversión siguen sujetos a evidencia.

## Rotación y capacidad

Se agrupa por día UTC de evento y primer dígito hexadecimal de la clave, con páginas adicionales de 400 mediciones. Solo se publican índices tras confirmar sus bloques. Se conservan el día actual y los 30 anteriores en el índice activo. Los anteriores se encadenan en manifiestos inmutables de hasta 500 referencias, incluidos datos tardíos. Las ventanas acotadas omiten los archivos fríos. El histórico completo los recorre y comprueba huellas. No hay borrado ni compactación física. Se verificaron 901 mediciones en un mismo prefijo, cambio de 34 días y una entrada atrasada. Resultado histórico de prueba de 903 y una medición en la ventana de 30 días.

El evento raíz sigue limitado a 180000 bytes. El almacenamiento de versiones crece con la actividad. Es necesario medir el tamaño de índices a escala y la latencia del histórico en destino. Ante saturación se rechaza el avance. No se certifica capacidad ilimitada ni costo.

## Prueba privada de SDK

probe.ts y port.ts no contienen una ruta HTTP ni un disparador. La prueba está inhabilitada. Las claves temporales de probe.local.cjs solo sirven para la réplica local. No reutilizarlas.

El anfitrión privado debe proporcionar identidad verificable del entorno, el identificador de invocación, aislamiento de almacenamiento y los bytes exactos del artefacto que cargó. El operador debe poder constatar la relación entre esos bytes y el objeto SDK. No aceptar un objeto SDK o identificador de una petición de usuario. Si AppDeploy no proporciona esa vinculación o una autoridad confiable de atestación, no ejecutar. Esta dependencia externa sigue abierta.

En un ensamblaje autorizado fijar el destino tcv2-isolated- con sufijo permitido y las claves públicas Ed25519 distintas de propietario y autoridad del entorno en SPKI DER base64. Ambas firman los mismos bytes UTF-8 de statement. Consultar Permit y Context en probe.ts. app y partition deben coincidir con el destino exclusivo. invocation debe coincidir con la invocación confiable. contract es SHA-256 de la revisión y capacidades ordenadas. bundle es SHA-256 de los bytes reales. quote corresponde a la huella de una cotización verificada por ambos firmantes. Vigencia máxima de 60 segundos. Exigir control de gasto externo. Las firmas no comprueban la factura del proveedor.

El controlador llama probe con el SDK local al entorno y Context. La reserva es única por espacio aislado aun si cambia run. El AbortSignal y el vencimiento interrumpen antes de la siguiente operación. No cancelan una escritura ya iniciada. Ante incertidumbre detener y conservar el registro. Sin reintento automático. El anfitrión debe imponer el límite de tiempo y revocar permisos al finalizar. No borrar datos ni modificar la aplicación oficial.

El presupuesto autorizado sigue en USD 0 y cero créditos. Se conserva el techo propuesto de hasta un crédito existente y USD 0 adicionales para una única intervención futura, sujeto a cotización y autorización expresas. No se verificó un precio. Límite normal de tres lecturas, cuatro transacciones y cinco acciones de escritura en tcv2_probe_v1. Sin verificación externa de aislamiento y tarifa no proceder.

## Evidencia de cierre local

Código 99f2639. Pasaron 28 pruebas Python de núcleo, 35 de compatibilidad, 20 Node de runtime con paridad y 2 Node anteriores. Las comprobaciones de la réplica aislada se solapan con esa batería. No se suman como pruebas independientes. Persisten 300 pendientes históricos, incluidas 30 identidades OCR. La fuente de OCR contiene 32 registros, 21 con huella y ninguno con texto en el extracto. No se resolvieron candidatos reales sin originales.

Pendientes para aceptación los datos del informe privado, la identidad y el costo efectivos, los emisores reales, las pruebas de correspondencia en seis capas y la operación sostenida. No hay autorización de producción.
