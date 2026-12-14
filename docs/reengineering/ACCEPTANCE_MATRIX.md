## Orden 3 · [Estado vigente y procedimiento](ORDER3.md)

GO instalación de sombra tras autorización. NO-GO activación oficial.

Antecedentes previos

## Orden 2 · 2026-12-14 · [Registro vigente](ORDER2.md)

Vigente la matriz de ORDER2.md. La prueba de autonomía de siete días sigue pendiente.

Lo que sigue es antecedente histórico.

# Matriz de aceptación

> Corte 99f2639 · [Integración ejecutable y condiciones actuales](INTEGRATION.md). Este documento prevalece sobre las instrucciones de ejecución y límites anteriores. NO-GO.

> Actualización ae24887 · NO-GO. Prevalecen [resultados y límites](CONTINUATION_45ccb27.md) y [prueba aislada deshabilitada](SDK_ISOLATED.md). La API ensamblada lee la proyección incremental. No se certificó el SDK desplegado.

|Escenarios de la orden|Evidencia de laboratorio|Resultado|
|---|---|---|
|1–2|test_01_02_identity, test_native_alias_and_ambiguous_portal y test_review_conflicts|Pasan|
|3–5 y 24|test_03_05_24_race_restart y test_04_rollback|Pasan con dos conexiones, caducidad y aborto SQL|
|6–7, 10–11, 21–22|test_06_07_10_11_21_22_23 y test_duplicate_visible_identity_and_catalog_outage|Pasan en destino aislado por vacante|
|8–9|test_08_09_expiry|Pasa al mediodía, al vencer y con offset invernal|
|12–16|test_readers.py|Pasan en documentos de prueba y HTML local|
|17–18|test_17_18_incomplete|Pasa sin inventar datos|
|19–20 y 23|test_19_20_23_replay, test_replay_cannot_requeue_a_known_delivery, test_quarantine_and_progress|Pasan con respuesta incierta y notificación local|
|25|test_25_backup y verify.sh|Pasa en SQLite aislado|
|26.6 BD y eventos|test_26_cohort_catalog y test_26_no_double_count|Pasan en laboratorio|
|26.6 API|test_private_api, gateway.test.cjs|Pasa contrato, pendiente SDK real|
|26.6 panel y ejecutivo|browser.cjs|Pasan componentes con histórico, pendiente aplicación integrada|
|26.6 catálogo|compare y reconcile|Espejo histórico y pruebas aisladas. Falta lectura actual de lista, comuna y detalle|
|Autonomía|Siete días reales posteriores a migración|Pendiente|

Objetivos iniciales sujetos a medición de carga. Registrar el 100% del inventario con resultado, las 12 comunas con evidencia útil por día y las restricciones separadas. Alertar a los 15 minutos sin acuse, dos horas sin inicio para trabajo ejecutable y una hora sin confirmación para aprobadas vigentes. Se toman como referencia el antiguo ciclo horario de A y el cotejo semihorario. Medir percentiles y entradas por hora. Exigir salida sostenible mayor que entrada y cero pérdidas, dobles entregas o discrepancias cerradas sin prueba. Ninguna cuota mínima de ofertas.

P26.6-runtime · contratos parciales en 1857189. Diario y proyección local, API de laboratorio y dos vistas comprobadas en navegador. Ensamblaje v99 comprobado en copia privada. Catálogo y recibos con datos de prueba. La correlación de seis capas con evidencia operativa real sigue bloqueada. NO-GO.
