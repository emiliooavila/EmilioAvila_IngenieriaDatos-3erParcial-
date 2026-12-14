#!/usr/bin/env bash
#
# Levanta el clúster de sharding (2 shards + config server + mongos) y ejecuta
# la Sección IV completa, guardando la evidencia en ./evidencia.
#
set -euo pipefail

cd "$(dirname "$0")"
mkdir -p evidencia

esperar_healthy() {
  local contenedor="$1"
  local estado=""
  for _ in $(seq 1 120); do
    estado="$(docker inspect -f '{{.State.Health.Status}}' "$contenedor" 2>/dev/null || echo starting)"
    [ "$estado" = "healthy" ] && return 0
    sleep 1
  done
  echo "ERROR: $contenedor no llegó a healthy (estado: $estado)" >&2
  return 1
}

echo "==> Levantando config server y los dos shards"
docker compose up -d configsvr shard1 shard2

esperar_healthy fb-config
esperar_healthy fb-shard1
esperar_healthy fb-shard2
echo "    config server y shards saludables"

echo ""
echo "==> IV.1 Inicializando replica sets internos"
./scripts/01_init_replicasets.sh | tee evidencia/01_init_replicasets.txt

echo ""
echo "==> Levantando mongos"
docker compose up -d mongos
esperar_healthy fb-mongos
echo "    mongos saludable"

echo ""
echo "==> IV.1 Registrando los shards"
docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/02_mongos_addshards.js | tee evidencia/02_mongos_addshards.txt

echo ""
echo "==> IV.2 Creando colección shardeada y cargando 50,000 ventas"
docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/03_cargar_ventas.js | tee evidencia/03_cargar_ventas.txt

echo ""
echo "==> IV.3 Consultas por folio vs. por sucursal"
docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/04_consultas.js | tee evidencia/04_consultas.txt

echo ""
echo "==> Listo. Evidencia en: $(pwd)/evidencia"
echo "    Para detener el clúster: docker compose down"
