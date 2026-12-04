# Trabajo Cerca: cierre de preparación para el GO

Corte: noche del 3 de diciembre de 2026 en Chile / madrugada del 4 UTC.
Control interno: 21 de diciembre. Lanzamiento objetivo: 28 de diciembre, condicionado.
**Decisión actual: NO-GO para el lanzamiento general.** Esta rama no despliega ni publica ofertas.

## 1. Catálogo y trazabilidad

- Conciliación de Motor D: se distingue entre ausencia real, cierre, territorio sin acreditar, perfil social genérico y aviso inelegible todavía visible. La decisión de fuente se amarra al ID y URL del aviso y se usa por un máximo de 72 horas; no firma ni modifica lotes, cola, publicaciones o catalogación.
- Se contrastaron nueve faltantes de la conciliación anterior: cuatro anunciantes ya cerraron la ficha en la fuente y cinco avisos no acreditaron una faena objetivo. Tres diferencias territoriales estaban en el lote, no en las tarjetas del catálogo: dos faenas en Mininco corresponden a Collipulli y el cargo de prevención abarca Purén, Los Sauces y Traiguén. Las dos alertas de Traiguén compartían el perfil genérico de OMIL; el lote ya indica cierre por la mañana del 3 de diciembre, por lo que no se promueven. Para futuros casos, conservar la URL directa y separar comuna de postulación de comuna de trabajo.
- Reproducción con el espejo completo de identidades del 3 de diciembre (264 empleos, no un chequeo nuevo de producción): 75 candidatos del índice; 63 con identidad confirmada, 4 cerrados en fuente, 5 con territorio fuera/no acreditado, 3 expirados, 0 faltantes sin explicar y 0 diferencias territoriales pendientes en ese corte. Sin evidencia reciente la conciliación vuelve a pedir revisión; no se confunde con prueba continua.
- PDF municipal: [corrida GitHub #203](https://github.com/mrvvergara-afk/Trabajo-Cerca-/actions/runs/47243220570) completó 121 pruebas; registró 25 intentos de lectura, 10 bloqueados/no disponibles, 1 diferido, 10 casos a B, 3 adjuntados a revisión existente, 0 publicaciones. [Persistencia comprobada](https://github.com/mrvvergara-afk/Trabajo-Cerca-/commit/00c3bf5dc7612bba18c63138ad1bdf1f0dd47e08). Resuelve el límite de la cola, no la falta de OCR/lectura en todas las fuentes.
- Prueba de salida: dos ciclos programados con recibos completos, repetición con fuentes reales distintas, conciliación por URL/ID en la comuna correcta y cierre sin duplicación. El aviso de Negrete es un antecedente de punta a punta; también hay identidad pública confirmada de CMPC Nacimiento (ATS 19473), sin atribuir la primera publicación a un ciclo sin su recibo. No exigir una publicación si no apareció un aviso genuino y verificable.

## 2. Continuidad del rastreo

- A y D sí ejecutaron. El registro D reportó 177 consultadas, 120 accesibles y un candidato listo; no acredita cobertura útil completa. Los bloqueos de portales no se deben convertir en cero vacantes ni sortear; ampliar vía fuentes oficiales y evidencia accesible.
- ChatGPT: hay evidencia del 3 de diciembre en staging, mientras el puente oficial solo acepta lotes validados del índice de main. El validador de solo lectura incorporado confirmó [29 intentos de 143 y una lectura útil inventariada](releases/go-20261204/chatgpt-coverage-handoff-20261203.json); no crea lotes ni publica. Restaurar el traspaso: contrato de evidencia, revalidar vigencia, faena y postulación, deduplicar; solo producir un lote publicable cuando corresponda y en un cambio separado. No promover JSON crudo ni republicar Negrete.
- Gemini: la cola existe y fue legible mediante GitHub autorizado; AppDeploy registró 401. Validar el acceso contenido solo lectura a los repos de Gemini y Trabajo Cerca antes de rotar la credencial compartida; no cambiar a ciegas una credencial también usada por D/ChatGPT. Introducción únicamente por flujo seguro, nunca por chat. Acreditar lectura 200, SHA de la cola, recibido y aplicado; comprobar visibilidad separadamente.

## 3. Móvil y notificaciones

- Probar en Android instalado en dos teléfonos, una instalación nueva y una actualización, con red normal y débil. No reenviar avisos anteriores a activar; el aviso nuevo debe llegar una vez y su toque abrir la ficha tanto con app cerrada como abierta; no recibir fuera de las preferencias.
- La v99 ya contiene el enlace a ficha y supresión de rezago. En prueba reproducible, si el proveedor acepta el envío pero falla guardar el recibo, el siguiente ciclo puede enviar otra vez. Se incluye [candidata local de etiqueta estable y pruebas](releases/go-20261204/mobile/README.md): reemplaza una alerta idéntica todavía visible, sin suprimir reintentos. No garantiza exactamente una entrega si la alerta ya se descartó. Si no se demuestra el criterio, no anunciar alertas como listas ni activarlas para un piloto.
- Validar que una primera carga sin red use datos previos si existen y explique el error sin confundirlo con cero ofertas. No equivale a comprobar el manifiesto o las actualizaciones en equipos reales.

## 4. Privacidad, moderación y soporte

Borrador, **no publicable hasta completar datos y validar funcionamiento**:

> Trabajo Cerca es operada por [nombre legal de la persona o entidad]. Para soporte, denuncias y solicitudes de acceso, corrección, eliminación o bloqueo de tus datos, escribe a [correo oficial atendido] e indica el enlace o ID y qué necesitas. No envíes claves, códigos, RUT ni datos sensibles en el primer mensaje. Pediremos solo lo necesario para verificar que corresponde atender la solicitud. Mostramos el medio de contacto que autorizas y puedes pedir que lo retiremos. Retirar un aviso lo deja fuera de la vista pública; solo conservaremos los registros que tengan una razón identificada, por el plazo que corresponda. No pedimos dinero para postular; denuncia los avisos que lo exijan. Las postulaciones externas se gestionan por la fuente original.

- Confirmar operador y correo; definir persona que atiende y reemplazo. Consentimiento escrito, expreso e informado cuando aplique: casilla separada desmarcada para mostrar contacto y registro verificable de la versión, fecha y usuario; no agrupar con analítica o alertas. No fijar plazos de retención inventados. Revisión bajo Ley 19.628 vigente; la [Ley 21.855](https://www.bcn.cl/leychile/navegar?idNorma=1230520) modificó la fecha de entrada de la reforma al 15-10-2027.
- Probar con datos ficticios perfiles, oferta y servicio: crear, editar, cerrar, denunciar, revocar y retirar; otro usuario no puede modificar ni ver contacto sin permiso. Repetir la búsqueda y refrescar feeds para verificar que el retiro persiste. Atención de solicitudes por escrito y registro interno. Si falla, no habilitar publicación abierta.

## 5. Versión, respaldo y reversión

- AppDeploy: oficial READY `1796332678704` y QA SDK READY `1796064431215`. La [candidata histórica de 60 archivos](https://github.com/mrvvergara-afk/Trabajo-Cerca-/blob/985259a5caa9a1e2985efab4d17fe5a41dfad4e3/integration/release-1795744970786/README.md) fija bases anteriores `1795744970786` y `1795554937385`. No renombrar la base para intentar aplicarla: las fuentes oficiales actuales de `cron.json`, `backend/public-feed.ts` y `backend/fast-bc-html.ts` difieren; en QA también cambiaron `cron.json` e `index.ts`. Revalidar cada archivo en bases actuales y comprobar un entorno adecuado de promoción, no dar por aprobado el QA técnico.
- 23 pruebas del ejecutor y disponibilidad pasaron. Ensayo hecho con módulos exactos v99 y datos ficticios: dos registros, dos tablas y un archivo, reanudación tras 503 y rechazo de contraseña/archivo incorrectos. El exportador es paginado no atómico y su comprobante declara que no ensaya la restauración de plataforma. La restauración nativa solo se ofrece a la misma app y pausa producción; las copias y su almacenamiento consumen créditos. No usar producción para hacer el ensayo.
- Antes de actualizar: conseguir y verificar un punto de recuperación consistente de datos y archivos, aprobar el costo informado si hace falta y definir un ensayo seguro, con evidencia suficiente para servirse de él. Probar roles y flujos integrados, registrar el snapshot vigente de reversión de código y no confundirlo con recuperación de datos.

**Antes de ampliar:** piloto acotado solo si privacidad, recuperación y recorridos esenciales pasan. Web y catálogo local primero; campaña o monetización no compensan fallos críticos. Sin compras, despliegues ni cambios en producción en este cierre.
