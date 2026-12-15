# Trabajo Cerca · Procedimiento único de puesta en marcha

**GO condicionado para instalar en sombra privada. Evaluación sin iniciar. Publicación deshabilitada.** Versión de servicio 2c5daeab8efb851b544a2491da0788734ee8edc0 en reengineering/core-v2. El lanzador prepara el paquete ya probado. La única base operativa es SQLite. No copiar al host bases, acuses, secretos ni historiales del laboratorio.

## 1. Intervención única del propietario

Responder en una sola ocasión indicando las decisiones, sin claves, tokens, archivos PEM ni contraseñas. Las siguientes autorizaciones son separables. Lo que se deje pendiente seguirá deshabilitado.

- [ ] Autorizar una instancia Lightsail Linux x86-64 en la cuenta y región aprobadas (referencia us-east-1), tarifa base USD 12/mes. Indicar si USD 13 antes de impuestos es objetivo o límite estricto. Aprobar el destino de los datos, el responsable de pago y el canal de alertas. Si es un límite estricto, no contratar mientras el costo variable no esté cubierto.
- [ ] Designar un administrador de AWS o proporcionar acceso delegado temporal mediante un canal seguro. Autorizar creación de una instancia, IP estática asociada, reglas de red, copias, consulta de facturación y alarmas únicamente para el piloto. El propietario mantiene MFA y control de facturación. Alternativa: el propietario crea el host siguiendo el paso 2 y habilita una cuenta SSH temporal con sudo mediante clave pública del operador.
- [ ] Indicar subdominio, operador de DNS, orígenes de red permitidos, responsable de avisos y almacenamiento externo cifrado. Autorizar validación DNS del certificado y política de retención. Confirmar si ya existen dominio y almacenamiento sin cargo adicional.
- [ ] Designar responsables de A/B/C/D, ChatGPT y Gemini. Autorizar lectura de salidas oficiales, acceso mínimo a repositorios y cortes agregados de BI. Depositar secretos directamente en el gestor privado correspondiente. Entregar identificadores de lotes D fallidos, sin datos personales, y ubicación protegida de sus respuestas y recibos.
- [ ] Resolver expresamente si se autoriza una copia aislada de v99, el costo máximo y el posterior enlace de salidas oficiales de solo lectura. Sin permiso de AppDeploy, usar únicamente emisores externos ya autorizados. La autorización de AWS por sí sola no autoriza modificar la aplicación. Ninguna casilla permite publicar en el catálogo.

**Ejecución técnica delegable a Codex** con entorno y accesos disponibles: verificar archivos, preparar servidor, instalar, probar TLS y recuperación, configurar emisores y cortes permitidos, revisar acuses y emitir informes. Sin acceso delegado el administrador ejecuta los comandos. No se requiere que el propietario mantenga abierto su equipo. No hay agente de chat supervisando el host.

## 2. Crear el servidor después de la autorización

En Lightsail elegir Create instance, región aprobada, Linux/Unix, OS Only, Ubuntu 24.04 LTS AMD64, plan con IPv4, 2 vCPU, 2 GB, 60 GB SSD y 3 TB. Nombre tc-core-shadow-01. Seleccionar la clave pública del operador. Antes de crear, verificar la tarifa en la consola y la residencia de los datos. No habilitar extras, balanceador ni bases administradas. Asociar una IP estática a la instancia. En Networking restringir SSH 22 a la IP administrativa, eliminar entradas públicas innecesarias y dejar 443 cerrado hasta el paso 4. Aplicar también a IPv6. Nunca abrir 18080, 8080 o Docker. Verificar huella SSH desde canal independiente. Usar SSH por llave y comprobar una segunda sesión antes de restringir acceso. Activar actualizaciones de seguridad y sincronización horaria.

[Tarifas AWS](https://aws.amazon.com/lightsail/pricing/) comprobadas el 15-12-2026 UTC. USD 12 + 20 GB facturables de instantáneas × USD 0,05/GB-mes = USD 13 estimados. Cada 10 GB adicionales son USD 0,50/mes. El tamaño facturable depende de bloques y cambios. No incluye dominio, excesos, impuestos, créditos de IA, AppDeploy o almacenamiento externo adicional. Una IP estática desasociada puede generar cargos. Configurar presupuesto mensual con alertas de consumo real al 80% y 100% y previsto al 100%, verificando costo de las alertas. Revisar Billing a diario. El presupuesto no corta el gasto. No escalar ni contratar extras automáticamente.

En el host nuevo dedicado, manteniendo cerrado el acceso web

```sh
sudo apt-get update
sudo apt-get install -y python3 docker.io docker-compose-v2 nginx openssl curl ca-certificates
sudo systemctl enable --now docker nginx
docker compose version
uname -m
timedatectl show -p NTPSynchronized
df -h /opt
```

Exigir x86_64, reloj sincronizado y 8 GiB libres como mínimo para la instalación. La VM de referencia debe tener el disco de 60 GB. No usar Docker rootless para esta puesta en marcha. Si Ubuntu no ofrece Compose v2, utilizar [Docker Engine con el plugin oficial](https://docs.docker.com/engine/install/ubuntu/) en lugar de mezclar repositorios.

## 3. Verificar e instalar

El kit contiene launch.py y Servidor-TC.zip. El segundo archivo conserva la imagen comprimida original. Se excluyeron REVISION-311.json y todo elemento que el instalador no necesita. Conservar el original de Orden 3 en custodia privada. Si se desea regenerar el ZIP de servidor desde el original, ejecutar localmente con Python 3.11 o posterior, en carpeta nueva

```sh
python3 -I launch.py Trabajo-Cerca-Orden3.zip --prepare Servidor-TC.zip
```

Huellas SHA256 verificadas

| Elemento | SHA256 |
|---|---|
| Original de 165126023 bytes | e76337833c98368211c58f7f8bc37ee07fe985a4c8aa1d65540c910e3d35b8a2 |
| Servidor-TC.zip incluido | 98ad5656c006faf2382a1a1d33201c09447c00abf775961a007dbf8bbf1ec587 |
| launch.py | 6630c588a217a622b4c00918aa624295b009ab5b7df68f75037a84811dbc81e6 |
| tc-core-pilot3.tar.gz | 32127da4e3b3e1ea54f311f3a7624cecc404ced4c299c9bd9fd81cdb8455938e |
| Imagen Docker tc-core:pilot3 | 54cf8dca31bcb48b64aac2d89decb84385e401da2841a14cdf4382de8dccd5f4 |

Para archivos regenerados, el lanzador verifica cada componente y el manifiesto. Comparar las huellas con el procedimiento registrado en GitHub antes de ejecutar. Desde el equipo de administración, sustituir HOST por la IP comprobada

```sh
python3 -I launch.py Servidor-TC.zip
scp launch.py Servidor-TC.zip ubuntu@HOST:
ssh ubuntu@HOST
```

En el servidor, desde el directorio de recepción

```sh
echo '6630c588a217a622b4c00918aa624295b009ab5b7df68f75037a84811dbc81e6  launch.py' | sha256sum -c - &&
python3 -I launch.py Servidor-TC.zip &&
sudo python3 -I launch.py Servidor-TC.zip --install
cd /opt/trabajo-cerca
sudo deploy/pilot.sh check
sudo deploy/pilot.sh report
sudo systemctl status tc-watch.timer --no-pager
```

Detenerse si falla cualquier paso. El lanzador solo acepta instalación inicial, valida sello, arquitectura, imagen y recursos, usa el instalador offline, comprueba volumen sin entradas, cero envíos, modo sombra, TC_READS=off y límite efectivo de 1468006400 bytes, crea copia inicial y habilita el timer. Detiene el servicio si falla una comprobación posterior al arranque. Ante instalación parcial, preservar archivos y revisar antes de recuperar. No borrar volúmenes ni repetir --install. El seguimiento de salud empieza al instalar. **El contador de siete días permanece detenido.**

## 4. Seguridad y recuperación inicial

Crear registro A del subdominio hacia la IP estática. No crear AAAA salvo protección IPv6 equivalente. Usar certificado público con renovación por DNS-01. El administrador instala fullchain.pem y privkey.pem bajo /etc/trabajo-cerca, directorio 0700, clave 0600. Configurar renovación con prueba y recarga de nginx. Sustituir el nombre de ejemplo

```sh
sudo deploy/pilot.sh tls core.ejemplo.cl
sudo nginx -t
sudo deploy/pilot.sh backup
```

Abrir 443 solo a emisores y administración autorizados. Verificar certificado y nombre desde un origen permitido. GET /api/admin/core-v2/metrics sin credencial debe dar 403. /health queda interno. Si no hay IP de salida estable, mantener el cierre hasta contar con una vía privada aprobada. Las claves se crean en /etc/trabajo-cerca/keys.json. Distribuir solo una clave por rol mediante el gestor privado. Jamás copiarlas a GitHub, terminales con registro de sesión, capturas, chats o navegador. Rotar por rol y recrear el contenedor tras cambiar el archivo.

Copia diaria en volumen local /backup. Registrar el nombre y checksum impresos por backup. Pedir al administrador que copie el .db y su .sha256 desde /backup dentro del contenedor, junto con /data/documents y /data/review, al destino externo cifrado autorizado. Usar un trabajo diario con permisos de escritura limitados, comprobar hash después de recuperar y custodiar las claves por separado. Validar presupuesto y retención antes de programar instantáneas Lightsail. Una copia local no cubre la pérdida del host. Comprobar restauración desde el destino externo antes de admitir tráfico. No considerar esta transferencia habilitada hasta comprobar el primer respaldo fuera de la VM.

## 5. Conectar productores sin repetir búsquedas

Asignar la clave del motor solo a su responsable. POST /v2/input/{motor} con Bearer y JSON con run estable e items, 1–100 filas y máximo 2 MB. GET /v2/status/{motor}?run=ID con la misma clave hasta processed o review. Repetir idéntica carga ante estado incierto, sin crear otro run. Almacenar en custodia privada el ID de ejecución original, fecha, huella, acuse final, identidad, resultado, error si aplica y métrica. Comprobar la repetición sin duplicados. Un 200 con queued es admisión. No usar resultados antiguos como prueba de emisión continua.

| Motor | Salida y acción de conexión tras permiso | Comprobación necesaria |
|---|---|---|
| A | backend/free-public-sources.ts, bcHandoff en collect-direct. Transferir URL y fuente al finalizar la lectura ya realizada. | Corrida original, fuente, referencia y paso a cola. |
| B | backend/shadow-pdf.ts y motor-b-independent.ts. PUT /v2/document/{sha256} con clave B y bytes originales PDF, JPEG o PNG de hasta 8 MiB. Luego POST con url, kind, authorized=true, status=200 y document_sha256. | Hash, estado final, lectura útil o causa de revisión. OCR serial, máximo 15 páginas en la ruta de respaldo. |
| C | backend/fast-bc-html.ts y motor-c-independent.ts. Enviar url, html y status de la ficha recuperada. | Verificar que C progresa aunque B tenga documentos en espera. No duplicar fast-bc-documents. |
| D | .github/workflows/motor-d-territorial-daily.yml y motor-d-reviewed-handoff.yml, backend/motor-d-auto-import.ts. Reutilizar salida aprobada y validar contra parse de chatgpt-direct-import.ts antes de importar. | Retener lote inválido, registrar batch_id y causa, continuar con el siguiente. Preservar 92 retenciones. No reintentar un 400 a ciegas ni crear recibos. |
| CHATGPT | Recuperar al responsable del productor original y su calendario. Último lote conocido 01-12-2026. Validar una salida nueva mediante automation/chatgpt_extraction_contract.py y stage_chatgpt_handoff.py en directorio privado. Enviar solo una copia a sombra con url_original, empresa, cargo, comunas y fecha_publicacion. | Exigir registro de corrida incluso si no hay ofertas. chatgpt-independent-publisher-qa.yml solo valida. No escribir en índices oficiales ni efectuar generaciones pagadas. |
| GEMINI | backend/motor-gemini-github-pull.ts. Sustituir dependencia compartida por TC_GEMINI_CONTENTS_READ, solo Contents read y Metadata read en mrvvergara-afk/motor-rastreo-gemini. | Desde el emisor autorizado consultar GET https://api.github.com/repos/mrvvergara-afk/motor-rastreo-gemini/contents/output/trabajo_cerca_review_queue_v2.json?ref=main. Exigir 200, SHA, esquema, fecha vigente, entrega y acuse. Ante 401 revisar validez y rotación. Ante 403 revisar permisos, SSO y límites. No ampliar acceso a otros repositorios. |

En v99 la preparación del enlace se encuentra en core_v2/runtime/overlay.py y deploy/forward.ts del repositorio. TC_SHADOW_ORIGIN, TC_INPUT_A, TC_INPUT_B, TC_INPUT_C, TC_INPUT_D, TC_INPUT_CHATGPT y TC_INPUT_GEMINI se cargan únicamente tras autorización. Mantener ausente TC_BRIDGE_KEY. No instalar el parche de escritura en sombra. El cron verify-publish también publica en el sistema antiguo. No ejecutarlo manualmente para verificar shadow. Sin contrato SDK completo y ensayo autorizado no se activa el parche. Los 5 lotes D rechazados de 44 reproducen una ruta de error, sin atribución definitiva de los 400 oficiales. Confirmar 6/6 solo con pruebas nuevas de cada origen.

## 6. Apartado 26 y territorio

El administrador suministra cortes mínimos y autorizados según core_v2/runtime/v99.ts y runtime/inbox.ts. Usar sudo deploy/pilot.sh export < corte.json con source, seq, at UTC en segundos, records y completeStock. Para authorized_audience solo users y navigation agregados. Proteger los archivos de corte. staged no garantiza proyección. Comprobar cursor, huella, fecha de origen y no duplicación al repetir secuencia. No importar datos de laboratorio al volumen oficial.

Contrastar SQLite, eventos, API privada con rol metrics, Administración, Ejecutivo y lectura pública permitida en ventanas 24h, 48h, 7d, 30d y all. GET /api/admin/core-v2/metrics?window=24h&history=0. Verificar fórmula, denominador, fecha y fuente por indicador. Cobertura útil sobre registradas, extracción sobre únicos, conversión visible sobre elegibles de la misma cohorte, colas y antigüedad, productividad, vencimientos, integridad, latencia, autonomía y conciliación. Conciliar también los seis motores, fuente, comuna, disponibilidad, CPU, memoria, disco, tráfico, reinicios, copias, costos medidos, campañas, anuncios, notificaciones y audiencia autorizada. No sustituir faltantes por cero. El presupuesto es estimación. El proxy oficial rechaza sombra. Comparar primero en vistas privadas aisladas y documentar cada diferencia. No atribuir visibilidad de catálogo antiguo a envíos del piloto. Sin conexión real y conciliación de indicadores críticos, P26 sigue abierto.

Mantener una fila de evidencia por Angol, Collipulli, Renaico, Nacimiento, Mulchén, Victoria, Ercilla, Lumaco, Los Sauces, Purén, Traiguén, Negrete. Priorizar 24/48 h. Verificar original, fecha, empleador, cargo, lugar explícito, vigencia, postulación, identidad, lote anterior y duplicados. Ensayar recepción, detalle visible y conciliación únicamente en destino aislado y volumen separado mediante core_v2.accept_real del checkout. No alterar TC_MODE en la VM. Las dos pruebas previas de Victoria del 10 de diciembre no cubren la ventana reciente. Los Ángeles y Temuco quedan fuera del denominador. Registrar ausencia de evidencia sin inventar cuotas.

## 7. Inicio, interrupción y reversión

T0 solo cuando exista una primera entrada oficial nueva con origen, procesamiento final y métrica trazables, copia externa restaurable y vigilancia activa. Registrar T0 UTC, hash de versión y corte basal. Antes de T0, estado instalado sin evaluación. Controlar cada día durante 168 horas. Guardar report, estado del timer, logs de alertas y conciliación de la misma cohorte. report cubre siete días móviles. No sumar cortes solapados ni contar tiempo previo. Usar fechas de eventos para excluir datos anteriores. Un emisor sin actividad acreditada permanece pendiente. Un período sin datos no certifica autonomía.

Revisar sudo journalctl -u tc-watch.service y un monitor externo independiente. Alerta por memoria desde 1200 MiB, CPU superior a 180% de un núcleo, disco desde 75%, copia ausente o mayor de 25 horas y telemetría atrasada. Evaluar 4 GB solo si la presión persiste 15 minutos u ocurre OOM, con nueva autorización. Interrumpir por envío desde sombra, credenciales expuestas, pérdida de datos, repetición de rastreos, incoherencia crítica o superación presupuestaria prevista. Cerrar ingreso 443, suspender únicamente reenvíos del piloto, guardar evidencia y ejecutar sudo deploy/pilot.sh stop. Detener una instancia no elimina la facturación. No destruirla ni borrar datos sin autorización.

Restauración en host con volumen backup disponible, después de recuperar la copia externa y verificar su huella

```sh
sudo deploy/pilot.sh stop
sudo env TC_STATE_VOLUME=tc-recovery-001 deploy/pilot.sh restore NOMBRE.db SHA256
sudo env TC_STATE_VOLUME=tc-recovery-001 deploy/pilot.sh start
sudo env TC_STATE_VOLUME=tc-recovery-001 deploy/pilot.sh report
```

Usar volumen nuevo y sustituir los marcadores. Restaurar anexos, mantener el mismo nombre de volumen en arranques posteriores y conservar el anterior. Conciliar antes de reabrir. Exigir cero eventos sent. El campo prepared es independiente. Reiniciar la observación estable tras una interrupción crítica. El cierre exige 168 horas verificables, 6/6 emisores, resultados territoriales y P26 conciliado. La autorización de migración y los siete días posteriores de certificación de autonomía son independientes.
