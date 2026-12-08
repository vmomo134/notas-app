import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { sesiones, usuarios } from "@/db/schema";

const COOKIE = "sesion";
const DURACION_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

// En la base solo se guarda el hash del token; el token real vive en la cookie.
function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export type UsuarioActual = { id: number; nombre: string; correo: string };

export async function crearSesion(usuarioId: number) {
  const token = randomBytes(32).toString("base64url");
  const expiraEn = new Date(Date.now() + DURACION_MS);

  // Limpieza de sesiones vencidas
  await db.delete(sesiones).where(lt(sesiones.expiraEn, new Date()));
  await db
    .insert(sesiones)
    .values({ id: hashToken(token), usuarioId, expiraEn });

  (await cookies()).set(COOKIE, token, {
    httpOnly: true, // no accesible desde JavaScript del navegador
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiraEn,
  });
}

// Lee la cookie y comprueba la sesión en la base. Lee cookies(), así que
// debe usarse dentro de un <Suspense> (Cache Components).
export const obtenerUsuarioActual = cache(
  async (): Promise<UsuarioActual | null> => {
    const token = (await cookies()).get(COOKIE)?.value;
    if (!token) return null;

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
