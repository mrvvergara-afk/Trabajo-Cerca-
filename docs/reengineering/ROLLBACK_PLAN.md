## Orden 2 · 2026-12-14 · [Registro vigente](ORDER2.md)

Restaurar en volumen nuevo y conciliar antes de reactivar. Ver procedimiento vigente en ORDER2.md.

Lo que sigue es antecedente histórico.

# Reversión
Ante doble entrega, pérdida de candidato, cruce territorial, discrepancia sin evidencia o indicadores críticos desconectados, detener nuevas entregas y notificaciones. Registrar versión, marca de agua y operaciones inciertas. Comprobar recibos y catálogo antes de repetir. Revocar la propiedad del escritor V2, recuperar el anterior únicamente para sus claves y validar cierres posteriores. Preservar todos los eventos. No sobreescribir la base viva desde una copia antigua.

En laboratorio, python -m core_v2.backup origen.db copia.db imprime SHA-256. Restaurar con python -m core_v2.backup copia.db restaurada.db SHA256. Rechaza destino existente y huella errónea. verify.sh comprueba claves externas y compara el volcado lógico completo. No aplica a producción sin adaptar y probar la persistencia real.
