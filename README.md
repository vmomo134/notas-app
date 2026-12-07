# notas-app

Proyecto integral de **Tecnologías de Dispositivos Móviles**: app de notas con varios usuarios (cada uno ve solo sus notas), ubicación con geolocalización del navegador y PWA instalable.

**Stack:** Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS 4, PostgreSQL 17 (Docker) y Drizzle ORM.

## Funciones

- Registro, inicio y cierre de sesión. Cada usuario ve, crea, edita, borra y busca **solo sus notas**.
- CRUD de notas con validación en el servidor (Zod) y errores dentro del formulario.
- Búsqueda por URL (`/notas?q=texto`) en título y contenido, hecha en PostgreSQL.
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

## Ejecutar en local

Requisitos: Node.js LTS, Docker Desktop y Git.

```powershell
# 1. Base de datos (puerto 5433 porque el 5432 puede estar ocupado)
docker run --name notas-db -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=notas -p 5433:5432 -v notas-data:/var/lib/postgresql/data -d postgres:17

# 2. Variables de entorno: crear .env (no se sube a Git)
#    DATABASE_URL=postgresql://postgres:postgres@localhost:5433/notas

# 3. Dependencias, tablas y datos de demostración
npm install
npx drizzle-kit push
npx tsx db/seed.ts      # solo una vez

# 4. Desarrollo
npm run dev             # http://localhost:3000
```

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

## Seguridad y límites conocidos

- Contraseñas con `scrypt` y sal; el token de sesión viaja en una cookie `httpOnly` y en la base solo se guarda su hash SHA-256.
- Todas las consultas de notas incluyen el `usuario_id` de la sesión; una nota ajena se comporta como inexistente.
- `proxy.ts` solo redirige de forma optimista; la validación real está en `requerirUsuario()`.
- No hay límite de intentos de inicio de sesión ni recuperación de contraseña.
- La contraseña de PostgreSQL (`postgres`) es solo para desarrollo local.
