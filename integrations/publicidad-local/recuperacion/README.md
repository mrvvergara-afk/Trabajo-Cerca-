# Trabajo Cerca · Recuperación de autopublicidad e ícono

El paquete se aplica a la fuente oficial de AppDeploy **1798375585575**. La rama solo incluye las diferencias de interfaz, pruebas y un emblema público. No incluye el árbol privado, credenciales, datos de clientes ni instrucciones de despliegue automático.

- En búsqueda, listado y destacado se utiliza la misma tarjeta que en la publicidad comercial. Las opciones proceden del conjunto de campañas elegibles. Cada acción y evento conserva la campaña y creatividad visibles. Se preservan las ediciones administrativas, las retiradas y las reservas comerciales.
- El formulario usa una variante informativa sin acción. Se mantiene la exclusión del formulario de perfil.
- El manifiesto ofrece PNG de 192 y 512 y un PNG adaptable de 512. Los tres, el favicon y el acceso de Apple usan el emblema con margen. El logotipo de la cabecera permanece intacto. Edge puede añadir su insignia y conservar accesos antiguos.
- El sitio actual mantiene su versión hasta que se complete la validación privada. Nunca promover una vista previa anterior.

## Ensamblaje privado

Usar Node 22.12 o posterior. Verificar la revisión activa y el sourceDigest de cambios.json. Exportar la fuente completa a un directorio privado fuera de Git. El primer comando contrasta las huellas y solo lee. El segundo genera una copia privada en una carpeta nueva y conserva la original.

```sh
node ensamblar.mjs /privado/base 1798375585575
node ensamblar.mjs /privado/base 1798375585575 /privado/candidata
cd /privado/candidata
npm ci
npm run build
```

Si la exportación carece de lockfile, instalar las dependencias del snapshot con npm install en la copia privada. El SDK y las dependencias de la plataforma deben estar disponibles. No usar la rama pública como destino de la copia. La suma de cada archivo normaliza CRLF y el salto final. El JSON de pruebas se contrasta como estructura serializada.

## Verificación

El ensayo visual público usa la tarjeta y los cambios reales, seis fotos fijadas por revisión y sustitutos locales de las dependencias privadas. No certifica por sí solo la aplicación. El ejecutor visual requiere Vite 8, Preact, React, lucide-react, @resvg/resvg-js y Playwright con Chromium y WebKit. Ejecutar desde esta carpeta con `node visual.mjs /ruta/a/house-ads/public/resources` sobre los recursos de la revisión c445112b9cdb78adfce9d8065e32411c4f412c4b. Las capturas quedan en capturas/.

En la copia completa comprobar la selección territorial, el orden de prioridad, las fotos originales con red lenta y sin red, el movimiento reducido, la pausa, el formulario sin envío, las acciones de los seis mensajes, los anuncios comerciales y el consentimiento de métricas. Comprobar catálogo, navegación, inicio de sesión, PWA instalada y acceso directo de Edge por separado. La verificación física de Huawei requiere un acceso nuevo y otro previo. Si se detecta una diferencia, detener la publicación. Mantener el snapshot original y comprobar que puede restaurarse como versión de código sin cambiar datos.
