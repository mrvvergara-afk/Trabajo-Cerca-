# Trabajo Cerca · Publicidad local

**Formulario simplificado sobre 1798328107733. Paquete de código para revisión.** Versión de origen consultada en AppDeploy 1798311831172, aplicación trabajo-cerca-laboratorio-3ojgro. Actualización de código sin editar campañas ni enviar solicitudes a producción. El repositorio de GitHub no se utiliza para publicar una copia íntegra de la aplicación privada.

## Nombre y galería completa sobre 1798336921798

El título se ajusta al ancho real del texto después de cargar la fuente y al cambiar de tamaño. Conserva 14 px como mínimo y el salto de emergencia para palabras extraordinariamente largas. Se comprobó que Supermercado ocupa una sola línea en la ficha de Supermercado Aqui! en Chromium y WebKit a 320, 360, 390, 430, 592 y 768 px.

Los turnos fijos de 12 segundos no alcanzaban para tres fotografías separadas por 7,5 segundos. Ahora el coordinador mantiene 12 segundos como mínimo. Cada galería visible solicita el siguiente cambio a los 4,25 segundos y libera el turno tras presentar cada foto válida durante al menos 4 segundos. La descarga no cuenta como exposición. Las galerías fuera de pantalla no bloquean el cambio. Se mantienen la pausa, la revisión del detalle, el movimiento reducido y la validación de vigencia y territorio. La regla se aplica a la rotación automática en primer plano, sin intervenir navegación, cambios de comuna o retiros de campañas.

En una prueba local del espacio de búsqueda con inventario público y medios de Mininco, en ambos navegadores se observaron por orden 3 fotos de Fruteria Primor, 4 de Hostería Gustito, 3 de Supermercado Aqui! y 3 de Ferretería El Clavito antes de regresar al inicio. La prueba carousel.mjs también verifica una secuencia de cinco imágenes en un catálogo aislado, incluido el cambio al siguiente anunciante. El instalador genera los dos cambios de aplicación en src/local-card.jsx y src/public-ad-allocation.ts. Conservar 1798336921798 para revertir el código sin tocar registros ni medios.

## Carrusel anterior sobre la versión 1798331944789

La versión anterior precargaba todas las fotos y desmontaba la visible antes de decodificar la siguiente. El fundido empezaba sobre el fondo vacío. Al cambiar de anunciante también se perdía el elemento preparado.

- src/local-card.jsx conserva la imagen visible mientras prepara la siguiente, descarta resultados tardíos y evita precargas de galerías fuera de pantalla. La vista ampliada es manual. La rotación de fotos se suspende al abrir el detalle. La precarga especulativa se omite con ahorro de datos o movimiento reducido.
- src/local-ad.css superpone las dos imágenes durante 220 ms con los controles fuera de la animación.
- src/public-ad-allocation.ts reutiliza la selección territorial del próximo turno para anticipar portada y marca. El límite compartido es de ocho imágenes preparadas por veinte segundos. Se mantienen los turnos de 12 segundos y los intervalos de foto de 7,5 segundos. No se registran impresiones al precargar.

Ejecutar en una copia privada instalada con Playwright y tres imágenes WebP locales autorizadas. Para comparar la versión anterior añadir el argumento baseline al ejecutar sobre la copia de origen.

```sh
node carousel.mjs /ruta/copia /ruta/1.webp /ruta/2.webp /ruta/3.webp
```

Pruebas aisladas en Chromium y WebKit con 40 tarjetas de cinco fotos, una visible. Antes se iniciaron 200 solicitudes con movimiento reducido. Después se inició una con movimiento reducido y dos con rotación. El ensayo usa URLs distintas y respuestas locales, retrasa una imagen 950 ms, cambia la selección durante la espera, devuelve un 404 y prueba el detalle. No mide el tráfico de todos los usuarios del sitio.

Con una copia del inventario público de Mininco y las imágenes públicas, se muestreó el elemento visible con requestAnimationFrame durante 50 segundos por navegador en un espacio de búsqueda. Cuatro cambios de anunciante por navegador sin cuadros muestreados sin portada después de la carga inicial. En conexiones que no alcancen a preparar la próxima campaña puede haber espera inicial. No se conserva la foto de una empresa bajo el nombre de otra.

Compilación Vite y pruebas del paquete correctas. La comprobación TypeScript global de la copia local sigue generando los mismos diagnósticos que la versión de origen, incluida la falta de declaraciones del SDK local. Para revertir, restaurar el código de 1798331944789 sin operaciones sobre registros ni almacenamiento.

## Solicitud pública en tres pasos

1. Tu negocio. Nombre, categoría, mensaje y ubicación. Descripción, productos, dirección, cobertura y horarios se despliegan a petición. La zona sigue la ubicación hasta que se elige una cobertura diferente.
2. Contacto y fotos. Los datos privados se separan de los públicos opcionales. Se pueden añadir imágenes, WhatsApp autorizado, teléfono y sitio web.
3. Revisa y envía. La ficha comparte el componente público. Sin descripción adicional se guarda el mensaje como detalle por compatibilidad y se muestra una sola vez.

La edición administrativa conserva las ocho secciones. Espacios y secciones quedan en administración. Para nuevas solicitudes se conservan los valores iniciales de inicio y búsqueda. Los borradores con selecciones anteriores válidas mantienen su configuración.

Verificación local con compilación, 50 controles del modelo, 14 de servicio y solicitudes aisladas en Chromium y WebKit en seis anchos de 320 a 768 px. Flujo de recepción, revisión, aprobación, edición y lectura con almacenamiento de prueba. Sin escrituras en producción. Para actualizar desde 1798328107733 comparar únicamente src/local-editor.jsx, src/local-card.jsx, src/local-ad.css y tests/tests.json. Conservar la versión anterior para reversión de código sin restaurar tablas.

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

## Segunda corrección 1798328107733

Se elimina el rechazo por repetición de dígitos no nulos en móviles chilenos. Se mantiene el consentimiento explícito y se evita reactivar contactos heredados sin revisión. La validación de formato no acredita titularidad ni cuenta activa. Al ingresar días sin horas se ofrece copiar los intervalos completos del primer día a otros marcados sin datos. Los horarios parciales quedan protegidos y la vista previa no muestra guiones vacíos. El logotipo tiene altura reservada junto a las fotos.

Pruebas aisladas de la nueva combinación de logo, foto, días con horas replicadas y WhatsApp con dígitos repetidos en Chromium y WebKit a 320, 390 y 768 px. Pasaron 50 comprobaciones de modelo y 14 de servicio. La versión de reversión es 1798324630824.

## Formulario y galerías 1798324630824

En esa versión, la solicitud pública avanzaba en cinco pasos. Borradores agrupa guardar, recuperar y eliminar en el dispositivo. La ayuda se abre con el signo de interrogación de cada campo. La administración conserva su edición completa.

WhatsApp es optativo. Se muestra el número normalizado antes de autorizar. Al cambiar de número se vuelve a pedir autorización. Modificar únicamente espacios o separadores conserva la decisión. Se admiten números móviles chilenos con 9, 09, 569, +56 9 o 0056 9 y formatos internacionales con +. No se confirma la titularidad ni la existencia de una cuenta mediante el formato.

Las tarjetas con marca única comparten el corte curvo de las fotos. La galería de detalle conserva una proporción estable. Se probó el cambio entre tres fotografías en ambos motores de navegador. Se incorporó una ruta de lectura alternativa si la decodificación de una foto local falla.

Se ejecutaron 48 controles de modelo y 14 de servicio aislados, compilación, revisión visual en seis anchos y envíos sin escritura real en Chromium y WebKit a 320, 390 y 768 píxeles. Para revertir esta actualización, la versión de código anterior es 1798315680416. No restaurar tablas de datos.

## Verificación anterior de 1798315680416

- Instalación sobre copia del origen, compilación Vite y scripts previos correctos. AppDeploy rechazó inicialmente una referencia a hasGallery antes de publicar. Se eliminó en el estado vacío y pasó la validación.
- 39 controles de modelo y 14 de servicio con almacenamiento aislado. Prueba adicional con entrada del formulario, borrador, imagen, revisión, doble aprobación idempotente, edición y lectura de inventario con sustitutos locales de base y almacenamiento.
- Chromium y WebKit en 320, 360, 390, 430, 592 y 768 px. Tarjeta de referencia 549 × 345 con área fotográfica de 324 px de ancho. Se usaron medios públicos en la comprobación local. No hubo pruebas en dispositivos físicos.
- Lectura del dominio oficial en 390 px, Collipulli y Mininco, ambas campañas y detalle. Frutero tiene número repetitivo no válido y el botón se oculta. Ferretería conserva su enlace comercial existente. No se envían mensajes de prueba. Los dos adaptadores de lectura se limitan a creatividades públicas identificadas y se desactivan al guardar el nuevo modelo. No hubo modificaciones de registros de anunciantes.
- No se probó escritura en el almacenamiento de producción. Mantener la versión 1798311831172 para reversión de código, preservar registros y objetos nuevos.
