# Examen tercer parcial · Ingeniería de Datos I
## Sección II — Recetas médicas en MongoDB

**Base de datos:** `farmabajio` · **Motor:** MongoDB 8.3 en Docker · **Fecha de los datos de prueba:** diciembre 2026

Este directorio contiene la solución completa de la Sección II: el diseño del documento, la colección con validación, la carga de 10,000 recetas y la comparación de la búsqueda antes y después de crear el índice. Todos los resultados que se muestran abajo son salida real de los scripts, guardada en `evidencia/`.

---

## 0. Cómo reproducirlo

```bash
# 1) Dar permiso de ejecución (solo la primera vez)
chmod +x run.sh

# 2) Levantar MongoDB y ejecutar todo en orden
./run.sh
```

El script hace `docker compose up -d`, espera a que MongoDB responda y ejecuta los cuatro scripts con `mongosh`, guardando la salida en `evidencia/`.

También se puede hacer a mano:

```bash
docker compose up -d

docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/01_crear_coleccion.js
docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/02_demo_validacion.js
docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/03_cargar_recetas.js
docker exec farmabajio-mongo mongosh --quiet --file /work/scripts/04_indice_busqueda.js

# Consola interactiva
docker exec -it farmabajio-mongo mongosh mongodb://localhost:27017/farmabajio
```

| Archivo | Para qué sirve |
|---|---|
| `docker-compose.yml` | Monta MongoDB 8 con el directorio en `/work` (solo lectura) y un volumen para los datos. |
| `scripts/01_crear_coleccion.js` | Reinicia la BD, crea `recetas` **con validador** y siembra pacientes, médicos y catálogo. |
| `scripts/02_demo_validacion.js` | Intenta guardar 4 recetas incompletas (rechazadas) y 1 completa (aceptada). |
| `scripts/03_cargar_recetas.js` | Genera y carga **10,000 recetas** de forma determinista. |
| `scripts/04_indice_busqueda.js` | Mide la búsqueda por paciente antes/después del índice y muestra los planes. |
| `evidencia/` | Salida real de cada script (sirve para las capturas del reporte). |

---

## II.1 · Diseño del documento de una receta

### Colecciones

| Colección | Contenido | Papel |
|---|---|---|
| `recetas` | Una receta por documento, con los medicamentos embebidos | Documento principal |
| `pacientes` | Datos completos del paciente (2,000 de prueba) | Catálogo referenciado |
| `medicos` | Datos del médico y cédula profesional (10 de prueba) | Catálogo referenciado |
| `medicamentos_catalogo` | Nombre, principio activo, presentación, dosis sugerida (15 de prueba) | Catálogo referenciado |

### Ejemplo real (receta con 3 medicamentos, tomada de la BD)

```json
{
  "_id": ObjectId("6b1f19e38735eaf3deff897e"),
  "folio": "REC-2026-000003",
  "fecha": ISODate("2026-01-17T19:17:35Z"),
  "sucursal": "Zacatecas",
  "paciente": {
    "paciente_id": "PAC-001523",
    "nombre": "Sofía García Hernández",
    "fecha_nacimiento": ISODate("1962-03-29T00:00:00Z")
  },
  "medico": {
    "medico_id": "MED-009",
    "nombre": "Dra. Elena Vargas Soto",
    "cedula_profesional": "8101096"
  },
  "medicamentos": [
    { "medicamento_id": "MEDIC-005", "nombre": "Metformina 850 mg",
      "dosis": "1 tableta", "frecuencia": "cada 12 horas",
      "duracion_dias": 7, "cantidad": 14 },
    { "medicamento_id": "MEDIC-006", "nombre": "Losartán 50 mg",
      "dosis": "1 tableta", "frecuencia": "cada 24 horas",
      "duracion_dias": 3, "cantidad": 3,
      "indicaciones": "Tomar con el estómago vacío" },
    { "medicamento_id": "MEDIC-007", "nombre": "Salbutamol aerosol 100 µg",
      "dosis": "2 inhalaciones", "frecuencia": "cada 6 horas",
      "duracion_dias": 5, "cantidad": 20 }
  ],
  "estado": "surtida",
  "total_medicamentos": 3
}
```

> El `_id` cambia en cada ejecución (lo genera MongoDB); el resto de los datos es determinista porque el script usa una semilla fija.

### ¿Qué va dentro y qué va en otra colección?

| Información | Decisión | Por qué |
|---|---|---|
| `folio`, `fecha`, `sucursal`, `estado` | Dentro de `recetas` | Son datos propios de la receta: existen solo con ella y siempre se consultan juntos. No tiene sentido separarlos. |
| `medicamentos[]` con dosis, frecuencia, duración y cantidad | **Embebidos** en la receta | Es una relación **uno-a-pocos** (normalmente 1 a 4 medicamentos) que se lee siempre junto con la receta. Embeberlos permite obtener la receta completa con **una sola lectura** y guardar/actualizar la receta como una unidad atómica. |
| `paciente_id` + nombre y fecha de nacimiento | **Referencia + copia mínima** | El paciente es una entidad independiente que existe antes y después de la receta y se reutiliza en muchas recetas. Por eso la fuente de verdad vive en `pacientes` y en la receta solo se guarda el `paciente_id`. Se copian nombre y fecha de nacimiento como *snapshot* para poder imprimir la receta sin hacer un `$lookup` y para conservar el documento tal como se emitió. |
| `medico_id` + nombre y cédula | **Referencia + copia mínima** | Igual que el paciente: el médico se comparte entre miles de recetas y sus datos pueden cambiar (especialidad, consultorio). La receta conserva el nombre y la cédula con los que fue firmada, que es lo legalmente relevante. |
| Catálogo de medicamentos (nombre, presentación, principio activo) | **Otra colección** (`medicamentos_catalogo`) | Se comparte con inventario, compras y ventas; sus datos cambian (precio, presentación). Si se copiara completo en cada receta habría duplicación masiva y datos desactualizados. En la receta queda el `medicamento_id` y los datos de la prescripción (dosis, frecuencia), que sí son propios de esa receta. |
| Dirección, teléfono, alergias, etc. del paciente | **Otra colección** | Son datos que cambian y no forman parte de lo que se imprime en la receta. Además, un paciente acumula muchas recetas: embeberlo en cada una duplicaría la información y crearía anomalías de actualización. |

**Idea clave:** se embebe lo que es *parte del documento* (los medicamentos prescritos) y se referencia lo que es *una entidad con vida propia y compartida* (paciente, médico, catálogo). Las copias de nombre/cédula son intencionales: una receta es un documento clínico-legal y debe conservar lo que se firmó, aunque después cambien los datos maestros.

**Limitación que conviene mencionar:** MongoDB valida la *forma* del documento, pero no que `PAC-001523` exista realmente en `pacientes`; la integridad referencial se resuelve en la aplicación (o con una transacción que verifique antes de insertar). En este diseño el snapshot hace que la receta siga siendo legible aunque el catálogo cambie.

---

## II.2 · Colección con validación

La colección se crea con un validador `$jsonSchema`, `validationLevel: "strict"` y `validationAction: "error"`. Las reglas que exige el examen son:

```js
db.createCollection("recetas", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["folio", "fecha", "sucursal", "paciente", "medico", "medicamentos", "estado"],
      properties: {
        // ...
        paciente: {
          bsonType: "object",
          required: ["paciente_id", "nombre"],
          properties: { /* ... */ }
        },
        medicamentos: {
          bsonType: "array",
          minItems: 1,                       // <-- al menos un medicamento
          items: {                           // <-- y cada uno con sus datos
            bsonType: "object",
            required: ["medicamento_id", "nombre", "dosis", "frecuencia", "duracion_dias", "cantidad"]
          }
        }
        // ...
      }
    }
  },
  validationLevel: "strict",
  validationAction: "error"
});
```

- `required` garantiza que existan `paciente` y `medicamentos`.
- `minItems: 1` impide el arreglo vacío.
- El `items` obliga a que **cada** medicamento traiga dosis, frecuencia, etc.
- `validationAction: "error"` hace que el `insert` falle con código **121** en lugar de solo advertir.

Además se creó el índice único `uq_folio`, porque dos recetas no pueden compartir folio.

### Demostración (salida real de `evidencia/02_demo_validacion.txt`)

| Caso | Resultado |
|---|---|
| Sin `paciente` | Rechazada: `required -> faltan: paciente` |
| Con `medicamentos: []` | Rechazada: `minItems (array did not match specified length: [])` |
| Sin `medico` | Rechazada: `required -> faltan: medico` |
| Medicamento sin `dosis` | Rechazada: `required -> faltan: dosis` |
| Receta completa | Aceptada, con `_id` asignado |

Extracto:

```
CASO 1 · Receta sin paciente
RESULTADO: RECHAZADO por MongoDB.
  code    : 121
  mensaje : Document failed validation
  reglas incumplidas:
    - required -> faltan: paciente

CASO 2 · Receta con arreglo 'medicamentos' vacío
RESULTADO: RECHAZADO por MongoDB.
  code    : 121
  mensaje : Document failed validation
  reglas incumplidas:
    - properties
        - propiedad -> campo 'medicamentos'
            - minItems (array did not match specified length: [])
```

Al final del script la colección contiene **1 documento**: únicamente la receta válida. Los documentos rechazados no se guardan.

---

## II.3 · Carga de 10,000 recetas e índice por paciente

### Carga

`03_cargar_recetas.js` genera datos **deterministas** (semilla fija), así que dos ejecuciones producen las mismas 10,000 recetas. Toma los pacientes, médicos y medicamentos de las colecciones de catálogo y arma cada receta con 1 a 4 medicamentos.

Resultado real:

```
Recetas insertadas ........ 10000
Tiempo total .............. 590 ms (16949 docs/s)
Pacientes distintos ....... 1987
Promedio de medicamentos .. 1.61 por receta
Índices actuales .......... _id_, uq_folio
```

Distribución: 5,987 recetas con 1 medicamento, 2,487 con 2, 988 con 3 y 538 con 4.

### Elección del índice

La consulta más común es "las recetas de un paciente, de la más reciente a la más antigua":

```js
db.recetas.find({ "paciente.paciente_id": "PAC-000437" }).sort({ fecha: -1 })
```

Por eso el índice es compuesto:

```js
db.recetas.createIndex(
  { "paciente.paciente_id": 1, "fecha": -1 },
  { name: "idx_paciente_fecha" }
);
```

- El **primer campo** (`paciente_id`) resuelve la igualdad del filtro.
- El **segundo** (`fecha: -1`) deja los resultados ya ordenados, así que MongoDB **no tiene que ordenar en memoria** (evita la etapa bloqueante `SORT`).
- El prefijo del índice también sirve para consultas que solo filtran por `paciente_id`, sin ordenar.

### Antes y después (salida real de `evidencia/04_indice_busqueda.txt`)

| Métrica | Sin índice | Con índice |
|---|---|---|
| Plan ganador | `SORT -> COLLSCAN` | `FETCH -> IXSCAN` |
| Documentos examinados | **10,000** | **3** |
| Claves de índice examinadas | 0 | 3 |
| Documentos devueltos | 3 | 3 |
| Tiempo del `explain` | 6 ms | 1 ms |
| 200 búsquedas (misma secuencia) | **1,417.7 ms** (7.09 ms c/u) | **330.2 ms** (1.65 ms c/u) |

```
--- ANTES de crear el índice ---
  Plan ganador ....... SORT -> COLLSCAN
  Docs devueltos ..... 3
  Docs examinados .... 10000
  Claves examinadas .. 0
  Tiempo ............. 6 ms

--- DESPUÉS de crear el índice ---
  Plan ganador ....... FETCH -> IXSCAN
  Docs devueltos ..... 3
  Docs examinados .... 3
  Claves examinadas .. 3
  Tiempo ............. 1 ms
```

### ¿Qué cambió y por qué?

Sin índice, MongoDB no sabe dónde están las recetas del paciente, así que **recorre la colección completa** (`COLLSCAN`), revisa los 10,000 documentos y luego ordena en memoria (`SORT`) los pocos que cumplen. El costo crece linealmente con el tamaño de la colección: con 1 millón de recetas revisaría 1 millón.

Con el índice, MongoDB baja por un árbol B ordenado por `paciente_id` y `fecha`, encuentra **solo las 3 entradas** del paciente y lee esos 3 documentos (`IXSCAN` + `FETCH`). El costo es proporcional a lo que se devuelve, no a lo que se guarda. En la prueba de 200 consultas la mejora fue de ~4.3× en tiempo, y los documentos examinados bajaron de 10,000 a 3 por consulta.

El índice ocupa **216 KB** (224 KB contando todos los índices, frente a 6.07 MB de datos) y agrega un poco de costo a cada inserción; es un intercambio que vale la pena porque la búsqueda por paciente es la operación más frecuente. El tiempo de `explain` en milisegundos es demasiado grueso (1 vs 6 ms) y depende de la caché; la métrica contundente es **cuántos documentos examina** cada plan.

---

## Evidencia para el reporte

`evidencia/` contiene la salida completa de cada script:

- `01_crear_coleccion.txt`
- `02_demo_validacion.txt`
- `03_cargar_recetas.txt`
- `04_indice_busqueda.txt`

Esos archivos son exactamente lo que se ve en la terminal al ejecutar `./run.sh`; sirven para tomar las capturas de pantalla que pide el examen. La colección final queda con 10,000 recetas y dos índices además de `_id`: `uq_folio` y `idx_paciente_fecha`.
