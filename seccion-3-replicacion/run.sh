#!/usr/bin/env bash
#
# Levanta el replica set de 3 nodos y ejecuta la Sección III completa,
# guardando la evidencia de cada paso en ./evidencia.
#
set -euo pipefail

cd "$(dirname "$0")"
mkdir -p evidencia

echo "==> Levantando los 3 nodos del replica set"
docker compose up -d

echo "==> Esperando a que los 3 nodos estén saludables"
for contenedor in farmabajio-rs1 farmabajio-rs2 farmabajio-rs3; do
  for _ in $(seq 1 90); do
    estado="$(docker inspect -f '{{.State.Health.Status}}' "$contenedor" 2>/dev/null || echo starting)"
    [ "$estado" = "healthy" ] && break
    sleep 1
  done
  if [ "$estado" != "healthy" ]; then
    echo "ERROR: $contenedor no llegó a healthy" >&2
    exit 1
  fi
  echo "    $contenedor: healthy"
done

echo ""
echo "==> III.1 Inicializando el replica set"
docker exec farmabajio-rs1 mongosh "mongodb://mongo1:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/01_init_replicaset.js | tee evidencia/01_init_replicaset.txt

echo ""
echo "==> III.2 Guardando recetas y verificando la réplica"
docker exec farmabajio-rs1 mongosh "mongodb://mongo1:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/02_demo_replicacion.js | tee evidencia/02_demo_replicacion.txt

echo ""
echo "==> III.3 Failover: apagar el primario, medir la elección y reintegrarlo"
./scripts/03_failover.sh | tee evidencia/03_failover.txt

echo ""
echo "==> III.4 (demostración opcional) dos de tres nodos apagados"
./scripts/04_dos_caidos.sh | tee evidencia/04_dos_caidos.txt

echo ""
echo "==> Listo. Evidencia en: $(pwd)/evidencia"
echo "    Para detener el cluster: docker compose down"
