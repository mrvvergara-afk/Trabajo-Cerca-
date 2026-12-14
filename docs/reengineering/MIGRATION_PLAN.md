## Orden 2 · 2026-12-14 · [Registro vigente](ORDER2.md)

Migración suspendida. Aplicar el procedimiento de ORDER2.md con un solo publicador.

Lo que sigue es antecedente histórico.

# Migración futura
1. Registrar SHA, versión oficial, esquemas, inventario de escritores, marca de agua y hashes. Probar copia y restauración del destino sin tráfico. Confirmar que el almacenamiento elegido permite exclusión y transacciones. SQLite de laboratorio no implica soporte de AppDeploy.
2. Mantener histórico separado. Importar con claves estables, preservar recibos desconocidos como pendientes y comprobar sumas por fuente. Validar roles, expiración, tamaño del informe y ventana de frescura. Evitar duplicar eventos entre V1 y V2.
3. Ejecutar sombra continua con el mismo ingreso. Contrastar cohortes, faltantes, duplicación, latencia, antigüedad y costos. Revisar cada discrepancia de territorio. Exigir los seis planos de aceptación, sin inferir visibilidad desde el espejo.
4. Solo después de autorización de producción, aislar un grupo de fuentes. Deshabilitar el escritor previo para esas claves y habilitar el nuevo con exclusión verificable. Mantener avisos en pausa durante reconciliación. Avanzar por grupos tras aceptación. Cualquier incidente crítico activa ROLLBACK_PLAN.md.
5. Medir siete días consecutivos reales después de migrar. Retirar rutas previas únicamente al acreditar paridad.
