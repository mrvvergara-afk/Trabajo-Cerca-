# Trabajo Cerca | puerta móvil del GO

Base inspeccionada: AppDeploy oficial trabajo-cerca-laboratorio-3ojgro, snapshot 1796332678704 (v99). Evidencia local sin modificar AppDeploy, sin permisos nuevos, sin enviar notificaciones. No confundir esta base con las copias antiguas de GitHub.

## Resultados objetivos

- Worker exacto v99: 4 escenarios simulados pasan. Una alerta individual lleva a la ficha con la app cerrada; con la app abierta, la navega y enfoca; una URL ajena no sale de la app; una caída de iconos opcionales no impide instalar el worker.
- Barrido exacto v99: no avisa por una oferta ya presente al activar; avisa una sola vez entre dos ejecuciones normales. Riesgo reproducido al fallar el guardado del cursor después de que el proveedor acepta el envío: la ejecución siguiente puede reenviar.
- Propuesta de mitigación local: para las alertas de ofertas, identificar siempre la notificación de la misma ficha o lote con la misma etiqueta de notificación, aunque cambie el ID del proveedor. Reemplaza la alerta que aún está visible en ese teléfono. No garantiza que nunca vuelva a aparecer si la alerta se descartó ni confirma que el proveedor entregó los mensajes. No desactiva los reintentos.
- Manifiesto v99 inspeccionado: modo standalone, inicio estable y PNG declarados de 192 y 512 px, incluido icono maskable. No sustituye la instalación física ni verifica lo que recibe un dispositivo desde la CDN.

## Aceptación física, en QA autorizada

Anotar snapshot, fecha/hora Chile, versión Android y del navegador; mantener dos dispositivos de prueba, al menos uno con instalación limpia y otro actualizando una instalación previa. No usar cuentas ni suscripciones públicas para generar un evento de prueba.

1. Abrir en web móvil y desde el icono instalado. Comprobar marca e icono; en red lenta y sin red, la app no debe quedar pegada y debe distinguir una carga pendiente de un catálogo sin resultados. Recuperar conexión: aparecen avisos sin reinstalar.
2. Activar alertas con un histórico de avisos que coincidan con la comuna elegida. Confirmar durante dos barridos que ningún aviso anterior se reenvía. Registrar cantidad, última fecha y tiempos.
3. Hacer visible una oferta de QA con ID nuevo, activa, verificada y de la comuna seleccionada. Sin tocar «Probar aviso», observar una alerta por equipo. Tocarla: la app abre exactamente la ficha del ID; probar con app cerrada en un teléfono y abierta en el otro.
4. Repetir el barrido sin cambiar la oferta y luego con un cambio que no crea un aviso nuevo. Cada dispositivo debe mantener cero alertas adicionales. Comprobar también que una comuna distinta o una oferta vencida no dispara la alerta.
5. Registrar la confirmación real del dispositivo, no solo el contador del servidor. Si falla alguna condición, no anunciar la función como lista. Para piloto sin alertas, primero evidenciar que pueden quedar fuera sin afectar el catálogo ni ocultar el aviso al equipo.

Pruebas locales: Node 24, ejecutar los tres .cjs con sus archivos .js/.ts respectivos. No autoriza promoción de la candidata ni sustituye las pruebas de aceptación.
