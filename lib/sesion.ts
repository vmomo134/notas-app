import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { sesiones, usuarios } from "@/db/schema";

const COOKIE = "sesion";
const DIAS_DE_SESION = 7;

// En la base solo se guarda el hash del token; el token real vive en la cookie
// (web) o en el almacén seguro de la app móvil.
function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export type UsuarioActual = { id: number; nombre: string; correo: string };

// Crea una sesión y devuelve su token (32 bytes aleatorios en base64url, 43
// caracteres). Las fechas salen de now() de SQL, no de new Date().
export async function crearTokenSesion(
  usuarioId: number,
): Promise<{ token: string; expiraEn: Date }> {
  const token = randomBytes(32).toString("base64url");

  // Limpieza de sesiones vencidas
  await db.delete(sesiones).where(lt(sesiones.expiraEn, sql`now()`));
  const [fila] = await db
    .insert(sesiones)
    .values({
      id: hashToken(token),
      usuarioId,
      expiraEn: sql`now() + make_interval(days => ${DIAS_DE_SESION})`,
    })
    .returning({ expiraEn: sesiones.expiraEn });

  return { token, expiraEn: fila.expiraEn };
}

// Sesión de la web: el token va en una cookie.
export async function crearSesion(usuarioId: number) {
  const { token, expiraEn } = await crearTokenSesion(usuarioId);

  (await cookies()).set(COOKIE, token, {
    httpOnly: true, // no accesible desde JavaScript del navegador
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiraEn,
  });
}

async function usuarioDeToken(token: string): Promise<UsuarioActual | null> {
  const [fila] = await db
    .select({
      id: usuarios.id,
      nombre: usuarios.nombre,
      correo: usuarios.correo,
    })
    .from(sesiones)
    .innerJoin(usuarios, eq(usuarios.id, sesiones.usuarioId))
    .where(
      and(eq(sesiones.id, hashToken(token)), gt(sesiones.expiraEn, sql`now()`)),
    );

  return fila ?? null;
}

// Lee la cookie y comprueba la sesión en la base. Lee cookies(), así que
// debe usarse dentro de un <Suspense> (Cache Components).
export const obtenerUsuarioActual = cache(
  async (): Promise<UsuarioActual | null> => {
    const token = (await cookies()).get(COOKIE)?.value;
    return token ? usuarioDeToken(token) : null;
  },
);

// Un token válido son exactamente los 43 caracteres base64url que genera
// crearTokenSesion; cualquier otra cosa se descarta sin consultar la base.
export function tokenDeAutorizacion(autorizacion: string | null): string | null {
  // El nombre del esquema no distingue mayúsculas (RFC 7235); el token sí.
  const coincidencia = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(autorizacion ?? "");
  return coincidencia ? coincidencia[1] : null;
}

// Usuario de una petición a la API: con "Authorization: Bearer <token>" (app
// móvil) o, si no hay esa cabecera, con la cookie de la web. Si la cabecera
// existe pero es inválida o la sesión no existe, no se recurre a la cookie: la
// petición no está autenticada.
export const obtenerUsuarioDeApi = cache(
  async (): Promise<UsuarioActual | null> => {
    const autorizacion = (await headers()).get("authorization");
    if (autorizacion === null) return obtenerUsuarioActual();
    const token = tokenDeAutorizacion(autorizacion);
    return token ? usuarioDeToken(token) : null;
  },
);

// Capa de acceso a datos: toda página y acción que toque notas pasa por aquí.
export async function requerirUsuario(): Promise<UsuarioActual> {
  const usuario = await obtenerUsuarioActual();
  if (!usuario) redirect("/login");
  return usuario;
}

export async function cerrarSesion() {
  const almacen = await cookies();
  const token = almacen.get(COOKIE)?.value;
  if (token) {
    await db.delete(sesiones).where(eq(sesiones.id, hashToken(token)));
  }
  almacen.delete(COOKIE);
}

// Cierra la sesión de un token (app móvil). Devuelve false si no existía.
export async function cerrarSesionPorToken(token: string): Promise<boolean> {
  const filas = await db
    .delete(sesiones)
    .where(eq(sesiones.id, hashToken(token)))
    .returning({ id: sesiones.id });
  return filas.length > 0;
}
