import { eq } from "drizzle-orm";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import {
  hashDeRelleno,
  hashearClave,
  necesitaRehash,
  verificarClave,
} from "@/lib/clave";
import {
  estaBloqueado,
  huellaIntento,
  limpiarFallos,
  registrarFallo,
} from "@/lib/intentos";

// Comprobación de correo y contraseña, compartida por el formulario de la web
// (Server Action) y el login de la API. No crea la sesión: quien la llama
// decide si la guarda en una cookie o la devuelve como token.

export const MENSAJE_BLOQUEO =
  "Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.";
export const MENSAJE_CREDENCIALES = "Correo o contraseña incorrectos";

export type ResultadoAutenticacion =
  | { ok: true; usuario: { id: number; nombre: string; correo: string } }
  | { ok: false; motivo: "bloqueado" | "credenciales" };

// `correo` ya debe venir recortado y en minúsculas (lo hace la validación).
export async function autenticar(
  correo: string,
  clave: string,
  ip: string,
): Promise<ResultadoAutenticacion> {
  // El límite se cuenta por el correo escrito, exista o no, para que el
  // bloqueo tampoco revele qué correos están registrados.
  const huella = huellaIntento(correo, ip);
  if (await estaBloqueado(huella)) return { ok: false, motivo: "bloqueado" };

  const [usuario] = await db
    .select({
      id: usuarios.id,
      nombre: usuarios.nombre,
      correo: usuarios.correo,
      claveHash: usuarios.claveHash,
    })
    .from(usuarios)
    .where(eq(usuarios.correo, correo));

  // Con un correo que no existe también se calcula un scrypt (hash de relleno),
  // para que el tiempo de respuesta no delate qué correos existen.
  const coincide = await verificarClave(
    clave,
    usuario?.claveHash ?? (await hashDeRelleno()),
  );

  // Mismo resultado para "no existe" y "clave incorrecta"
  if (!usuario || !coincide) {
    await registrarFallo(huella);
    return { ok: false, motivo: "credenciales" };
  }

  await limpiarFallos(huella);

  // Contraseña correcta con un hash antiguo (formato "sal:hash" o parámetros
  // más débiles): se vuelve a guardar con los parámetros actuales.
  if (necesitaRehash(usuario.claveHash)) {
    await db
      .update(usuarios)
      .set({ claveHash: await hashearClave(clave) })
      .where(eq(usuarios.id, usuario.id));
  }

  return {
    ok: true,
    usuario: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo },
  };
}
