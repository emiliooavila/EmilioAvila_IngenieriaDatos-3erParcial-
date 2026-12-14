/*
 * 02_mongos_addshards.js
 * FarmaBajío · Sección IV.1 (parte 2)
 *
 * Se ejecuta contra mongos. Registra los dos shards en el clúster y muestra
 * que el router los reconoce.
 *
 * Ejecutar con:
 *   docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
 *     --quiet --file /work/scripts/02_mongos_addshards.js
 */

print("==========================================================");
print(" IV.1 · Registrando los shards en el clúster");
print("==========================================================");

function registrar(shardId, host) {
  const existentes = db.adminCommand({ listShards: 1 }).shards.map(function (s) { return s._id; });
  if (existentes.indexOf(shardId) >= 0) {
    print("  " + shardId + " ya estaba registrado");
    return;
  }
  printjson(sh.addShard(host));
}

registrar("rsShard1", "rsShard1/shard1:27017");
registrar("rsShard2", "rsShard2/shard2:27017");

print("");
print("Shards reconocidos por el clúster:");
const lista = db.adminCommand({ listShards: 1 });
lista.shards.forEach(function (s) {
  print("  " + s._id.padEnd(10) + " host=" + s.host);
});
print("  total de shards: " + lista.shards.length);

print("");
print("Versión del clúster (mongos y config server):");
print("  mongos ......... " + db.version());
const config = new Mongo("mongodb://configsvr:27017/admin?directConnection=true");
print("  config server .. " + config.getDB("admin").version());
config.close();
