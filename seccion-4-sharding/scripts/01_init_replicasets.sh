#!/usr/bin/env bash
#
# 01_init_replicasets.sh
# FarmaBajío · Sección IV.1 (parte 1)
#
# Inicializa el config server (rsConfig) y los dos shards (rsShard1, rsShard2),
# cada uno como replica set de un solo nodo, que es el requisito de MongoDB
# para poder usar sharding.
#
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR"

esperar_ping() {
  local contenedor="$1"
  for _ in $(seq 1 120); do
    if docker exec "$contenedor" mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done
  echo "ERROR: $contenedor no responde" >&2
  return 1
}

iniciar_set() {
  local contenedor="$1" host="$2" nombre="$3" es_config="$4"
  local extra=""
  [ "$es_config" = "true" ] && extra="configsvr: true,"

  echo ""
  echo "--- $nombre ($host) ---"
  docker exec "$contenedor" mongosh "mongodb://$host:27017/admin?directConnection=true" --quiet --eval "
    let yaIniciado = false;
    try { rs.status(); yaIniciado = true; }
    catch (e) { if (e.code !== 94) throw e; }

    if (yaIniciado) {
      print('$nombre ya estaba inicializado');
    } else {
      printjson(rs.initiate({ _id: '$nombre', $extra members: [{ _id: 0, host: '$host:27017' }] }));
    }

    const t0 = Date.now();
    while (!db.hello().isWritablePrimary) {
      if (Date.now() - t0 > 60000) throw new Error('Timeout esperando primario en $nombre');
      sleep(500);
    }
    print('$nombre listo. Primario: ' + db.hello().me + ' (' + (Date.now() - t0) + ' ms)');
  "
}

echo "=========================================================="
echo " IV.1 · Inicializando config server y shards"
echo "=========================================================="

esperar_ping fb-config
esperar_ping fb-shard1
esperar_ping fb-shard2
echo "Los tres procesos mongod responden."

iniciar_set fb-config configsvr rsConfig true
iniciar_set fb-shard1 shard1 rsShard1 false
iniciar_set fb-shard2 shard2 rsShard2 false

echo ""
echo "--- Resumen ---"
for par in "fb-config:configsvr" "fb-shard1:shard1" "fb-shard2:shard2"; do
  c="${par%%:*}"; h="${par##*:}"
  docker exec "$c" mongosh "mongodb://$h:27017/admin?directConnection=true" --quiet --eval '
    print("  " + db.hello().me + "  set=" + db.hello().setName + "  primario=" + db.hello().isWritablePrimary);
  ' 2>/dev/null
done
