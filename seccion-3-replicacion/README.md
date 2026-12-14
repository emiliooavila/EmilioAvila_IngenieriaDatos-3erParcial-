# Examen tercer parcial · Ingeniería de Datos I
## Sección III — Replica set de MongoDB

**Set:** `rsFarmabajio` · **Motor:** MongoDB 8.3 en Docker · **Datos de prueba:** diciembre 2026

El cluster tiene tres servidores con los mismos datos. Uno es **primario** (recibe escrituras) y dos son **secundarios** (replican y pueden tomar el relevo). Todo lo que sigue es salida real de los scripts, guardada en `evidencia/`.

| Contenedor | Hostname en la red | Puerto en el host | Puerto interno |
|---|---|---|---|
| `farmabajio-rs1` | `mongo1` | 27017 | 27017 |
| `farmabajio-rs2` | `mongo2` | 27018 | 27017 |
| `farmabajio-rs3` | `mongo3` | 27019 | 27017 |

> Los tres hablan entre sí por los nombres `mongo1`, `mongo2` y `mongo3` dentro de la red de Docker. Por eso, desde el host hay que conectarse con `directConnection=true`; si no, el driver intenta resolver esos nombres y falla.

---

## 0. Cómo reproducirlo

```bash
cd seccion-3-replicacion
./run.sh
```

El script levanta los tres nodos, espera a que estén saludables, inicializa el set, guarda recetas, hace el failover y (opcional) la demostración de dos nodos caídos. La evidencia queda en `evidencia/`.

Para hacerlo a mano:

```bash
docker compose up -d

# III.1
docker exec farmabajio-rs1 mongosh "mongodb://mongo1:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/01_init_replicaset.js

# III.2
docker exec farmabajio-rs1 mongosh "mongodb://mongo1:27017/admin?directConnection=true" \
  --quiet --file /work/scripts/02_demo_replicacion.js

# III.3
./scripts/03_failover.sh

# III.4 (opcional)
./scripts/04_dos_caidos.sh

# Detener
docker compose down          # conserva los datos
docker compose down -v       # borra también los volúmenes
```

> La Sección II usa el puerto 27017, igual que `rs1`. Para no chocar, el stack de la Sección II debe estar detenido mientras corre este. Se detuvo con `docker compose down` (los datos de la Sección II siguen en su volumen).

| Archivo | Para qué sirve |
|---|---|
| `docker-compose.yml` | Tres `mongod` con `--replSet rsFarmabajio`, puertos 27017-27019 y volúmenes propios. |
| `scripts/01_init_replicaset.js` | Ejecuta `rs.initiate()` y espera al primario. |
| `scripts/02_demo_replicacion.js` | Inserta 5 recetas con `w:majority` y las lee desde los dos secundarios. |
| `scripts/03_failover.sh` | Apaga el primario, mide la elección, inserta una receta y reintegra el nodo. |
| `scripts/04_dos_caidos.sh` | Demostración opcional: apaga dos nodos y comprueba que no se puede escribir. |
| `evidencia/` | Salida real de cada paso. |

---

## III.1 · Montaje y roles

Configuración del set:

```js
rs.initiate({
  _id: "rsFarmabajio",
  members: [
    { _id: 0, host: "mongo1:27017" },
    { _id: 1, host: "mongo2:27017" },
    { _id: 2, host: "mongo3:27017" }
  ]
});
```

Resultado real:

```
Enviando rs.initiate()...
{ ok: 1, ... }

Primario elegido en 11094 ms: mongo1:27017

Miembros del replica set:
  mongo1:27017       PRIMARY    health=1
  mongo2:27017       SECONDARY  health=1
  mongo3:27017       SECONDARY  health=1

Configuración relevante:
  nombre del set ........ rsFarmabajio
  electionTimeoutMillis . 10000
  intervalo de heartbeat  2000 ms
```

**Respuesta:** el primario es **`mongo1`** y los secundarios son **`mongo2`** y **`mongo3`**.

- El **primario** es el único que acepta escrituras; las guarda en su *oplog* (bitácora de operaciones).
- Los **secundarios** copian el oplog del primario de forma asíncrona y aplican las operaciones. Pueden atender lecturas si el cliente lo pide (`readPreference`).
- Los tres se mandan *heartbeats* cada 2 s y, si el primario deja de responder, los secundarios convocan una elección (tiempo máximo por defecto: 10 s, `electionTimeoutMillis`).
- Los 11 s de la primera elección se deben a que el set acaba de crearse: los nodos tienen que descubrirse, intercambiar configuración y elegir; en regímenes normales el failover tarda menos (ver III.3).

---

## III.2 · Escribir en el primario y leer en los secundarios

Se insertaron 5 recetas en `mongo1` con `writeConcern: { w: "majority" }`, es decir, MongoDB confirma la escritura cuando la mayoría (2 de 3) ya la tiene.

```
Nodo conectado ......... mongo1:27017
Primario del set ....... mongo1:27017
¿Este nodo es primario? true
Secundarios ............ mongo2:27017, mongo3:27017

Recetas insertadas en el primario (w:majority): 5 en 43 ms
Total en el primario: 5

  Secundario mongo2:27017:
    estado .......... SECONDARY
    recetas visibles  5 (sincronizadas en ~10 ms)
    ejemplo leído ... {"folio":"REC-2026-RS002","paciente":{"nombre":"Jorge Salinas Cruz"},"medicamentos":[...]}

  Secundario mongo3:27017:
    estado .......... SECONDARY
    recetas visibles  5 (sincronizadas en ~9 ms)
    ...
```

**Respuesta:** sí, las recetas guardadas en el primario aparecen en los dos secundarios. La replicación es casi inmediata en una red local (del orden de milisegundos), porque los secundarios están conectados y solo aplican las operaciones del oplog. En un enlace lento o con mucha carga habría un retraso (*replication lag*), y por eso conviene `w:"majority"` cuando no se puede perder la venta/receta.

Para leer de un secundario hay que indicarlo, porque por defecto las lecturas van al primario:

```js
db.getMongo().setReadPref("secondaryPreferred");
// o en la URI: ?readPreference=secondaryPreferred
```

---

## III.3 · Apagar el primario y reintegrarlo

Se apagó el contenedor del primario (`farmabajio-rs1`) y se monitoreó desde `mongo2`:

```
Primario actual: mongo1:27017 (farmabajio-rs1)
Nodo observador: mongo2 (farmabajio-rs2)

--- Apagando el primario (farmabajio-rs1) ---
Nuevo primario: mongo2:27017
Tiempo hasta tener primario nuevo: 5483 ms (~5.5 s)

--- Estado del set con el primario anterior apagado ---
  mongo1:27017       (not reachable/healthy)  (health=0)
  mongo2:27017       PRIMARY  (health=1)
  mongo3:27017       SECONDARY  (health=1)
```

**¿Qué servidor toma su lugar?** `mongo2`, y tardó **~5.5 segundos** en quedar como primario (medido desde que se detuvo el contenedor). El tiempo depende de cuándo los secundarios detectan la caída y del *election timeout*; con los valores por defecto (heartbeat cada 2 s, timeout de 10 s) un failover típico cae en el rango de 5 a 12 segundos.

Antes de reintegrar el nodo se insertó una receta nueva (`REC-2026-RS006`) en el nuevo primario, para comprobar que el nodo que vuelve se pone al día:

```
--- Insertando una receta nueva en el primario elegido ---
Recetas en el nuevo primario: 6

--- Volviendo a encender el primario anterior (farmabajio-rs1) ---
Estado al volver: SECONDARY
Tiempo hasta quedar como secundario: 3132 ms (~3.1 s)
Recetas visibles en el nodo que volvió: 6 (incluye REC-2026-RS006)
¿Volvió como primario? NO

--- Estado final ---
  mongo1:27017       SECONDARY  (health=1)
  mongo2:27017       PRIMARY  (health=1)
  mongo3:27017       SECONDARY  (health=1)
```

**¿Regresa como primario o como secundario?** Regresa como **secundario**, y además sincroniza la receta que se escribió mientras estaba apagado.

**¿Por qué?** Porque al encenderse se encuentra con un primario vigente (`mongo2`) que ganó una elección con un *term* (número de época) más nuevo. Un nodo que vuelve no fuerza una elección: se une al set, pide el oplog que le falta y se queda como secundario. Que haya sido primario antes no le da prioridad especial; con prioridades iguales, el primario actual sigue siéndolo hasta que falle o se le haga *stepdown*. Solo volvería a ser primario si se apagara el actual o si se cambiaran las prioridades y se forzara una elección.

---

## III.4 · Si se apagan dos de los tres servidores

Aunque el examen no pedía probarlo, se dejó una demostración (`04_dos_caidos.sh`). Se apagaron `rs2` y `rs3` (el primario y un secundario) y quedó vivo `rs1`:

```
--- Estado con un solo nodo vivo ---
  nodo ................ mongo1:27017
  ¿es primario? ....... false
  primario conocido ... (ninguno)
  ¿es secundario? ..... true
  mongo1:27017       SECONDARY  (health=1)
  mongo2:27017       (not reachable/healthy)  (health=0)
  mongo3:27017       (not reachable/healthy)  (health=0)

--- Intentando insertar una receta en el único nodo vivo ---
RESULTADO: escritura RECHAZADA por MongoDB
  code    : 10107
  codeName: NotWritablePrimary
  mensaje : not primary
```

**Respuesta:** **no**, no se podría seguir guardando información.

**¿Por qué?** Un replica set necesita **mayoría (quórum)** para elegir y mantener un primario. Con 3 nodos, la mayoría es `⌊3/2⌋ + 1 = 2`. Si se caen dos, solo queda uno:

- Ese nodo no puede reunir 2 votos, así que no puede elegirse primario.
- Si el que queda vivo era el primario, al perder contacto con la mayoría termina cediendo el puesto (*stepdown*) y deja de aceptar escrituras; con `w:"majority"` tampoco podría confirmarlas.
- El nodo que queda puede atender lecturas si el cliente usa `readPreference: secondary`, pero son lecturas de una copia que ya no se actualiza (datos potencialmente obsoletos).

Al volver a encender los dos nodos, se recupera el quórum y el set elige primario de nuevo (en la prueba, **~5 s**):

```
Primario de nuevo en línea: mongo1:27017
Tiempo de recuperación: 5 s

--- Estado final ---
  mongo1:27017       PRIMARY  (health=1)
  mongo2:27017       SECONDARY  (health=1)
  mongo3:27017       SECONDARY  (health=1)
```

Esto es justamente la diferencia entre *alta disponibilidad* (se cae un nodo y el sistema sigue) y *tolerancia a particiones*: con 3 nodos se tolera **un** fallo; para tolerar dos harían falta al menos 5 nodos (mayoría = 3).

---

## Evidencia

- `evidencia/01_init_replicaset.txt`
- `evidencia/02_demo_replicacion.txt`
- `evidencia/03_failover.txt`
- `evidencia/04_dos_caidos.txt`

Los archivos son la salida real de los scripts; sirven para las capturas del reporte. El cluster quedó corriendo con `mongo1` como primario; se detiene con `docker compose down` (o `down -v` para borrar los datos).
