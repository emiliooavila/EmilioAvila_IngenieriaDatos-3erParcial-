/*
 * 03_cargar_ventas.js
 * FarmaBajío · Sección IV.2
 *
 * Crea la colección "ventas" repartida por shard key hasheada (folio) y carga
 * 50,000 ventas de prueba. Al final muestra cuántos documentos quedaron en
 * cada shard.
 *
 * Ejecutar con:
 *   docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
 *     --quiet --file /work/scripts/03_cargar_ventas.js
 */

const TOTAL = 50000;
const TAM_LOTE = 1000;
const d = db.getSiblingDB("farmabajio");

print("==========================================================");
print(" IV.2 · Colección 'ventas' repartida con folio hasheado");
print("==========================================================");

/* --- Preparar la colección shardeada --- */
d.ventas.drop();
sh.enableSharding("farmabajio");

print("Creando shard key hasheada sobre folio...");
printjson(sh.shardCollection("farmabajio.ventas", { folio: "hashed" }));

const coleccion = db.getSiblingDB("config").collections.findOne({ _id: "farmabajio.ventas" });
print("  colección shardeada: " + coleccion._id);
print("  shard key .......... " + JSON.stringify(coleccion.key));
print("  particionada ....... " + (coleccion.unsplittable ? "no" : "sí"));

/* --- Generador determinista --- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261206);

const sucursales = ["Aguascalientes", "Zacatecas", "Jalisco"];
const inicio = Date.now();
const lote = [];
let insertados = 0;

print("");
print("Cargando " + TOTAL + " ventas...");
for (let i = 1; i <= TOTAL; i++) {
  lote.push({
    folio: "VEN-2026-" + String(i).padStart(6, "0"),
    sucursal: sucursales[Math.floor(rnd() * sucursales.length)],
    fecha: new Date(Date.UTC(2025, 5, 1) + Math.floor(rnd() * 560) * 86400000),
    cliente: "CLI-" + String(1 + Math.floor(rnd() * 5000)).padStart(5, "0"),
    total: Math.round((50 + rnd() * 2450) * 100) / 100
  });

  if (lote.length === TAM_LOTE || i === TOTAL) {
    d.ventas.insertMany(lote, { ordered: false });
    insertados += lote.length;
    lote.length = 0;
    if (insertados % 10000 === 0 || insertados === TOTAL) {
      print("  " + String(insertados).padStart(6, " ") + " / " + TOTAL);
    }
  }
}
const ms = Date.now() - inicio;

print("");
print("Carga terminada: " + d.ventas.countDocuments() + " ventas en " + ms + " ms (" +
  Math.round(TOTAL / (ms / 1000)) + " docs/s)");

/* --- Distribución entre shards --- */
print("");
print("Esperando a que el balanceador estabilice la distribución...");
sleep(2000);

const stats = d.ventas.stats();
print("");
print("Documentos por shard (collStats):");
if (stats.shards) {
  Object.keys(stats.shards).forEach(function (nombre) {
    print("  " + nombre.padEnd(10) + " docs=" + stats.shards[nombre].count);
  });
} else {
  print("  (mongos no devolvió el desglose; ver getShardDistribution)");
}

print("");
print("Distribución detallada (getShardDistribution):");
printjson(d.ventas.getShardDistribution());
