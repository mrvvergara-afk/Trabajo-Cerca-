# Evidencia de recuperación y control GO — 17/12/2026

## Recuperación: no repetir pruebas ya realizadas
- 21/11: reversión de código y vuelta a candidata en laboratorio; 12/12 pruebas.
- 30/11: recuperación aislada de 11 registros y un archivo de ensayo; sin diferencias.
- 14–15/12: Core V2, copia/restauración local en volumen nuevo; integridad lógica verificada.
- 16/12: ensayo de restauración de versión anterior y recuperación de candidata en laboratorio; producción conservada, según registro de la intervención. Prueba de capacidad de réplica 100 sesiones virtuales/5 min, no 100 peticiones simultáneas.
- 21 y 28/11: soporte AppDeploy confirmó respaldos nativos manuales y restauración únicamente sobre la app original (pausa, reemplaza datos/archivos/código/secretos), sin API de restauración aislada y con consumo de créditos.

Se acepta la evidencia previa de reversión de código y recuperación de ensayo; no se repiten pruebas destructivas sobre la aplicación oficial. No se afirma que la restauración nativa de todos los datos reales de producción esté acreditada: faltan recibo de restauración consistente y cotejo completo. Se mantiene intacto el contrato firmado docs/releases/RESPALDO_RESTAURACION_RELEASE.md para liberaciones autónomas que afectan datos. No convertir un GO público en autorización de restaurar producción.

## Evidencias actuales
- PR #109 integrado, commit 1d9b53ad7b058bb8199a89ed512961d2b60f605b.
- Motor D operacional después de corrección de escritor único: run 50058357329; 274 pruebas, persistencia exitosa; 177 fuentes consultadas, 114 accesibles, 52 bloqueadas, 232 enlaces candidatos, 26 elegibles ya publicados, 0 nuevos.
- Rendimiento oficial run 50058239620: 20 muestras frías, p95 1658.125454 ms frente a 1500 ms objetivo, JS máximo 97964 bytes gzip, 0 muestras fallidas, 0 escrituras. No aprobado; no alterar umbral.
- Oficial AppDeploy 1797504882070, ready, validación sin errores, 7 crons activos con última ejecución exitosa. No desplegar por repetir código.
- Notificación real de actualización reportada el 21/11; evidencia previa de 3 notificaciones sin fallos reportada el 15/12, no equivale a recepción física de alerta laboral en Android con app cerrada. PWA automatizada y denegación anónima verificadas; falta sesión de propietario y prueba física, sin simular autenticación.
- Productor ChatGPT recuperado: 24 endpoints de ola 1 intentados manualmente y resultados reales registrados en automation/chatgpt_coverage/20261217.json, 0 publicaciones. Pistas individuales separadas de registros aprobados; no publicar si falta vigencia o comuna comprobable.

No hay cambios de frontend/backend, datos, crons AppDeploy, credenciales ni otras ramas por esta intervención documental/operativa. No hay GO definitivo acreditado.
