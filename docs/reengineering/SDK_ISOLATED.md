# P26.6 · intervención única propuesta para el SDK

> Corte 99f2639 · [Integración ejecutable y condiciones actuales](INTEGRATION.md). Este documento prevalece sobre las instrucciones de ejecución y límites anteriores. NO-GO.

**Deshabilitada. Sin autorización de despliegue ni gasto.** Solo core_v2/runtime/probe.ts y port.ts forman la prueba. No cargar la aplicación v99, sus tablas, automatizaciones, usuarios o secretos. probe.local.cjs y port.test.ts son pruebas locales y se excluyen de la ejecución real.

## Recursos y límites

|Recurso|Máximo propuesto|
|---|---|
|Entorno|Una aplicación de pruebas desechable, partición nueva y vacía, sin datos compartidos, sin rutas públicas, cron ni conectores|
|Ejecución|Un operador, un proceso privado, sin paralelismo, una invocación con escritura y sin reintentos|
|Tiempo|30 minutos de ventana, 60 segundos de ejecución, detener ante timeout|
|Datos|Una tabla tcv2_probe_v1, dos claves posibles, un registro final esperado de menos de 1 KiB|
|Operaciones SDK normales|3 lecturas consistentes de un ID, 4 llamadas transact y 5 acciones de escritura solicitadas, dos transacciones deben abortar|
|Presupuesto autorizado ahora|USD 0 y 0 créditos|
|Techo propuesto para aprobación futura|USD 0 adicionales y a lo sumo 1 crédito existente en total, incluida preparación y reversión. Es un límite, no una estimación de precio.|

No existe cotización verificada. Si el proveedor no garantiza el límite antes de empezar, si no ofrece aislamiento verificable o si requiere nuevos servicios, no iniciar. El número de operaciones de SDK no determina las unidades de consumo internas. Una posible inspección por resultado incierto queda fuera de la ejecución automática y requiere respetar el mismo techo. No repetir la escritura.

## Secuencia en una misma ventana

1. Antes de iniciar, verificar autorización expresa, costo total, identidad del destino, aislamiento IAM y de almacenamiento, registros de acceso y capacidad de retirar el ejecutor. Permitir exclusivamente la tabla de prueba. Denegar salida a servicios ajenos, acceso a datos oficiales, usuarios, secretos, publicidad, IA, mensajería y notificaciones. No reutilizar permisos de la aplicación oficial.
2. En una copia privada del paquete, usar el SDK generado para el destino. Compilar contra sus declaraciones. El operador obtiene la revisión, capacidades, versión del paquete y huella con inspectOnly sobre ese módulo. Contrastar con la evidencia de la versión objetivo. Registrar la huella aprobada independientemente del proceso de prueba. No aprobar automáticamente el valor recién leído. Si no hay equivalencia con el bundle oficial, limitar el dictamen al entorno aislado.
3. Sustituir el literal DISABLED de approvedSandbox únicamente en la copia privada por el identificador exacto del entorno aislado con prefijo tcv2-isolated- y sufijo de 8 a 48 caracteres alfanuméricos minúsculos o guiones. Obtener actualApp desde metadatos de ejecución confiables, nunca desde la petición. Sin esa garantía no ejecutar. Invocar internamente probe con el módulo SDK, actualApp, huella previamente fijada y un ID de ejecución aleatorio único de 12 a 48 caracteres alfanuméricos. No conectar el módulo a una ruta web.
4. Comprobar ausencia inicial, inserción con ID elegido, condición sobre versión, incremento de 0 a 1, conservación del campo label, rechazo de condición antigua con ausencia del marcador de rollback, rechazo de clave duplicada y lectura consistente final. Exigir los dos errores esperados y la versión final 2. Conservar solo hashes, códigos, hora, revisión y contadores. Si hay cuota, fallo inesperado o resultado incierto, detener y marcar INCONCLUSO. No probar fallos inducidos en la plataforma.
5. Retirar permisos y ejecutor, detener cualquier consumo y aislar la tabla. Conservar el registro de prueba para trazabilidad. Ninguna eliminación de datos ni cambio de configuración oficial. Verificar ausencia de invocaciones pendientes, costo final y que el destino oficial se mantuvo intacto.

El ensayo comprueba el contrato básico. No certifica el SDK de otra versión, la contención distribuida prolongada, la recuperación ante fallas de red reales ni la publicación. En la misma ventana, si existen exportaciones sanitizadas previamente autorizadas, contrastar fuera de línea recibos y catálogo con catalog.py y registrar las seis capas de P26.6. La prueba aislada no puede generar los recibos reales que faltan.
