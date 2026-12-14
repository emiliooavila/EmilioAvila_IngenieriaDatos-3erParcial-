/*
 * 01_init_replicaset.js
 * FarmaBajío · Sección III.1
 *
 * Inicia el replica set rsFarmabajio con tres miembros y espera a que se elija
 * un primario. Se ejecuta dentro del contenedor mongo1.
 *
 * Ejecutar con:
 *   docker exec farmabajio-rs1 mongosh "mongodb://mongo1:27017/admin?directConnection=true" \
 *     --quiet --file /work/scripts/01_init_replicaset.js
 */

print("==========================================================");
print(" III.1 · Iniciando el replica set rsFarmabajio");
print("==========================================================");

const config = {
  _id: "rsFarmabajio",
  members: [
    { _id: 0, host: "mongo1:27017" },
    { _id: 1, host: "mongo2:27017" },
    { _id: 2, host: "mongo3:27017" }
  ]
};

let yaIniciado = false;
try {
  rs.status();
  yaIniciado = true;
} catch (e) {
  // código 94 = NotYetInitialized
  if (e.code !== 94) throw e;
}

if (yaIniciado) {
  print("El replica set ya estaba iniciado; se conserva la configuración actual.");
} else {
  print("Enviando rs.initiate()...");
  printjson(rs.initiate(config));
}

// Esperar a que haya primario (la elección inicial suele tardar 1-2 s)
const t0 = Date.now();
let hello = db.hello();
while (!hello.isWritablePrimary) {
  if (Date.now() - t0 > 60000) throw new Error("No se eligió primario en 60 s");
  sleep(500);
  hello = db.hello();
}
print("");
print("Primario elegido en " + (Date.now() - t0) + " ms: " + hello.me);

print("");
print("Miembros del replica set:");
const estado = db.adminCommand({ replSetGetStatus: 1 });
estado.members.forEach(function (m) {
  print("  " + m.name.padEnd(18) + " " + m.stateStr.padEnd(10) + " health=" + m.health);
});

print("");
print("Configuración relevante:");
print("  nombre del set ........ " + estado.set);
print("  electionTimeoutMillis . " + db.adminCommand({ replSetGetConfig: 1 }).config.settings.electionTimeoutMillis);
print("  intervalo de heartbeat  " + db.adminCommand({ replSetGetConfig: 1 }).config.settings.heartbeatIntervalMillis + " ms");
