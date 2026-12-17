# Consolidación de aceptación previa al lanzamiento — 17-12-2026
Control maestro: #74. Control técnico: #108. Motores: #72. No duplicar tableros.
Dictamen: GO de réplica para el perfil ensayado; NO-GO público integral mientras existan bloqueantes.

| Frente | Evidencia y condición de cierre |
|---|---|
| Rendimiento | Réplica 1797501620415: 2x20 muestras, p95 1407/1142 ms, 97960 bytes gzip, cero errores (run 50026818287). Oficial 1797504882070: dos mediciones individuales 1528 y 1760 ms, no p95. Falta medición repetida representativa bajo red móvil, sin carga concurrente en producción. |
| Capacidad | Réplica: 100 sesiones activas durante 300 s, 1457 HTTP 200, máximo 4 solicitudes en vuelo, p95 289 ms. Aprobado para perfil limitado; no afirmar 100 peticiones simultáneas. |
| Catálogo | Smoke oficial 50047464639: 235 registros únicos, 233 verificados, 109 visibles en 12 comunas, 6 sin fecha original de OMIL Mulchén. Revisar fuente original; no inventar fecha ni retirar automáticamente. |
| Seguridad y PWA | Regresión UI 8/8, admin anónimo denegado, SW/manifest y push simulado correctos. Pendiente sesión propietaria real, instalación/actualización física y entrega real de notificación a dispositivo autorizado. |
| Recuperación | No existe evidencia suficiente de restauración independiente integral. No confundir rollback de código con datos; no ensayar restauración sobre producción. |
| Rastreo | Logs 17/12: 7 crons habilitados y última ejecución exitosa; Motor D 177 consultadas/112 accesibles/0 candidatos listos; puente ChatGPT último lote 01/12, 368 h; último archivo de cobertura localizado 26/11. Inventario ChatGPT: 143 fuentes y 29 objetivos de descubrimiento. Trabajando: 799 enlaces pendientes. Cron exitoso no equivale a lectura efectiva ni publicaciones. Mantener cobertura y reconciliación como bloqueo funcional. |
| Corrección incluida | El auditor de cierre diario usaba la fecha local de inicio real; ejecución retrasada 50003017592 (07:42 UTC) evaluó 17/12 en vez de 16/12. Resolver fecha del slot UTC 01:35 en Chile, pasar fecha explícita a ambas auditorías, rechazar demoras ambiguas y conservar fallo estricto cuando falta el archivo. No crea cobertura ficticia ni cambia producción. |

Evidencias: https://github.com/mrvvergara-afk/Trabajo-Cerca-/actions/runs/50026818287 ; https://github.com/mrvvergara-afk/Trabajo-Cerca-/actions/runs/50047464639 ; https://github.com/mrvvergara-afk/Trabajo-Cerca-/actions/runs/50003017592 .
Cierre: validar pruebas del paquete y registrar resultados en #74. No desplegar ni fusionar cambios de UI o bases productivas por este PR.

## Segunda intervención: identidad y RC1 histórica
Dos cargos de OMIL Traiguén (mecánico y vendedor) del lote 20261203 comparten perfil, no oferta individual; plazo registrado 03/12, no visibles en el espejo 17/12. No modificar lotes ni inventar URL. El auditor conserva las brechas de evidencia, bloquea referencias no vencidas o IDs visibles y no declara duplicación por perfil. El productor regular no admite perfil Instagram como ficha individual. RC1 histórica: seis blobs exactos recuperados de a1f3e2b44f48764237ed84fc7f2f23f5c0ff1114, archivados sin repinear ni restaurar staging; no autoriza despliegue. Controles de staging actuales conservados. Referencia OMIL agregada al anexo.

## Aviso municipal agrupado de Mulchén
La conciliación real 50049803745 identificó seis roles con una sola página de origen. Los seis IDs del espejo coinciden con SHA-256(DETAIL + salto de línea + título del cargo NFC en minúsculas), contrato exacto del productor municipal desplegado. Todos tienen lugar de trabajo Los Ángeles, no Mulchén. Se separan grupos de roles acreditados por clave de duplicados reales: cualquier ID no verificable o aviso consolidado adicional conserva alerta. No se autoriza reimportar por URL compartida. No se modificó ninguna oferta; la página original no fue accesible en la revisión externa, no se certifica nueva vigencia o fecha de publicación.
