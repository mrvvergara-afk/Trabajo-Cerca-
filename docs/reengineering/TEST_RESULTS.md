# Pruebas reproducibles

Desde la raíz del checkout. Python 3.12 con requirements-test.txt, Node 24, Chromium, pdftotext, Tesseract con inglés y DejaVu Sans. El archivo Gemini es una copia histórica externa. No incluirlo ni subir bases al repositorio.

~~~bash
WORK=$(mktemp -d)
python -m venv "$WORK/venv"
. "$WORK/venv/bin/activate"
python -m pip install -r core_v2/requirements-test.txt
cp core_v2/package.json "$WORK/"
npm install --prefix "$WORK"
git init -q "$WORK/gemini"
git -C "$WORK/gemini" fetch --depth 1 https://github.com/mrvvergara-afk/motor-rastreo-gemini.git e7fa9aa862a6202a8e1c0c48e85525f47fe58d80
git -C "$WORK/gemini" show FETCH_HEAD:output/trabajo_cerca_review_queue_v2.json > "$WORK/input.json"
NODE_PATH="$WORK/node_modules" bash core_v2/verify.sh "$WORK/input.json"
~~~

La ejecución verificada empleó las herramientas disponibles y dependencias temporales externas. Resultado en verification.txt. Se corrigieron fallos iniciales de dependencias, repetición idéntica frente a observación adicional, identidad nativa, confirmación sin review explícito y reenvío de lotes históricos. Se validaron 20 pruebas V2, 35 pruebas de compatibilidad, dos pruebas Node de políticas, el contrato ejecutivo anterior, las dos rutas con dependencias simuladas, tipos de las vistas nuevas y compilación sintáctica de los cuatro puntos de integración. La prueba de Chromium monta CoreMetrics en sus dos vistas sobre la base restaurada, sin suplantar autenticación de AppDeploy. No se ejecutó la aplicación oficial.
