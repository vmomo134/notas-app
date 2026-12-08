# notas-app

Proyecto integral de **Tecnologías de Dispositivos Móviles**: app de notas con varios usuarios (cada uno ve solo sus notas), ubicación con geolocalización del navegador y PWA instalable.

**Stack:** Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS 4, PostgreSQL 17 (Docker) y Drizzle ORM.

## Funciones

- Registro, inicio y cierre de sesión. Cada usuario ve, crea, edita, borra y busca **solo sus notas**.
- CRUD de notas con validación en el servidor (Zod) y errores dentro del formulario.
- Búsqueda por URL (`/notas?q=texto`) en título y contenido, hecha en PostgreSQL y sin distinguir mayúsculas ni acentos (`cafe` encuentra `Café`).
- Lista responsive: tarjetas en móvil y tabla desde 768 px.
- Botón **Usar mi ubicación** (`navigator.geolocation`): guarda latitud y longitud en la nota.
- PWA instalable (manifest, iconos y service worker).

## Etapas (un commit por etapa)

| Etapa | Contenido |
|---|---|
| 1 | Proyecto base, layout y navbar (+ página Contacto) |
| 2 | Lista y detalle con datos de ejemplo |
| 3 | PostgreSQL con Docker y Drizzle |
| 4 | Crear notas con Server Actions y Zod |
| 4b | Editar y borrar (reto) |
| 5a–5b | Errores dentro del formulario con `useActionState` |
| 5c | Lista como tabla responsive |
| 5d | Búsqueda por URL (reto) |
| 6a | Ubicación con geolocalización |
| 6b | PWA instalable (reto) |
| 6c | Usuarios y notas por usuario |
| 7 | Verificación de extremo a extremo y corrección de la sesión |
| 8–9 | ESLint sin errores y prueba manual con PostgreSQL real en Docker (sin cambios de código, por eso sin commit propio) |
| 10 | Contraseñas con scrypt reforzado, límite de intentos de login, búsqueda sin acentos y pruebas automáticas |
| 11 | Cuelgue al enviar el formulario de editar sin JavaScript: diagnóstico, arreglo y prueba de regresión |
| 12a | API REST con Route Handlers (`/api/notas`), ids fuera de rango tratados como «no encontrada» y pruebas automáticas (opcional de la práctica) |
| 12b | Login con token Bearer (`/api/sesion`) y app móvil nativa con React Native + Expo en `movil/`, probada en un emulador de Android (opcional de la práctica) |

## Ejecutar en local

Requisitos: Node.js LTS, Docker Desktop y Git.

```powershell
# 1. Base de datos (puerto 5433 porque el 5432 puede estar ocupado)
docker run --name notas-db -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=notas -p 5433:5432 -v notas-data:/var/lib/postgresql/data -d postgres:17

# 2. Variables de entorno: crear .env (no se sube a Git)
#    DATABASE_URL=postgresql://postgres:postgres@localhost:5433/notas

# 3. Dependencias, extensión de búsqueda, tablas y datos de demostración
npm install
docker exec notas-db psql -U postgres -d notas -c "CREATE EXTENSION IF NOT EXISTS unaccent;"
npx drizzle-kit push
npx tsx db/seed.ts      # solo una vez

# 4. Desarrollo
npm run dev             # http://localhost:3000

# 5. Pruebas automáticas (usan la base de .env y crean usuarios temporales que borran al terminar)
npm test

# 6. Pruebas que necesitan un servidor corriendo (npm run build && npm start, en otra terminal)
npm run test:sin-js     # envío de formularios sin JavaScript
npm run test:api        # API /api/notas por HTTP (otra URL: API_URL=http://...)
```

La extensión `unaccent` (incluida en la imagen `postgres:17`) hace falta para la búsqueda sin acentos; `drizzle-kit push` no la crea, por eso va aparte. Sin ella, buscar devuelve un error de base de datos.

Usuarios de demostración (solo desarrollo): `ana@example.com` / `ana12345` y `luis@example.com` / `luis12345`.

**Si ya tenías la base de la etapa 3** (notas sin dueño), antes de `drizzle-kit push` hay que vaciar la tabla, porque `notas.usuario_id` es obligatoria. Esto borra las notas de ejemplo:

```powershell
docker exec -it notas-db psql -U postgres -d notas -c "TRUNCATE notas RESTART IDENTITY;"
```

## API (etapa 12a)

Route Handlers en `app/api/notas/route.ts` y `app/api/notas/[id]/route.ts`. Reutilizan `lib/notas.ts` (todas las consultas filtran por el usuario de la sesión) y las mismas reglas de validación que los formularios (`lib/validacion.ts`). Se ejecutan en cada petición (en `next build` aparecen como `ƒ Dynamic`).

**Autenticación:** la misma cookie de sesión `sesion` que usa la web. Sin cookie válida (o con una vencida) responde `401` en JSON; no redirige a `/login`. Para probar con `curl`, inicia sesión en el navegador y copia el valor de la cookie `sesion` (Herramientas de desarrollo → Application → Cookies → `http://localhost:3000`). La API no tiene endpoint de login propio.

| Método y ruta | Qué hace | Éxito |
|---|---|---|
| `GET /api/notas` | Lista tus notas. `?q=texto` filtra por título y contenido (sin distinguir mayúsculas ni acentos) | `200` `{ "notas": [...], "total": n }` |
| `POST /api/notas` | Crea una nota: `titulo`, `contenido`, y opcionalmente `latitud` y `longitud` (las dos o ninguna) | `201` `{ "nota": {...} }` y cabecera `Location` |
| `GET /api/notas/:id` | Una nota | `200` `{ "nota": {...} }` |
| `PATCH /api/notas/:id` | Cambia solo los campos enviados (`titulo`, `contenido`, `latitud`, `longitud`). `latitud` y `longitud` en `null` quitan la ubicación | `200` `{ "nota": {...} }` |
| `DELETE /api/notas/:id` | Borra la nota | `204` sin cuerpo |

Una nota tiene `id`, `titulo`, `contenido`, `creadaEn` (fecha ISO 8601), `latitud` y `longitud` (`null` si no tiene ubicación). No se expone nada más.

**Errores:** siempre `{ "error": { "codigo", "mensaje", "campos"? } }`, donde `campos` (solo en validación) agrupa los mensajes por campo.

| Estado | `codigo` | Cuándo |
|---|---|---|
| `400` | `json_invalido` | El cuerpo está vacío o no es JSON |
| `401` | `no_autenticado` | Sin sesión válida |
| `404` | `no_encontrada` | La nota no existe **o es de otro usuario** (no se distingue), o el id no es un entero válido |
| `413` | `cuerpo_demasiado_grande` | El cuerpo pasa de 256 KiB |
| `415` | `tipo_no_soportado` | El `Content-Type` no es `application/json` |
| `422` | `validacion` | Datos inválidos: título o contenido vacíos, título de más de 255 caracteres, coordenadas fuera de rango o incompletas, tipos incorrectos |
| `500` | `error_interno` | Fallo inesperado (sin detalles internos en la respuesta) |

Ejemplos con `curl` (Git Bash, Linux o macOS). `COOKIE` es `sesion=` seguido del valor de la cookie:

```bash
COOKIE="sesion=PEGA_AQUI_EL_VALOR"
U=http://localhost:3000

curl -s -H "Cookie: $COOKIE" $U/api/notas                      # listar
curl -s -H "Cookie: $COOKIE" "$U/api/notas?q=cafe"             # buscar

curl -s -X POST -H "Cookie: $COOKIE" -H "Content-Type: application/json" \
  -d '{"titulo":"Comprar pan","contenido":"Integral","latitud":19.4326,"longitud":-99.1332}' \
  $U/api/notas                                                 # crear (201)

curl -s -H "Cookie: $COOKIE" $U/api/notas/5                    # consultar una

curl -s -X PATCH -H "Cookie: $COOKIE" -H "Content-Type: application/json" \
  -d '{"titulo":"Comprar pan y leche"}' $U/api/notas/5         # cambiar solo el título

curl -s -X PATCH -H "Cookie: $COOKIE" -H "Content-Type: application/json" \
  -d '{"latitud":null,"longitud":null}' $U/api/notas/5         # quitar la ubicación

curl -s -i -X DELETE -H "Cookie: $COOKIE" $U/api/notas/5       # borrar (204)
```

En PowerShell `curl` es un alias de otro comando; usa `Invoke-RestMethod`:

```powershell
$sesion = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$sesion.Cookies.Add((New-Object System.Net.Cookie("sesion", "PEGA_AQUI_EL_VALOR", "/", "localhost")))
$u = "http://localhost:3000/api/notas"

Invoke-RestMethod $u -WebSession $sesion                       # listar
Invoke-RestMethod $u -Method Post -WebSession $sesion -ContentType "application/json" `
  -Body '{"titulo":"Desde PowerShell","contenido":"hola"}'     # crear
```

**Decisiones de seguridad y límites de la API:**

- Una nota de otro usuario responde igual que una inexistente (`404`). Un id que no sea un entero positivo dentro del rango de PostgreSQL (`abc`, `0`, `-1`, `1.5`, `01`, `1e3`, `99999999999`) también es `404`, nunca un error de base de datos.
- El `Content-Type: application/json` es obligatorio en `POST` y `PATCH`: un formulario HTML de otro sitio no puede enviarlo sin permiso del navegador. La cookie es `SameSite=Lax`, así que tampoco se envía en peticiones entre sitios que modifican datos. No se definen cabeceras CORS: otros orígenes no pueden leer las respuestas desde un navegador.
- Los campos que no son de la nota (`id`, `usuarioId`, `archivada`) se ignoran: la nota siempre es de quien la crea.
- Las respuestas llevan `Cache-Control: no-store`.
- Un método no admitido (por ejemplo `PUT`) responde `405` **sin cuerpo JSON**: lo genera Next.js.
- `PATCH` lee la nota, aplica los cambios y los guarda en dos pasos (no atómico): dos `PATCH` simultáneos sobre la misma nota pueden pisarse y gana el último.
- La API no tiene límite de peticiones (el límite de intentos solo protege el inicio de sesión de la web) ni paginación: `GET /api/notas` devuelve todas las notas del usuario.
- La cookie es cómoda para el navegador pero no para una app nativa; por eso la app móvil usa un token Bearer (ver la sección siguiente).

### Sesión con token (`/api/sesion`)

Para clientes que no son un navegador. En vez de una cookie, el cliente recibe un token y lo envía en cada petición como `Authorization: Bearer <token>`; sirve en todos los endpoints de notas.

| Método y ruta | Qué hace | Éxito |
|---|---|---|
| `POST /api/sesion` con `{ "correo", "clave" }` | Inicia sesión | `200` `{ token, tipo: "Bearer", expiraEn, usuario }` |
| `GET /api/sesion` | Comprueba la sesión (con token o cookie) | `200` `{ usuario }` |
| `DELETE /api/sesion` (con Bearer) | Cierra esa sesión: el token deja de servir | `204` |

```bash
curl -s -X POST -H "Content-Type: application/json" \
  -d '{"correo":"ana@example.com","clave":"ana12345"}' http://localhost:3000/api/sesion
curl -s -H "Authorization: Bearer TOKEN" http://localhost:3000/api/notas
curl -s -X DELETE -H "Authorization: Bearer TOKEN" http://localhost:3000/api/sesion
```

Errores nuevos: `401 credenciales_invalidas` (misma respuesta para clave incorrecta y para un correo que no existe) y `429 demasiados_intentos` con `Retry-After: 900`, que usa el mismo límite de intentos que el login de la web (5 fallos por correo + IP en 15 minutos).

**Qué cambia en seguridad respecto a la cookie:**

- El token es el mismo token de sesión de la web: 32 bytes aleatorios, en la base solo se guarda su SHA-256 y caduca a los 7 días. No es OAuth ni tiene refresco.
- Se pierden `httpOnly` y `SameSite`: ya no hay un navegador que proteja la credencial. Quien obtenga el token (una copia de seguridad sin cifrar, un registro) tiene la sesión completa hasta que caduque o se cierre.
- Se gana inmunidad a CSRF por ese camino: el token no se adjunta solo a las peticiones.
- Si la petición trae la cabecera `Authorization`, se usa solo esa: un token inválido da `401` y **no** se recurre a la cookie, aunque la cookie sea válida.
- El token viaja en una cabecera: con HTTP simple en una red compartida podría verse. Para algo más que una demostración local hace falta HTTPS.
- La API no permite registrarse; las cuentas se crean en la web.

## App móvil (etapa 12b)

Carpeta `movil/`: Expo SDK 58, React Native y TypeScript. Pantallas: inicio de sesión, lista con búsqueda (sin acentos) y arrastrar para actualizar, crear y editar con **ubicación** (`expo-location`), borrar con confirmación y cerrar sesión. No tiene base de datos propia: usa la API de este proyecto.

- El token se guarda con `expo-secure-store` (Keystore en Android, Keychain en iOS), nunca en un archivo normal, y no se escribe en los registros. Si el servidor responde `401`, la app lo descarta y vuelve al login. Al cerrar sesión se invalida también en el servidor.
- La ubicación usa alta precisión y un tiempo límite de 12 s (igual que la versión web); sin él, el botón se quedaba esperando para siempre cuando el sistema no daba posición.
- Dependencias propias (en `movil/package.json`): `expo`, `react-native`, `expo-secure-store`, `expo-location`. No se usa librería de navegación: con tres pantallas basta un estado simple.
- La API se busca en `http://10.0.2.2:3000` en Android (así ve el emulador al PC) y en `http://localhost:3000` en otros sistemas; se cambia con `EXPO_PUBLIC_API_URL`.

Ejecutar en un emulador de Android (con el SDK, `ANDROID_HOME` y un dispositivo virtual `notas` ya creados):

```powershell
# Terminal 1: el servidor
npm run build
npm start

# Terminal 2: el emulador y la app (Expo Go se instala solo la primera vez)
emulator -avd notas
cd movil
npx expo start --android
```

Cosas útiles: `adb emu geo fix -99.1332 19.4326` simula una posición GPS (longitud y latitud); `EXPO_NO_TELEMETRY=1` desactiva la telemetría de Expo; **no** arrancar Metro con `CI=1`, porque en ese modo no vigila los archivos y la app sigue ejecutando el código viejo.

Instalación del SDK usada (todo en `%LOCALAPPDATA%\Android`, sin administrador): JDK 17, `cmdline-tools`, `platform-tools`, `emulator`, `platforms;android-35` y la imagen `system-images;android-35;google_apis;x86_64`, con un dispositivo Pixel 7 de 2 GB de RAM.

**Límites de lo que se verificó:**

- Probado a mano en un emulador (Android 15, API 35) con Expo Go: login, token que persiste al reiniciar la app, lista, búsqueda sin acentos, crear con ubicación (GPS simulado), editar, borrar con confirmación, error de validación del servidor, permiso de ubicación denegado y concedido, y cerrar sesión. Los efectos se comprobaron en PostgreSQL (la nota con sus coordenadas, el borrado y la sesión eliminada).
- **No se probó** en un celular físico, en iOS ni en una compilación independiente (no Expo Go). Una compilación de producción que use HTTP en vez de HTTPS necesita configuración adicional de Android.
- La expiración del token (`401` → volver al login) está cubierta por las pruebas de la API, pero no se provocó en el emulador. La app móvil no tiene pruebas automáticas de interfaz.
- En desarrollo, Expo Go dibuja un botón flotante «Tools» que tapa parte del enlace «Cerrar sesión»; no existe en una compilación propia.
- `npm audit` avisa de 3 vulnerabilidades moderadas en `movil/`: `minimatch` (denegación de servicio con patrones glob manipulados) a través de `@expo/fingerprint`, una herramienta de compilación que corre en el PC, no en la app. El arreglo automático (`--force`) **bajaría `expo` a la versión 52**, así que no se aplicó.

## Probar la PWA en el celular

La instalación y la geolocalización exigen **HTTPS** (o `localhost`). Con la app corriendo en la PC:

```powershell
npm run build
npm start                                   # http://localhost:3000
cloudflared tunnel --url http://localhost:3000   # da una URL https para abrir en el celular
```

En Chrome del celular: menú → *Instalar app*. El service worker solo se registra en producción.

## Revisar los datos desde otra máquina (cliente A)

El contenedor publica PostgreSQL en el puerto 5433 de la PC. Desde el cliente A, con `postgresql-client` instalado, y con el puerto permitido en el firewall de la PC:

```bash
psql -h IP_DE_LA_PC -p 5433 -U postgres -d notas -c \
  "SELECT n.id, u.correo, n.titulo, n.latitud, n.longitud, n.creada_en
     FROM notas n JOIN usuarios u ON u.id = n.usuario_id ORDER BY n.id;"
```

## Verificación realizada (etapa 7)

Se probó la versión de producción (`next build` + `next start`) contra PostgreSQL 17 real y un Chromium sin interfaz:

- Registro, inicio y cierre de sesión; token inventado o de sesión cerrada sin acceso.
- Dos usuarios: cada uno ve solo sus notas; ver, editar o borrar una nota ajena devuelve «Nota no encontrada».
- Crear, editar y borrar; validación de título en blanco y de coordenadas fuera de rango.
- Búsqueda con `%` literal y sin distinguir mayúsculas; contador de resultados.
- Geolocalización con la API del navegador, ubicación guardada y enlace al mapa.
- Service worker activo, manifest con iconos, página sin conexión y ninguna página de notas en caché.

No se probó en un celular físico, ni desde el cliente A de la red de máquinas virtuales, ni en Docker en Windows; esos pasos se hacen siguiendo las secciones anteriores.

Corrección de esta etapa: `obtenerUsuarioActual` usaba `new Date()` después de leer la cookie y Next.js 16 lo reportaba en producción; ahora la expiración se compara con `now()` de SQL.

## Verificación realizada (etapas 8 a 12b)

En un PC con Windows, PostgreSQL 17 en Docker y el servidor de desarrollo:

- **Etapa 8:** `npm run lint` y `npx tsc --noEmit` sin errores ni avisos sobre los 36 archivos del proyecto.
- **Etapa 9:** base recreada (`TRUNCATE`, `drizzle-kit push`, seed) y prueba manual de registro, inicio y cierre de sesión, aislamiento entre Ana y Luis (también por URL `/notas/ID`, `/editar` y `/borrar`), crear, editar, borrar y búsqueda (mayúsculas, `%` y `_` literales).
- **Etapa 10:** `npm test` (20 pruebas) y comprobación en la interfaz: un hash en formato viejo inicia sesión y se actualiza a v2, y tras 5 fallos el sexto intento queda bloqueado sin afectar a otro correo. Para confirmar que las pruebas detectan fallos se rompió el código a propósito (sin escape de comodines, sin filtro por usuario, sin formato viejo) y las pruebas correspondientes fallaron.

Qué cubren las pruebas automáticas (`scripts/pruebas.test.ts`): aislamiento entre usuarios (leer, editar y borrar), búsqueda con `%`, `_`, `\`, mayúsculas y acentos, hashes nuevos y antiguos (incluido uno generado por la versión anterior), valores guardados mal formados y el límite de intentos (umbral, ventana de 15 minutos, reinicio y separación por correo e IP).

- **Etapa 11:** el cuelgue se reprodujo en producción y en desarrollo, se aisló la causa con el perfilador de V8 y con un experimento que la confirma, y se comprobó el arreglo con `npm run test:sin-js` (falla con el código anterior y pasa con el nuevo), con la CPU del servidor y con el flujo normal con JavaScript en el navegador. Detalles en la sección siguiente.

- **Etapa 12a:** `npm run test:api` (57 pruebas por HTTP contra `next start`): autenticación (sin cookie, cookie inventada y sesión vencida), crear, validar, listar y buscar, ver, modificar y borrar, aislamiento entre usuarios, ids extremos y métodos no admitidos. Se rompió el código a propósito (sin filtro por usuario; `leerId` sin límites) y las pruebas lo detectaron. Todos los ejemplos de `curl` y de PowerShell de este README se ejecutaron tal cual contra el servidor. Efecto colateral: al probar ids extremos se vio que `/notas/99999999999` provocaba un error de base de datos (`out of range for type integer`) en vez de «Nota no encontrada»; `obtenerNota` y las acciones ahora comparten una sola definición de id válido (`esIdValido`) y hay una prueba en `npm test`.

- **Etapa 12b:** `npm test` (27 pruebas, con las nuevas de `autenticar`) y `npm run test:api` (86 pruebas, con las de `/api/sesion`). Se rompió el código a propósito (token guardado en claro, sin límite de intentos y una cabecera `Authorization` inválida que cae a la cookie) y las pruebas lo detectaron; la tercera mutación **no** se detectaba al principio y se reforzó la prueba. Además, la app móvil se probó a mano en un emulador (ver la sección anterior). Al probar el GPS apareció un defecto real de la app (sin tiempo límite) que se corrigió.

No se pudo comprobar en el navegador integrado el guardado de la ubicación de la versión web (el permiso se deniega solo).

## Cuelgue al editar sin JavaScript (etapa 11)

**Síntoma.** Con JavaScript desactivado (o con `curl`), enviar el formulario de `/notas/[id]/editar` con el título en blanco respondía HTTP 200 con el error, pero la respuesta no terminaba nunca. Con JavaScript funcionaba bien. Crear una nota con el título en blanco no tenía el problema.

**Causa.** No era un fallo de la lógica de la app ni una espera: era un **bucle infinito en el renderizado del servidor**. El servidor consumía alrededor de 1,3 núcleos de CPU mientras la conexión seguía abierta (unos 14 s de CPU en 10 s de reloj, frente a unos 2 s de una petición normal) y en una prueba en desarrollo el proceso llegó a ocupar 3 GB de memoria (no se aisló si fue solo por este bucle). Al responder a un envío sin JavaScript, React comprueba si el estado devuelto por la acción corresponde a la acción del formulario (`$$IS_SIGNATURE_EQUAL`). Si la acción está enlazada con `.bind(null, id)`, esa comprobación suspende el renderizado hasta que se resuelva la promesa de los argumentos enlazados. `FormularioEditarNota` hacía el `.bind` **dentro del cuerpo del componente**, así que cada reintento creaba una función y una promesa nuevas, la comprobación volvía a suspender, y así sin fin. Crear no se cuelga porque su acción no está enlazada; el envío válido y la carga normal de la página no traen estado previo, así que no pasan por esa comprobación.

**Arreglo.** `editarNotaAction` ya no se enlaza: recibe el `id` en un campo oculto del formulario, igual que las coordenadas. No cambia la seguridad: el id enlazado también venía del navegador, y el servidor lo valida y filtra por `usuario_id` como antes (se comprobó que enviar el formulario de la nota propia con el id de una nota de otro usuario no la modifica y responde 500, como cualquier petición manipulada).

**Cómo se confirmó la causa.** Con el perfilador de V8 casi todo el tiempo está en `useActionState` del servidor y en `$$IS_SIGNATURE_EQUAL`. Un experimento que mantenía el `.bind` pero lo creaba una sola vez por id (fuera del render) hizo que la respuesta terminara en unos 160 ms: lo único que cambiaba era la estabilidad de la función enlazada.

**Regla para el futuro.** No usar `.bind(null, ...)` dentro de un componente cliente que pase la acción a `useActionState`. Si hace falta enlazar, hacerlo en un Server Component y pasar la acción como prop, o enviar el dato en un campo oculto. `npm run test:sin-js` avisa si el problema reaparece.

**Alcance y límites de esta conclusión.**
- Es un comportamiento de React tal como lo incluye Next.js 16.5.0 (con Cache Components); aquí se esquiva en el código de la aplicación. No se ha comprobado en otras versiones ni se ha reportado a Next.js o React.
- Para provocar el bucle hace falta una sesión iniciada (sin cookie de sesión, `proxy.ts` redirige a `/login`), pero con una sesión cualquiera, incluso con `curl`, se podía mantener ocupado un núcleo mientras la conexión siguiera abierta. No se probó con una cookie inválida.
- Se comprobó que la respuesta se corta cuando el cliente cierra la conexión; no se midió qué pasa si un cliente la deja abierta muchos minutos con el código anterior.

## Seguridad y límites conocidos

- **Contraseñas:** `scrypt` con sal y parámetros de la recomendación de OWASP (N=2^17, r=8, p=1, unos 128 MiB por cálculo). El valor guardado es `v2$N$r$p$sal$hash`; los hashes anteriores (`sal:hash`) se siguen aceptando y se vuelven a guardar con los parámetros nuevos la próxima vez que su dueño inicia sesión. Con muchos inicios de sesión simultáneos el consumo de memoria sube: cada cálculo reserva esos 128 MiB.
- **Límite de intentos:** 5 fallos por correo + IP en 15 minutos (tabla `intentos_login`, con un SHA-256 de `correo|ip` en lugar de los datos en claro). El bloqueo se cuenta por el correo escrito, exista o no, así que no revela qué correos están registrados. Un inicio de sesión correcto reinicia el contador.
  - La IP sale de la última entrada de `X-Forwarded-For` (la que añade el proxy o túnel). Si la app se expone directamente sin proxy, el cliente controla esa cabecera y puede esquivar el límite cambiándola.
  - Con intentos simultáneos el contador puede pasarse por poco de 5 antes de bloquear.
  - El límite es por pareja correo + IP, no global por cuenta. Ventaja: quien adivine contraseñas desde otra IP no deja bloqueada a la persona real. Costo: quien cambie de IP (o falsifique la cabecera) recibe 5 intentos nuevos por cada una; no hay un tope por cuenta.
- **Sesión:** el token viaja en una cookie `httpOnly` y en la base solo se guarda su hash SHA-256.
- **Notas:** todas las consultas incluyen el `usuario_id` de la sesión; una nota ajena se comporta como inexistente.
- **Búsqueda:** el patrón va como parámetro SQL con `%`, `_` y `\` escapados; `unaccent` también iguala la `ñ` con la `n` (`nino` encuentra `niño`).
- `proxy.ts` solo redirige de forma optimista; la validación real está en `requerirUsuario()`.
- No hay recuperación de contraseña.
- La contraseña de PostgreSQL (`postgres`) es solo para desarrollo local.
