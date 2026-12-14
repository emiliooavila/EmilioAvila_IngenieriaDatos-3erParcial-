/*
 * 02_demo_replicacion.js
 * FarmaBajío · Sección III.2
 *
 * Guarda 5 recetas en el primario (con writeConcern "majority") y comprueba
 * que aparecen en los dos secundarios.
 *
 * Ejecutar con:
 *   docker exec farmabajio-rs1 mongosh "mongodb://mongo1:27017/admin?directConnection=true" \
 *     --quiet --file /work/scripts/02_demo_replicacion.js
 */

print("==========================================================");
print(" III.2 · Escritura en el primario y lectura en secundarios");
print("==========================================================");

const hello = db.hello();
const primario = hello.primary;
print("Nodo conectado ......... " + hello.me);
print("Primario del set ....... " + primario);
print("¿Este nodo es primario? " + hello.isWritablePrimary);
print("Secundarios ............ " + (hello.hosts.filter(function (h) { return h !== primario; }).join(", ") || "(ninguno)"));

/* --- Conexión al primario vigente (por si el script se corre tras un failover) --- */
const connPrimario = new Mongo("mongodb://" + primario + "/farmabajio?directConnection=true");
const pdb = connPrimario.getDB("farmabajio");

if (!pdb.hello().isWritablePrimary) {
  throw new Error("La conexión al primario " + primario + " no es escribible");
}

/* --- Datos de prueba --- */
pdb.recetas.deleteMany({});

const recetas = [
  {
    folio: "REC-2026-RS001",
    fecha: new Date("2026-12-10T09:15:00Z"),
    sucursal: "Aguascalientes",
    paciente: { paciente_id: "PAC-000101", nombre: "Laura Méndez Ríos" },
    medico: { medico_id: "MED-001", nombre: "Dra. Laura Medina Solís", cedula_profesional: "8100000" },
    medicamentos: [
      { medicamento_id: "MEDIC-001", nombre: "Paracetamol 500 mg", dosis: "1 tableta", frecuencia: "cada 8 horas", duracion_dias: 5, cantidad: 15 }
    ],
    estado: "surtida"
  },
  {
    folio: "REC-2026-RS002",
    fecha: new Date("2026-12-10T10:05:00Z"),
    sucursal: "Zacatecas",
    paciente: { paciente_id: "PAC-000202", nombre: "Jorge Salinas Cruz" },
    medico: { medico_id: "MED-003", nombre: "Dra. Patricia Nava Cruz", cedula_profesional: "8100274" },
    medicamentos: [
      { medicamento_id: "MEDIC-002", nombre: "Amoxicilina 500 mg", dosis: "1 cápsula", frecuencia: "cada 8 horas", duracion_dias: 7, cantidad: 21 },
      { medicamento_id: "MEDIC-001", nombre: "Paracetamol 500 mg", dosis: "1 tableta", frecuencia: "cada 8 horas", duracion_dias: 3, cantidad: 9 }
    ],
    estado: "surtida"
  },
  {
    folio: "REC-2026-RS003",
    fecha: new Date("2026-12-11T12:40:00Z"),
    sucursal: "Jalisco",
    paciente: { paciente_id: "PAC-000303", nombre: "Ana Belén Torres" },
    medico: { medico_id: "MED-005", nombre: "Dra. Mónica Herrera Gil", cedula_profesional: "8100548" },
    medicamentos: [
      { medicamento_id: "MEDIC-006", nombre: "Losartán 50 mg", dosis: "1 tableta", frecuencia: "cada 24 horas", duracion_dias: 30, cantidad: 30 }
    ],
    estado: "surtida"
  },
  {
    folio: "REC-2026-RS004",
    fecha: new Date("2026-12-12T08:20:00Z"),
    sucursal: "Aguascalientes",
    paciente: { paciente_id: "PAC-000404", nombre: "Ricardo Peña Soto" },
    medico: { medico_id: "MED-002", nombre: "Dr. Sergio Álvarez Ruiz", cedula_profesional: "8100137" },
    medicamentos: [
      { medicamento_id: "MEDIC-005", nombre: "Metformina 850 mg", dosis: "1 tableta", frecuencia: "cada 12 horas", duracion_dias: 30, cantidad: 60 }
    ],
    estado: "surtida"
  },
  {
    folio: "REC-2026-RS005",
    fecha: new Date("2026-12-12T17:55:00Z"),
    sucursal: "Zacatecas",
    paciente: { paciente_id: "PAC-000505", nombre: "Claudia Rangel Vega" },
    medico: { medico_id: "MED-007", nombre: "Dra. Claudia Reyes Luna", cedula_profesional: "8100822" },
    medicamentos: [
      { medicamento_id: "MEDIC-009", nombre: "Loratadina 10 mg", dosis: "1 tableta", frecuencia: "cada 24 horas", duracion_dias: 10, cantidad: 10 }
    ],
    estado: "surtida"
  }
];

const inicio = Date.now();
const resultado = pdb.recetas.insertMany(recetas, { writeConcern: { w: "majority", wtimeout: 10000 } });
print("");
print("Recetas insertadas en el primario (w:majority): " + Object.keys(resultado.insertedIds).length +
  " en " + (Date.now() - inicio) + " ms");
print("Total en el primario: " + pdb.recetas.countDocuments());

/* --- Leer desde cada secundario --- */
const secundarios = hello.hosts.filter(function (h) { return h !== primario; });
print("");
print("Comprobando la copia en cada secundario...");

secundarios.forEach(function (host) {
  const conexion = new Mongo("mongodb://" + host + "/farmabajio?directConnection=true&readPreference=secondaryPreferred");
  const sdb = conexion.getDB("farmabajio");

  const t0 = Date.now();
  let total = 0;
  while (Date.now() - t0 < 10000) {
    total = sdb.recetas.countDocuments();
    if (total >= 5) break;
    sleep(100);
  }
  print("");
  print("  Secundario " + host + ":");
  const estadoNodo = sdb.adminCommand({ replSetGetStatus: 1 }).myState;
  print("    estado .......... " + ({ 0: "STARTUP", 1: "PRIMARY", 2: "SECONDARY" }[estadoNodo] || estadoNodo));
  print("    recetas visibles  " + total + " (sincronizadas en ~" + (Date.now() - t0) + " ms)");
  if (total > 0) {
    const ejemplo = sdb.recetas.findOne({ folio: "REC-2026-RS002" }, { _id: 0, folio: 1, "paciente.nombre": 1, "medicamentos.nombre": 1 });
    print("    ejemplo leído ... " + JSON.stringify(ejemplo));
  }
});

print("");
print("Estado del replica set:");
db.adminCommand({ replSetGetStatus: 1 }).members.forEach(function (m) {
  print("  " + m.name.padEnd(18) + " " + m.stateStr.padEnd(10) + " health=" + m.health);
});
