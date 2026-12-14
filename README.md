# Resolución del tercer exámen parcial por Jorge Emilio Avila Valadez

**Materia:** Ingeniería de Datos I · **Profesor:** Gerardo Salazar Salazar · **Caso:** FarmaBajío
**Tecnología principal:** MongoDB 8 sobre Docker · **Periodo:** Agosto - Diciembre 2026

Este repositorio contiene la resolución completa del tercer examen parcial. La Sección I es de análisis y las Secciones II, III y IV se implementaron y probaron con contenedores reales. Cada sección tiene su propio `README.md` con las respuestas, los scripts usados y la evidencia de ejecución.

---

## Contenido

- [Descripción general](#descripción-general)
- [Requisitos](#requisitos)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Cómo levantar los contenedores y correr las pruebas](#cómo-levantar-los-contenedores-y-correr-las-pruebas)
- [Sección I · Selección de modelo NoSQL](#sección-i--selección-de-modelo-nosql)
- [Sección II · Recetas médicas en MongoDB](#sección-ii--recetas-médicas-en-mongodb)
- [Sección III · Replica set](#sección-iii--replica-set)
- [Sección IV · Sharding](#sección-iv--sharding)
- [Sección V · Elección de la shard key](#sección-v--elección-de-la-shard-key)
- [Puertos y convivencia de los stacks](#puertos-y-convivencia-de-los-stacks)
- [Evidencias y capturas](#evidencias-y-capturas)
- [Problemas comunes](#problemas-comunes)
- [Notas para Linux y Windows](#notas-para-linux-y-windows)

---

## Descripción general

FarmaBajío es una cadena de farmacias con sucursales en Aguascalientes, Zacatecas y Jalisco. El examen pide resolver cinco escenarios sobre sus datos:

| Sección | Tema | ¿Se ejecuta? | Carpeta |
|---|---|---|---|
| I | Elegir modelo NoSQL (clave-valor, columnas, documentos, grafos, relacional) | No, es análisis | — (resumen en este README) |
| II | Diseñar y validar recetas médicas en MongoDB, cargar 10,000 y crear un índice | Sí | `seccion-2-mongodb/` |
| III | Replica set de 3 nodos: roles, réplica, failover y quórum | Sí | `seccion-3-replicacion/` |
| IV | Clúster de sharding: 2 shards, config server y mongos; 50,000 ventas | Sí | `seccion-4-sharding/` |
| V | Elegir la shard key para "ventas de una sucursal en un rango de fechas" | No, es análisis | `seccion-5-shard-key/` |

Cada sección es independiente: tiene su propio `docker-compose.yml`, su `run.sh` y su carpeta `evidencia/`. No hay una base de datos que descargar; todos los datos de prueba se generan con los scripts.

---

## Requisitos

- **Docker Engine** (Linux) o **Docker Desktop** (Windows/macOS), con el plugin **Compose v2** (`docker compose`, no `docker-compose`).
- Al menos **2 GB de RAM libre** para Docker (la Sección IV levanta 4 contenedores; la III, 3).
- Puertos libres: **27017-27023**.
- `mongosh` **no** hace falta instalarlo en el host: se ejecuta dentro de los contenedores.

Verificación rápida:

```bash
docker --version
docker compose version
```

---

## Estructura del repositorio

```
.
├── README.md                        # este archivo
├── Examen tercer parcial Ingenieria de datos 1.pdf
│
├── seccion-2-mongodb/
│   ├── README.md                    # respuestas II.1, II.2 y II.3
│   ├── docker-compose.yml           # MongoDB 8 en el puerto 27017
│   ├── run.sh                       # ejecuta todo y guarda evidencia
│   ├── scripts/
│   │   ├── 01_crear_coleccion.js    # validador $jsonSchema + catálogos
│   │   ├── 02_demo_validacion.js    # recetas incompletas rechazadas
│   │   ├── 03_cargar_recetas.js     # 10,000 recetas de prueba
│   │   └── 04_indice_busqueda.js    # búsqueda antes/después del índice
│   └── evidencia/                   # salida real de cada script
│
├── seccion-3-replicacion/
│   ├── README.md                    # respuestas III.1 a III.4
│   ├── docker-compose.yml           # rs1, rs2 y rs3 (puertos 27017-27019)
│   ├── run.sh
│   ├── scripts/
│   │   ├── 01_init_replicaset.js    # rs.initiate y espera del primario
│   │   ├── 02_demo_replicacion.js   # escribe en primario, lee secundarios
│   │   ├── 03_failover.sh           # apaga primario, mide elección, reintegra
│   │   └── 04_dos_caidos.sh         # demuestra la pérdida de quórum
│   └── evidencia/
│
├── seccion-4-sharding/
│   ├── README.md                    # respuestas IV.1 a IV.3
│   ├── docker-compose.yml           # config server, 2 shards y mongos
│   ├── run.sh
│   ├── scripts/
│   │   ├── 01_init_replicasets.sh   # inicia rsConfig, rsShard1 y rsShard2
│   │   ├── 02_mongos_addshards.js   # registra los shards
│   │   ├── 03_cargar_ventas.js      # shard key hasheada + 50,000 ventas
│   │   └── 04_consultas.js          # folio vs. sucursal (1 shard vs. 2)
│   └── evidencia/
│
└── seccion-5-shard-key/
    └── README.md                    # tabla y justificación de la shard key
```

---

## Cómo levantar los contenedores y correr las pruebas

Cada sección se ejecuta con su propio `run.sh`, que levanta los contenedores, espera a que estén saludables y corre los scripts en orden. La salida se guarda en `evidencia/`.

### Sección II

```bash
cd seccion-2-mongodb
./run.sh
docker compose down      # al terminar
```

### Sección III

> Importante: la Sección III publica el puerto **27017**, igual que la Sección II. Detén una antes de levantar la otra.

```bash
cd seccion-3-replicacion
./run.sh
```

### Sección IV

Usa los puertos **27020-27023**, así que puede correr al mismo tiempo que la Sección III.

```bash
cd seccion-4-sharding
./run.sh
```

### Todo en secuencia

```bash
cd seccion-2-mongodb && ./run.sh && docker compose down && cd ..

cd seccion-3-replicacion && ./run.sh && cd ..

cd seccion-4-sharding && ./run.sh && cd ..

# limpieza final
(cd seccion-3-replicacion && docker compose down)
(cd seccion-4-sharding && docker compose down)
```

> Los `_id`, los tiempos y los archivos de evidencia cambian entre corridas. Los conteos y los resultados de las pruebas se mantienen porque los generadores usan una semilla fija. Si vuelves a correr un `run.sh`, la evidencia anterior se sobrescribe.

### Pruebas manuales

Cada `README.md` de sección incluye los comandos equivalentes para ejecutar paso por paso y para tomar capturas. En general, las conexiones se hacen dentro de los contenedores, por ejemplo:

```bash
docker exec -it farmabajio-mongo mongosh farmabajio
docker exec -it fb-mongos mongosh "mongodb://mongos:27017/admin?directConnection=true"
```

No uses el navegador en `localhost:27017`: MongoDB no habla HTTP y el navegador mostrará `ERR_EMPTY_RESPONSE`. Eso es normal; la verificación se hace con `mongosh` o con una interfaz como MongoDB Compass.

---

## Sección I · Selección de modelo NoSQL

Esta sección es teórica. El criterio general es: **clave-valor** para accesos por identificador y datos efímeros; **columnas anchas** para series de tiempo y escrituras masivas; **documentos** para estructuras variables que se leen juntas; **grafos** para relaciones; **relacional** cuando importan las transacciones y la integridad.

### Ventajas de NoSQL frente a una relacional

1. **Esquema flexible.** El catálogo de productos puede tener campos distintos por categoría (un medicamento lleva principio activo y dosis; una crema no) sin migrar tablas.
2. **Escalabilidad horizontal y alto volumen de escritura.** Los sensores de los refrigeradores de vacunas escriben cada 10 segundos en las tres sucursales; un motor distribuido reparte esas escrituras entre nodos.

### Desventajas

1. **Menos garantías ACID.** La facturación y la contabilidad necesitan que la venta y su asiento contable se confirmen juntos; un modelo NoSQL mal elegido puede dejar inconsistencias.
2. **Consultas relacionales y reportes complejos son más costosos.** Un reporte de ventas por sucursal, medicamento y mes cruza varias entidades; en SQL es natural y en NoSQL puede requerir duplicar datos o procesos aparte.

### Modelo elegido por necesidad

| Necesidad | Modelo | Motivo |
|---|---|---|
| a) Carrito de compras | Clave-valor | Acceso por sesión/usuario, datos pequeños y temporales. |
| b) Temperatura de refrigeradores cada 10 s | Columnas anchas | Series de tiempo, escrituras masivas y consultas por rango. |
| c) Interacciones entre medicamentos | Grafos | Lo importante son las relaciones y los recorridos entre medicamentos. |
| d) Catálogo con categorías distintas | Documentos | Cada categoría tiene atributos propios y el producto se lee completo. |
| e) Facturación y contabilidad | Relacional | Transacciones, integridad referencial y reportes agregados. |

---

## Sección II · Recetas médicas en MongoDB

**Qué comprueba:** diseño de documentos (qué se embebe y qué se referencia), validación con `$jsonSchema` y el impacto real de un índice.

**Cómo correrlo:**

```bash
cd seccion-2-mongodb
./run.sh
```

**Scripts:**

- `scripts/01_crear_coleccion.js`: crea `recetas` con validador (`required`, `minItems: 1`, `validationAction: "error"`) y siembra `pacientes`, `medicos` y `medicamentos_catalogo`.
- `scripts/02_demo_validacion.js`: intenta guardar recetas incompletas y muestra el rechazo con código **121** (`Document failed validation`); la receta completa sí se guarda.
- `scripts/03_cargar_recetas.js`: genera y carga **10,000 recetas** (1 a 4 medicamentos cada una) con una semilla fija.
- `scripts/04_indice_busqueda.js`: compara la búsqueda por paciente antes y después del índice compuesto `{ "paciente.paciente_id": 1, "fecha": -1 }`.

**Resultados de referencia:**

- Validación: receta sin paciente → `required -> faltan: paciente`; receta con `medicamentos: []` → `minItems`.
- Carga: 10,000 recetas en ~0.6 s.
- Antes del índice: `SORT -> COLLSCAN`, **10,000 documentos examinados** para devolver 3.
- Después: `FETCH -> IXSCAN`, **3 documentos examinados**; en 200 búsquedas, de ~1.4 s a ~0.3 s.

Detalle completo en [`seccion-2-mongodb/README.md`](seccion-2-mongodb/README.md).

---

## Sección III · Replica set

**Qué comprueba:** alta disponibilidad con 3 nodos: quién es primario, cómo se replica, qué pasa cuando el primario se cae y por qué dos nodos caídos detienen las escrituras.

**Cómo correrlo:**

```bash
cd seccion-3-replicacion
./run.sh
```

**Scripts:**

- `scripts/01_init_replicaset.js`: ejecuta `rs.initiate()` con `mongo1`, `mongo2` y `mongo3`, y espera al primario.
- `scripts/02_demo_replicacion.js`: inserta 5 recetas con `w:"majority"` y las lee desde los dos secundarios (con `readPreference`).
- `scripts/03_failover.sh`: apaga el primario, mide el tiempo de elección, inserta una receta mientras está caído, reinicia el nodo y comprueba que vuelve como secundario y sincronizado.
- `scripts/04_dos_caidos.sh`: apaga dos nodos y demuestra que el restante no puede aceptar escrituras (`10107 NotWritablePrimary`).

**Resultados de referencia:**

- Primario inicial: `mongo1`; secundarios: `mongo2` y `mongo3`.
- Las 5 recetas aparecen en ambos secundarios en milisegundos.
- Failover: `mongo2` toma el relevo en **~5.5 s**.
- `mongo1` regresa como **SECONDARY** (no fuerza elección) y sincroniza la receta nueva.
- Con 2 de 3 nodos caídos no hay quórum: no se puede escribir. Mayoría = 2.

Detalle completo en [`seccion-3-replicacion/README.md`](seccion-3-replicacion/README.md).

---

## Sección IV · Sharding

**Qué comprueba:** cómo se reparte una colección entre shards, qué papel juega cada componente y por qué una consulta puede ir a uno o a todos los shards.

**Cómo correrlo:**

```bash
cd seccion-4-sharding
./run.sh
```

**Scripts:**

- `scripts/01_init_replicasets.sh`: inicia el config server (`rsConfig`) y los dos shards (`rsShard1`, `rsShard2`), cada uno como replica set de un nodo.
- `scripts/02_mongos_addshards.js`: enciende el router y registra los shards con `sh.addShard`.
- `scripts/03_cargar_ventas.js`: crea `ventas` con shard key `{ folio: "hashed" }` y carga **50,000 ventas**.
- `scripts/04_consultas.js`: compara una búsqueda por folio (shard key) contra una por sucursal (no es shard key) y muestra a cuántos shards fue cada una.

**Componentes:**

- **mongos:** router; no guarda datos, dirige las consultas y une resultados.
- **config server:** guarda los metadatos (shards, chunks y ubicación de cada rango).
- **shards:** almacenan los datos; aquí cada uno es un replica set.
- **balanceador:** mueve chunks para equilibrar.

**Resultados de referencia:**

- 2 shards reconocidos.
- 50,000 ventas distribuidas en **24,882 / 25,118** documentos (~50/50).
- Por folio: `SINGLE_SHARD`, **1 shard**, 1 documento examinado.
- Por sucursal: `SHARD_MERGE`, **2 shards**, 50,000 documentos examinados y luego filtrados.

Detalle completo en [`seccion-4-sharding/README.md`](seccion-4-sharding/README.md).

---

## Sección V · Elección de la shard key

Esta sección es de análisis; no requiere contenedores. La consulta más común es "ventas de una sucursal en un rango de fechas".

| Campo | ¿Buena shard key? | Motivo |
|---|---|---|
| `sucursal` | No | Solo 3 valores: poca cardinalidad, no reparte y puede desbalancear. |
| `fecha` | No | Monótona: concentra las escrituras nuevas en el último chunk (*hotspot*). |
| `cliente` | No | No corresponde a la consulta principal: obliga a recorrer todos los shards. |
| `{ sucursal, fecha }` | **Sí** | Igualdad por sucursal + rango por fecha: dirige la consulta y reparte por fechas. |

El folio creciente por **rangos** también genera un hotspot: todas las inserciones caen en el último chunk y un solo shard recibe la carga. Por eso en la Sección IV se usó `hashed`, que reparte las escrituras a costa de perder las consultas por rango de folio.

Detalle completo en [`seccion-5-shard-key/README.md`](seccion-5-shard-key/README.md).

---

## Puertos y convivencia de los stacks

| Stack | Contenedores | Puertos en el host |
|---|---|---|
| Sección II | `farmabajio-mongo` | **27017** |
| Sección III | `farmabajio-rs1`, `rs2`, `rs3` | **27017**, 27018, 27019 |
| Sección IV | `fb-mongos`, `fb-config`, `fb-shard1`, `fb-shard2` | **27020**, 27021, 27022, 27023 |

- **II y III no pueden correr a la vez**: ambas usan 27017. Detén una con `docker compose down` antes de levantar la otra.
- **III y IV sí pueden convivir**, porque usan rangos distintos. Aun así, para las capturas es más claro correr una a la vez.
- `docker compose down` elimina contenedores y red, pero **conserva los datos** en los volúmenes. `docker compose down -v` también borra los datos.

Comprobar puertos ocupados:

```bash
# Linux
ss -ltnp | grep -E ':270[0-9]{2}'

# Windows (PowerShell)
netstat -ano | findstr 27017
```

---

## Evidencias y capturas

Cada sección guarda la salida real de sus scripts en su carpeta `evidencia/`. Esos archivos son los que se usan para las capturas del reporte, y también se pueden reproducir ejecutando los comandos de cada README.

```
seccion-2-mongodb/evidencia/
├── 01_crear_coleccion.txt
├── 02_demo_validacion.txt
├── 03_cargar_recetas.txt
└── 04_indice_busqueda.txt

seccion-3-replicacion/evidencia/
├── 01_init_replicaset.txt
├── 02_demo_replicacion.txt
├── 03_failover.txt
└── 04_dos_caidos.txt

seccion-4-sharding/evidencia/
├── 01_init_replicasets.txt
├── 02_mongos_addshards.txt
├── 03_cargar_ventas.txt
└── 04_consultas.txt
```

Las capturas deben mostrar el comando y su resultado, no solo el resultado. Los README de cada sección incluyen la lista exacta de comandos por punto del examen.

---

## Problemas comunes

**`Bind for 0.0.0.0:27017 failed: port is already allocated`**
Hay otro stack usando 27017. Detén la Sección II o III según corresponda:

```bash
cd seccion-3-replicacion && docker compose down
# o
cd seccion-2-mongodb && docker compose down
```

**`This page isn't working / ERR_EMPTY_RESPONSE` en `localhost:27017`**
Es normal: MongoDB no atiende HTTP. Usa `mongosh` dentro del contenedor o MongoDB Compass.

**`permission denied: ./run.sh`**
Falta el permiso de ejecución:

```bash
chmod +x run.sh scripts/*.sh
```

**`docker compose` no existe**
Docker Desktop/Engine debe incluir Compose v2. Actualízalo; no uses el antiguo `docker-compose`.

**Los contenedores no llegan a `healthy`**
Revisa los logs y dale más RAM a Docker:

```bash
docker compose logs --tail 50
docker ps -a
```

**Quiero empezar de cero**
Borra también los volúmenes:

```bash
docker compose down -v
```

---

## Notas para Linux y Windows

### Linux

- Instala Docker Engine y el plugin Compose v2; agrega tu usuario al grupo `docker` (`sudo usermod -aG docker $USER`) y vuelve a iniciar sesión, o usa `sudo` en los comandos.
- Los scripts `.sh` ya tienen permiso de ejecución en el repositorio; si clonas y pierden el bit, ejecuta `chmod +x`.
- Verifica puertos con `ss -ltnp`.

### Windows

- Usa **Docker Desktop con backend WSL 2**. Es lo más cercano al entorno en que se probó el proyecto.
- **Clona y ejecuta dentro de WSL 2** (por ejemplo en `~/proyectos`), no en `/mnt/c/...`: así se conservan los permisos de ejecución, los finales de línea LF y el rendimiento de los volúmenes.
- Si trabajas desde PowerShell, los `./run.sh` necesitan WSL o Git Bash:

  ```powershell
  wsl bash -c "cd ~/proyectos/tercer-parcial/seccion-2-mongodb && ./run.sh"
  ```

  También puedes ejecutar los comandos `docker exec ...` y `docker compose ...` manualmente, como se describen en cada README.
- Si Git convierte los finales de línea a CRLF, los `.sh` fallan con `bad interpreter`. Solución:

  ```bash
  git config --global core.autocrlf input
  git rm --cached -r . && git reset --hard
  ```

- Los puertos 27017-27023 deben estar libres también en Windows; Docker Desktop los publica en el host.

---

## Autor

**Jorge Emilio Avila Valadez** · Ingeniería en Sistemas Computacionales · 7° semestre
Repositorio: <https://github.com/emiliooavila/EmilioAvila_IngenieriaDatos-3erParcial->
