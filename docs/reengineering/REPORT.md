## Orden 3 · [Estado vigente y procedimiento](ORDER3.md)

Piloto independiente verificado localmente. El plan de 2 GB es provisional.

Antecedentes previos

## Orden 2 · 2026-12-14 · [Registro vigente](ORDER2.md)

GO local aislado. NO-GO para producción. La continuidad se rige por la Orden 2.

Lo que sigue es antecedente histórico.

# Trabajo Cerca Core V2 · Informe de ingeniería

> Corte 99f2639 · [Integración ejecutable y condiciones actuales](INTEGRATION.md). Este documento prevalece sobre las instrucciones de ejecución y límites anteriores. NO-GO.

> Actualización ae24887 · NO-GO. Prevalecen [resultados y límites](CONTINUATION_45ccb27.md) y [prueba aislada deshabilitada](SDK_ISOLATED.md). La API ensamblada lee la proyección incremental. No se certificó el SDK desplegado.

**NO-GO para migración y despliegue controlado.** El paquete local pasó su verificación. La condición 26.6 requiere contrastar el sistema desplegado con sus eventos y el catálogo público. El laboratorio no proporciona esa prueba.

## Actualización P26.6-runtime

[RUNTIME.md](RUNTIME.md) prevalece sobre el estado previo de acceso. El corte 81d24ba recuperó v99 y añadió el diario. 1857189 incorporó las lecturas, ensamblaje, proyección, comprobación de recibos y sombra incremental. La base local retiene 300 pendientes. La prueba A/D de 225 observaciones es un subconjunto aislado y no se suma al inventario. [Solicitud consolidada](APPDEPLOY_REQUEST.md) y [manifiesto](V99_MANIFEST.json).

## Alcance y continuidad histórica
Git y GitHub no encontraron reengineering/core-v2 ni continuidad en main. Se creó la rama sobre ba6ccdc4135e74b0a0ec97d0e3486ab6c37c09c8 y se reutilizó la auditoría 80be805. Los commits 80683ed, 7d4d7ea, fc935a1 y 9cb3ee6 registran continuidad, núcleo, copias y aceptación integrada de laboratorio respectivamente. FILES.txt enumera los archivos de esos paquetes. INVENTORY.csv clasifica 211 rutas por destino propuesto. Ningún workflow activo se retiró.

## Qué cambia
Con SQLite en un host local se sustituyen los resúmenes mutables de avance por registros de trabajo, observaciones, eventos y controles. Se reutilizan los contratos territoriales y clasificación de D, los originales disponibles y el diseño de administración. Los lectores ahora pueden entregar unidades de trabajo identificadas. El publicador exige acuse, conciliación independiente y territorio. El enlace de aviso se prepara solo tras visibilidad confirmada y queda en almacenamiento local. El código de producción anterior sigue activo hasta una conmutación autorizada.

En laboratorio se corrigieron sobrescritura de incidencias por descubrimiento, confirmación por URL solamente, corte en el recibo 12, bloqueo de la fila siguiente, interpretación anticipada del cierre civil y reenvío de antecedentes históricos. El contrato exige revisión ante evidencia ambigua. Las rutas preexistentes todavía pueden exhibir los defectos originales.

## Comparación en sombra
Se procesaron 434 observaciones históricas, incluidas 315 D, 12 A, 32 documentales B, 13 ChatGPT y 62 Gemini principales. La normalización dejó 311 identidades y 123 observaciones adicionales. Las 12 de A se relacionaron con D. Quedaron 270 pendientes de evidencia y 30 de OCR. Once ya habían vencido al reingreso. No puede inferirse que esas once se perdieran en producción.

En las 211 identidades emparejadas de la selección territorial D, la regla anterior produjo 27 recuperaciones, 134 segundas pasadas, 39 terceras y 11 descartes. En V2, 26 tenían información suficiente pero constaba una preparación anterior. Se retuvieron a la espera de sus recibos. Tres de esas 211 estaban vencidas y 208 requieren evidencia o aclaración. El espejo, comparado con las 311 identidades combinadas, arrojó 71 coincidencias de sede, 11 solo de fuente, 227 ausentes, una ambigua y una divergencia territorial. Se trata de una población distinta a la conciliación de 78 ofertas de la auditoría. No prueba pérdida, cierre ni visibilidad. Cero entregas y avisos en la copia.

De 205 fuentes registradas se intentaron 177. Hay 59 con HTTP 200, estado de lectura con candidatos y evidencia de candidatos, 66 bloqueadas según las señales del adaptador, 45 lecturas sin prueba suficiente, siete fallidas y 28 sin intento automático. El 28,78% es una medida conservadora para este corte. Las 94 accesibles de V1 usaban otra regla. No interpretar la diferencia como deterioro temporal.

## Métricas y evidencia
Los indicadores del componente V2 se consultan en una transacción mediante la API privada. Cada medida incluye fórmula, base cuando corresponde, origen y hora. El panel distingue motor, fuente, comuna, fecha, versión y evidencia de cada candidato. Los indicadores V1 se conservan en una sección diferenciada. No se suman las dos metodologías. Las mediciones sin fuente se presentan como Sin datos. La copia histórica no asigna una conversión, productividad o autonomía operativa ficticia.

El adaptador summary admite agregados comerciales y observe conserva mediciones con procedencia. No hay conexión activa a campañas, usuarios, navegación, notificaciones, costos ni disponibilidad reales. Tampoco está comprobado el circuito de todos los lectores contra la instancia oficial, incluido C. Los datos públicos versionados sirven para comparación histórica. El panel oficial completo, su enrutamiento efectivo, los eventos privados, la visibilidad actual y el desempeño sostenido siguen sin certificar. El informe carga evidencia detallada en memoria. Medir tamaño, paginar y validar bajo carga antes de aumentar el volumen.

## Costos y decisión
Sin compras ni créditos de AppDeploy. Escenario mensual de referencia para infraestructura separada con dos consumidores ligeros, sin cotización, entre USD 70 y 320 por base y copias (40–160), ejecución (20–100) y observabilidad (10–60). Agregar tarifas reales de plataforma, revisión humana, OCR y modelos solo con mediciones autorizadas. El costo efectivo por publicación permanece desconocido.

Consultar ARCHITECTURE.md, ACCEPTANCE_MATRIX.md, TEST_RESULTS.md, verification.txt, BLOCKERS.md, MIGRATION_PLAN.md y ROLLBACK_PLAN.md. Continuar por P26.6-runtime. No se activó producción, no se desplegó, no se notificó a usuarios y no se iniciaron los siete días de certificación.
