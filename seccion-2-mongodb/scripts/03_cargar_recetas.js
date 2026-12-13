/*
 * 03_cargar_recetas.js
 * FarmaBajío · Sección II.3 (parte 1: carga de datos)
 *
 * Genera y carga 10,000 recetas de prueba de forma determinista (misma semilla
 * = mismos datos), tomando pacientes, médicos y medicamentos de las colecciones
 * de catálogo creadas por el script 01.
 *
 * Ejecutar con:
 *   docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/03_cargar_recetas.js
 */

const d = db.getSiblingDB("farmabajio");

const TOTAL = 10000;
const TAM_LOTE = 1000;

print("==========================================================");
print(" 03 · Cargando " + TOTAL + " recetas de prueba");
print("==========================================================");

// Partimos de una colección limpia para que el conteo sea exacto.
d.recetas.deleteMany({});
print("Colección 'recetas' limpia. Documentos actuales: " + d.recetas.countDocuments());

/* --- Datos de catálogo en memoria (2,000 pacientes, 10 médicos, 15 medicamentos) --- */
const pacientes = d.pacientes.find({}, { paciente_id: 1, nombre: 1, fecha_nacimiento: 1 }).toArray();
const medicos = d.medicos.find({}, { medico_id: 1, nombre: 1, cedula_profesional: 1 }).toArray();
const catalogo = d.medicamentos_catalogo.find({}, {
  medicamento_id: 1, nombre: 1, dosis_sugerida: 1, frecuencia_sugerida: 1, veces_por_dia: 1
}).toArray();

print("Catálogo cargado en memoria: " + pacientes.length + " pacientes, " +
  medicos.length + " médicos, " + catalogo.length + " medicamentos.");

/* --- Generador pseudoaleatorio con semilla fija (reproducible) --- */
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
const duraciones = [3, 5, 7, 10, 14, 30];
const indicacionesPosibles = [
  "Tomar después de los alimentos",
  "Tomar con el estómago vacío",
  "Evitar alcohol durante el tratamiento",
  "Suspender si presenta sarpullido",
  "Completar el tratamiento aunque haya mejoría"
];

function elegirMedicamentos(k) {
  const inicio = Math.floor(rnd() * catalogo.length);
  const lista = [];
  for (let j = 0; j < k; j++) {
    const m = catalogo[(inicio + j) % catalogo.length];
    const duracion = duraciones[Math.floor(rnd() * duraciones.length)];
    const doc = {
      medicamento_id: m.medicamento_id,
      nombre: m.nombre,
      dosis: m.dosis_sugerida,
      frecuencia: m.frecuencia_sugerida,
      duracion_dias: NumberInt(duracion),
      cantidad: NumberInt(duracion * m.veces_por_dia)
    };
    if (rnd() < 0.35) doc.indicaciones = indicacionesPosibles[Math.floor(rnd() * indicacionesPosibles.length)];
    lista.push(doc);
  }
  return lista;
}

const inicioCarga = Date.now();
const lote = [];
let insertados = 0;

for (let i = 1; i <= TOTAL; i++) {
  const paciente = pacientes[Math.floor(rnd() * pacientes.length)];
  const medico = medicos[Math.floor(rnd() * medicos.length)];

  // 60% con 1 medicamento, 25% con 2, 10% con 3 y 5% con 4
  const p = rnd();
  const k = p < 0.60 ? 1 : p < 0.85 ? 2 : p < 0.95 ? 3 : 4;

  // Fechas repartidas en ~18 meses (jun-2025 a dic-2026)
  const fecha = new Date(Date.UTC(2025, 5, 1) + Math.floor(rnd() * 560) * 86400000 +
    Math.floor(rnd() * 86400) * 1000);

  const meds = elegirMedicamentos(k);
  const pe = rnd();
  const estado = pe < 0.92 ? "surtida" : pe < 0.98 ? "pendiente" : "cancelada";

  lote.push({
    folio: "REC-2026-" + String(i).padStart(6, "0"),
    fecha,
    sucursal: sucursales[Math.floor(rnd() * sucursales.length)],
    paciente: {
      paciente_id: paciente.paciente_id,
      nombre: paciente.nombre,
      fecha_nacimiento: paciente.fecha_nacimiento
    },
    medico: {
      medico_id: medico.medico_id,
      nombre: medico.nombre,
      cedula_profesional: medico.cedula_profesional
    },
    medicamentos: meds,
    estado,
    total_medicamentos: NumberInt(k)
  });

  if (lote.length === TAM_LOTE || i === TOTAL) {
    const t0 = Date.now();
    d.recetas.insertMany(lote, { ordered: false });
    const ms = Date.now() - t0;
    insertados += lote.length;
    print("  Lote insertado: " + String(insertados).padStart(6, " ") + " / " + TOTAL +
      "   (" + ms + " ms)");
    lote.length = 0;
  }
}

const msTotal = Date.now() - inicioCarga;

/* --- Verificación de la carga --- */
const total = d.recetas.countDocuments();
const pacientesDistintos = d.recetas.distinct("paciente.paciente_id").length;
const promedioMeds = d.recetas.aggregate([
  { $group: { _id: null, promedio: { $avg: { $size: "$medicamentos" } } } }
]).toArray()[0].promedio;

print("");
print("==========================================================");
print(" Carga terminada");
print("==========================================================");
print("  Recetas insertadas ........ " + total);
print("  Tiempo total .............. " + msTotal + " ms (" + Math.round(total / (msTotal / 1000)) + " docs/s)");
print("  Pacientes distintos ....... " + pacientesDistintos);
print("  Promedio de medicamentos .. " + promedioMeds.toFixed(2) + " por receta");
print("  Índices actuales .......... " + d.recetas.getIndexes().map(function (ix) { return ix.name; }).join(", "));
print("");
print("Ejemplo de receta generada:");
print(EJSON.stringify(d.recetas.findOne({ "paciente.paciente_id": "PAC-000437" }), null, 2));
