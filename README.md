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

# 6. Envío de formularios sin JavaScript (necesita un servidor corriendo: npm run build && npm start)
npm run test:sin-js
```

La extensión `unaccent` (incluida en la imagen `postgres:17`) hace falta para la búsqueda sin acentos; `drizzle-kit push` no la crea, por eso va aparte. Sin ella, buscar devuelve un error de base de datos.

Usuarios de demostración (solo desarrollo): `ana@example.com` / `ana12345` y `luis@example.com` / `luis12345`.

**Si ya tenías la base de la etapa 3** (notas sin dueño), antes de `drizzle-kit push` hay que vaciar la tabla, porque `notas.usuario_id` es obligatoria. Esto borra las notas de ejemplo:

```powershell
docker exec -it notas-db psql -U postgres -d notas -c "TRUNCATE notas RESTART IDENTITY;"
```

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

## Verificación realizada (etapas 8 a 11)

En un PC con Windows, PostgreSQL 17 en Docker y el servidor de desarrollo:

- **Etapa 8:** `npm run lint` y `npx tsc --noEmit` sin errores ni avisos sobre los 36 archivos del proyecto.
- **Etapa 9:** base recreada (`TRUNCATE`, `drizzle-kit push`, seed) y prueba manual de registro, inicio y cierre de sesión, aislamiento entre Ana y Luis (también por URL `/notas/ID`, `/editar` y `/borrar`), crear, editar, borrar y búsqueda (mayúsculas, `%` y `_` literales).
- **Etapa 10:** `npm test` (20 pruebas) y comprobación en la interfaz: un hash en formato viejo inicia sesión y se actualiza a v2, y tras 5 fallos el sexto intento queda bloqueado sin afectar a otro correo. Para confirmar que las pruebas detectan fallos se rompió el código a propósito (sin escape de comodines, sin filtro por usuario, sin formato viejo) y las pruebas correspondientes fallaron.

Qué cubren las pruebas automáticas (`scripts/pruebas.test.ts`): aislamiento entre usuarios (leer, editar y borrar), búsqueda con `%`, `_`, `\`, mayúsculas y acentos, hashes nuevos y antiguos (incluido uno generado por la versión anterior), valores guardados mal formados y el límite de intentos (umbral, ventana de 15 minutos, reinicio y separación por correo e IP).

- **Etapa 11:** el cuelgue se reprodujo en producción y en desarrollo, se aisló la causa con el perfilador de V8 y con un experimento que la confirma, y se comprobó el arreglo con `npm run test:sin-js` (falla con el código anterior y pasa con el nuevo), con la CPU del servidor y con el flujo normal con JavaScript en el navegador. Detalles en la sección siguiente.

No se pudo comprobar en el navegador integrado el guardado de la ubicación (el permiso se deniega solo).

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
