#!/usr/bin/env bash
#
# Levanta MongoDB en Docker y ejecuta, en orden, todos los scripts de la Sección II.
# La salida de cada script queda guardada en ./evidencia para usarla como captura
# en el reporte en PDF.
#
set -euo pipefail

cd "$(dirname "$0")"
mkdir -p evidencia

echo "==> Levantando MongoDB 8 con Docker Compose"
# Si ya existe un contenedor con ese nombre (por ejemplo, de una ejecución
# anterior con 'docker run'), lo retiramos para evitar conflictos de nombre.
docker rm -f farmabajio-mongo >/dev/null 2>&1 || true
docker compose up -d

echo "==> Esperando a que MongoDB acepte conexiones"
listo=0
for _ in $(seq 1 60); do
  if docker exec farmabajio-mongo mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' >/dev/null 2>&1; then
    listo=1
    break
  fi
  sleep 1
done
if [ "$listo" -ne 1 ]; then
  echo "ERROR: MongoDB no respondió a tiempo." >&2
  exit 1
fi
echo "    MongoDB listo en localhost:27017"

ejecutar() {
  local script="$1"
  local salida="evidencia/${script%.js}.txt"
  echo ""
  echo "==> Ejecutando $script"
  docker exec farmabajio-mongo mongosh --quiet --file "/work/scripts/$script" | tee "$salida"
}

ejecutar 01_crear_coleccion.js
ejecutar 02_demo_validacion.js
ejecutar 03_cargar_recetas.js
ejecutar 04_indice_busqueda.js

echo ""
echo "==> Listo. Evidencia guardada en: $(pwd)/evidencia"
echo "    Para detener MongoDB: docker compose down"
