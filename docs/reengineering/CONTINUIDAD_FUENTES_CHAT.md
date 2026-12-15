# Continuidad de fuentes — ChatGPT — 15 diciembre 2026

Base 7d08b7badb615147ee77035af934f3a10789bb80. Rama independiente para no interferir con cambios sin guardar de Codex. La rama reengineering/core-v2 permanece intacta.

## Corrección INDAP
El filtro de deploy/sources.json para los concursos PRODESAL/PDTI requiere el nombre territorial dentro del slug. Los tres enlaces públicos siguientes no cumplen esa condición, aunque los títulos identifican las comunas:
- https://www.indap.gob.cl/concursos/concursos-de-equipos-tecnicos-prodesal-y-pdti/concurso-para-tecnicoa-agricola-del — Ercilla, técnico agrícola PDTI, postulación cerrada 24-07-2026.
- https://www.indap.gob.cl/concursos/concursos-de-equipos-tecnicos-prodesal-y-pdti/concurso-para-profesional-del-area — Ercilla, jefe técnico PDTI, postulación cerrada 24-07-2026.
- https://www.indap.gob.cl/concursos/concursos-de-equipos-tecnicos-prodesal-y-pdti/profesional-pdti-para-la-comuna-de — Collipulli, profesional PDTI, apertura 31-08-2026; cierre no acreditado en el texto consultado.

Se agrega un filtro complementario por título en el listado oficial, limitado al mismo host HTTPS, categoría, términos de empleo y localidades objetivo. No modifica criterios de vigencia ni autoriza publicación. Dos pruebas unitarias locales del nuevo helper: tres casos positivos basados en títulos y URL reales y cinco negativos sintéticos; todas aprobadas. No se ejecutó la suite completa ni un rastreo integral. Pendiente comprobar el HTML del listado y su enlace exacto en el ejecutor, extracción de fichas y bases.

## BNE y continuidad Codex
La captura del usuario informa cinco fichas completas fuera del territorio y tres fichas Trabajando.cl en revisión. No se recuperó su implementación ni el HTML privado de su sesión. La rama base todavía contiene el lector de tarjetas BNE y la ruta antigua /ofertas; se comprobó públicamente https://www.bne.cl/buscar-empleo como página de búsqueda. Falta verificar esquema y acceso autorizado de las fichas en ejecución antes de modificar el lector. No se reemplaza a ciegas la ruta.

Sin despliegue, gastos AWS, cambios de main, escrituras en el catálogo ni alteración de AppDeploy. Mantener suspendida la publicación y el trabajo de infraestructura. Próximo paso: recuperar cambios no comprometidos de Codex si están disponibles y comparar los lectores, integrar el filtro INDAP tras prueba de regresión, desarrollar BNE y Trabajando.cl, seguir las fuentes municipales y empresariales de las 12 comunas y conectar P26. No considerar esta corrección como cierre funcional.
