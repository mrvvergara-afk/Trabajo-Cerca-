# Ensayos móviles para la base AppDeploy oficial 1796332678704

No son un despliegue ni prueban la entrega en Android real. Descargar únicamente
por la lectura autorizada de código AppDeploy versión exacta, a una carpeta
temporal local: public/sw.js y la fuente correspondiente de backend/index.ts.
La huella del sw.js normalizado con salto final fue
6614175aafaf744f7ac2e9c630643e9fb38cb8ea28b75ed1b7abc0619704608d.

1. Ejecutar con Node moderno: `node v99-worker-test.cjs /ruta/sw.js`.
2. Ejecutar `node v99-notification-sweep-test.cjs /ruta/backend/index.ts`
   sobre la fuente exacta que contenga runNotificationSweep. En el ensayo se usó
   el extracto exacto de esa función, y se simularon base, envío y reloj.
3. Revisar y aplicar `v99-mobile-notification-tag.patch` solo a una copia de la
   base corroborada. No aplicar sobre el staging histórico de GitHub. Verificar:
   `node v99-mobile-candidate-test.cjs /ruta/worker-parcheado.js`.

Resultado offline: 4 pasos del worker vigente pasan; dos casos normales del
barrido pasan y se reproduce un duplicado si el proveedor acepta y falla el
guardado del recibo. El parche reusa una etiqueta por ficha o grupo, preserva
reintentos y permite reemplazar un aviso idéntico que siga visible, sin mezclar
fichas distintas; 7 pasos pasan. No promete evitar una repetición si el primer
aviso ya fue descartado ni garantiza que el proveedor envíe exactamente una vez.
La entrega, toque y comportamiento con señal débil deben comprobarse en dos
teléfonos físicos bajo cuentas de prueba antes de anunciar alertas.
