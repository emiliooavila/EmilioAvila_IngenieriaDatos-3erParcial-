/*
 * 04_indice_busqueda.js
 * FarmaBajío · Sección II.3 (parte 2: índice y comparación)
 *
 * Mide la búsqueda "recetas de un paciente" ANTES y DESPUÉS de crear el índice
 * { "paciente.paciente_id": 1, "fecha": -1 } y muestra el plan de ejecución.
 *
 * Ejecutar con:
 *   docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/04_indice_busqueda.js
 */

const d = db.getSiblingDB("farmabajio");

const PACIENTE = "PAC-000437";
const CONSULTA = { "paciente.paciente_id": PACIENTE };
const ORDEN = { fecha: -1 };

/* --- Utilidades de reporte --- */
function planGanador(exp) {
  let plan = exp.queryPlanner.winningPlan;
  if (plan.queryPlan) plan = plan.queryPlan; // algunas versiones lo envuelven
  const etapas = [];
  (function recorrer(nodo) {
    if (!nodo) return;
    if (nodo.stage) etapas.push(nodo.stage);
    if (nodo.inputStage) recorrer(nodo.inputStage);
    if (nodo.inputStages) nodo.inputStages.forEach(recorrer);
  })(plan);
  return etapas;
}

function reportar(exp) {
  const es = exp.executionStats;
  print("  Plan ganador ....... " + planGanador(exp).join(" -> "));
  print("  Docs devueltos ..... " + es.nReturned);
  print("  Docs examinados .... " + es.totalDocsExamined);
  print("  Claves examinadas .. " + es.totalKeysExamined);
  print("  Tiempo ............. " + es.executionTimeMillis + " ms");
}

const ids = [];
for (let i = 0; i < 200; i++) {
  ids.push("PAC-" + String(1 + ((i * 37) % 2000)).padStart(6, "0"));
}

function medir(etiqueta) {
  const t0 = process.hrtime.bigint();
  let devueltos = 0;
  for (const id of ids) {
    devueltos += d.recetas.find({ "paciente.paciente_id": id }).sort(ORDEN).toArray().length;
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  print("  " + etiqueta + ": " + ms.toFixed(1) + " ms para 200 consultas (" +
    (ms / 200).toFixed(2) + " ms/consulta, " + devueltos + " documentos devueltos)");
  return ms;
}

print("==========================================================");
print(" 04 · Búsqueda por paciente: antes y después del índice");
print("==========================================================");
print("Consulta: { \"paciente.paciente_id\": \"" + PACIENTE + "\" } ordenada por fecha descendente");
print("Recetas del paciente " + PACIENTE + ": " + d.recetas.countDocuments(CONSULTA));
print("Índices actuales: " + d.recetas.getIndexes().map(function (ix) { return ix.name; }).join(", "));

/* ---------------- ANTES ---------------- */
print("");
print("--- ANTES de crear el índice ---");
reportar(d.recetas.find(CONSULTA).sort(ORDEN).explain("executionStats"));
print("");
print("  Prueba de volumen:");
medir("200 búsquedas sin índice");

/* ---------------- CREACIÓN DEL ÍNDICE ---------------- */
print("");
print("--- Creando índice compuesto { paciente.paciente_id: 1, fecha: -1 } ---");
const tCreacion = Date.now();
d.recetas.createIndex(
  { "paciente.paciente_id": 1, fecha: -1 },
  { name: "idx_paciente_fecha" }
);
print("  Índice 'idx_paciente_fecha' creado en " + (Date.now() - tCreacion) + " ms");

/* ---------------- DESPUÉS ---------------- */
print("");
print("--- DESPUÉS de crear el índice ---");
reportar(d.recetas.find(CONSULTA).sort(ORDEN).explain("executionStats"));
print("");
print("  Prueba de volumen:");
medir("200 búsquedas con índice");

/* ---------------- ESTADO FINAL ---------------- */
print("");
print("--- Índices de la colección ---");
d.recetas.getIndexes().forEach(function (ix) {
  print("  " + JSON.stringify(ix.key) + "  ->  " + ix.name + (ix.unique ? " (único)" : ""));
});
const stats = d.recetas.stats();
print("");
print("Documentos en la colección: " + stats.count);
print("Tamaño de datos .......... " + (stats.size / 1024 / 1024).toFixed(2) + " MB");
print("Tamaño de índices ........ " + (stats.totalIndexSize / 1024).toFixed(1) + " KB");
print("  idx_folio (uq_folio) ... " + (stats.indexSizes.uq_folio / 1024).toFixed(1) + " KB");
print("  idx_paciente_fecha ..... " + (stats.indexSizes.idx_paciente_fecha / 1024).toFixed(1) + " KB");
