# Continuación P26.6-runtime desde 45ccb27

**NO-GO. Código verificado ae24887.** Se reutilizó la copia privada de v99. El informe adicional mencionado no estaba en el entorno. Se implementaron las tres regresiones descritas en el mandato sin suponer otros contenidos. No se recuperó nuevamente el backend.

## Núcleo y equivalencia

kernel.ts implementa comandos sobre Journal de port.ts y sqlite.ts. La unidad transaccional incluye cabezal por revisión, evento con estado de partición y recibo de comando. El acuse añade dos reservas exclusivas en tc_v2_unique para el hash del recibo individual y el ID público. Usar una huella por resultado individual, nunca el ID de lote como recibo de cada oferta. Una colisión aborta la transacción. La orden de salida queda en el mismo estado que la aprobación. Ante respuesta incierta consultar el recibo por clave. No generar otra clave ni repetir automáticamente el efecto externo.

scanPartition permite recorrer 256 particiones por turno. Priorizar vencimientos y reconsultar revisión tras cada comando. Reservas de 60 s, retroceso exponencial y cuarentena a los cinco intentos. Las tareas sent solo se concilian. La retención por envío previo impide volver a aprobar. El estado visible requiere acuse y confirmación asociada al mismo ID. Solo un verificador de confianza puede emitir approve y check con evidencia validada. El módulo no autentica al emisor ni lee sitios externos. Los validadores Python de extracción, duplicación semántica y catálogo siguen siendo dependencias. Falta vincular esos productores en el entorno real.

Ambos adaptadores ejecutaron el mismo flujo de prueba. Se conservaron los estados de 311 identidades históricas, incluidas 270 en evidencia, 30 en OCR y 11 vencidas. El ensayo compara los estados de espera y utiliza el criterio de retención del lector. No reproduce por separado todas las reglas de negocio Python. El diario guarda la partición completa por revisión, con límite local de 180000 bytes por evento. Medir amplificación, partición más cargada, crecimiento y recuperación antes de migrar. No hay equivalencia integral certificada.

## Métricas y recuperación

El ensamblaje privado pasa a leer projected en incremental.ts. Sustituye el barrido de tablas al abrir paneles descrito en RUNTIME.md. El productor autorizado llama consume después del commit de origen con fuente, secuencia contigua desde 1, hora UTC en segundos y filas comprometidas. Para campañas, solicitudes y preferencias se exige un corte íntegro de stock. Los eventos de negocio se reciben como deltas. Las filas privadas se reducen a mediciones antes de persistir. Los productores todavía no están instalados. Ante ausencia de proyección la API rechaza la consulta. No hay retorno automático a datos de GitHub.

Cada fuente tiene marca de avance, estado y huella. Una secuencia omitida o reescrita falla. Un lote vacío solo debe usarse como señal de completitud acreditada. La hora del corte refleja la última sincronización y la de cada métrica corresponde a su evidencia. Se excluyen fuentes fallidas, futuras o sin sincronización durante 3600 s, umbral de laboratorio configurable mediante cambio revisado. Los contadores suman eventos únicos y los stocks usan la última medición. Los conteos no tienen denominador. Las tasas de cohorte siguen sin dato cuando no hay evidencia. No sumar procesamientos B/C como vacantes únicas.

La proyección conserva bloques inmutables por huella y publica el índice por CAS. Máximo de 64 bloques de 400 mediciones cada uno. Al saturarse un bloque, el avance se detiene y se conserva el último corte. Antes de operar a escala se requiere partición temporal, política de conservación y prueba de tamaño de respuesta. Una instancia caliente reutiliza bloques. En SQLite la proyección avanza hasta 500 mediciones por transacción en metric_offsets. El diario local debe permanecer de solo anexado, sin renumerar rowid. El trabajador evita recalcular hashes de archivos procesados sin cambios y registra una sola cuarentena por fila defectuosa.

readGate conserva la decisión de recuperación y evita acumular incidentes por releer el mismo estado. D reintenta solo lecturas transitorias con 30, 60, 120 y 240 s de espera y cuarentena al quinto reporte. Lotes parciales y recibos incompatibles requieren revisión. Gemini 401 pausa el acceso, sin cambiar credenciales. ChatGPT distingue ausencia de lotes pendientes de productor desactualizado. Ninguno confirma publicaciones. El programador real debe consultar la decisión antes del acceso.

## Evidencia y pendientes

Ejecutar desde la raíz con las dependencias de core_v2, NODE_PATH y los insumos privados ya verificados.

~~~bash
bash core_v2/runtime/check.sh "$COPIA_PRIVADA_V99" "$GEMINI_HISTORICO"
bash core_v2/verify.sh "$GEMINI_HISTORICO"
~~~

Pasaron 26 pruebas Python del núcleo, 35 de compatibilidad, 19 Node de runtime con paridad histórica y 2 Node anteriores. Además pasaron la prueba aislada con doble local, tipado de runtime, ensamblaje, contratos de la copia v99, restauración y Chromium en ambas vistas de laboratorio. Con 1000 eventos de prueba, la consulta caliente requirió dos lecturas y tres tras añadir un evento. Una escritura incierta no expuso el corte incompleto. Estas mediciones son locales.

La cohorte histórica conserva 59 lecturas útiles de 205 fuentes, 300 pendientes y 11 vencidas. Visibilidad y conversión desconocidas. Pendientes de P26.6 los acuses, correspondencia completa de datos y pantallas reales, disponibilidad, costos, navegación y usuarios cuando existan, y verificación del SDK. El siguiente paso es contrastar el informe privado y aplicar SDK_ISOLATED.md solo con autorización. Mantener la continuidad de las demás fases en PROGRESS.json.
