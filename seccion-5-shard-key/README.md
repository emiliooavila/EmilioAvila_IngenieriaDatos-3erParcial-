# Examen tercer parcial · Ingeniería de Datos I
## Sección V — Elección de la shard key

**Contexto:** la búsqueda más común de FarmaBajío es _"las ventas de una sucursal en un rango de fechas"_.

Elegir la shard key es una de las decisiones más importantes de un clúster porque define cómo se reparten los datos, qué consultas se pueden atender contra un solo shard y cuáles tienen que recorrer todos. Cambiarla después implica reescribir y redistribuir la colección, así que conviene decidirla pensando en el patrón de acceso real, no solo en la unicidad del campo.

Los cuatro criterios que usé para evaluar cada opción son:

1. **Cardinalidad:** ¿cuántos valores distintos tiene? Con pocos valores no se pueden crear muchos rangos ni repartir entre muchos shards.
2. **Alineación con la consulta:** ¿el campo aparece en el filtro principal? Si sí, mongos puede dirigir la consulta a pocos shards; si no, tiene que preguntar a todos (*scatter-gather*).
3. **Monotonía:** si el valor siempre crece (fechas, folios consecutivos), el sharding por rangos concentra las escrituras nuevas en el último chunk (*hotspot*).
4. **Equilibrio:** ¿el valor reparte el volumen de forma parecida entre shards, o un valor concentra la mayoría de los datos?

---

## V.1 · ¿Buena shard key?

| Campo | ¿Buena shard key? | ¿Por qué? |
|---|---|---|
| **sucursal** | **No, por sí sola** | Solo hay **tres valores** (Aguascalientes, Zacatecas, Jalisco). Con sharding por rangos se pueden formar como máximo tres rangos, así que el clúster no puede repartir la colección entre más de tres shards y, si una sucursal vende mucho más, su shard queda sobrecargado. La consulta por sucursal sí sería dirigida, pero el rango de fechas seguiría recorriendo todo el histórico de esa sucursal. Con hash empeora: solo existirían tres valores de hash y se perdería la consulta dirigida por sucursal. |
| **fecha** | **No** | Tiene alta cardinalidad, pero es **monótona creciente**. Con sharding por rangos, todas las ventas nuevas caen en el último chunk (el del final del rango), que se convierte en un *hotspot*: un shard recibe todas las escrituras mientras los demás quedan ociosos. Además, la consulta principal filtra por sucursal, que no forma parte de la clave, así que habría que preguntar a todos los shards y luego filtrar por fecha. Con hash se repartirían las escrituras, pero cualquier consulta por rango de fechas tendría que ir a todos los shards. |
| **cliente** | **No** | Tiene buena cardinalidad (miles de clientes), pero **no coincide con la consulta principal**: las ventas de una sucursal en un rango de fechas no se pueden dirigir por cliente, así que mongos tendría que visitar todos los shards y descartar la mayoría de los documentos. Además, el volumen no se reparte parejo: unos pocos clientes pueden generar una parte grande de las ventas y cargar un shard. Tampoco ayuda a las consultas por fecha. |
| **sucursal y fecha juntos** | **Sí, es la mejor de las cuatro** | Es una clave compuesta que **calza exactamente con la consulta principal**: igualdad en `sucursal` (prefijo) y rango en `fecha` (sufijo). mongos usa la sucursal para dirigir la consulta y la fecha para recorrer solo el rango pedido dentro de los chunks de esa sucursal. La cardinalidad crece con las fechas, así que los chunks se pueden dividir y el balanceador puede repartirlos entre los shards. También deja las ventas de cada sucursal ordenadas por fecha, lo que favorece los reportes cronológicos. Tiene dos cuidados: si una sucursal concentra mucho volumen habrá que vigilar el equilibrio (se puede aislar con *zones*), y las ventas nuevas de cada sucursal se agregan al final de su rango, lo que genera un hotspot moderado por sucursal (mucho menor que el de `fecha` sola, porque son tres frentes de escritura en paralelo). |

### Conclusión de la tabla

Para el patrón de acceso planteado, la shard key recomendada es **`{ sucursal: 1, fecha: 1 }`**. No es perfecta: no reparte las escrituras de forma tan uniforme como un hash y puede requerir *zones* si una sucursal crece mucho. Pero es la única de las cuatro opciones que permite atender la consulta más frecuente tocando **solo los shards que contienen esa sucursal y ese rango de fechas**, en lugar de recorrer todo el clúster.

Si el negocio priorizara otro patrón (por ejemplo, "buscar una venta por folio" o "las compras de un cliente"), la respuesta cambiaría: ahí sí tendría sentido una clave como `folio` hasheado o `cliente`, porque la consulta principal sería por ese campo. La shard key se elige por consulta, no por gusto.

---

## V.2 · Folio creciente como shard key por rangos

**Problema: se crea un *hotspot* de escritura.**

Si el folio siempre va en aumento y se usa como shard key **por rangos**, los folios nuevos siempre caen en el mismo extremo del espacio de claves: el último chunk. Todas las ventas del día se escriben en ese chunk, que vive en un solo shard. Los shards que tienen los rangos viejos quedan casi sin actividad de escritura.

Consecuencias:

- **Un solo shard recibe todas las inserciones** mientras los demás están ociosos: el clúster no escala en escrituras, aunque tenga más shards.
- El chunk caliente crece sin parar; MongoDB lo va dividiendo, pero los nuevos chunks siguen naciendo en el mismo shard hasta que el balanceador los migra. Esas migraciones consumen red, disco y CPU, y mientras tanto el desequilibrio persiste.
- La carga no se reparte por capacidad: el shard "del final" se satura y se convierte en el cuello de botella de todo el sistema.
- Las lecturas por folio reciente también se concentran en ese shard.

Con **hash** se evita el problema: el hash del folio dispersa los valores por todo el espacio y las inserciones se reparten entre los shards. Es justo lo que se hizo en la Sección IV: con `{ folio: "hashed" }`, 50,000 ventas quedaron en **24,882 / 25,118** documentos, prácticamente mitad y mitad.

El costo del hash es que se pierde la eficiencia para consultas **por rango de folio** (por ejemplo, "folios del 1000 al 2000"), porque folios consecutivos ya no viven juntos: mongos tendría que consultar todos los shards. Por eso la elección depende de la consulta:

- Si se busca **por igualdad de folio** (como en la Sección IV), `hashed` es buena: reparte escrituras y la búsqueda sigue siendo dirigida a un shard.
- Si se busca **por rango de folio**, conviene rango, pero entonces hay que resolver el hotspot (por ejemplo, con una clave compuesta que empiece por un campo de alta cardinalidad y no monótono, o con *zones*).
- Si la consulta principal es **sucursal + rango de fechas**, la clave `{ sucursal: 1, fecha: 1 }` es preferible a cualquiera de las dos anteriores.

---

## Resumen

- `sucursal` sola: poca cardinalidad, no reparte; no.
- `fecha` sola: monótona, hotspot de escritura y consulta no dirigida; no.
- `cliente`: no corresponde a la consulta principal, provoca scatter-gather y posible desbalance; no.
- `{ sucursal, fecha }`: coincide con la consulta, permite dirigir por sucursal y recorrer rangos de fecha, y tiene cardinalidad suficiente; **sí**.
- Folio por rangos: hotspot en el último chunk; el hash lo evita a costa de perder consultas por rango.
