# Mapa tecnológico para mis proyectos

Dec 15, 2026 · @Demian

## Recomendación

Usar **TypeScript en todo y dos plantillas que no se mezclan**: una de servidor (Docker + PostgreSQL) para el comercio, y una liviana (Cloudflare Workers, con los datos en el dispositivo) para lo personal y el open source. Aprender dos bases y repetirlas rinde más que elegir la herramienta ideal en cada caso.

| Capa | Por defecto | Cuándo cambiarla |
| --- | --- | --- |
| Lenguaje | TypeScript en todo | Rust solo dentro de Tauri; Python para análisis de datos |
| Web | Next.js, o Vite + React si no hace falta SEO ni servidor | Astro para sitios de contenido |
| Datos | PostgreSQL con Drizzle ORM | SQLite para uso personal o apps offline |
| Login | Better Auth, o el de Supabase si ya usás Supabase | Nunca uno escrito a mano |
| Mobile | PWA primero; Expo (React Native) si hace falta | Swift o Kotlin solo por rendimiento o hardware |
| Desktop | Tauri | Electron si dependés de librerías de Node |
| Empaquetado | Docker, en la plantilla de servidor | Sin Docker en la plantilla liviana |

### Las dos plantillas

|  | Servidor | Liviana |
| --- | --- | --- |
| Para | Comercio, ARCA, pagos | Personal y open source masivo |
| Corre en | Node dentro de Docker | Cloudflare Workers |
| Web | Next.js | Vite + React, o Astro |
| Datos | PostgreSQL | En el dispositivo; D1 si hace falta un servidor |
| Deploy | Imagen armada en GitHub Actions | Wrangler desde GitHub Actions |

Se separan por simplicidad: PostgreSQL y SQLite (D1) usan esquemas de Drizzle distintos, y mantener ambos en el mismo código duplica trabajo. Si una app liviana termina necesitando PostgreSQL, Workers puede conectarse con [Hyperdrive](https://developers.cloudflare.com/hyperdrive/platform/pricing/), incluido en el plan gratis con 100.000 consultas por día.

Tres reglas evitan quedar atado a un proveedor:

- Postgres estándar, sin meter lógica de negocio en funciones propias del proveedor.
- Todo lo que usa la plantilla de servidor tiene un `Dockerfile`.
- ARCA, pagos, correo y archivos van detrás de una interfaz propia, para poder cambiarlos.

Las elecciones de este cuadro son criterio técnico; los precios y límites de las secciones siguientes están verificados con fuente.

## Los tres tipos de proyecto

Cada tipo optimiza algo distinto: el personal, costo cero; el comercio, no perder datos ni facturas; el masivo, que el costo no crezca con los usuarios.

|  | Personal | Comercio | Open source masivo |
| --- | --- | --- | --- |
| Prioridad | Simplicidad | Confiabilidad y backups | Costo por usuario y privacidad |
| Si se cae una hora | No pasa nada | Se frena la venta | Molesta, pero se tolera |
| Arquitectura | PWA con datos en el dispositivo, o D1 | App + Postgres + módulo de ARCA aislado, con cola | Sitio estático y datos en el dispositivo; API solo si hace falta |
| Datos sensibles | Solo los tuyos | Clientes, ventas, certificado de ARCA | Pedir los menos posibles |
| Base de datos | D1 o Turso gratis | Supabase Pro, Neon Launch o Postgres en el VPS | Ninguna por defecto; D1 si hace falta |
| Hosting | Cloudflare o Vercel Hobby | VPS con Docker, o plan pago administrado | Cloudflare |
| Costo mensual estimado | USD 0 | USD 10 a 45 | USD 0 a 5 al empezar |

En todos los casos se suma un dominio propio, que se paga por año. Los rangos son una estimación armada con los precios de las secciones siguientes, sin impuestos ni percepciones argentinas sobre consumos en dólares.

## Web, PWA, desktop o mobile

Empezar por una PWA (web instalable) y pasar a algo más nativo solo cuando una necesidad concreta lo pida. Es la única opción que cubre celular y escritorio sin tiendas ni instaladores.

| Opción | Elegila si necesitás | Lo que cuesta |
| --- | --- | --- |
| **PWA** | Llegar a todos, uso offline básico, actualizar al instante | Acceso limitado a hardware, sobre todo en iPhone |
| **Expo (React Native)** | Tiendas, notificaciones confiables, cámara, Bluetooth | Cuentas de tienda y revisiones |
| **Tauri** | App de escritorio liviana, archivos locales, impresora fiscal o de tickets | Algo de Rust; probar en cada sistema operativo |
| **Electron** | Escritorio con librerías de Node | Instaladores pesados y más memoria |
| **Swift / Kotlin** | Rendimiento extremo, widgets, integración profunda | Dos bases de código |

### Costos de publicar

- **Google Play:** [USD 25 por única vez](https://support.google.com/googleplay/android-developer/answer/14659200). Las cuentas personales creadas después del 13/11/2023 necesitan [12 testers durante 14 días seguidos](https://cybernews.com/tech/google-android-developer-verification-backlash/) antes de publicar.
- **App Store:** [USD 99 por año](https://studio.adalo.com/blog/apple-developer-program-guide). Apple [exime del pago](https://developer.apple.com/support/fee-waiver) a organizaciones sin fines de lucro que cumplan requisitos. Un proyecto open source sin entidad legal no entra por sí solo en esa categoría.
- **Compilar con Expo:** el plan gratis incluye [hasta 15 builds de Android y 15 de iOS por mes](https://expo.dev/pricing) (dato de octubre de 2026).

## Bases de datos

Para proyectos sin ingresos, datos en el dispositivo y, si hace falta un servidor, D1 o Turso gratis. Para el comercio, un plan pago con backups: el plan gratis de Supabase no los incluye y pausa el proyecto tras una semana sin uso.

| Servicio | Motor | Gratis | Pago | Mejor para |
| --- | --- | --- | --- | --- |
| [Neon](https://neon.com/pricing) | Postgres | 1 GB y 100 horas de cómputo por proyecto; hasta 100 proyectos | Por uso: USD 0,106 por hora de cómputo y USD 0,35 por GB al mes | Muchos proyectos chicos |
| [Supabase](https://supabase.com/pricing) | Postgres + login + archivos | 500 MB, 50.000 usuarios activos, 2 proyectos | Desde USD 25 al mes, con backup diario de 7 días | Comercio, o arrancar rápido |
| [Turso](https://turso.tech/pricing) | SQLite | 5 GB, 100 bases, restauración de 1 día | USD 4,99 al mes | Personal, offline, una base por usuario |
| [Cloudflare D1](https://developers.cloudflare.com/workers/platform/pricing/) | SQLite | 5 GB, 5 millones de filas leídas por día | Incluido en Workers pago, desde USD 5 al mes | Open source sobre Cloudflare |
| Postgres en tu VPS | Postgres | Solo pagás el servidor | Igual | Control total, si mantenés los backups |

Dos detalles a tener en cuenta:

- Neon gratis se suspende a los 5 minutos sin uso, así que la primera consulta después de una pausa tarda más. En el plan pago se puede desactivar.
- En Supabase Pro, cada proyecto adicional suma desde USD 10 al mes.

Archivos e imágenes van fuera de la base. [Cloudflare R2](https://developers.cloudflare.com/workers/platform/pricing/) da 10 GB gratis y no cobra la salida de datos.

### Que el éxito no rompa el proyecto masivo

Un proyecto que se vuelve viral agota los planes gratis muy rápido. En D1, una consulta sin índice sobre una tabla de 10.000 filas llega al límite diario con solo 500 pedidos. El orden para evitarlo:

1. **No tener base central.** Los datos viven en el dispositivo (IndexedDB o SQLite en el navegador), con exportar e importar a un archivo. Sincronizar con el Drive del usuario puede venir después.
2. **Índices** en toda consulta que sí pase por el servidor.
3. **Plan pago de Workers:** desde USD 5 al mes, D1 sube a [25.000 millones de filas leídas por mes](https://developers.cloudflare.com/workers/platform/pricing/).

Poner KV delante como caché ayuda poco en el plan gratis, porque también tiene tope: 100.000 lecturas por día.

### Backups si Postgres corre en tu VPS

Una copia por día puede hacer perder un día entero de ventas. Para un comercio hacen falta dos cosas:

- Respaldo continuo de los cambios (WAL), con pgBackRest o WAL-G, hacia un almacenamiento externo como R2.
- Una copia diaria cifrada con `pg_dump`, y una restauración probada antes de salir a producción.

## Hosting y deploy

Cloudflare para lo personal y lo masivo; un contenedor en un VPS o en un servicio administrado para el comercio. **Vercel gratis no sirve para el comercio**: sus reglas limitan ese plan a uso personal no comercial.

| Servicio | Gratis | Pago | Uso comercial en el plan gratis |
| --- | --- | --- | --- |
| [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/) | 100.000 pedidos por día; archivos estáticos ilimitados | Desde USD 5 al mes, con 10 millones de pedidos | Confirmar en sus términos |
| [Vercel](https://vercel.com/docs/plans/hobby) | 100 GB de transferencia y 1 millón de funciones al mes | USD 20 por desarrollador al mes | [No](https://vercel.com/docs/v2/platform/fair-use-policy); pedir donaciones sí está permitido |
| [Hetzner](https://www.hetzner.com/cloud/) (VPS) | No tiene | Desde €5,49 al mes más IVA | No aplica |

### Ojo con los VPS en 2026

Hetzner era la recomendación barata de siempre, pero [subió precios el 15 de junio](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/). Además, sus planes económicos [figuraban sin stock entre septiembre y octubre](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/). Conviene comparar precio y stock el día que se contrate.

### Dos reglas de deploy

- **App y base en la misma región.** Con la app en Europa y la base en San Pablo, cada consulta cruza el océano, y una pantalla con cinco consultas seguidas puede tardar más de un segundo. Primero se elige la región de la base y después el servidor. Neon ofrece [San Pablo y Virginia](https://neon.com/docs/introduction/regions), entre otras. Entre opciones equivalentes, gana la más cercana a Argentina.
- **Nunca compilar en el VPS.** Compilar Next.js puede agotar la memoria de un servidor chico y tirar lo que ya está andando. GitHub Actions arma la imagen (`output: 'standalone'`), la sube a GitHub Container Registry y Coolify solo la descarga. Ese registro es [gratis por ahora](https://docs.github.com/en/billing/concepts/product-billing/github-packages), también para imágenes privadas.

### Combinaciones listas

1. **Personal:** Cloudflare Workers + Turso o D1. USD 0.
2. **Comercio, sin administrar servidores:** Vercel Pro + Supabase Pro. USD 45 al mes.
3. **Comercio, económico:** VPS con Docker y Coolify + Neon Launch, en la misma región. Con 0,25 unidades de cómputo durante 8 horas por día, Neon ronda los USD 7 al mes; se suma el servidor.
4. **Comercio, todo en el VPS:** app y PostgreSQL en el mismo servidor. Es lo más barato y lo más rápido entre app y base, pero los backups quedan a tu cargo.

Para todos: código en GitHub, GitHub Actions corre los tests y arma la imagen, y producción se actualiza solo después de tu merge manual.

## ARCA: factura electrónica

Integrar directo con los web services oficiales evita depender de un intermediario, pero exige un servidor propio que guarde el certificado. Conviene hacerlo como un módulo aparte, reutilizable entre proyectos.

### Qué servicio usar

| Servicio | Para qué |
| --- | --- |
| WSAA | Autenticación: se firma un pedido con el certificado y devuelve un ticket de acceso |
| [wsfev1](https://arca.gob.ar/ws/documentacion/ws-factura-electronica.asp) | Comprobantes A, B, C y M **sin** detalle de ítems. Es el caso normal de un comercio |
| [wsmtxca](https://arca.gob.ar/ws/documentacion/ws-factura-electronica.asp) | Comprobantes A y B **con** detalle de ítems |
| [wsfexv1](https://arca.gob.ar/ws/documentacion/ws-factura-electronica.asp) | Exportación, comprobantes E |

### Pasos

1. Sacar el certificado de prueba en [WSASS](https://www.afip.gob.ar/ws/documentacion/wsaa.asp), con clave fiscal.
2. Asociarlo a wsfev1 y emitir comprobantes de prueba en homologación.
3. Crear un [punto de venta exclusivo para web services](https://developargentina.com/blog/facturacion-electronica-arca-api-integracion-2027).
4. Sacar el certificado de producción con el Administrador de Certificados Digitales. El de prueba [no sirve en producción](https://yo-facturo.com/dev/arca/certificado-web-service/index.md).
5. Autorizarlo en el Administrador de Relaciones y emitir la primera factura real, controlada a mano.

### Los errores que más cuestan

- **Numeración:** los números son [consecutivos por CUIT, punto de venta y tipo de comprobante](https://yo-facturo.com/dev/arca/wsfev1-explicado/). Emitir de a una factura por vez, con una cola.
- **Timeout no es rechazo:** si se corta la conexión, ARCA pudo haber autorizado igual. Consultar el último comprobante antes de reintentar; si no, se duplica.
- **ARCA caída:** la venta se guarda igual y la caja nunca espera a ARCA. Cómo se factura mientras tanto tiene reglas propias, que están en la sección siguiente.
- **Ticket de acceso:** guardarlo y reutilizarlo hasta que venza, en vez de pedir uno por factura.

### Facturar sin conexión: CAEA

Dejar la factura en cola como "pendiente de CAE" puede no alcanzar. Desde el 1/8/2026 el CAEA (código que se pide por adelantado) quedó [solo para contingencias](https://www.boletinoficial.gob.ar/detalleAviso/primera/342594/20260529), y es la primera opción para quien factura por web service.

Lo que el módulo tiene que prever, según la [guía de Facturel](https://facturel.com.ar/blog/cae-obligatorio-caea-contingencia.html):

- **Pedirlo antes:** uno por quincena, desde 5 días antes de que empiece. Si se espera al corte, ya es tarde.
- **Punto de venta aparte** para los comprobantes con CAEA.
- **Tenerlo en la caja:** si se corta internet en el local, el servidor no está al alcance. El código vigente y la numeración de ese punto de venta tienen que estar guardados en la computadora que vende.
- **Rendir** lo emitido hasta 8 días corridos después de cerrar la quincena. Los puntos de venta con CAEA que no se usaron también se informan.
- **Topes mensuales del 5 %** por sucursal, en cantidad de comprobantes y en tiempo. Las caídas de ARCA no cuentan. No sirve como forma habitual de vender sin internet.

Qué plan de contingencia corresponde al comercio lo confirma el contador.

### Aislar el módulo

- Corre en un contenedor propio, sin puertos abiertos a internet: solo la app principal puede llamarlo, por la red interna de Docker. Sí necesita salida hacia los servidores de ARCA.
- El certificado y la clave entran como [secretos de Docker](https://docs.docker.com/compose/how-tos/use-secrets/), asignados solo a ese contenedor. Nunca en variables de entorno. En Compose son archivos montados, no memoria: el disco del servidor también hay que protegerlo.
- Pide su propia autenticación, limita cuántas facturas acepta y registra cada pedido. Si atacan la app principal, el aislamiento solo no impide que le pidan facturas falsas.

### Si son varios comercios

Quizás no haga falta guardar un certificado por cliente. Cada CUIT puede [delegar el servicio](https://yo-facturo.com/dev/arca/delegar-web-service-facturacion/index.md) en el tuyo: tu certificado firma el acceso y el comercio sigue figurando como emisor, con su propia numeración. A cambio, ese único certificado pasa a ser mucho más crítico.

### Cliente propio o librería

Conviene un cliente propio y chico, solo para WSAA y wsfev1, que firme con OpenSSL y valide las respuestas con Zod. Las librerías existentes sirven para comparar resultados en homologación: [facturajs](https://unpkg.com/facturajs@0.4.3/README.md), [@nicoo01x/arca-sdk](https://www.pkgstats.com/pkg:@nicoo01x/arca-sdk) y [@arca-sdk/javascript](https://www.pkgstats.com/pkg:@arca-sdk/javascript). Ninguna fue auditada para este documento. Un cliente propio también se mantiene: ARCA cambia validaciones y campos obligatorios, y hay que seguir sus avisos.

Qué tipo de comprobante corresponde y cómo se liquida el IVA lo define el contador del comercio.

## Seguridad mínima

La base se aplica a todo proyecto desde el primer día; el comercio y el masivo suman lo suyo antes de salir a producción.

### Todos

- [ ] Claves y certificados fuera del repositorio, en el gestor de secretos del hosting
- [ ] Validar en el servidor todo lo que entra (Zod)
- [ ] Login con una librería probada y verificación en dos pasos en tus cuentas de GitHub, hosting y dominio
- [ ] Cada consulta filtra por dueño del dato; con Supabase, RLS activado en todas las tablas
- [ ] Dependabot y detección de secretos activados en GitHub

### Comercio

- [ ] Backup fuera del proveedor principal, continuo si Postgres corre en tu VPS, y una restauración probada de verdad
- [ ] Clave privada de ARCA montada como secreto solo en el contenedor de facturación, nunca en variables de entorno
- [ ] Módulo de ARCA sin acceso desde internet, con autenticación, límites y registro propios
- [ ] CAEA de la quincena pedido por adelantado, con alerta si falta
- [ ] Roles separados (dueño, vendedor) y registro de quién hizo qué
- [ ] Pagos con Mercado Pago u otro proveedor: nunca guardar tarjetas y verificar la firma de cada aviso
- [ ] Alertas de errores y de facturas pendientes

### Open source masivo

- [ ] Límite de pedidos por IP y tope de gasto en cada servicio
- [ ] Guardar los datos en el dispositivo siempre que se pueda
- [ ] Índice en cada consulta que llega a la base
- [ ] Licencia elegida (MIT para máxima adopción; AGPL para que las versiones alojadas sigan abiertas)
- [ ] `SECURITY.md` con un canal privado para reportar fallas
- [ ] Política de privacidad, y revisar con un profesional qué exige la Ley 25.326 de datos personales

## gentle-shell

El ajuste más importante es el de git: en trabajos grandes, gentle-shell **hace commits por su cuenta** en la rama de la funcionalidad. Si preferís hacerlos a mano, hay que decírselo en `AGENTS.md`. Todo lo de esta sección sale de leer el [repositorio](https://github.com/Gentleman-Programming/gentle-shell) en su versión 5.3.0. La configuración se probó contra ese código, todavía no en una sesión real.

### Instalación

```bash
# Necesita Node 22.19+ (rama 22) o 23.6+
npm i -g gentle-pi
gentle-shell setup   # agrega memoria (Engram), búsqueda web y otros complementos
gentle-shell         # usa su propia carpeta: ~/.gentle-shell
```

Dentro de la sesión, `/gentle:doctor` revisa que todo esté bien.

### Qué quedó instalado en tu PC (16/12/2026)

- **Reglas de git:** confirma push, rebase, borrado forzado de ramas y `npm publish` en los modos Normal, Auto y YOLO.
- **`AGENTS.md` global:** vale para todos los proyectos. Sin commits ni PR automáticos, y con un mensaje de commit al cerrar cada unidad de trabajo.
- **Perfiles `personal` y `comercio`:** creados, sin activar. Se eligen con `/gentle:profiles`.
- **Cuatro skills:** arca-wsfe, proyecto-nuevo, checklist-seguridad y deploy.

### 1. Control de git

En `~/.gentle-shell/gentle-ai/runtime-guardrails.json`:

```json
{
  "autonomousMode": false,
  "guardedCommands": {
    "gitPush": "confirm",
    "gitRebase": "confirm",
    "gitBranchDeleteForce": "confirm"
  }
}
```

Si lo usás con `--link` o instalado dentro de Pi, la carpeta es `~/.pi/gentle-ai`.

Con esto pide confirmación para `git push` también en los modos Auto y YOLO. Super Yolo ignora el archivo. No hay una opción equivalente para commit, merge, fetch ni pull request: esas van como instrucción en `AGENTS.md`, que el modelo sigue pero el programa no impone.

### 2. `AGENTS.md` en cada proyecto

Este ejemplo es para la plantilla de servidor. En la liviana, la línea de stack cambia a Workers, D1 y Drizzle para SQLite.

Las reglas de git ya están en el archivo global, así que el del proyecto puede omitirlas. Se dejan en el ejemplo por si otra persona trabaja en el repositorio.

```markdown
# Reglas del proyecto

## Git
- No hagas commits, tampoco los de unidad de trabajo de ODD.
- Al terminar, dame un mensaje de commit. El commit y el PR los hago yo.
- Preguntá antes de cada push, merge, fetch o pull request.

## Stack
- TypeScript estricto, PostgreSQL, Drizzle, Zod.
- No agregues dependencias sin explicar por qué.

## Tests
- TDD activado. Comando: pnpm test

## Riesgo alto: plan y mi aprobación primero
- Facturación ARCA, pagos, login, migraciones de datos.
```

En los cambios de comportamiento, ODD ya pide escribir el test primero cuando hay uno que se pueda correr. El comando exacto va escrito igual, para que no tenga que adivinarlo.

### 3. Modelos por tarea

Con `/gentle:profiles` se elige modelo y esfuerzo para cada agente, y se puede fijar un perfil por repositorio.

| Agente | Modelo | Esfuerzo |
| --- | --- | --- |
| Orquestador | El mejor que tengas | Medio a alto |
| `gentle-ai-explore` | Rápido y barato | Bajo |
| `gentle-ai-worker` | Bueno para código | Medio a alto |
| `gentle-ai-verify` | El mejor, idealmente de otro proveedor | Alto |

Dejar el modo `organic`, que es el normal. En las mediciones del proyecto, `full-delegation` salió unas seis veces más caro en tareas chicas. Activar **Controlled Engineering** (tecla `c`) para frenar código que nadie pidió.

### 4. Un perfil por tipo de proyecto

| Proyecto | Permisos | Revisión (RDD) | TDD |
| --- | --- | --- | --- |
| Personal | Auto | Apagada | Opcional |
| Comercio | Normal | Encendida | Sí |
| Open source | Normal | Encendida | Sí |

Los permisos se eligen por sesión con `/gentle:mode`; el repositorio no puede fijarlos. La revisión sí se define por repositorio, con `/gentle:rdd`.

### 5. Skills propias

Acá está la mayor ganancia entre proyectos: escribir una vez lo que se repite. gentle-shell las lee de `.agents/skills` o `.claude/skills` en el proyecto, y de `~/.agents/skills` para todos. Las tuyas quedaron en la carpeta propia de gentle-shell (agent/skills). Las primeras cuatro:

1. **arca-wsfe:** numeración, reintentos, contingencia con CAEA, homologación y producción.
2. **proyecto-nuevo:** estructura, `AGENTS.md`, Docker y CI.
3. **checklist-seguridad:** la lista de este documento.
4. **deploy:** pasos y vuelta atrás para cada hosting.

### ODD y SDD

Muchos tutoriales y copias del repositorio hablan de SDD/OpenSpec. La documentación de la versión 5.3.0 ya no lo menciona y trabaja con ODD: lo chico se resuelve directo, y lo grande deja un documento en `odd/tasks/` con alcance, tareas y evidencia.

## Próximos pasos

El orden va de lo que más se reutiliza a lo más específico.

1. Hecho: configurar gentle-shell con control de git, perfiles y `AGENTS.md` base.
2. Armar la plantilla liviana, con tests y deploy desde GitHub Actions.
3. Hacer un proyecto personal chico de punta a punta para probarla.
4. Armar la plantilla de servidor: Docker, imagen en GitHub Container Registry, backups y una restauración de prueba.
5. Construir el módulo de ARCA en homologación, separado de cualquier app y con CAEA incluido.
6. Recién ahí, la app del comercio. Después, el proyecto open source.

### Decisiones abiertas

- [ ] ¿Con qué lenguajes ya trabajás cómodo? Si no es TypeScript, cambia el stack base.
- [ ] ¿El comercio es tuyo o de un cliente, y va a ser uno solo o varios? Define de quién son las cuentas y si conviene delegar el servicio de ARCA.
- [ ] ¿Tiene que poder vender sin internet, y con cuántas cajas? Con una, alcanza Tauri con SQLite local y una cola de envío. Con varias, recién ahí conviene evaluar PowerSync, ElectricSQL o RxDB.
- [ ] ¿Cuánto podés gastar por mes en total?
- [ ] ¿Qué proveedores de modelos usás en gentle-shell?

## Fuentes

Precios y límites consultados el 15 y 16/12/2026, salvo donde se indica otra fecha. Las demás fuentes están enlazadas en cada sección.

- Bases de datos: [Neon](https://neon.com/pricing), [Supabase](https://supabase.com/pricing), [Turso](https://turso.tech/pricing)
- Hosting: [Cloudflare](https://developers.cloudflare.com/workers/platform/pricing/), [Vercel Hobby](https://vercel.com/docs/plans/hobby), [reglas de uso de Vercel](https://vercel.com/docs/limits/fair-use-guidelines), [Hetzner](https://www.hetzner.com/cloud/)
- ARCA: [factura electrónica](https://arca.gob.ar/ws/documentacion/ws-factura-electronica.asp), [WSAA](https://www.afip.gob.ar/ws/documentacion/wsaa.asp), [guía de wsfev1 de YoFacturo](https://yo-facturo.com/dev/arca/wsfev1-explicado/)
- gentle-shell: [README](https://github.com/Gentleman-Programming/gentle-shell), [referencia técnica](https://github.com/Gentleman-Programming/gentle-shell/blob/main/docs/readme-reference.md), [modos de permisos](https://github.com/Gentleman-Programming/gentle-shell/blob/main/docs/permission-modes.md)
