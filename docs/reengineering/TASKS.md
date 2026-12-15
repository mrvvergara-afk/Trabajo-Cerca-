## [Vigencia del 15 de diciembre de 2026](VIGENCIA.md)

Ejecutado el reproceso de 327 URL. Pendientes de cierre la revisión de similitud, comunas sin originales, corte posterior, recibos, productores continuos y P26.

### Antecedentes anteriores al reproceso

## [Continuidad funcional del 15 de diciembre](CIERRE_FUNCIONAL.md)

Resolver originales retenidos y verificar el corte de catálogo al incorporar. Mantener el aislamiento.

## Historial sin vigencia operativa

## [Resolución funcional](FUNCTIONAL.md) · 15-12-2026 UTC

Pendiente comprobar originales en Ercilla, Los Sauces y Renaico, activar fuentes y productores autorizados, comprobar recibos oficiales, OCR restante y P26.

Antecedentes anteriores a esta orden

## [Puesta en marcha](PUESTA_EN_MARCHA.md) · 15-12-2026 UTC

Instalar tras autorización. Acreditar emisores, respaldo externo y P26. Evaluación sin iniciar.

## Orden 3 · [Estado vigente y procedimiento](ORDER3.md)

Validar límites físicos, entrega de productores y cortes privados. Pendientes 11 comunas sin ciclo integral y las dos semanas de observación diferenciadas por la migración.

Antecedentes previos

## Orden 2 · 2026-12-14 · [Registro vigente](ORDER2.md)

Hecho en local: servicio, seis canales, lectura OMIL, revisión de 311, catálogo de ensayo y dos vistas. Pendiente probar entradas en vivo, comuna principal, puente oficial, cortes de BI y siete días.

Lo que sigue es antecedente histórico.

# Estado por actividad

> Corte 99f2639 · [Integración ejecutable y condiciones actuales](INTEGRATION.md). Este documento prevalece sobre las instrucciones de ejecución y límites anteriores. NO-GO.

> Actualización ae24887 · NO-GO. Prevalecen [resultados y límites](CONTINUATION_45ccb27.md) y [prueba aislada deshabilitada](SDK_ISOLATED.md). La API ensamblada lee la proyección incremental. No se certificó el SDK desplegado.

|ID|Cierre de laboratorio|Evidencia o dependencia|
|---|---|---|
|P0|Base y rama independientes, continuidad versionada|80683ed|
|P1|Contrato de identidad y estados en Python|store.py, EDGES y restricciones SQL|
|P2|Operaciones concurrentes, reintento y recibos probados|test_core.py|
|P3-copies|Extracción de HTML, PDF, imagen y contenido autorizado|test_readers.py y test_acceptance.py|
|P4-replay|Copia reimportada sin aumentar observaciones|verification.txt|
|P5-contract|Recepción y visibilidad probadas por separado|test_core.py y test_acceptance.py|
|P6-lab|Verificación reproducible aprobada|verify.sh|
|P7-snapshot|Comparación de entradas históricas y espejo|shadow.py, ninguna escritura remota|
|P8-local-restore|Comparación lógica completa tras restaurar|backup.py y verify.sh|
|P26-lab|Consulta SQL, API y dos vistas React con cinco ventanas|browser.cjs|
|P26.6-runtime|Parcial 1857189|Ensamblaje v99 y 15 fuentes. Falta correspondencia real de seis capas, perfil SDK y costo|
|P3-live|Pendiente|Cada motor debe registrar intentos, evidencia y acuses por fuente en entorno autorizado|
|P4-review|Pendiente|Resolver cada espera con original o recibo. Sin inferencias de cierre|
|P5-real|Pendiente|Confirmar idempotencia de destino, identidad, filtros y detalle|
|P7-continuous|Pendiente|Medir cohortes y atrasos en paralelo sin segunda escritura pública|
|P8-production|Bloqueada|Autorización, copia verificada y ensayo de vuelta del destino|
|P20-seven-days|Bloqueada|Siete días reales tras migración autorizada|
