/*
 * 02_demo_validacion.js
 * FarmaBajío · Sección II.2
 *
 * Intenta guardar recetas incompletas para demostrar que el validador
 * $jsonSchema de MongoDB las rechaza, y al final guarda una receta válida.
 *
 * Ejecutar con:
 *   docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/02_demo_validacion.js
 */

const d = db.getSiblingDB("farmabajio");

const pacienteOK = {
  paciente_id: "PAC-000123",
  nombre: "María González Ramírez",
  fecha_nacimiento: new Date("1988-04-17T00:00:00Z")
};

const medicoOK = {
  medico_id: "MED-004",
  nombre: "Dr. Ricardo Salas Ortiz",
  cedula_profesional: "8100411"
};

function imprimirReglas(reglas, sangria) {
  for (const regla of reglas) {
    let linea = sangria + "- " + (regla.operatorName || "propiedad");
    if (regla.propertyName) linea += " -> campo '" + regla.propertyName + "'";
    if (regla.missingProperties) linea += " -> faltan: " + regla.missingProperties.join(", ");
    if (regla.reason) {
      linea += " (" + regla.reason;
      if (regla.consideredValue !== undefined) linea += ": " + JSON.stringify(regla.consideredValue);
      linea += ")";
    }
    print(linea);
    if (regla.propertiesNotSatisfied) imprimirReglas(regla.propertiesNotSatisfied, sangria + "    ");
    if (regla.details) imprimirReglas(regla.details, sangria + "    ");
  }
}

function intentar(titulo, doc) {
  print("");
  print("----------------------------------------------------------");
  print(titulo);
  print("----------------------------------------------------------");
  try {
    const r = d.recetas.insertOne(doc);
    print("RESULTADO: ACEPTADO. _id = " + r.insertedId);
    return true;
  } catch (e) {
    print("RESULTADO: RECHAZADO por MongoDB.");
    print("  code    : " + e.code + (e.codeName ? " (" + e.codeName + ")" : ""));
    print("  mensaje : " + e.message);
    const detalles = e.errInfo && e.errInfo.details && e.errInfo.details.schemaRulesNotSatisfied;
    if (detalles) {
      print("  reglas incumplidas:");
      imprimirReglas(detalles, "    ");
    }
    return false;
  }
}

print("==========================================================");
print(" 02 · Demostración de la validación de 'recetas'");
print("==========================================================");
// Limpia solo las recetas de demostración de ejecuciones anteriores
d.recetas.deleteMany({ folio: { $regex: "^REC-2026-9" } });
print("Documentos válidos en la colección antes de empezar: " + d.recetas.countDocuments());

/* --- Caso 1: receta SIN paciente --- */
intentar("CASO 1 · Receta sin paciente", {
  folio: "REC-2026-900001",
  fecha: new Date("2026-12-06T10:15:00Z"),
  sucursal: "Aguascalientes",
  medico: medicoOK,
  medicamentos: [
    {
      medicamento_id: "MEDIC-001",
      nombre: "Paracetamol 500 mg",
      dosis: "1 tableta",
      frecuencia: "cada 8 horas",
      duracion_dias: NumberInt(5),
      cantidad: NumberInt(15),
      indicaciones: "Tomar después de los alimentos"
    }
  ],
  estado: "surtida",
  total_medicamentos: NumberInt(1)
});

/* --- Caso 2: receta con paciente pero SIN medicamentos --- */
intentar("CASO 2 · Receta con arreglo 'medicamentos' vacío", {
  folio: "REC-2026-900002",
  fecha: new Date("2026-12-06T10:20:00Z"),
  sucursal: "Zacatecas",
  paciente: pacienteOK,
  medico: medicoOK,
  medicamentos: [],
  estado: "surtida",
  total_medicamentos: NumberInt(0)
});

/* --- Caso 3 (extra): receta sin médico --- */
intentar("CASO 3 · Receta sin médico", {
  folio: "REC-2026-900003",
  fecha: new Date("2026-12-06T10:25:00Z"),
  sucursal: "Jalisco",
  paciente: pacienteOK,
  medicamentos: [
    {
      medicamento_id: "MEDIC-003",
      nombre: "Ibuprofeno 400 mg",
      dosis: "1 tableta",
      frecuencia: "cada 8 horas",
      duracion_dias: NumberInt(3),
      cantidad: NumberInt(9)
    }
  ],
  estado: "surtida",
  total_medicamentos: NumberInt(1)
});

/* --- Caso 4 (extra): medicamento al que le falta la dosis --- */
intentar("CASO 4 · Receta con un medicamento sin dosis", {
  folio: "REC-2026-900004",
  fecha: new Date("2026-12-06T10:30:00Z"),
  sucursal: "Aguascalientes",
  paciente: pacienteOK,
  medico: medicoOK,
  medicamentos: [
    {
      medicamento_id: "MEDIC-004",
      nombre: "Omeprazol 20 mg",
      frecuencia: "cada 24 horas",
      duracion_dias: NumberInt(14),
      cantidad: NumberInt(14)
    }
  ],
  estado: "surtida",
  total_medicamentos: NumberInt(1)
});

/* --- Caso 5: receta completa y válida --- */
intentar("CASO 5 · Receta completa (válida)", {
  folio: "REC-2026-900005",
  fecha: new Date("2026-12-06T10:35:00Z"),
  sucursal: "Aguascalientes",
  paciente: pacienteOK,
  medico: medicoOK,
  medicamentos: [
    {
      medicamento_id: "MEDIC-001",
      nombre: "Paracetamol 500 mg",
      dosis: "1 tableta",
      frecuencia: "cada 8 horas",
      duracion_dias: NumberInt(5),
      cantidad: NumberInt(15),
      indicaciones: "Tomar después de los alimentos"
    },
    {
      medicamento_id: "MEDIC-002",
      nombre: "Amoxicilina 500 mg",
      dosis: "1 cápsula",
      frecuencia: "cada 8 horas",
      duracion_dias: NumberInt(7),
      cantidad: NumberInt(21),
      indicaciones: "Completar el tratamiento aunque haya mejoría"
    }
  ],
  estado: "surtida",
  total_medicamentos: NumberInt(2)
});

print("");
print("==========================================================");
print("Documentos en 'recetas' al terminar: " + d.recetas.countDocuments() + " (solo la receta válida)");
print("==========================================================");
