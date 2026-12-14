#!/usr/bin/env bash
#
# 04_dos_caidos.sh (demostración opcional de la pregunta III.4)
#
# Apaga dos de los tres nodos (incluido el primario), comprueba que el nodo
# restante no puede aceptar escrituras, y vuelve a levantar todo.
#
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR"
mkdir -p evidencia

js() {
  local contenedor="$1" host="$2"; shift 2
  docker exec "$contenedor" mongosh "mongodb://$host:27017/admin?directConnection=true" \
    --quiet --eval "$*" 2>/dev/null
}

contenedor_de() {
  case "$1" in
    mongo1:27017) echo "farmabajio-rs1" ;;
    mongo2:27017) echo "farmabajio-rs2" ;;
    mongo3:27017) echo "farmabajio-rs3" ;;
  esac
}

host_de() {
  case "$1" in
    farmabajio-rs1) echo "mongo1" ;;
    farmabajio-rs2) echo "mongo2" ;;
    farmabajio-rs3) echo "mongo3" ;;
  esac
}

echo "=========================================================="
echo " III.4 · Demostración: dos de tres nodos apagados"
echo "=========================================================="

PRIMARIO_HOST="$(js farmabajio-rs1 mongo1 'print(db.hello().primary)')"
PRIMARIO_CONT="$(contenedor_de "$PRIMARIO_HOST")"
HOSTS="$(js farmabajio-rs1 mongo1 'print(db.hello().hosts.join(","))')"
IFS=',' read -r -a TODOS <<< "$HOSTS"

# Nodo que se queda encendido: el primero que no sea el primario
SUPERVIVIENTE_HOST=""
for h in "${TODOS[@]}"; do
  if [ "$h" != "$PRIMARIO_HOST" ]; then SUPERVIVIENTE_HOST="$h"; break; fi
done
SUPERVIVIENTE_CONT="$(contenedor_de "$SUPERVIVIENTE_HOST")"

# Los dos que se apagan: el primario y el otro secundario
VICTIMAS=("$PRIMARIO_CONT")
for h in "${TODOS[@]}"; do
  c="$(contenedor_de "$h")"
  if [ "$c" != "$PRIMARIO_CONT" ] && [ "$c" != "$SUPERVIVIENTE_CONT" ]; then
    VICTIMAS+=("$c")
  fi
done

echo "Primario actual ....... $PRIMARIO_HOST"
echo "Nodo que queda vivo ... $SUPERVIVIENTE_HOST"
echo "Nodos que se apagan ... ${VICTIMAS[*]}"

echo ""
echo "--- Apagando dos nodos ---"
docker stop "${VICTIMAS[@]}" >/dev/null

echo "--- Estado con un solo nodo vivo ---"
js "$SUPERVIVIENTE_CONT" "$(host_de "$SUPERVIVIENTE_CONT")" '
const h = db.hello();
print("  nodo ................ " + h.me);
print("  ¿es primario? ....... " + h.isWritablePrimary);
print("  primario conocido ... " + (h.primary || "(ninguno)"));
print("  ¿es secundario? ..... " + h.secondary);
const s = db.adminCommand({ replSetGetStatus: 1 });
s.members.forEach(function (m) { print("  " + m.name.padEnd(18) + " " + m.stateStr + "  (health=" + m.health + ")"); });
'

echo ""
echo "--- Intentando insertar una receta en el único nodo vivo ---"
js "$SUPERVIVIENTE_CONT" "$(host_de "$SUPERVIVIENTE_CONT")" '
const d = db.getSiblingDB("farmabajio");
try {
  d.recetas.insertOne({ folio: "REC-2026-NO-DEBE-ENTRAR", fecha: new Date(), sucursal: "Jalisco" });
  print("RESULTADO: la escritura fue ACEPTADA (no debería pasar)");
} catch (e) {
  print("RESULTADO: escritura RECHAZADA por MongoDB");
  print("  code    : " + e.code);
  print("  codeName: " + (e.codeName || "(sin codeName)"));
  print("  mensaje : " + e.message.split("\n")[0]);
}
'

echo ""
echo "--- Volviendo a encender los dos nodos ---"
T0=$(date +%s%3N)
docker start "${VICTIMAS[@]}" >/dev/null

for c in "${VICTIMAS[@]}"; do
  for _ in $(seq 1 120); do
    estado="$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null || echo starting)"
    [ "$estado" = "healthy" ] && break
    sleep 0.5
  done
done

# Esperar a que vuelva a haber primario
PRIMARIO_NUEVO=""
for _ in $(seq 1 240); do
  PRIMARIO_NUEVO="$(js "$SUPERVIVIENTE_CONT" "$(host_de "$SUPERVIVIENTE_CONT")" \
    'const s = db.adminCommand({ replSetGetStatus: 1 }); const p = s.members.find(function (m) { return m.stateStr === "PRIMARY"; }); print(p ? p.name : "");' || echo "")"
  if [ -n "$PRIMARIO_NUEVO" ]; then break; fi
  sleep 0.25
done
T1=$(date +%s%3N)

echo "Primario de nuevo en línea: $PRIMARIO_NUEVO"
echo "Tiempo de recuperación: $(( (T1 - T0) / 1000 )) s"

echo ""
echo "--- Estado final ---"
js "$SUPERVIVIENTE_CONT" "$(host_de "$SUPERVIVIENTE_CONT")" '
const s = db.adminCommand({ replSetGetStatus: 1 });
s.members.forEach(function (m) { print("  " + m.name.padEnd(18) + " " + m.stateStr + "  (health=" + m.health + ")"); });
'
