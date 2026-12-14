## Orden 2 · 2026-12-14 · [Registro vigente](ORDER2.md)

SQLite independiente como autoridad única. AppDeploy conserva interfaz y catálogo. GitHub solo conserva código y evidencia autorizada.

Lo que sigue es antecedente histórico.

Un coordinador local, transacciones SQLite con WAL y un escritor a la vez, eventos, entregas y conciliación independiente. Solo laboratorio.

## Contratos
Los lectores aportan anuncios con url, unit verificable, title, employer, town, published, deadline opcional, application y evidence. Las fechas civiles se interpretan en America/Santiago. Una fecha de cierre cubre todo el día. Las fechas con hora que el lector no normaliza requieren revisión. Una referencia transversal verificada permite identificar un anuncio en dos portales. El parecido textual requiere revisión. Para documentos multicargo se necesita identificar la unidad.

inputs.postings y shadow.extract → Store.add → jobs y observations → claim con token → process → delivery y events en la misma transacción → send con clave estable → recepción → reconcile → checks y notices. Las reservas predeterminadas duran 60 segundos, con hasta cinco intentos y espera creciente. El coordinador inputs.cycle depende de un importador idempotente y de un lector independiente inyectados. El importador recibe clave y oferta, devuelve id, receipt y public_id. El contrato paginado requiere snapshot, captured en segundos UTC, cursor, nextCursor, totalItems, complete y filas con id, identity, kind, workCommunes, active, verified y review. Se comprueban todas las entregas sin corte de 12. Los avisos son intenciones locales con enlace /?listing= y clave única. No existe emisor real V2.

scans registra inventario por ejecución, fuente y comuna. facts acepta agregados identificados, inputs separa los de sombra. Las ventanas deslizantes agrupan por primera admisión, las observaciones repetidas se atribuyen a sus motores sin sumar candidatos otra vez. Las métricas leen una transacción de consulta. events conserva huellas, causas y horas. El modelo conserva el último resultado por observación pública por consulta y la historia en checks. Una discrepancia actual puede coexistir con una visibilidad anterior. Para determinar visibilidad consultar el último control, no solo jobs.state.

service.service ofrece WSGI de solo lectura en /api/admin/core-v2/metrics. Se requiere un servicio privado TLS y secreto compartido de al menos 32 caracteres. Ambas copias del router exigen sesión y autorización administrativa y consultan CORE_V2_METRICS_ORIGIN y CORE_V2_METRICS_TOKEN. No se configuraron credenciales. El servicio local lab.py solo escucha en loopback y usa una sesión efímera. Los datos de prueba no son una fuente de indicadores.
