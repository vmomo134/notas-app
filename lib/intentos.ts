import { createHash } from "node:crypto";
import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { intentosLogin } from "@/db/schema";

// Límite de intentos de inicio de sesión: MAX_FALLOS fallos por correo + IP
// dentro de la ventana. Se guarda en PostgreSQL (y no en memoria) para que el
// contador sobreviva a reinicios y sea el mismo con varias instancias.
// Los tiempos se calculan con now() de SQL, no con new Date() (Cache Components).
export const MAX_FALLOS = 5;
export const VENTANA_MINUTOS = 15;

const ventana = sql`now() - make_interval(mins => ${VENTANA_MINUTOS})`;

export function huellaIntento(correo: string, ip: string): string {
  return createHash("sha256").update(`${correo}|${ip}`).digest("hex");
}

export async function estaBloqueado(huella: string): Promise<boolean> {
  const [fila] = await db
    .select({ total: count() })
    .from(intentosLogin)
    .where(
      and(eq(intentosLogin.huella, huella), gt(intentosLogin.creadoEn, ventana)),
    );
  return fila.total >= MAX_FALLOS;
}

export async function registrarFallo(huella: string): Promise<void> {
  // Limpieza de registros viejos (más de un día), igual que con las sesiones
  await db
    .delete(intentosLogin)
    .where(lt(intentosLogin.creadoEn, sql`now() - interval '1 day'`));
  await db.insert(intentosLogin).values({ huella });
}

// Un inicio de sesión correcto reinicia el contador de esa combinación.
export async function limpiarFallos(huella: string): Promise<void> {
  await db.delete(intentosLogin).where(eq(intentosLogin.huella, huella));
}
