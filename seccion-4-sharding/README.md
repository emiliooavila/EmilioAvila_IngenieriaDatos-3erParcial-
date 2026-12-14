# Examen tercer parcial · Ingeniería de Datos I
## Sección IV — Sharding en MongoDB

**Clúster:** 2 shards + 1 config server + 1 mongos · **Motor:** MongoDB 8.3 en Docker · **Datos:** 50,000 ventas de prueba

El sharding reparte una colección entre varios servidores para que el volumen y la carga no dependan de una sola máquina. Todo lo que sigue es salida real de los scripts, guardada en `evidencia/`.

| Contenedor | Papel | Hostname interno | Puerto en el host |
|---|---|---|---|
| `fb-mongos` | Router | `mongos` | 27020 |
| `fb-config` | Config server (`rsConfig`) | `configsvr` | 27021 |
| `fb-shard1` | Shard 1 (`rsShard1`) | `shard1` | 27022 |
| `fb-shard2` | Shard 2 (`rsShard2`) | `shard2` | 27023 |

> Este stack usa 27020-27023, así que puede convivir con el replica set de la Sección III (27017-27019). El acceso siempre es por `mongos`; los shards no se consultan directamente en producción.

---

## 0. Cómo reproducirlo

```bash
cd seccion-4-sharding
./run.sh
```

El script levanta el config server y los shards, inicializa sus replica sets, enciende mongos, registra los shards, crea la colección y carga las 50,000 ventas. La evidencia queda en `evidencia/`.

Pasos manuales:

```bash
docker compose up -d configsvr shard1 shard2

# IV.1 · inicializar los replica sets internos
./scripts/01_init_replicasets.sh

# IV.1 · encender mongos y registrar shards
docker compose up -d mongos
docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/02_mongos_addshards.js

# IV.2 · colección shardeada + 50,000 ventas
docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/03_cargar_ventas.js

# IV.3 · consultas
docker exec fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/04_consultas.js

# Detener (conserva datos)
docker compose down
```

| Archivo | Para qué sirve |
|---|---|
| `docker-compose.yml` | Config server, dos shards y mongos. |
| `scripts/01_init_replicasets.sh` | Inicia `rsConfig`, `rsShard1` y `rsShard2`. |
| `scripts/02_mongos_addshards.js` | Registra los shards desde mongos y muestra que los reconoce. |
| `scripts/03_cargar_ventas.js` | Crea `ventas` con shard key hasheada y carga 50,000 documentos. |
| `scripts/04_consultas.js` | Compara búsqueda por folio vs. por sucursal. |
| `evidencia/` | Salida real de cada paso. |

---

## IV.1 · Montaje y partes del clúster

Cada pieza se inició como replica set de un solo nodo (MongoDB lo exige: el config server y cada shard deben ser replica sets, aunque tengan un solo miembro).

```
--- rsConfig (configsvr) ---
rsConfig listo. Primario: configsvr:27017 (512 ms)

--- rsShard1 (shard1) ---
rsShard1 listo. Primario: shard1:27017 (512 ms)

--- rsShard2 (shard2) ---
rsShard2 listo. Primario: shard2:27017 (511 ms)

--- Resumen ---
  configsvr:27017  set=rsConfig  primario=true
  shard1:27017     set=rsShard1  primario=true
  shard2:27017     set=rsShard2  primario=true
```

Los shards se registran desde mongos:

```js
sh.addShard("rsShard1/shard1:27017");
sh.addShard("rsShard2/shard2:27017");
```

```
Shards reconocidos por el clúster:
  rsShard1   host=rsShard1/shard1:27017
  rsShard2   host=rsShard2/shard2:27017
  total de shards: 2

Versión del clúster (mongos y config server):
  mongos ......... 8.3.17
  config server .. 8.3.17
```

### ¿Para qué sirve cada parte?

- **mongos (router):** es la puerta de entrada del clúster. No guarda datos. Recibe la consulta del cliente, usa los metadatos del config server para saber qué shard tiene cada rango de la shard key, envía la operación a los shards necesarios y **junta y ordena** los resultados. Para la aplicación es como si fuera un solo MongoDB.
- **config server:** guarda los metadatos del clúster: qué shards existen, cómo está partida la colección en *chunks*, en qué shard vive cada chunk y el estado del balanceador. Es el "mapa" que consulta mongos. Se monta como replica set para que ese mapa no se pierda si falla un servidor.
- **shards:** son los servidores que almacenan los datos de verdad. Cada shard guarda un subconjunto de los documentos según la shard key. Aquí cada shard es un replica set de un nodo (`rsShard1`, `rsShard2`), que en producción tendría réplicas para alta disponibilidad.
- **balanceador (balancer):** proceso interno del clúster que mueve chunks de un shard a otro para equilibrar el volumen. En esta prueba cada shard quedó con un chunk y ~50% de los datos.

---

## IV.2 · Colección `ventas` repartida por folio hasheado

```js
sh.enableSharding("farmabajio");
sh.shardCollection("farmabajio.ventas", { folio: "hashed" });
```

```
  colección shardeada: farmabajio.ventas
  shard key .......... {"folio":"hashed"}
  particionada ....... sí

Carga terminada: 50000 ventas en 1484 ms (33693 docs/s)
```

Cada venta tiene `folio`, `sucursal`, `fecha`, `cliente` y `total`. La shard key es **`folio` con hash**, no `sucursal`, porque el folio es único y su hash reparte los documentos de forma pareja; una sucursal, en cambio, concentraría demasiados datos en un shard (y solo hay tres).

**Documentos por shard:**

```
  rsShard1   docs=24882
  rsShard2   docs=25118
  Total: 50000

Shard rsShard1 ... docs: 24882, chunks: 1
Shard rsShard2 ... docs: 25118, chunks: 1
Totals: 50,000 docs, 2 chunks
  Shard rsShard1 -> 49.76 % docs
  Shard rsShard2 -> 50.23 % docs
```

Quedaron prácticamente mitad y mitad. El sharding creó automáticamente el índice `{ folio: "hashed" }` (`folio_hashed`), que es obligatorio para usar esa shard key.

---

## IV.3 · Buscar por folio vs. buscar por sucursal

### Por folio (sí es la shard key)

```js
db.ventas.find({ folio: "VEN-2026-000123" }).explain("executionStats")
```

```
  etapa del plan ........ SINGLE_SHARD
  shards consultados .... 1  [rsShard1]
  documentos devueltos .. 1
  documentos examinados . 1
  tiempo ................ 1 ms
```

### Por sucursal (no es la shard key)

```js
db.ventas.find({ sucursal: "Aguascalientes" }).explain("executionStats")
```

```
  etapa del plan ........ SHARD_MERGE
  shards consultados .... 2  [rsShard1, rsShard2]
  documentos devueltos .. 16489
  documentos examinados . 50000
  tiempo ................ 51 ms
```

### ¿A qué se debe la diferencia?

- **Por folio:** mongos calcula el **hash del folio**, busca ese valor en el mapa de chunks del config server y sabe exactamente en qué shard vive. Solo consulta **1 shard** (`SINGLE_SHARD`) y examina **1 documento**. El costo no crece con el tamaño del clúster.
- **Por sucursal:** `sucursal` no forma parte de la shard key, así que mongos no puede saber en qué shard están esas ventas. Envía la consulta a **todos los shards** (*scatter-gather*), cada shard la resuelve sobre sus datos locales y mongos **une los resultados** (`SHARD_MERGE`). Se examinan los 50,000 documentos y el tiempo es mucho mayor. Si se agregara un índice por `sucursal`, cada shard tardaría menos, pero **seguiría visitando los 2 shards**.

Por eso la shard key se elige pensando en la consulta más común. Como aquí el caso de uso principal es "buscar una venta por folio", el folio hasheado es una buena elección para el reparto; si la consulta dominante fuera "ventas de una sucursal en un rango de fechas", convendría una shard key compuesta como `{ sucursal: 1, fecha: 1 }` (tema de la Sección V).

### Conteo por sucursal (agregación distribuida)

```
  Aguascalientes ventas= 16489  total=$20872797.73
  Jalisco        ventas= 16747  total=$21304994.76
  Zacatecas      ventas= 16764  total=$21413827.54
```

El conteo también recorre ambos shards y mongos combina las parcialidades; es el comportamiento esperado cuando el campo de agrupación no es la shard key.

---

## Evidencia

- `evidencia/01_init_replicasets.txt`
- `evidencia/02_mongos_addshards.txt`
- `evidencia/03_cargar_ventas.txt`
- `evidencia/04_consultas.txt`

Los archivos contienen la salida real de los scripts y sirven para las capturas del reporte. El clúster queda corriendo; se detiene con `docker compose down` (o `down -v` para borrar los datos).
