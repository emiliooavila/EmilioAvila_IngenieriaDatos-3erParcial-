/*
 * 04_consultas.js
 * FarmaBajío · Sección IV.3
 *
 * Compara una búsqueda por folio (que es la shard key) contra una búsqueda por
 * sucursal (que no lo es), y muestra a cuántos shards tuvo que ir mongos en
 * cada caso.
 *
 * Ejecutar con:
 *   docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
 *     --quiet --file /work/scripts/04_consultas.js
 */

const d = db.getSiblingDB("farmabajio");
const FOLIO = "VEN-2026-000123";
const SUCURSAL = "Aguascalientes";

function shardsDelPlan(exp) {
  let plan = exp.queryPlanner.winningPlan;
  if (plan.queryPlan) plan = plan.queryPlan;

  const shards = [];
  (function recorrer(nodo) {
    if (!nodo) return;
    if (nodo.shards) nodo.shards.forEach(function (s) { shards.push(s.shardName); });
    if (nodo.inputStage) recorrer(nodo.inputStage);
    if (nodo.inputStages) nodo.inputStages.forEach(recorrer);
  })(plan);

  return shards.filter(function (s, i) { return shards.indexOf(s) === i; });
}

function stageDelPlan(exp) {
  let plan = exp.queryPlanner.winningPlan;
  if (plan.queryPlan) plan = plan.queryPlan;
  return plan.stage;
}

function reportar(etiqueta, exp) {
  const shards = shardsDelPlan(exp);
  const es = exp.executionStats;
  print("");
  print(etiqueta);
  print("  etapa del plan ........ " + stageDelPlan(exp));
  print("  shards consultados .... " + shards.length + "  [" + shards.join(", ") + "]");
  print("  documentos devueltos .. " + es.nReturned);
  print("  documentos examinados . " + es.totalDocsExamined);
  print("  tiempo ................ " + es.executionTimeMillis + " ms");
  return shards.length;
}

print("==========================================================");
print(" IV.3 · Búsqueda por folio vs. búsqueda por sucursal");
print("==========================================================");

const stats = d.ventas.stats();
print("");
print("Ventas por shard:");
if (stats.shards) {
  Object.keys(stats.shards).forEach(function (nombre) {
    print("  " + nombre.padEnd(10) + " docs=" + stats.shards[nombre].count);
  });
}
print("Total de ventas: " + d.ventas.countDocuments());

/* --- 1) Por folio: es la shard key --- */
const porFolio = d.ventas.find({ folio: FOLIO }).explain("executionStats");
const nShardsFolio = reportar("Consulta por folio (shard key): { folio: \"" + FOLIO + "\" }", porFolio);

/* --- 2) Por sucursal: NO es la shard key --- */
const porSucursal = d.ventas.find({ sucursal: SUCURSAL }).explain("executionStats");
const nShardsSucursal = reportar("Consulta por sucursal (no es shard key): { sucursal: \"" + SUCURSAL + "\" }", porSucursal);

/* --- 3) Comparación adicional: conteo por sucursal --- */
print("");
print("Conteo por sucursal (mongos tiene que juntar los resultados de todos los shards):");
const conteo = d.ventas.aggregate([
  { $group: { _id: "$sucursal", ventas: { $sum: 1 }, total: { $sum: "$total" } } },
  { $sort: { _id: 1 } }
]).toArray();
conteo.forEach(function (c) {
  print("  " + c._id.padEnd(14) + " ventas=" + String(c.ventas).padStart(6, " ") +
    "  total=$" + c.total.toFixed(2));
});

/* --- 4) Índice que creó el sharding --- */
print("");
print("Índices de la colección (el sharding creó el índice hasheado):");
d.ventas.getIndexes().forEach(function (ix) {
  print("  " + JSON.stringify(ix.key) + "  ->  " + ix.name + (ix.unique ? " (único)" : ""));
});

print("");
print("==========================================================");
print(" Resumen");
print("  Por folio (shard key) ....... " + nShardsFolio + " shard(s)");
print("  Por sucursal (no shard key) . " + nShardsSucursal + " shard(s)");
print("==========================================================");
