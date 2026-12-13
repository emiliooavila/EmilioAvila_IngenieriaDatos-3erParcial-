/*
 * 01_crear_coleccion.js
 * FarmaBajío · Sección II.1 y II.2
 *
 * - Reinicia la base de datos de práctica "farmabajio".
 * - Crea la colección "recetas" CON validador $jsonSchema, de modo que MongoDB
 *   rechace cualquier receta sin paciente, sin médico o sin al menos un medicamento.
 * - Siembra las colecciones de catálogo que se referencian desde la receta:
 *   pacientes, medicos y medicamentos_catalogo.
 *
 * Ejecutar con:
 *   docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/01_crear_coleccion.js
 */

const d = db.getSiblingDB("farmabajio");

print("==========================================================");
print(" 01 · Creando la base de datos farmabajio");
print("==========================================================");

d.dropDatabase();
print("Base de datos reiniciada.");

/* ------------------------------------------------------------------
 * 1) Colección "recetas" con validación a nivel de esquema
 * ------------------------------------------------------------------ */
d.createCollection("recetas", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      title: "Receta médica FarmaBajío",
      required: ["folio", "fecha", "sucursal", "paciente", "medico", "medicamentos", "estado"],
      properties: {
        folio: {
          bsonType: "string",
          pattern: "^REC-[0-9]{4}-[0-9]{6}$",
          description: "Folio único de la receta, formato REC-AAAA-NNNNNN"
        },
        fecha: {
          bsonType: "date",
          description: "Fecha en que se surtió la receta"
        },
        sucursal: {
          enum: ["Aguascalientes", "Zacatecas", "Jalisco"],
          description: "Solo puede ser una de las tres sucursales"
        },
        paciente: {
          bsonType: "object",
          description: "Referencia al paciente + copia mínima para imprimir la receta",
          required: ["paciente_id", "nombre"],
          properties: {
            paciente_id: { bsonType: "string", pattern: "^PAC-[0-9]{6}$" },
            nombre: { bsonType: "string", minLength: 3 },
            fecha_nacimiento: { bsonType: "date" }
          }
        },
        medico: {
          bsonType: "object",
          description: "Referencia al médico + snapshot de sus datos profesionales",
          required: ["medico_id", "nombre", "cedula_profesional"],
          properties: {
            medico_id: { bsonType: "string", pattern: "^MED-[0-9]{3}$" },
            nombre: { bsonType: "string", minLength: 3 },
            cedula_profesional: { bsonType: "string", minLength: 6 }
          }
        },
        medicamentos: {
          bsonType: "array",
          minItems: 1,
          description: "Toda receta debe tener al menos un medicamento",
          items: {
            bsonType: "object",
            required: ["medicamento_id", "nombre", "dosis", "frecuencia", "duracion_dias", "cantidad"],
            properties: {
              medicamento_id: { bsonType: "string", pattern: "^MEDIC-[0-9]{3}$" },
              nombre: { bsonType: "string", minLength: 3 },
              dosis: { bsonType: "string", minLength: 1 },
              frecuencia: { bsonType: "string", minLength: 1 },
              duracion_dias: { bsonType: ["int", "double"], minimum: 1 },
              cantidad: { bsonType: ["int", "double"], minimum: 1 },
              indicaciones: { bsonType: "string" }
            }
          }
        },
        estado: { enum: ["surtida", "pendiente", "cancelada"] },
        total_medicamentos: { bsonType: ["int", "double"], minimum: 1 }
      }
    }
  },
  validationLevel: "strict",   // valida inserts y updates, siempre
  validationAction: "error"    // rechaza el documento (no solo lo advierte)
});

print("Colección 'recetas' creada con validador $jsonSchema.");

// El folio también debe ser único a nivel de índice.
d.recetas.createIndex({ folio: 1 }, { unique: true, name: "uq_folio" });

/* ------------------------------------------------------------------
 * 2) Colecciones de catálogo (referenciadas desde la receta)
 * ------------------------------------------------------------------ */
d.createCollection("pacientes");
d.createCollection("medicos");
d.createCollection("medicamentos_catalogo");

/* --- Pacientes: 2,000 registros deterministas --- */
function lcg(seed) {
  let s = seed >>> 0;
  return function () {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rnd = lcg(20261206);

const nombres = ["María", "José", "Ana", "Luis", "Fernanda", "Carlos", "Sofía", "Jorge", "Valeria", "Miguel",
  "Daniela", "Ricardo", "Paola", "Alejandro", "Gabriela", "Héctor", "Lucía", "Raúl", "Adriana", "Emilio"];
const apellidos = ["García", "Hernández", "Martínez", "López", "González", "Pérez", "Rodríguez", "Sánchez",
  "Ramírez", "Flores", "Torres", "Rivera", "Gómez", "Díaz", "Cruz", "Morales", "Ortiz", "Gutiérrez",
  "Chávez", "Aguilar"];
const alergiasPosibles = ["Penicilina", "Sulfonamidas", "AINEs", "Látex"];

const pacientes = [];
for (let i = 0; i < 2000; i++) {
  const id = "PAC-" + String(i + 1).padStart(6, "0");
  const nombre = `${nombres[Math.floor(rnd() * nombres.length)]} ${apellidos[Math.floor(rnd() * apellidos.length)]} ${apellidos[Math.floor(rnd() * apellidos.length)]}`;
  const nacimiento = new Date(Date.UTC(1950, 0, 1) + Math.floor(rnd() * 60 * 365.25) * 86400000);
  const alergias = rnd() < 0.18 ? [alergiasPosibles[Math.floor(rnd() * alergiasPosibles.length)]] : [];
  pacientes.push({
    paciente_id: id,
    nombre,
    fecha_nacimiento: nacimiento,
    sexo: rnd() < 0.5 ? "F" : "M",
    telefono: "449" + String(1000000 + Math.floor(rnd() * 8999999)),
    alergias
  });
}
d.pacientes.insertMany(pacientes);
d.pacientes.createIndex({ paciente_id: 1 }, { unique: true, name: "uq_paciente_id" });
print("Pacientes sembrados: " + d.pacientes.countDocuments());

/* --- Médicos: 10 registros --- */
const nombresMedicos = [
  "Dra. Laura Medina Solís", "Dr. Sergio Álvarez Ruiz", "Dra. Patricia Nava Cruz",
  "Dr. Ricardo Salas Ortiz", "Dra. Mónica Herrera Gil", "Dr. Javier Ponce Ríos",
  "Dra. Claudia Reyes Luna", "Dr. Óscar Fonseca Peña", "Dra. Elena Vargas Soto",
  "Dr. Manuel Ibarra Cano"
];
const especialidades = ["Medicina general", "Pediatría", "Cardiología", "Dermatología", "Ginecología"];
const medicos = nombresMedicos.map((nombre, i) => ({
  medico_id: "MED-" + String(i + 1).padStart(3, "0"),
  nombre,
  cedula_profesional: String(8100000 + i * 137),
  especialidad: especialidades[i % especialidades.length]
}));
d.medicos.insertMany(medicos);
d.medicos.createIndex({ medico_id: 1 }, { unique: true, name: "uq_medico_id" });
print("Médicos sembrados: " + d.medicos.countDocuments());

/* --- Catálogo de medicamentos: 15 registros --- */
const catalogo = [
  { nombre: "Paracetamol 500 mg", principio: "Paracetamol", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 8 horas", veces: 3 },
  { nombre: "Amoxicilina 500 mg", principio: "Amoxicilina", presentacion: "cápsulas", dosis: "1 cápsula", frecuencia: "cada 8 horas", veces: 3 },
  { nombre: "Ibuprofeno 400 mg", principio: "Ibuprofeno", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 8 horas", veces: 3 },
  { nombre: "Omeprazol 20 mg", principio: "Omeprazol", presentacion: "cápsulas", dosis: "1 cápsula", frecuencia: "cada 24 horas", veces: 1 },
  { nombre: "Metformina 850 mg", principio: "Metformina", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 12 horas", veces: 2 },
  { nombre: "Losartán 50 mg", principio: "Losartán", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 24 horas", veces: 1 },
  { nombre: "Salbutamol aerosol 100 µg", principio: "Salbutamol", presentacion: "inhalador", dosis: "2 inhalaciones", frecuencia: "cada 6 horas", veces: 4 },
  { nombre: "Diclofenaco 100 mg", principio: "Diclofenaco", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 12 horas", veces: 2 },
  { nombre: "Loratadina 10 mg", principio: "Loratadina", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 24 horas", veces: 1 },
  { nombre: "Ciprofloxacino 500 mg", principio: "Ciprofloxacino", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 12 horas", veces: 2 },
  { nombre: "Tramadol 50 mg", principio: "Tramadol", presentacion: "cápsulas", dosis: "1 cápsula", frecuencia: "cada 8 horas", veces: 3 },
  { nombre: "Insulina glargina 100 UI/mL", principio: "Insulina glargina", presentacion: "pluma", dosis: "10 unidades", frecuencia: "cada 24 horas", veces: 1 },
  { nombre: "Warfarina 5 mg", principio: "Warfarina", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 24 horas", veces: 1 },
  { nombre: "Clonazepam 2 mg", principio: "Clonazepam", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 24 horas", veces: 1 },
  { nombre: "Cetirizina 10 mg", principio: "Cetirizina", presentacion: "tabletas", dosis: "1 tableta", frecuencia: "cada 24 horas", veces: 1 }
];
const medicamentos = catalogo.map((m, i) => ({
  medicamento_id: "MEDIC-" + String(i + 1).padStart(3, "0"),
  nombre: m.nombre,
  principio_activo: m.principio,
  presentacion: m.presentacion,
  dosis_sugerida: m.dosis,
  frecuencia_sugerida: m.frecuencia,
  veces_por_dia: m.veces,
  requiere_receta: !["Paracetamol 500 mg", "Ibuprofeno 400 mg", "Loratadina 10 mg", "Cetirizina 10 mg"].includes(m.nombre)
}));
d.medicamentos_catalogo.insertMany(medicamentos);
d.medicamentos_catalogo.createIndex({ medicamento_id: 1 }, { unique: true, name: "uq_medicamento_id" });
print("Medicamentos de catálogo sembrados: " + d.medicamentos_catalogo.countDocuments());

print("");
print("Resumen:");
print("  recetas ................ " + d.recetas.countDocuments() + " (vacía, lista para validar)");
print("  pacientes .............. " + d.pacientes.countDocuments());
print("  medicos ................ " + d.medicos.countDocuments());
print("  medicamentos_catalogo .. " + d.medicamentos_catalogo.countDocuments());
print("");
print("Validación activa: validationLevel = strict, validationAction = error");
