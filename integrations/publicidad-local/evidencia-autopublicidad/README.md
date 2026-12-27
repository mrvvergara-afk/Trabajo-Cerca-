# Trabajo Cerca · Autopublicidad e ícono de instalación

**Ensayo aislado del 27 de diciembre de 2026** sobre el [paquete 3a2c2cd9](https://github.com/mrvvergara-afk/Trabajo-Cerca-/commit/3a2c2cd910fe66f7a85b56afa2c69832b6abff7e) preparado para el snapshot oficial 1798375585575. [Ejecución de GitHub Actions](https://github.com/mrvvergara-afk/Trabajo-Cerca-/actions/runs/52169092953).

## Vista móvil con movimiento habilitado

![Tarjeta en pantalla de 390 px con control de pausa](./tarjeta-auto.jpg)

## Movimiento reducido

![Pantalla de 320 px](./tarjeta-320.jpg)
![Pantalla de 390 px](./tarjeta-390.jpg)

## Vista de tablet

![Pantalla de 768 px](./tarjeta-768.jpg)

## Emblema con margen

![Renderizado del emblema de 192 px](./icono-192.png)

Se verificaron los píxeles exteriores al círculo seguro en 192 y 512 px. El resultado representa el recurso generado antes de las modificaciones del lanzador. La insignia de Edge y el comportamiento de accesos ya instalados requieren verificación en el dispositivo.

## Qué se comprobó

- Compilación con Vite 8 de la tarjeta pública y los cambios de presentación ensamblados en un entorno de prueba. No se descargó la aplicación privada en el ejecutor público.
- Seis mensajes por seis anchos de pantalla (320, 360, 390, 430, 768 y 1280 px) en Chromium y WebKit. Las 72 combinaciones superaron las comprobaciones de desbordamiento y de correspondencia entre la campaña y los parámetros de la acción.
- La pausa y la reanudación se ejecutaron con el control de rotación de la propuesta. Con movimiento reducido quedó disponible la navegación manual.
- Ambos navegadores decodificaron las seis fotografías directamente desde la revisión pública fijada. Las capturas emplean copias de esas mismas fotos. El nombre de localidad es un dato del ensayo.
- Se comprobaron por separado el mensaje editado, la retirada de imagen, la variante de formulario sin acción y la apertura del detalle comercial.
- La comprobación privada en memoria cotejó los 15 archivos de destino, la reserva comercial, la segmentación y la coherencia de manifiesto, HTML y service worker. Se mantuvieron los 78 escenarios declarados de la aplicación. No se ejecutaron los 78.

## Límites del ensayo

Los datos de inventario, las dependencias privadas y los destinos de las acciones del ensayo visual están aislados. Las capturas no demuestran entrega de eventos ni ejecución en producción. El bloqueo del ejecutor privado impidió compilar la aplicación íntegra y comprobar la instalación física. No se promovió la vista previa anterior. Sin publicación nueva.

Para repetir la validación y ensamblar una copia privada, consultar [el procedimiento y los controles de versión](../recuperacion/README.md).
