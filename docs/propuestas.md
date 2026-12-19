# Propuestas para decidir

Documento para que lo leas con calma. **Nada de esto se programa sin tu OK.** Lo que toca la base de datos (migraciones) sigue siempre el mismo camino:

1. Vos aprobás el plan (este documento).
2. Yo escribo la migración y los tests.
3. Se aplica primero en el proyecto de **test** (`alerta-animal-test`) y se corre `npm run test:db` (en `app/`).
4. Solo si pasa, se aplica en el proyecto **principal**.
5. Vos hacés el commit; yo no.

Cómo leer los esfuerzos: **S** = medio día, **M** = 1–2 días, **L** = 3–5 días de trabajo mío, más el tiempo que vos necesites para probar en el celular.

Las secciones 1 a 3 son explicaciones (C1, C2, C3). La 4 es el plan completo de T10. La 5 son los planes de migraciones (T11 + B3, C10, C11). La 6 es la lista de decisiones que necesito de vos.

> **Aclaración sobre lo que sé y lo que no:** los datos de Supabase y Cloudflare marcados con "verificar" salen de mi conocimiento de sus docs, no de haberlos consultado hoy. Los reviso en la documentación oficial antes de escribir código. Para T11 armé el plan con lo que figura en el registro del proyecto (L12, L21, L22, L23); si el plan que aprobaste en el chat tenía algún detalle distinto, manda el aprobado.

---

## 1. C1 — "Reportar en 2 toques"

**Idea:** hoy reportar son varios pasos (ubicación, fotos, especie, estado, descripción). En la calle, con un animal delante, eso es mucho. Propongo un modo rápido donde, en el caso común, alcanza con **dos toques**.

### 1.1 El flujo, paso a paso

| Paso | Qué hace la persona | Qué hace la app |
| --- | --- | --- |
| **Toque 1** | Toca el botón flotante **Reportar** | Abre la cámara del celular directo. En paralelo empieza a buscar el GPS (mientras sacás la foto, el GPS ya trabaja). |
| (sacar la foto) | Saca la foto y la acepta (eso lo hace la cámara del celular, no cuenta como toque nuestro) | Achica la foto y le borra los datos de ubicación (ya lo hace hoy). |
| **Pantalla rápida** | Mira el resumen | Muestra: la foto, un chip con el lugar ("Cerca de Av. Corrientes 1500 · ±15 m"), la **especie ya elegida**, el estado "Perdido" ya elegido y un botón grande **Publicar**. |
| **Toque 2** | Toca **Publicar** | Crea el reporte (con las mismas protecciones de hoy: ubicación pública redondeada a ~50 m, ubicación exacta solo para vos). El pin aparece en el mapa en vivo. |

Si la persona quiere cambiar algo (especie, estado, agregar detalle, ajustar el punto, sumar fotos), lo hace en la misma pantalla: son más toques, pero solo cuando hace falta.

**Variante B (la descarto, pero la dejo anotada):** el toque 1 abre el formulario rápido sin cámara y la foto es un botón más. Es más simple de construir, pero la foto es el dato más útil para un rescatista y así queda relegada.

### 1.2 Qué pasa a ser opcional o a venir con valor por defecto

| Campo | Hoy | En modo rápido | Cómo |
| --- | --- | --- | --- |
| Ubicación | GPS al abrir + confirmar si es > 50 m | **Automática** con el GPS | Usa la posición que la app ya tiene si es de hace menos de ~30 s; si no, pide una lectura nueva. |
| Foto | Opcional | Opcional, pero **es lo primero que se pide** | Se puede cancelar la cámara y seguir sin foto. |
| Especie | Obligatoria, sin valor | **Preseleccionada**: la última que usó esa persona en ese celular; la primera vez, "Perro" | Se guarda solo en el celular (`localStorage`), nunca en el servidor. |
| Estado | Obligatorio, ya viene "Perdido" | Igual: "Perdido" por defecto | Sin cambios. |
| Descripción | **Obligatoria** (1–1000) | **Opcional** | Ver 1.5: hay que cambiar una regla de la base de datos. |

### 1.3 Cómo se toma la ubicación (y la privacidad)

- Se usa la posición **de quien reporta**, no la del animal. En el chip se ve el lugar y la persona puede tocarlo para abrir el mini mapa y moverlo.
- Si el GPS dice que la precisión es peor que ~50 m (regla de hoy), el segundo toque no publica: abre el mini mapa centrado para **confirmar** el punto. En ese caso son 3 toques. Es a propósito: un punto malo en el mapa es peor que un toque más.
- Privacidad, sin cambios respecto de hoy: el punto exacto lo ve solo quien reporta; todos los demás ven el punto redondeado a ~50 m; la dirección que se muestra sale de las coordenadas ya redondeadas; las fotos se re-encodean en el navegador sin datos de GPS.
- Lo nuevo que se guarda: solo la última especie elegida, en el propio celular. Nada de la foto ni del GPS se guarda antes de publicar.
- Una foto puede mostrar personas o patentes. Ya está contemplado en el documento legal; no es algo que cambie con C1.

### 1.4 Casos borde

| Caso | Qué pasa |
| --- | --- |
| **Sin GPS** (permiso denegado, sin señal de GPS, navegador sin soporte) | El chip dice "No pudimos ubicarte" y se despliega la sección de ubicación completa de hoy (buscar dirección con Georef o mover el mini mapa). El reporte es de 3 o más toques. Es la misma pantalla, no un flujo aparte. |
| **Sin permiso de cámara** | El input `capture` deja que el navegador maneje el permiso. Si lo rechazan, el navegador suele ofrecer la galería. La pantalla rápida siempre tiene "Elegir de la galería" y "Publicar sin foto". No usamos `getUserMedia` (cámara propia dentro de la app): pide más permisos y mucho más código. |
| GPS lento | Mientras llega, el chip dice "Buscando ubicación…" y **Publicar** queda deshabilitado con ese motivo. Corte a los 20 s (como hoy), con opción de buscar la dirección a mano. |
| No hay sesión iniciada | Se mantiene la regla actual: primero ingresar (con la verificación de T10), después se abre el reporte. Es la parte más lenta para un usuario nuevo, pero solo ocurre una vez por celular. |
| Salir por accidente | Con la foto sacada, salir pide confirmación (es B9, que ya está aprobado en T21). |
| Reportes parecidos | Si ya hay uno propio parecido, aparece el aviso de T12 antes de publicar: ese caso suma un toque. |
| Límite de T10 | Si llegó al tope por hora, se muestra el mensaje de la sección 4 y los datos quedan en pantalla. |
| Cámara que no abre desde el botón | Los navegadores solo abren la cámara si el toque del usuario la dispara directamente. Hay que probar en Android e iPhone reales. Si en iPhone no anduviera, el plan B es un primer paso con un botón grande "Sacar foto" (3 toques en iPhone). |

### 1.5 Qué cambia en el código y la base

| Dónde | Cambio |
| --- | --- |
| `app/src/report/ReportDialog.tsx` | Vista rápida (foto, chip de ubicación, especie, estado y descripción plegados, botón Publicar). El formulario completo sigue existiendo: es la misma pantalla con las secciones desplegadas ("Más detalles"). `publish.ts` se reutiliza tal cual. |
| `app/src/report/validation.ts` | La descripción deja de ser obligatoria. |
| `app/src/report/gps.ts` | Reutilizar la posición reciente que ya tiene el mapa antes de pedir una nueva. |
| Botón "Reportar" | Dispara el input de la cámara dentro del mismo toque. |
| **Base de datos (migración chica)** | Hoy `sightings.description` exige 1–1000 caracteres y `create_sighting` lo valida. Habría que permitir 0–1000. Alternativa sin migración: mandar un texto automático tipo "Sin descripción". La descarto: ensucia los datos y se ve feo en la lista. |

**Esfuerzo: M** (1–2 días) + prueba en Android e iPhone reales. La migración de la descripción es de pocas líneas. Mejor hacerla junto con otra migración que ya toque `create_sighting` (ver sección 4.3) para reescribir esa función una sola vez.

### 1.6 Preguntas abiertas (con mi recomendación)

| # | Pregunta | Recomendación |
| --- | --- | --- |
| a | ¿El toque 1 abre la cámara (A) o el formulario (B)? | **A**, con plan B si en iPhone no anda. |
| b | ¿Descripción opcional (requiere migración)? | **Sí.** La foto y el punto son lo importante; una descripción vacía no rompe nada. |
| c | ¿Especie por defecto? | Recordar la última; la primera vez "Perro". Siempre visible, un toque para cambiarla. |
| d | Con GPS peor que 50 m, ¿confirmar? | **Sí**, mantener la regla. |
| e | ¿Dejar armar el reporte antes de ingresar y pedir el ingreso al publicar? | **No por ahora.** Complica el estado del formulario; el ingreso ocurre una sola vez. |

---

## 2. C2 — "Reportar sin señal"

Aprobado para **más adelante, después del login con Google**. Esto es lo que hay que tener en cuenta.

### 2.1 Idea y por qué conviene hacerlo después de Google

Si no hay señal, el reporte se guarda en el celular y se envía solo cuando vuelve la conexión. Tiene sentido cuando el uso sea masivo (zonas con mala señal, rutas, campo).

**Requisito de partida:** para guardar un reporte sin conexión hay que **tener ya una sesión iniciada**, porque ingresar necesita internet (y con T10, la verificación de Turnstile). Con una cuenta "solo nombre" que se pierde al borrar datos del navegador, un reporte pendiente tendría la misma suerte. Con Google la cuenta persiste y es mucho más sensato.

### 2.2 Qué hay que construir

| Pieza | Detalle |
| --- | --- |
| **Cola de borradores en IndexedDB** | Cada borrador guarda: un `request_id` (UUID, ver 2.4), el id de usuario que lo creó, datos del reporte, hora local, y las fotos ya achicadas (WebP ≤ 1600 px, unos 150–400 KB cada una, hasta 6 por reporte) como Blob. IndexedDB soporta Blob. |
| **Reutilizar `publish.ts`** | `PublishState` ya es reanudable: sabe qué foto subió, cuál registró y si el reporte se creó. Persistirlo en IndexedDB es la base de la cola. |
| **Cuándo se reintenta** | Al abrir la app, al evento `online`, cuando la pestaña vuelve a estar visible, y cada tanto con espera creciente mientras la app esté abierta. No se confía solo en `navigator.onLine`: puede decir "conectado" con wifi sin datos; se confía en si el envío funciona. |
| **Background Sync** | Ver 2.3. Mi recomendación: no en la primera versión. |
| **Dirección** | Sin red no se puede consultar Nominatim: se envía sin dirección o se busca al enviar (con las coordenadas redondeadas, como hoy). |
| **Mini mapa sin red** | Los mosaicos del mapa no están en caché; offline el chip de ubicación (de C1) muestra coordenadas o un texto, no un mapa. C1 ayuda a C2. |
| **Pantalla de la app** | Debe abrir sin conexión: el service worker ya precachea los archivos de la app. Verificarlo en un celular en modo avión. |

### 2.3 Background Sync: por qué lo desaconsejo al principio

- **Dónde anda:** solo en navegadores Chromium (Chrome/Edge en Android y escritorio). **No existe en iPhone** ni en Firefox. Por eso nunca puede ser la única vía: el reintento al abrir la app es obligatorio igual.
- **Costo oculto:** la subida ocurriría dentro del service worker, que **no ve `localStorage`**, donde `supabase-js` guarda la sesión. Habría que pasarle la sesión por IndexedDB y manejar la renovación del token entre la pestaña y el service worker a la vez (una renovación doble puede invalidar la sesión). Además hoy el service worker lo genera `vite-plugin-pwa` automáticamente; con lógica propia habría que cambiar a la estrategia `injectManifest`.
- **Beneficio:** el envío ocurre aunque la app esté cerrada, solo en Android/Chromium. Si la persona abre la app igual, el reintento al abrir ya lo cubre.
- **Conclusión:** versión 1 sin Background Sync. Se puede sumar después como mejora solo para Android si hace falta.

### 2.4 Que un reintento nunca duplique el reporte (idempotencia)

Hoy, si `create_sighting` llega al servidor pero la respuesta tarda más de 30 s, la app muestra error y el reintento **crea un segundo reporte** (riesgo ya anotado en L17). Con una cola que reintenta sola, eso pasaría seguido.

**Solución:** una clave que elige el celular al armar el borrador (`request_id`, UUID) y que viaja en cada intento.

- Migración: columna `sightings.client_request_id uuid` e índice único `(author_id, client_request_id)` donde no sea nulo.
- `create_sighting` gana un parámetro opcional `request_id`. Si ya existe un reporte de ese usuario con esa clave, **devuelve el mismo reporte** sin crear otro.
- Las fotos ya son idempotentes: el nombre del archivo lleva un UUID generado al armar el borrador y la fila de `sighting_photos` ignora el duplicado.
- Esto **también arregla el riesgo actual** (reintento tras timeout), aunque no exista C2. Por eso propongo hacerlo ya, dentro de la migración de T10 (ver 4.3), que igual reescribe `create_sighting`.
- Ojo con el orden dentro de la función: primero se busca la clave (para devolver el reporte existente), y **recién después** se aplica el límite por hora. Si no, un reintento legítimo de algo ya creado podría ser rechazado por el límite.

### 2.5 Estados que ve la persona

| Estado | Texto propuesto |
| --- | --- |
| Guardado, sin señal | "Guardado en tu teléfono. Lo enviamos cuando haya conexión." |
| Enviando | "Enviando…" |
| Enviado | "Enviado" y el pin aparece en el mapa |
| Falló y reintenta | "No pudimos enviarlo todavía. Seguimos intentando." con botones "Reintentar ahora" y "Descartar" |
| Pausado por el límite | "Llegaste al límite de reportes por hora. Lo enviamos en N minutos." |

Un contador "1 pendiente" en la barra superior y los pendientes en Historial (marcados como pendientes). En el mapa se podría mostrar un pin punteado solo para su autor; es opcional.

### 2.6 Conflictos a tener en cuenta

| Tema | Qué pasa y cómo lo resolvemos |
| --- | --- |
| **Sesión vencida** | `supabase-js` renueva el token solo al volver la conexión. Si no se puede renovar (cerró sesión, borraron datos), el borrador queda pendiente y se pide ingresar. Cada borrador guarda el id de su usuario y **solo se envía con esa misma cuenta**. Al cerrar sesión con pendientes se avisa: "Tenés N reportes sin enviar; si salís, se pierden". |
| **Límites de T10** | Un error de límite **no es un fallo**: el borrador queda pendiente y se reintenta pasado el tiempo que informa el servidor (viene en el error, ver 4.4). La cola local tiene su propio tope (propuesto: 10 pendientes) para no chocar siempre con el límite. |
| **Turnstile (T10)** | Solo protege el **ingreso**, no cada reporte. Un token de Turnstile se usa una vez y vence a los minutos: **nunca se guarda en la cola**. |
| **Datos viejos** | `created_at` es la hora del servidor, así que un reporte enviado horas después aparecería como reciente. Propuesta: si el borrador tiene más de 6 h al enviarse, preguntar "¿Sigue ahí?"; si tiene más de 24 h, descartarlo con aviso. |
| **Doble pestaña** | Dos pestañas podrían intentar enviar el mismo borrador. La clave de idempotencia lo resuelve; además conviene un candado simple por borrador (Web Locks API). |

### 2.7 Límites de almacenamiento

- La cuota es por sitio (origen) y la define el navegador. Se puede consultar con `navigator.storage.estimate()` y pedir almacenamiento "persistente" con `navigator.storage.persist()`.
- Propuesta de tope propio: **10 borradores o ~30 MB**, lo que ocurra primero. Al llegar al tope se avisa y no se acepta uno nuevo hasta enviar o descartar.
- **iPhone:** Safari puede borrar los datos de un sitio que no se usa en 7 días (aplica a pestañas del navegador, no a una app agregada a inicio). Otro motivo para que C3 (instalar) vaya de la mano de C2. Modo privado: el almacenamiento puede ser mínimo o fallar.

### 2.8 Limitaciones de iPhone (resumen)

| Limitación | Efecto |
| --- | --- |
| Sin Background Sync | El envío solo ocurre con la app abierta o al volver a abrirla. |
| App suspendida en segundo plano | Una subida larga puede cortarse si la persona cambia de app; se reanuda desde `PublishState`. |
| Borrado de datos a los 7 días (pestaña de Safari) | Instalarla en inicio lo evita. |
| `navigator.onLine` poco confiable | Se detecta la conexión por el resultado real de los envíos. |

### 2.9 Esfuerzo y recomendación

- Sin Background Sync: **L** (~3–4 días): cola en IndexedDB, estados de interfaz, idempotencia, tests con `fake-indexeddb` (dependencia de desarrollo; te aviso antes de agregarla), prueba real en modo avión.
- Con Background Sync para Android: **L+** (~5–6 días).
- **Recomendación:** hacerlo después del login con Google y de C3, **sin** Background Sync. La idempotencia, en cambio, conviene hacerla **ya** (es chica y arregla un riesgo actual).

---

## 3. C3 — "Instalar como app"

### 3.1 Qué ya existe hoy

Está configurado con `vite-plugin-pwa` en `app/vite.config.ts`:

- Manifiesto: nombre y nombre corto "AlertaAnimal", descripción, `lang: es-AR`, `start_url: /`, `display: standalone`, `background_color #fffaf5`, `theme_color #e8590c`.
- Íconos: `icon-192.png` y `icon-512.png`; el mismo de 512 está declarado también como `maskable`.
- Service worker generado automáticamente con actualización automática (`registerType: autoUpdate`).
- En `index.html`: `apple-touch-icon` (el de 192), `theme-color` que cambia con el tema oscuro.
- Los encabezados de seguridad ya permiten el manifiesto (`manifest-src 'self'`).

Con eso, Chrome en Android y en escritorio ya ofrece instalar desde su menú. Pero **la app no se lo propone a nadie**.

### 3.2 Qué falta

| Pieza | Detalle |
| --- | --- |
| **Botón/aviso "Instalar app"** | Android y escritorio (Chromium) lanzan el evento `beforeinstallprompt`: la app lo captura, y muestra "Instalar app" en **Configuración › Sobre la app** y un aviso discreto **después del primer reporte** (no en la primera visita). Se oculta con `appinstalled` o si ya corre instalada (`display-mode: standalone`). Si lo cierran, no se vuelve a mostrar por 30 días. |
| **Instrucciones para iPhone** | Safari no tiene ese evento. Se muestran pasos: "Tocá **Compartir** y elegí **Agregar a inicio**". Se detecta iOS por el navegador. Desde iOS 16.4 otros navegadores también pueden agregar a inicio (verificar). |
| **Abierto desde WhatsApp/Instagram** | El navegador interno de esas apps no puede instalar. Con C6 (compartir por WhatsApp) mucha gente va a entrar así: mostrar "Abrí este enlace en Chrome/Safari para instalar la app". |
| **Atajo "Reportar"** | En el manifiesto: `shortcuts: [{ name: 'Reportar avistamiento', short_name: 'Reportar', url: '/?reportar=1' }]`. En Android, al mantener apretado el ícono aparece "Reportar". La app lee `?reportar=1` al abrir, abre el reporte (o primero el ingreso si no hay sesión) y limpia la URL. Con C1 abre directo el modo rápido. |
| **Íconos maskable propios** | Hoy se reutiliza el de 512 como maskable. Si el dibujo llega a los bordes, Android lo recorta. Hace falta un ícono con el dibujo dentro del 80 % central. |
| **Capturas (`screenshots`)** | Chrome muestra un cuadro de instalación más completo si el manifiesto trae capturas (una vertical y una horizontal). Las saco de la app real. |
| **`id` y `scope` del manifiesto** | Fijarlos explícitamente (`id: '/'`, `scope: '/'`) evita que cambie la identidad de la app instalada si algo se modifica después. |
| **Ícono de iPhone** | Agregar un `apple-touch-icon` de 180×180 (hoy usa el de 192). |

### 3.3 Qué conviene decidir antes: el dominio

Una app instalada queda atada al dominio (`workers.dev` hoy). Si más adelante usás un dominio propio, quienes instalaron tendrían que reinstalar. **Conviene decidir el dominio definitivo antes de empujar instalaciones** (y lo mismo para Turnstile, ver sección 4.6).

### 3.4 Esfuerzo y recomendación

- **S–M** (~1 día de código) + los gráficos (ícono maskable y capturas), que puedo generar a partir de lo que hay y vos aprobás.
- Orden sugerido: (1) atajo + ícono maskable + `apple-touch-icon` + `id`/`scope`; (2) botón en Sobre la app + instrucciones de iPhone + aviso tras el primer reporte; (3) capturas.
- **Recomendación:** hacerlo, después de C4/C5/C6 que son prioridad. Es barato y mejora C1 (atajo) y C2 (almacenamiento más estable en iPhone).

---

## 4. T10 — Límites contra el abuso + verificación (plan completo)

Aprobado en L21/L23: 10 reportes por hora (20 para usuarios "comprometidos"), 60 comentarios por hora, y captcha Turnstile con el dominio final. Esto lo vuelve a detallar y es lo que necesito que apruebes antes de escribir código.

### 4.1 Qué se limita y dónde se hace cumplir

**Regla clave: el límite vive en la base de datos.** Si estuviera solo en la pantalla, cualquiera lo salteaba hablando directo con la API usando la clave pública.

| Qué | Límite | Dónde se aplica | Mecanismo |
| --- | --- | --- | --- |
| Crear reportes | 10 por hora; 20 si es usuario comprometido | Dentro de `create_sighting` (es la única vía para crear reportes: no hay política de insert) | Cuenta los reportes de la persona en la última hora antes de insertar |
| Comentar (incluye respuestas) | 60 por hora | Trigger `BEFORE INSERT` sobre `comments` (los comentarios se insertan directo por la API) | Cuenta los comentarios de la persona en la última hora |
| Crear cuentas (anónimas) | Protegido por Turnstile + el límite propio de Supabase por IP | Supabase Auth | Ver 4.5 |

Detalles de diseño:

- **Ventana deslizante de 60 minutos**, no "hora en punto": no hay un momento a las :00 en que todos pueden volver a reportar de golpe. "Última hora" = `created_at > now() - interval '1 hour'`.
- La hora la pone la base (`created_at` por defecto); el cliente no puede mentir sobre ella (no tiene permiso de escribir esa columna).
- Los comentarios **eliminados siguen contando**: se eliminan "suavemente" (la fila queda), así que borrar no sirve para esquivar el límite.
- Cerrar o editar reportes y borrar comentarios **no** tienen límite.
- **Simultaneidad:** dos pedidos a la vez podrían pasar ambos por debajo del tope. Se evita con un candado de transacción por usuario (`pg_advisory_xact_lock`), que además sirve para la idempotencia de 2.4.
- Los números quedan como constantes con nombre arriba de cada función. Cambiarlos = una migración nueva de pocas líneas (no armo una tabla de configuración: nadie la pidió).
- **Qué no cubre T10** (para que no haya sorpresas): subir archivos al almacenamiento sin crear un reporte (hay tope de 5 MB por archivo, pero no de cantidad) y crear muchas cuentas desde distintas conexiones. Ver riesgos (4.11).

### 4.2 Definición de "usuario comprometido"

Tu criterio (L21): cuenta con ≥ 7 días y ≥ 3 reportes reales, entendiendo por real el que recibió un comentario de otro usuario o terminó rescatado.

| Parte | Cómo se calcula |
| --- | --- |
| Antigüedad ≥ 7 días | `profiles.created_at <= now() - interval '7 days'` (el perfil se crea al registrarse; una cuenta anónima que se vincula con Google conserva su id y su perfil). |
| "Recibió un comentario de otro usuario" | Existe un comentario sobre ese reporte, de alguien distinto del autor, no eliminado (`deleted_at is null`). |
| "Terminó rescatado" | `status = 'rescued'` y `closed_at >= created_at + 1 hora`. La condición de 1 hora es mía y no está en tu pedido: hoy cualquiera puede cerrar su propio reporte como "Rescatado" al instante, y así "fabricar" reportes reales. Con B3 esto mejora (ver sección 5.2): se usará `closed_reason = 'rescued'`. |
| Cantidad | Al menos 3 reportes distintos que cumplan alguna de las dos condiciones. |

- Es una **función en la base**, `is_committed_user(uid)`, que se calcula **en el momento** de cada reporte (nada guardado que se desactualice, ningún proceso que lo recalcule). Es barata: mira, como mucho, unos pocos reportes de esa persona con índices que ya existen.
- Solo se llama desde adentro de `create_sighting`; **nadie la puede invocar desde afuera** (se le quita el permiso de ejecución a `anon` y `authenticated`), así nadie puede averiguar la categoría de otra persona.
- **Honestidad sobre su fuerza:** es una señal de confianza blanda, no seguridad. Se puede simular con una segunda cuenta que comente. Lo que se gana con eso son 10 reportes más por hora, así que el incentivo es chico. Consecuencia buena: no hace falta moderación para esto.
- **Consecuencia para el usuario:** si una cuenta "solo nombre" se pierde (borró datos del navegador), la nueva arranca en 10 por hora.

### 4.3 Migración, cambios de código y orden

**Nombre propuesto:** `supabase/migrations/20261220100000_abuse_limits.sql` (el prefijo definitivo lo pongo al escribirla: tiene que ser posterior a la última, `20261216100000`). Nunca se edita una migración vieja.

Esquema (no final):

```sql
-- Índices para contar rápido por persona y hora
create index sightings_author_created_idx on public.sightings (author_id, created_at desc);
create index comments_author_created_idx  on public.comments  (author_id, created_at desc);

-- Idempotencia (ver sección 2.4): sin esto un reintento puede duplicar
alter table public.sightings add column client_request_id uuid;
create unique index sightings_author_request_uidx
  on public.sightings (author_id, client_request_id) where client_request_id is not null;

create function public.is_committed_user(uid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                  where p.id = uid and p.created_at <= now() - interval '7 days')
     and (select count(*) from (
            select 1 from public.sightings s
             where s.author_id = uid
               and ( exists (select 1 from public.comments c
                              where c.sighting_id = s.id and c.author_id <> uid
                                and c.deleted_at is null)
                     or (s.status = 'rescued' and s.closed_at >= s.created_at + interval '1 hour') )
             limit 3) q) >= 3
$$;
revoke all on function public.is_committed_user(uuid) from public, anon, authenticated;

-- create_sighting: se reescribe (mismos controles de hoy + lo nuevo)
-- Como suma un parámetro (request_id), se borra la firma vieja y se crea la nueva
-- para no dejar dos funciones con el mismo nombre (PostgREST se confunde).
--   1. validar entrada (igual que hoy)
--   2. pg_advisory_xact_lock(hashtextextended('report:' || uid, 0))
--   3. si request_id ya existe para este usuario -> devolver ese reporte
--   4. max := case when is_committed_user(uid) then 20 else 10 end
--      recientes := count(*) de sightings del usuario en la última hora
--      si recientes >= max -> raise exception 'rate_limit_reports'
--           detail = segundos hasta que se libere un cupo, hint = max
--   5. insertar (igual que hoy, más client_request_id) + sighting_locations

-- Comentarios
create function public.comments_rate_limit() returns trigger language plpgsql
  set search_path = '' as $$ ... lock por usuario; count última hora; >= 60 ->
  raise exception 'rate_limit_comments' (detail = segundos) ... $$;
create trigger comments_rate_limit before insert on public.comments
  for each row execute function public.comments_rate_limit();
```

- Solo si aprobás la decisión 2 (descripción opcional para C1): la misma migración relaja la regla de `description` (de 1–1000 a 0–1000 caracteres) en la tabla y en `create_sighting`.
- La firma nueva de `create_sighting` agrega `request_id uuid default null`; los llamados viejos de 6 parámetros siguen funcionando.
- Segundos para volver a intentar: cuando se llegó al tope, el cupo se libera cuando el reporte número `max` más reciente cumpla una hora; la base lo calcula y lo manda en `detail`.
- Reglas de seguridad que se mantienen: `security definer` con `search_path = ''`, nombres calificados, permisos revocados por defecto.

**Cambios en la app (`app/src`):**

| Archivo | Cambio |
| --- | --- |
| `sightings/supabaseActions.ts` | Convertir el error `rate_limit_reports` en un error tipado con los segundos; enviar `request_id`. |
| `report/ReportDialog.tsx` | Mostrar el mensaje de límite (en vez del genérico "No pudimos publicar…"), sin perder lo escrito. |
| `comments/supabaseSource.ts` y el compositor | Igual para `rate_limit_comments`; el texto del comentario queda en la caja. |
| `auth/auth.ts`, `auth/messages.ts`, `auth/SignInDialog.tsx` | Widget de Turnstile y envío del token en `signInAnonymously({ options: { captchaToken } })`; código de error nuevo `captcha_failed`. |
| `app/public/_headers` | Permitir Turnstile en la política de seguridad (CSP): `script-src` y `frame-src` de `https://challenges.cloudflare.com`; si la consola muestra otra violación, `connect-src` también. Lo compruebo con `wrangler dev --local` como en T15. |
| `app/README.md` y `.github/workflows/app-deploy.yml` | Documentar `VITE_TURNSTILE_SITE_KEY` y pasarla al build. |
| `src/db/rls.test.ts` (o un archivo de tests de base nuevo) | Tests de los límites (ver 4.8). |

Turnstile se carga con su script oficial, de forma diferida, solo cuando se abre el cuadro de ingreso. No agrego una librería de React para esto (evito una dependencia que nadie pidió). Si falta `VITE_TURNSTILE_SITE_KEY` (por ejemplo en desarrollo o en el proyecto de test) el widget no se muestra y se ingresa sin token.

### 4.4 Mensajes al usuario (es-AR, texto propuesto)

| Situación | Texto |
| --- | --- |
| Límite de reportes (cuenta común) | "Llegaste al límite de 10 reportes por hora. Podés volver a reportar en {N} minutos." |
| Límite de reportes (comprometido) | "Llegaste al límite de 20 reportes por hora. Podés volver a reportar en {N} minutos." |
| Límite de comentarios | "Llegaste al límite de 60 comentarios por hora. Podés volver a comentar en {N} minutos." |
| Si falta menos de 1 minuto | "… en menos de 1 minuto." |
| Verificación de Turnstile fallida | "No pudimos verificar que sos una persona. Probá de nuevo." |
| Verificación vencida | "La verificación venció. Volvé a intentarlo." |
| No cargó Turnstile (red, bloqueadores) | "No pudimos cargar la verificación de seguridad. Revisá tu conexión o desactivá el bloqueador de anuncios e intentá de nuevo." |
| Límite de cuentas nuevas desde esa conexión (ya existe) | "Hubo demasiados intentos. Esperá unos minutos e intentá de nuevo." |

El servidor responde con un código estable (`rate_limit_reports`, `rate_limit_comments`) y los segundos en `detail`. La app los traduce al texto de arriba: el idioma vive en la app, no en la base. Redondeo de minutos hacia arriba.

### 4.5 Turnstile: cómo funciona y dónde se verifica

**Cómo funciona:**

1. Al abrir el cuadro de ingreso, la app muestra el widget de Cloudflare Turnstile (modo "Managed": casi siempre invisible, solo pide algo si sospecha de un bot).
2. Turnstile entrega a la app un **token** de un solo uso que vence en pocos minutos.
3. La app llama a `signInAnonymously` con ese token en `options.captchaToken`.
4. **Supabase Auth** manda el token a Cloudflare junto con la **clave secreta** y recién si Cloudflare lo valida crea la cuenta. Si no, devuelve el error `captcha_failed`.

**Dónde se verifica:** en Supabase Auth, de forma nativa (Authentication → Attack Protection → Enable CAPTCHA protection, proveedor Cloudflare Turnstile). **No hace falta ningún servidor propio ni Edge Function**; la clave secreta queda solo en Supabase. (Verificar en la doc de Supabase al implementar.)

**Qué protege y qué no (importante):**

- Protege las rutas de Supabase Auth que crean o inician sesión: registro, ingreso con contraseña o código, recuperar contraseña y el **ingreso anónimo**, que es el que usa nuestra app. (Verificar la lista exacta en la doc.)
- **No** protege el ingreso con Google (OAuth), que ya filtra Google, ni cada reporte o comentario individual. Esos los controlan los límites de 4.1.
- Efecto: frena la fabricación masiva de cuentas anónimas, que es lo que haría inútiles a los límites por cuenta. Los dos mecanismos se complementan.
- Supabase además limita por defecto los ingresos anónimos por IP por hora (hoy ~30, verificar en Authentication → Rate Limits). Ojo con redes móviles que comparten una sola IP: en un evento masivo podría molestar. Dejar el valor por defecto y revisarlo si aparece el problema.
- Las sesiones que ya existen no se ven afectadas: solo los ingresos nuevos piden verificación.
- Turnstile es gratuito (verificar los términos del plan gratis de Cloudflare).

### 4.6 Pasos de configuración (los hacés vos, todos juntos)

Reuní todo lo de configuración acá, como pediste. Las claves nunca se pegan en el chat, en el código ni en la memoria.

| # | Dónde | Qué hacer | Cuándo |
| --- | --- | --- | --- |
| 1 | Supabase, proyecto de **test** | SQL Editor: pegar y ejecutar la migración `…_abuse_limits.sql` | Cuando yo te la entregue |
| 2 | Tu PC | En `app/`: `npm run test:db` y pasarme el resultado | Después del paso 1 |
| 3 | Supabase, proyecto **principal** | SQL Editor: ejecutar la misma migración | Solo si el paso 2 pasó |
| 4 | Cloudflare → **Turnstile** → Add widget | Nombre "AlertaAnimal". Hostnames: el dominio `alertaanimal.<tu-subdominio>.workers.dev` exacto (lo ves en Workers & Pages → alertaanimal → Settings → Domains & Routes). Si vas a usar un dominio propio, agregalo también ahora. Modo **Managed**. Se obtienen una **Site key** (pública) y una **Secret key** (privada) | Antes del paso 5 |
| 5 | GitHub → Settings → Secrets and variables → Actions | Crear el secret `VITE_TURNSTILE_SITE_KEY` con la **Site key** | Antes del deploy |
| 6 | Tu PC | Merge a `main` y deploy (workflow `app-deploy.yml`) con la versión que manda el token | Después del paso 5 |
| 7 | Supabase, proyecto **principal** → Authentication → Attack Protection | Activar CAPTCHA, elegir **Cloudflare Turnstile** y pegar la **Secret key** (la pegás vos, yo no la veo) | **Después** del deploy del paso 6 |
| 8 | Prueba manual en producción | Ingresar con un nombre desde un celular y desde una ventana privada | Después del paso 7 |

Notas:

- **El orden de 6 y 7 importa.** Si activás el captcha en Supabase antes de publicar la versión que manda el token, **nadie puede ingresar** hasta que se publique. El orden inverso es inofensivo (Supabase ignora el token mientras el captcha esté apagado).
- **En el proyecto de test, el captcha queda apagado.** `npm run test:db` ingresa como anónimo sin token y fallaría con el captcha activo. La verificación de Turnstile se prueba a mano en producción (paso 8) y en desarrollo con las claves de prueba de Cloudflare (la doc de Turnstile publica una pareja que siempre pasa; verificar).
- Si después cambiás de dominio, solo hay que **agregar el nuevo hostname** al widget en Cloudflare; no se vuelven a crear claves.

### 4.7 Orden de implementación (rollout)

1. Vos aprobás este plan.
2. Yo escribo: migración, cambios de la app, tests; corro los tests sin base (`npm test`, tipos, lint, build).
3. Pasos 1 y 2 de la tabla (test + `npm run test:db`).
4. Paso 3 (migración en principal). Hasta que se despliegue la app nueva, un límite alcanzado se vería como el error genérico (aceptable por pocas horas).
5. Pasos 4 a 6 (Turnstile, secret, deploy).
6. Paso 7 (activar captcha) y paso 8 (prueba).

### 4.8 Tests

- **`npm run test:db` en `alerta-animal-test` primero**, con usuarios anónimos nuevos en cada corrida (no dependen de la hora):
  - 10 reportes seguidos funcionan; el 11.º falla con `rate_limit_reports`, `detail` con segundos > 0, y **la cantidad de reportes no cambia** ni se crean ubicaciones sueltas.
  - 60 comentarios funcionan; el 61.º falla con `rate_limit_comments` y no se guarda. Las respuestas cuentan. Un comentario eliminado sigue contando.
  - Otro usuario no queda afectado por el límite de alguien más.
  - Mismo `request_id` dos veces = un solo reporte (el mismo id) y no consume dos cupos; con el tope alcanzado, un reintento con un `request_id` ya usado devuelve el reporte existente.
  - `is_committed_user` no se puede invocar desde la API.
  - Los tests existentes siguen pasando (los llamados de 6 parámetros a `create_sighting`).
- **Lo que la API no puede probar** (hace falta una cuenta de más de 7 días): script SQL de prueba que se corre en el editor SQL del proyecto de test dentro de una transacción con `rollback`: inserta usuarios y reportes con fechas atrás, comprueba 10/20 y comentarios con otro autor, y no deja nada. Es una prueba manual; no invento un ejecutor nuevo.
- **App (`npm test`):** mapeo de errores a los textos de 4.4; el widget no se muestra sin clave; el token viaja en el ingreso; el formulario conserva los datos al fallar por límite; la política CSP incluye Turnstile (hay un test de hash que no debe romperse).

### 4.9 Plan de vuelta atrás (rollback)

| Qué | Cómo |
| --- | --- |
| Captcha | Apagar el interruptor en Supabase (Attack Protection). Inmediato, sin deploy. |
| Límites | Una migración nueva (preparada de antemano, **sin aplicar**) que borra el trigger de comentarios y deja `create_sighting` sin el control de límites. Nunca se edita la migración vieja. |
| App | Rollback de Cloudflare (Deployments → Rollback), ver `app/README.md`. |
| Datos | Las columnas e índices agregados no estorban si se quedan. |

### 4.10 Qué datos nuevos se guardan

Ninguno personal. `client_request_id` es un UUID al azar sin significado.

### 4.11 Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Alguien cambia de cuenta para esquivar el límite | Turnstile + límite de Supabase por IP encarecen crear cuentas; es mitigación, no eliminación. |
| Un usuario legítimo en una campaña (rescate masivo) llega a 20 reportes por hora | Es raro; el mensaje dice cuándo puede volver. Los números se pueden subir con una migración. |
| Se activa el captcha antes que la app nueva | El orden de 4.6 lo evita. |
| Turnstile bloqueado por bloqueadores de anuncios o redes restringidas | Mensaje específico de 4.4; se puede reintentar. Ingresar con Google sigue disponible. |
| Subida de archivos sin reportes | No cubierto. Recomiendo vigilar el uso del almacenamiento y decidir con datos (el plan gratis tiene un tope de almacenamiento). |
| `closed_at` y "rescatado" fabricables antes de B3 | La condición de 1 hora lo atenúa; B3 lo resuelve mejor. |

---

## 5. Plan de migraciones: T11 + B3, C10 y C11

Reglas comunes a todas: **ninguna se escribe sin tu aprobación**. Cada una se aplica primero en el proyecto de **test**, se corre `npm run test:db`, y recién después en el **principal**. Cada una prepara su rollback (sin aplicar). El orden que propongo es **T10 → T11 + B3 → C10 → C11**.

### 5.1 Qué incluye cada una

| Migración | Incluye |
| --- | --- |
| T11 + B3 | `closed_at` lo pone la base; un reporte cerrado no se reabre; **motivo del cierre** (Rescatado / Ya no está); perfiles de Google arrancan como "Rescatista" |
| C10 | Cierre automático a los 60 días sin actividad |
| C11 | "Denunciar" con tabla, reglas, umbral y moderación |

### 5.2 T11 + B3 — fecha de cierre por la base, "Rescatado" vs "Ya no está"

**Estado actual** (de `20261216085239_initial_schema.sql` y `supabaseActions.ts`):

- El autor puede actualizar `status`, `description` y `closed_at` (permiso por columna). **El cliente elige `closed_at`**: puede poner cualquier fecha, o volver a abrir un reporte cerrado poniéndola en `null`.
- Cerrar hoy es `update { status: 'rescued', closed_at: <hora del celular> }`. Cerrar siempre significa "rescatado", aunque el animal simplemente ya no estaba.
- El disparador de perfiles (`handle_new_user`) copia el nombre completo de Google al perfil público, que es visible para todos hasta que la persona elija un apodo (riesgo anotado en L22).

**Propuesta de cambios:**

| Tema | Cambio |
| --- | --- |
| Motivo del cierre (B3) | Nueva columna `sightings.closed_reason text` con valores `rescued` ("Rescatado") y `gone` ("Ya no está"). Vale `null` mientras el reporte está abierto. Restricción: `(closed_at is null) = (closed_reason is null)`. |
| `closed_at` por la base (T11) | Un disparador `BEFORE UPDATE` asigna `closed_at := now()` cuando `closed_reason` pasa de `null` a un valor. Se **quita** el permiso del cliente sobre la columna `closed_at`: el cliente solo manda el motivo. |
| No se reabre (T11) | Si `old.closed_at is not null`, el disparador rechaza **cualquier** cambio hecho por un cliente (reabrir, cambiar motivo, editar texto) con el error "a closed sighting cannot be changed". |
| Motivos reservados | `expired` (C10) y `removed` (C11) solo los puede poner la base o el dueño (`postgres`), no un cliente. El disparador lo comprueba con `current_user`. |
| `status` al cerrar | La app deja de forzar `status = 'rescued'`. El estado queda como "última situación conocida" y el cierre se lee de `closed_reason`. |
| Perfiles de Google (T11) | `handle_new_user` toma el nombre solo de `display_name` (el que se elige al ingresar con nombre); si no hay, **"Rescatista"**. Se quitan los respaldos `full_name`/`name` de Google. En la app, `displayNameOf` en `auth/auth.ts` espeja la misma lógica y se alinea. |
| Perfiles existentes de Google | Una sola actualización de datos: ponerles "Rescatista" a los que ya existen, tienen nombre de Google **y todavía no contestaron la oferta de apodo** (`user_metadata.nickname_offered` no es `true`). A quien ya contestó se lo deja como está. |
| Historial y detalle | Etiquetas: "Rescatado" y "Ya no está". |
| "Comprometido" (T10) | `is_committed_user` se redefine con `closed_reason = 'rescued'` en vez de `status = 'rescued'` + 1 hora. |

**Esquema SQL (no final):**

```sql
alter table public.sightings add column closed_reason text;

-- Datos existentes: lo ya cerrado cuenta como "Rescatado" (así lo cerraba la app).
-- Va ANTES de crear el disparador que bloquea cambios en reportes cerrados.
update public.sightings set closed_reason = 'rescued' where closed_at is not null;

alter table public.sightings
  add constraint sightings_closed_reason_check
    check (closed_reason in ('rescued', 'gone')),   -- C10 y C11 agregan 'expired' y 'removed'
  add constraint sightings_closed_consistent
    check ((closed_at is null) = (closed_reason is null));

revoke update (closed_at) on public.sightings from authenticated;   -- verificar el nombre exacto
grant  update (closed_reason) on public.sightings to authenticated;

create function public.sightings_before_update() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if old.closed_at is not null and current_user in ('authenticated','anon') then
    raise exception 'a closed sighting cannot be changed' using errcode = '42501';
  end if;
  if new.closed_reason in ('expired','removed') and current_user in ('authenticated','anon') then
    raise exception 'invalid closing reason' using errcode = '22023';
  end if;
  if old.closed_reason is null and new.closed_reason is not null then
    new.closed_at := now();
  end if;
  return new;
end $$;
create trigger sightings_before_update before update on public.sightings
  for each row execute function public.sightings_before_update();
-- (convive con sightings_set_updated_at, que ya existe)

-- handle_new_user: sin respaldo al nombre de Google (reemplazo de la función)
-- is_committed_user: redefinida con closed_reason = 'rescued'
```

**RLS:** no cambian las políticas (siguen "solo el autor actualiza"); el cambio es de permisos por columna y de disparador. Comprobar que `sightings_in_bbox` (`setof sightings`) devuelve la columna nueva sin romper el esquema Zod de la app (que ignora columnas desconocidas) y que Realtime sigue quitando el pin cuando llega `closed_at`.

**Cambios en la app:** `closeSighting` envía solo `closed_reason`; el detalle ofrece dos botones al cerrar ("Rescatado" y "Ya no está"); etiquetas en `labels.ts`; esquema de fila acepta `closed_reason`.

**Tests (`test:db`):** el cliente no puede escribir `closed_at`; cerrar con motivo pone `closed_at` del servidor (no del cliente); un cerrado no se reabre ni se edita; no se puede usar `expired`/`removed`; otro usuario no puede cerrar; los tests actuales de "editar y cerrar" se actualizan (hoy envían `closed_at`). El comportamiento de perfiles de Google se prueba con un script SQL en el editor del proyecto de test (con `rollback`): se inserta un usuario con `full_name` y se comprueba que el perfil dice "Rescatista".

**Riesgos:** (1) quitar el permiso sobre `closed_at` rompe la versión vieja de la app que aún lo manda: aplicar la migración y desplegar juntas (poca gente hoy). (2) La actualización de datos de perfiles cambia nombres visibles: solo toca a los que no contestaron la oferta. (3) El nombre exacto del permiso por columna hay que verificarlo contra la base antes de escribir la versión final.

**Rollback:** migración inversa preparada (quitar disparador y restricciones, volver el permiso sobre `closed_at`, volver la función de perfiles). La columna puede quedar sin daño.

**Esfuerzo: M.**

### 5.3 C10 — Cierre automático a los 60 días sin actividad

**Qué cuenta como actividad** (propongo): lo último entre

- la creación del reporte;
- cualquier edición del reporte (`updated_at`: el disparador existente lo actualiza con cualquier `update`);
- un comentario nuevo de **cualquier** persona, no eliminado;
- una foto agregada.

**Mirar el reporte no cuenta** (no se registra). Un botón **"Sigue acá"** para el autor (en el detalle) cuenta como actividad: es un `update` sin cambios que activa `updated_at`, sin código nuevo en la base.

Al cumplirse 60 días sin nada de eso se cierra con `closed_reason = 'expired'` ("Cerrado por falta de actividad"). Sin avisos push (C8 es más adelante), por eso: el detalle y el Historial del autor muestran "Se cierra solo el DD/MM si no hay novedades" cuando faltan 7 días o menos.

**Mecanismo — dos opciones:**

| | `pg_cron` (en la base) | Consulta diaria desde GitHub Actions |
| --- | --- | --- |
| Cómo | `select cron.schedule('cerrar-vencidos', '17 6 * * *', 'select public.close_stale_sightings()')` | El workflow (como el de T17) llama una función por la API |
| Secretos | Ninguno | Si la función no es pública, hace falta una clave privada (`service_role`) guardada en GitHub; si es pública, cualquiera podría dispararla |
| Dependencias | Se activa la extensión en el panel de Supabase | Que GitHub corra el job; su programación puede demorarse o pausarse |
| Plan gratis | `pg_cron` se ofrece en Supabase, incluido el gratis (verificar en Database → Extensions) | Gratis |
| Probarlo | Se prueba llamando a la función | Igual |
| Riesgo | Si el proyecto está pausado no corre (tampoco hay nada que cerrar) | Una clave poderosa fuera de Supabase |

**Recomendación: `pg_cron`.** Es más simple, no hay claves extra, y no depende de GitHub. El keep-alive de T17 sigue como está (su objetivo es otro: que Supabase no pause el proyecto). Plan B, si `pg_cron` no estuviera disponible en tu plan: la consulta diaria desde GitHub Actions usando una función idempotente y acotada (máximo 500 por llamada).

**Esquema SQL (no final):**

```sql
-- ampliar el check: closed_reason in ('rescued','gone','expired')
create index sightings_open_updated_idx on public.sightings (updated_at) where closed_at is null;

create function public.close_stale_sightings() returns integer
  language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.sightings s set closed_reason = 'expired'
   where s.closed_at is null
     and greatest(
           s.created_at, s.updated_at,
           coalesce((select max(c.created_at) from public.comments c
                      where c.sighting_id = s.id and c.deleted_at is null), s.created_at),
           coalesce((select max(p.created_at) from public.sighting_photos p
                      where p.sighting_id = s.id), s.created_at)
         ) < now() - interval '60 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.close_stale_sightings() from public, anon, authenticated;

-- con pg_cron activado por vos en el panel:
-- select cron.schedule('cerrar-vencidos', '17 6 * * *', 'select public.close_stale_sightings()');
```

**RLS:** la función es `security definer`, sin permiso para clientes; el trabajo programado corre como dueño de la base, y el disparador de 5.2 permite `expired` a ese rol. Realtime emite el cierre y el pin desaparece en vivo.

**Tests:** en `test:db` no se puede viajar 60 días; se prueba con un script SQL en el proyecto de test (con `rollback`): reportes con fechas atrás, con y sin comentarios/fotos/ediciones recientes; solo se cierran los que corresponden, con `closed_reason = 'expired'`; un cliente no puede llamar a la función ni usar `expired`; correr dos veces no cambia nada la segunda vez.

**Riesgos:** (1) la primera corrida cierra de golpe todo lo viejo (hoy, solo datos de prueba). (2) El autor no se entera sin push: por eso el aviso en pantalla. (3) 60 días es una constante en la función; cambiarla es una migración chica.

**Esfuerzo: S–M.** Para vos: activar la extensión `pg_cron` en cada proyecto (test y principal) y correr el `cron.schedule` en el principal.

### 5.4 C11 — "Denunciar"

**Alcance propuesto:** primero **avistamientos** (donde hay privacidad y fotos en juego); los **comentarios** en una segunda vuelta, porque ocultarlos pide una columna y reglas propias. Si querés comentarios desde el inicio, suma ~1 día (decisión en la sección 6).

**Tabla nueva:** `public.sighting_flags` (el nombre en inglés evita confundir "reportes" de avistamiento con denuncias):

| Columna | Detalle |
| --- | --- |
| `id uuid` | clave primaria |
| `sighting_id uuid` | referencia a `sightings` (borrado en cascada) |
| `reporter_id uuid` | quien denuncia, por defecto `auth.uid()`, referencia a `profiles` |
| `reason text` | uno de: `spam`, `false_info`, `offensive`, `private_data`, `other` |
| `note text` | opcional, hasta 300 caracteres |
| `created_at timestamptz` | |
| `reviewed_at timestamptz` | lo completa el dueño al revisar |
| Restricción | **una denuncia por usuario por reporte:** `unique (sighting_id, reporter_id)` |

**RLS y permisos:**

- Insertar: solo usuarios con sesión, como ellos mismos (`reporter_id = auth.uid()`) y **no sobre un reporte propio**.
- Leer: cada persona **solo sus propias denuncias** (para mostrar "Ya lo denunciaste"). Nadie ve quién denunció a quién; el dueño las lee desde el panel de Supabase.
- Sin update ni delete para clientes.
- Permisos por columna: solo `sighting_id`, `reason`, `note` en el insert.
- Si el mismo usuario denuncia dos veces: error 23505 y mensaje "Ya denunciaste este avistamiento."
- Límite de denuncias por persona por hora (propongo 10) con el mismo patrón que T10, para evitar denuncias masivas.

**Umbral:** un disparador `AFTER INSERT` cuenta denunciantes **distintos** para ese reporte. Al llegar a **3** y si el reporte sigue abierto, lo cierra con `closed_reason = 'removed'`, es decir, **lo oculta del mapa** hasta que el dueño lo revise. Las denuncias quedan guardadas. El autor ve en Historial "Retirado por denuncias de la comunidad (en revisión)".

- **Riesgo de abuso al revés** (alguien monta tres cuentas para bajar un reporte legítimo): por eso solo se oculta, no se borra, y el dueño puede restaurarlo. Mitigación extra opcional: que cuenten solo denuncias de cuentas con más de 24 h.
- Alternativa más conservadora: no ocultar automáticamente y solo avisar al dueño. Con un solo moderador y sin avisos, eso deja contenido dañino visible hasta que mire. Recomiendo la ocultación automática con umbral 3.

**Quién modera:** **vos**, desde el panel de Supabase (Table Editor o una consulta lista que te preparo: reportes con denuncias sin revisar, ordenados por cantidad). Para restaurar, se limpian `closed_at` y `closed_reason` (se permite porque lo hacés como dueño) y se marcan las denuncias como revisadas. No hay panel de administración en la app (nadie lo pidió).

- **Pendiente para el documento legal:** cuánto tarda la revisión y qué se promete. Hoy no tenés avisos automáticos, así que conviene definir una frecuencia de revisión (por ejemplo, una vez por día).

**Esquema SQL (no final):**

```sql
-- ampliar el check: closed_reason in ('rescued','gone','expired','removed')
create table public.sighting_flags (
  id uuid primary key default gen_random_uuid(),
  sighting_id uuid not null references public.sightings (id) on delete cascade,
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('spam','false_info','offensive','private_data','other')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (sighting_id, reporter_id)
);
alter table public.sighting_flags enable row level security;
revoke all on public.sighting_flags from anon, authenticated;
grant select on public.sighting_flags to authenticated;
grant insert (sighting_id, reason, note) on public.sighting_flags to authenticated;
create policy "own flags readable" on public.sighting_flags for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy "flag as myself, not my own sighting" on public.sighting_flags for insert to authenticated
  with check (reporter_id = (select auth.uid())
              and not exists (select 1 from public.sightings s
                               where s.id = sighting_id and s.author_id = (select auth.uid())));
-- trigger AFTER INSERT (security definer): >= 3 denunciantes distintos y abierto -> removed
-- límite por hora: mismo patrón que T10
```

**Tests (`test:db`):** insertar como uno mismo; no como otro; no sobre el propio reporte; una por usuario por reporte (el segundo intento falla y el contador no cambia); no se ven denuncias ajenas; sin sesión no; al 3.er denunciante distinto el reporte queda cerrado con `removed` y sale de `sightings_in_bbox`; el autor no puede reabrirlo; el límite por hora.

**Riesgos:** abuso de denuncias (mitigado, ver arriba); contenido nocivo mientras no revisás; datos personales de denunciantes (ver con el abogado cuánto tiempo se guardan y quién accede).

**Esfuerzo: M** (L si se incluyen comentarios).

### 5.5 Resumen de migraciones

| Orden | Migración | Depende de | Aplicar | Esfuerzo |
| --- | --- | --- | --- | --- |
| 1 | T10 (límites + idempotencia) | — | test → `test:db` → principal | M |
| 2 | T11 + B3 | T10 (redefine `is_committed_user`) | test → `test:db` → principal | M |
| 3 | C10 | T11 + B3 (usa `closed_reason`) y activar `pg_cron` | test → `test:db` → principal | S–M |
| 4 | C11 | T11 + B3 | test → `test:db` → principal | M |

El orden se justifica porque T10 es prioridad (la beta cerrada espera por T10) y las demás dependen de `closed_reason`. Las tareas de pantalla que no tocan la base (C1 sin la descripción opcional, C3) pueden ir en paralelo.

---

## 6. Decisiones que necesito de vos

Cada una con mi recomendación. Respondé con el número y "sí", "no" o lo que prefieras.

1. **C1 — Cómo arranca el reporte rápido:** ¿el botón "Reportar" abre la cámara directo (variante A) o abre el formulario (variante B)? **Recomiendo A**, con plan B si en iPhone no funciona.
2. **C1 — Descripción opcional:** requiere una mini migración (hoy exige 1–1000 caracteres). **Recomiendo sí**, incluida en la migración de T10 para reescribir `create_sighting` una sola vez.
3. **C1 — Especie por defecto:** recordar la última usada en ese celular, y "Perro" la primera vez. **Recomiendo sí.**
4. **C1 — GPS peor que 50 m:** pedir confirmar en el mini mapa (3.er toque). **Recomiendo mantener la regla.**
5. **C1 — Reportar antes de ingresar** (pedir el ingreso al publicar): **Recomiendo no por ahora.**
6. **C2 — Sin Background Sync en la primera versión** (reintento al abrir la app, al volver la conexión y con la app visible). **Recomiendo sí.**
7. **C2 — Idempotencia ya, no recién con C2:** agregar `client_request_id` y el parámetro `request_id` dentro de la migración de T10 (arregla el riesgo actual de reportes duplicados tras un timeout). **Recomiendo sí.**
8. **C3 — Alcance y gráficos:** hacerlo en 3 pasos (atajo + íconos; botón de instalar + instrucciones de iPhone; capturas), con los gráficos preparados por mí a partir de la app real para que los apruebes. **Recomiendo sí.**
9. **Dominio definitivo:** ¿vas a usar dominio propio? Conviene decidirlo antes de promover instalaciones. **Recomiendo** seguir con `workers.dev` por ahora y cargar los dos hostnames en Turnstile si hay dominio propio.
10. **T10 — Definición de "comprometido":** cuenta de ≥ 7 días y ≥ 3 reportes con comentario de otro usuario (no eliminado) o rescatados tras estar abiertos al menos 1 hora; se calcula en el momento. **Recomiendo aprobar tal cual** (la hora mínima pasa a ser `closed_reason = 'rescued'` con T11 + B3).
11. **T10 — Ventana deslizante de 60 minutos** (no por hora en punto) y comentarios eliminados que siguen contando. **Recomiendo sí.**
12. **T10 — Textos de error** de la sección 4.4. **Recomiendo aprobarlos o corregirlos ahora.**
13. **T10 — Turnstile en modo Managed**, cargado solo al abrir el ingreso, sin librería extra de React. **Recomiendo sí.**
14. **T10 — Orden de activación:** migración en test → `test:db` → principal → deploy de la app con Turnstile → recién entonces activar el captcha en Supabase. Captcha **apagado** en el proyecto de test. **Recomiendo sí.**
15. **T10 — Subida de archivos sin reportes** (sin tope de cantidad): no entra en T10; vigilar el almacenamiento y decidir con datos. **Recomiendo sí.**
16. **B3 — Cómo guardar el motivo del cierre:** columna `closed_reason` (`rescued`, `gone`, y luego `expired`, `removed`) en vez de sumar estados nuevos a `status`. **Recomiendo la columna.**
17. **T11/B3 — `status` al cerrar:** la app deja de forzar "rescued"; el cierre se lee de `closed_reason`. **Recomiendo sí.**
18. **T11 — Perfiles de Google:** arrancan como "Rescatista", y corregir los existentes que no contestaron la oferta de apodo. **Recomiendo sí.**
19. **T11 — Quitar el permiso del cliente sobre `closed_at`** y desplegar la app y la migración juntas. **Recomiendo sí.**
20. **C10 — Mecanismo:** `pg_cron` (activás la extensión vos en test y principal); plan B, consulta diaria desde GitHub Actions. **Recomiendo `pg_cron`.**
21. **C10 — Definición de actividad:** creación, edición, comentario nuevo de cualquiera, foto nueva, y botón "Sigue acá" del autor; aviso en pantalla a 7 días del cierre. **Recomiendo sí.**
22. **C11 — Alcance:** primero solo avistamientos; comentarios en una segunda vuelta. **Recomiendo avistamientos primero.**
23. **C11 — Umbral:** 3 denunciantes distintos ocultan el reporte (`removed`) hasta que lo revises; límite de 10 denuncias por persona por hora. **Recomiendo sí.**
24. **C11 — Moderación:** la hacés vos desde el panel de Supabase con una consulta que te preparo, con una frecuencia de revisión a definir (conviene hablarlo con el abogado). **Recomiendo sí.**
25. **Orden de trabajo:** T10 → T11 + B3 → C10 → C11, con C1 y C3 en paralelo por no depender de migraciones (salvo la descripción opcional, que viaja con T10), y C2 al final, después del login con Google. **Recomiendo sí.**
