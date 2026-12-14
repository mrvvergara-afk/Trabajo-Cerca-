# P26.6-runtime · corte v99

> Corte 99f2639 · [Integración ejecutable y condiciones actuales](INTEGRATION.md). Este documento prevalece sobre las instrucciones de ejecución y límites anteriores. NO-GO.

> Actualización ae24887 · NO-GO. Prevalecen [resultados y límites](CONTINUATION_45ccb27.md) y [prueba aislada deshabilitada](SDK_ISOLATED.md). La API ensamblada lee la proyección incremental. No se certificó el SDK desplegado.

Aplicación trabajo-cerca-laboratorio-3ojgro. AppDeploy get_app_status informó ready y snapshot_version 1797036931742. get_app_versions identificó v99, 2026-12-12 00:55:31.742 UTC. Se recuperaron por src_glob y src_read con versión explícita los 73 TS de backend, nueve shared, cron.json, package.json , 101 archivos de src y marketing/bank/carousel-squares.json. El manifiesto compara con 7d7f3a7, por nombre en directorios de backend y SHA-256 del texto sin saltos finales. Las copias privadas no se publican. El estado missing se refiere al backend, no a archivos de prueba o clientes.

En sdk_trace de esa versión se recibieron 42 entradas entre 1797036976955 y 1797036980626. Se observaron 9 db.get ok, 12 db.list ok, 1 db.transact ok con dos resultados, 1 db.tx.update ok y 1 db.tx.add ok. Se vio consistent=true en lecturas. Esta ventana de segundos puede incluir QA. No permite acreditar frecuencia, condiciones de carrera, ni commits de todos los crons. Solo se conservaron agregados.

La referencia database del MCP 2.14 tiene operaciones diferidas, límite de 100 acciones y 4 MiB, condiciones literales, patch, increment y errores tipados. V99 contiene usos de if y transacción en free-public-sources.ts 584–598, de patch e increment con recibo y reconciliación en house-marketing.ts 197–215, de ID elegido y lectura consistente en engine-telemetry-snapshot.ts 28–32. No hay declaración generada del SDK en el árbol recuperado ni prueba del valor de databaseContract. La referencia actual y los usos en fuente no prueban cada capacidad habilitada en este bundle.

Prioridad técnica de evaluación para la persistencia nativa. Journal ofrece read y append por revisión con recibo ligado a petición y contenido, cabezal y evento en tres registros. Los adaptadores SQLite y SDK comparten pruebas. El adaptador SDK rechaza un perfil no aprobado. Un resultado incierto exige comprobar el recibo y no autoriza otra escritura automática. El código de dominio Python sigue en SQLite, no existe aún equivalencia del motor completo en almacenamiento distribuido. No se contrató infraestructura.

## Resultado de ingeniería · 1857189

**NO-GO.** AppDeploy es el primer candidato de persistencia. En la ventana de trazas hay evidencia de operación transaccional básica. Faltan la aprobación de la huella de capacidades y una prueba de atomicidad y contención equivalente al ciclo de vida de jobs, leases, outbox y recibos. El adaptador no autoriza sustituir Store ni hacer doble escritura. Las revisiones y los identificadores deterministas protegen el diario. Una futura migración debe llevar la reclamación de trabajo, transición y alta de outbox a una misma transacción condicionada. No traducir SQL línea por línea. Evaluar otro destino solo si se demuestran carencias de capacidad, costo o consistencia.

### Flujo comprobado y límites

- En v99, backend/free-public-sources.ts 584–598 persiste el resultado A y su salida fast_bc_a_outbox_v1. backend/fast-bc-pipeline.ts 52–83 separa resultados de PDF B y HTML C en bc_stage_execution_receipts_v1. cron.json ya contiene collect-direct, fast-bc-documents y verify-publish. No agregar otro cron que duplique trabajo. Los lectores independientes B y C escriben otros estados. Sus últimos valores se muestran separados de los acumulados.
- En la copia privada, core_v2/runtime/overlay.py valida 186 archivos por huella y ensambla backend/index.ts y las vistas src/administrator-access.tsx y src/executive-control-center.tsx con CoreMetrics. GET /api/admin/core-v2/metrics exige autenticación y lista de administradores. v99.ts y view.ts consultan 15 fuentes, descartan lecturas incompletas por fuente y comparten el resultado 120 s por instancia. Las ventanas se calculan sobre fecha de evento y la agrupación diaria usa Santiago. Una lectura paginada no garantiza una instantánea transaccional entre tablas. Falta medir duración, límites de respuesta y costo. Los indicadores anteriores siguen presentes, sin sumar sus totales a los de V2.
- En laboratorio, el diario SQLite de Node proyecta hechos en facts e inputs históricos mediante projection.py. Verifica huellas, claves y reintentos. La API local y ambas vistas leen ese modelo. El perfil nativo lee registros v99 directamente, sin presentar sus conteos como una cohorte V2. No hay sincronización automática entre los dos entornos. La ruta privada se probó por ensamblaje, no se invocó en la aplicación oficial.
- Usuarios y navegación permanecen sin dato. backend/index.ts 3783–3793 y backend/security-policy.ts impiden el envío externo. Las preferencias activas cuentan suscriptores distintos. No acreditan usuarios activos. No se habilitó rastreo. Faltan evidencia de disponibilidad, costos, publicación y conciliación por cohorte.
- backend/motor-d-auto-import.ts 136–148 y backend/chatgpt-auto-import.ts 77–95 definen recibos. catalog.py contrasta SHA del blob Git, lote, cardinalidad, resultados e IDs explícitos. No deriva el ID público de un prefijo. Para ofertas con ID nativo Chiletrabajos cruza public_feed_control, manifiesto estable, secuencia v2, detalle y recibo en Store. Rechaza capturas parciales y ambigüedades. Las demás identidades necesitan prueba de unidad. No hay conversión automática de recibos históricos en transiciones operativas.
- El endpoint de identidades en backend/index.ts 3874–3889 no basta. La ruta completa en 3833–3872 puede devolver una emergencia parcial. backend/public-feed.ts 761–820 admite recuperación desde otra versión. Exigir la versión efectivamente servida y recuento íntegro.

### Sombra local

Desde la raíz, usar una base exclusiva de laboratorio y un directorio privado de entrada. Ejecutar un único consumidor.

~~~bash
python -m core_v2.runtime.shadow_worker "$DB_SOMBRA" "$BUZON" --once
python -m core_v2.runtime.shadow_worker "$DB_SOMBRA" "$BUZON"
~~~

El segundo comando sondea cada 60 s. Detener con SIGINT. No se instaló un servicio. Entregar por renombrado atómico JSON inmutables de hasta 16 MiB con at ISO con zona, engine e items. A acepta referencias con url, source, title_hint y status. B usa motor_b_offers, C motor_c_local_candidates, D candidatos de territorial_daily, CHATGPT ofertas de lote y GEMINI catálogo principal. HTML recibe url, status y html de originales autorizados. No incluye transportes externos. Conservar originales y recibos fuera del repositorio. shadow_batches marca el hash al finalizar. Si falta la identidad para un original, reintenta en otro ciclo. Errores de entrada se cuentan y requieren una copia corregida. El sondeo relee archivos para calcular huellas, pendiente prueba de volumen y rotación. Si cambian los índices de lotes, volver a contrastar las retenciones antes de cualquier migración.

Los cambios incluyen variantes JSON-LD, fecha con zona y vencimiento al instante exacto, localidades normalizadas y rechazo de ubicaciones múltiples ambiguas. La extracción mejoró en casos de prueba. No se acreditó aumento real de conversión. Las 24 coincidencias previas de A/D quedan retenidas. No moverlas a publicación por el solo hecho de tener información suficiente.

### Capacidad, reversión y salida

Una lectura en frío requiere al menos 5 get y 10 list, con hasta 100 páginas de 75 filas por fuente paginada. No programar este barrido masivo en producción. Medir en entorno equivalente y proyectar incrementalmente por evento con control de frescura antes del cambio. El diario usa tres acciones por evento más lecturas y verificación ante incertidumbre. Costo monetario indeterminado sin tarifa y volumen verificados. Ninguna contratación ni despliegue.

Seguir MIGRATION_PLAN y ROLLBACK_PLAN. Aislar el destino, contrastar la misma cohorte en seis capas y probar restauración antes de cambiar escritor. Revertir en laboratorio deteniendo el consumidor y conservando DB, eventos y buzón. El ensamblaje privado es desechable y no afecta al servicio. Requerir cero discrepancias sin explicar, cero duplicación por reintento, evidencia de denominadores y vigencia, y ninguna métrica crítica sin fuente antes de aceptar. Siete días de autonomía real siguen pendientes.
