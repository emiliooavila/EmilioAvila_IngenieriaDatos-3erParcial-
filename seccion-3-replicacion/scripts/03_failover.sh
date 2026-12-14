#!/usr/bin/env bash
#
# 03_failover.sh
# FarmaBajío · Sección III.3
#
# 1. Identifica el primario.
# 2. Lo apaga y mide cuánto tarda el replica set en elegir uno nuevo.
# 3. Inserta una receta nueva mientras el viejo primario está apagado.
# 4. Lo vuelve a encender y comprueba si regresa como primario o secundario,
#    y si alcanzó a sincronizar la receta nueva.
#
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR"
mkdir -p evidencia

js() { # js <contenedor> <hostname> <código>
  local contenedor="$1" host="$2"; shift 2
  docker exec "$contenedor" mongosh "mongodb://$host:27017/admin?directConnection=true" \
    --quiet --eval "$*" 2>/dev/null
}

contenedor_de() {
  case "$1" in
    mongo1:27017) echo "farmabajio-rs1" ;;
    mongo2:27017) echo "farmabajio-rs2" ;;
    mongo3:27017) echo "farmabajio-rs3" ;;
    *) echo "desconocido" ;;
  esac
}

host_de() {
  case "$1" in
    farmabajio-rs1) echo "mongo1" ;;
    farmabajio-rs2) echo "mongo2" ;;
    farmabajio-rs3) echo "mongo3" ;;
    *) echo "desconocido" ;;
  esac
}

segundos() { awk "BEGIN { printf \"%.1f\", $1/1000 }"; }

echo "=========================================================="
echo " III.3 · Failover: apagar el primario y observar la elección"
echo "=========================================================="

PRIMARIO_HOST="$(js farmabajio-rs1 mongo1 'print(db.hello().primary)')"
PRIMARIO_CONT="$(contenedor_de "$PRIMARIO_HOST")"
echo "Primario actual: $PRIMARIO_HOST ($PRIMARIO_CONT)"

# Observador: un nodo que NO sea el primario
if [ "$PRIMARIO_CONT" = "farmabajio-rs1" ]; then
  OBS_CONT="farmabajio-rs2"; OBS_HOST="mongo2"
else
  OBS_CONT="farmabajio-rs1"; OBS_HOST="mongo1"
fi
echo "Nodo observador: $OBS_HOST ($OBS_CONT)"

echo ""
echo "--- Estado antes del failover ---"
js "$OBS_CONT" "$OBS_HOST" '
const s = db.adminCommand({ replSetGetStatus: 1 });
s.members.forEach(function (m) { print("  " + m.name.padEnd(18) + " " + m.stateStr + "  (health=" + m.health + ")"); });
'

echo ""
echo "--- Apagando el primario ($PRIMARIO_CONT) ---"
T0=$(date +%s%3N)
docker stop "$PRIMARIO_CONT" >/dev/null

# Esperar a que el observador vea un nuevo primario
NUEVO_HOST=""
while :; do
  ESCRIBIBLE="$(js "$OBS_CONT" "$OBS_HOST" 'print(db.hello().isWritablePrimary)' || echo false)"
  if [ "$ESCRIBIBLE" = "true" ]; then
    NUEVO_HOST="$(js "$OBS_CONT" "$OBS_HOST" 'print(db.hello().primary)')"
    break
  fi
  if [ $(( $(date +%s%3N) - T0 )) -gt 90000 ]; then
    echo "ERROR: no se eligió un nuevo primario en 90 s" >&2
    exit 1
  fi
  sleep 0.2
done
T1=$(date +%s%3N)
TIEMPO_MS=$(( T1 - T0 ))

echo "Nuevo primario: $NUEVO_HOST"
echo "Tiempo hasta tener primario nuevo: $TIEMPO_MS ms (~$(segundos "$TIEMPO_MS") s)"

echo ""
echo "--- Estado del set con el primario anterior apagado ---"
js "$OBS_CONT" "$OBS_HOST" '
const s = db.adminCommand({ replSetGetStatus: 1 });
s.members.forEach(function (m) { print("  " + m.name.padEnd(18) + " " + m.stateStr + "  (health=" + m.health + ")"); });
print("  primario actual -> " + db.hello().primary);
'

echo ""
echo "--- Insertando una receta nueva en el primario elegido ---"
NUEVO_CONT="$(contenedor_de "$NUEVO_HOST")"
js "$NUEVO_CONT" "$(host_de "$NUEVO_CONT")" '
const d = db.getSiblingDB("farmabajio");
d.recetas.deleteMany({ folio: "REC-2026-RS006" });
d.recetas.insertOne({
  folio: "REC-2026-RS006",
  fecha: new Date("2026-12-13T11:00:00Z"),
  sucursal: "Jalisco",
  paciente: { paciente_id: "PAC-000606", nombre: "Héctor Villalobos Nava" },
  medico: { medico_id: "MED-004", nombre: "Dr. Ricardo Salas Ortiz", cedula_profesional: "8100411" },
  medicamentos: [
    { medicamento_id: "MEDIC-004", nombre: "Omeprazol 20 mg", dosis: "1 cápsula", frecuencia: "cada 24 horas", duracion_dias: 14, cantidad: 14 }
  ],
  estado: "surtida"
}, { writeConcern: { w: "majority" } });
print("Recetas en el nuevo primario: " + d.recetas.countDocuments());
'

echo ""
echo "--- Volviendo a encender el primario anterior ($PRIMARIO_CONT) ---"
T2=$(date +%s%3N)
docker start "$PRIMARIO_CONT" >/dev/null

# Esperar a que acepte conexiones
for _ in $(seq 1 120); do
  if docker exec "$PRIMARIO_CONT" mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

# Esperar a que se una como secundario y alcance las 6 recetas
HOST_VIEJO="$(host_de "$PRIMARIO_CONT")"
ESTADO=""
for _ in $(seq 1 240); do
  ESTADO="$(js "$PRIMARIO_CONT" "$HOST_VIEJO" 'print(db.hello().isWritablePrimary ? "PRIMARY" : (db.hello().secondary ? "SECONDARY" : "OTRO"))' || echo "")"
  if [ "$ESTADO" = "SECONDARY" ]; then
    break
  fi
  sleep 0.25
done
T3=$(date +%s%3N)
TIEMPO_VUELTA_MS=$(( T3 - T2 ))

# Esperar a que sincronice la receta que se insertó mientras estaba apagado
TOTAL_VIEJO=0
for _ in $(seq 1 240); do
  TOTAL_VIEJO="$(docker exec "$PRIMARIO_CONT" mongosh \
    "mongodb://$HOST_VIEJO:27017/farmabajio?directConnection=true&readPreference=secondaryPreferred" \
    --quiet --eval 'print(db.recetas.countDocuments())' 2>/dev/null || echo 0)"
  if [ "$TOTAL_VIEJO" -ge 6 ] 2>/dev/null; then break; fi
  sleep 0.25
done

echo "Estado al volver: $ESTADO"
echo "Tiempo hasta quedar como secundario: $TIEMPO_VUELTA_MS ms (~$(segundos "$TIEMPO_VUELTA_MS") s)"
echo "Recetas visibles en el nodo que volvió: $TOTAL_VIEJO (incluye REC-2026-RS006)"
echo "¿Volvió como primario? $([ "$ESTADO" = "PRIMARY" ] && echo SI || echo NO)"

echo ""
echo "--- Estado final del replica set ---"
js "$OBS_CONT" "$OBS_HOST" '
const s = db.adminCommand({ replSetGetStatus: 1 });
s.members.forEach(function (m) { print("  " + m.name.padEnd(18) + " " + m.stateStr + "  (health=" + m.health + ")"); });
print("  primario actual -> " + db.hello().primary);
'

echo ""
echo "=========================================================="
echo " Failover completado"
echo "  Primario apagado ....... $PRIMARIO_HOST"
echo "  Nuevo primario ......... $NUEVO_HOST"
echo "  Tiempo de elección ..... $(segundos "$TIEMPO_MS") s"
echo "  Nodo reintegrado ....... $PRIMARIO_HOST como $ESTADO"
echo "=========================================================="
