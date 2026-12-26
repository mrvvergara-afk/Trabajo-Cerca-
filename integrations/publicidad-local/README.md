# Trabajo Cerca · Publicidad local

**Entrega de código para integración privada. NO DESPLEGAR.** Versión de origen consultada en AppDeploy 1798311831172, aplicación trabajo-cerca-laboratorio-3ojgro. Sin escrituras sobre la aplicación. El repositorio de GitHub no se utiliza para publicar una copia íntegra de la aplicación privada.

## Causas y puntos modificados por install.mjs

Las líneas son las de la versión de origen, antes de aplicar la transformación.

| Origen | Problema | Cambio |
|---|---|---|
| src/public-action-panels.tsx 633–1017, backend/index.ts 4143–4183 | Datos en nota de 600 caracteres, hasta tres imágenes, sin horario estructurado | LocalEditor e intake en la ruta actual. Conserva validación de cuota, consentimiento, token, duplicado, notificación y respuesta. El flujo anterior sigue admitido. |
| src/house-admin.tsx 37–111 y 120–158 | draftFor sustituía el mensaje, prepareTrial proponía el teléfono de gestión y generaba una lámina si faltaba foto | Misma edición para solicitante y revisión. Creación desde administración ingresa por la solicitud con consentimiento y posterior aprobación. Rechazo y reapertura en la bandeja. Correcciones registradas con motivo, preparación manual del correo. |
| src/commercial-overview.tsx 127–260, 378, 397–550 | Editor y presentación divergentes | Editor común con vista previa antes de cada confirmación. Mantiene estado y renovación separados. |
| backend/house-marketing.ts 38–78, 99–121, 293–383 y backend/commercial-editor.ts 15–21 | Inventario sin logotipo, datos de edición separados de aprobación | Proyección explícita, medios recuperados desde almacenamiento, escritura condicionada por versión, activación a partir de revisión guardada, conservación de la transacción de promoción y confirmación existente. |
| src/territorial-sections.tsx 44–93 y src/advertising-surfaces.tsx 145–169 | Composiciones incompatibles y reglas superpuestas en commercial-showcase.css, commercial-card.css y territorial-sections.css | LocalCard comparte marcado con las vistas previas. Clases tcx aisladas, sin alterar la selección de anuncios ni las superficies institucionales. |

## Datos y límites

La solicitud privada conserva el original, la última revisión, revisión de concurrencia y motivo de corrección. El original no se edita. La campaña es la autoridad para publicación tras aprobar. La función publish selecciona campos públicos y nunca copia la solicitud completa. Solo se guardan rutas de imágenes en base de datos. El logotipo usa ajuste completo. Las fotos permiten recorte decidido por el usuario con posición por eje. El límite es cinco fotos más logo y 900 000 caracteres base64 conjuntos. Hay que verificar el tamaño admitido por el transporte real y la nitidez con las imágenes aprobadas. La validación de formato en servidor verifica cabeceras y tamaño, no sustituye la decodificación en navegador. El borrador público es local, opcional y contiene información privada. No usarlo en equipos compartidos.

Sin migración automática. Las campañas sin dirección física verificada no heredan una ubicación de su cobertura. Las horas antiguas se muestran si están informadas y deben transcribirse antes de guardar. Para enlaces wa.me sin autorización persistida se requiere confirmación explícita en edición. Revisar campañas antiguas con láminas de contacto o contenidos no estructurados antes de guardar, el editor no deduce números privados. El rechazo no borra la solicitud. El administrador no recibe acceso a datos de gestión por la ruta pública. No hay envío automático de correo.

## Verificación reproducible

Con Node 22 ejecutar en este directorio, sin credenciales ni servicios de producción.

```sh
npm test
node install.mjs /ruta/privada/snapshot-1798311831172 /ruta/privada/copia-publicidad
```

El instalador exige destino nuevo, fuentes en texto y bloques únicos. Excluye .env, .git, .npmrc, node_modules y dist. Aplicar exclusivamente a una exportación limpia y privada del snapshot indicado, verificar su identidad antes y revisar el diff. Nunca servir la exportación original. En la copia resolver dependencias con el lock y el SDK autorizado de la aplicación, ejecutar npm run build y comprobar tipos del frontend y backend con el entorno del proveedor. Sin un entorno aislado, no enviar solicitudes de prueba. No cargar números de ensayo a campañas reales.

Para la inspección visual, usar Playwright con Chromium y WebKit disponibles en la copia local. El script levanta Vite solo en loopback, con datos de ensayo, bloquea las peticiones fuera del servidor local y no ejecuta el backend. Requiere foto y logo de prueba autorizados. A 592 px comprueba la geometría del boceto aportado de Frutero Mininco (tarjeta de aproximadamente 550 × 342 px, fotografía de 324 × 216 px, pestaña de 238 px, pie de 69 px). La tolerancia del 10 % es un umbral de diagnóstico. Hace falta comparar la captura con el original antes de aprobar. Los datos del ejemplo solo se usan en visual.mjs. Los días sin hora se conservan con mode days y selected de lunes 0 a domingo 6. El encuadre completo sigue disponible para proteger las marcas. La vista de referencia usa la opción de recorte voluntario.

```sh
node visual.mjs /ruta/privada/copia-publicidad /ruta/foto.jpg /ruta/logo.png /ruta/capturas-nuevas
```

## Estado de aceptación

- Ejecutadas en V8 aislado 34 comprobaciones del modelo y 14 del servicio con sustitutos de almacenamiento y transacción. No acreditan AppDeploy. Las comprobaciones adicionales de URL requieren Node con URL disponible. Los ocho transformadores se ejecutaron sobre fuentes consultadas, en backend/index.ts sobre el tramo de la ruta. No se ejecutó el instalador en disco.
- Sin ejecutar compilación, navegación, capturas de 320, 360, 390, 430, 592 y 768, dispositivos físicos, prueba integral del SDK, validación de calidad de las fotos ni regresiones de módulos ajenos. El entorno de ejecución no inició. Se recibió el primer boceto aprobado de Frutero Mininco y se adaptaron la pestaña, insignia, jerarquía, fotografía con curva y pie. Pendiente comparar el componente renderizado. No existe evidencia de equivalencia.
- Antes de liberar, verificar en aislamiento envío, recarga de la bandeja, edición, corrección, rechazo y reapertura, aprobación, doble clic, lectura del inventario tras invalidación de caché y comparación de todos los campos públicos con la vista previa. Probar fotos dañadas, reordenación, sustitución, borrado, conservación de proporciones, modalidad de movimiento reducido y WhatsApp sin enviar mensajes. Validar que Mininco no se amplía a toda Collipulli y que Collipulli sí cubre Mininco. Repetir con campañas preexistentes. Comprobar empleos, personas, directorio, navegación y autenticación.
- Bloquear publicación ante cualquier discrepancia. Respaldar versión vigente, solicitudes, campañas, configuración y objetos de medios con acceso restringido y probar recuperación antes de una única liberación. No se creó ese respaldo. Si falla, suspender ediciones y volver al snapshot previo verificado conservando los registros y objetos nuevos. Conciliar cambios posteriores por identificador antes de cualquier reparación de datos. No restaurar tablas completas a ciegas.
