"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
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
import { cerrarSesion, crearSesion } from "@/lib/sesion";
import type { EstadoAuth } from "@/lib/formularios";

// IP del cliente para el límite de intentos. Detrás de un proxy o túnel (por
// ejemplo cloudflared) cada proxy añade la IP que vio al final de
// X-Forwarded-For, así que se usa la última entrada: lo que un cliente escriba
// por su cuenta queda antes. Si la app se expone directamente sin proxy, esa
// cabecera la controla el cliente y el límite por IP se puede esquivar.
async function ipDelCliente(): Promise<string> {
  const cabeceras = await headers();
  const reenviada = cabeceras.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return reenviada || cabeceras.get("x-real-ip") || "desconocida";
}

const correo = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, "El correo es demasiado largo")
  .pipe(z.email("El correo no es válido"));

const esquemaRegistro = z.object({
  nombre: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(100, "El nombre es demasiado largo"),
  correo,
  clave: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(200, "La contraseña es demasiado larga"),
});

const esquemaLogin = z.object({
  correo,
  clave: z.string().min(1, "La contraseña es obligatoria"),
});

export async function registrarAction(
  _estado: EstadoAuth,
  formData: FormData,
): Promise<EstadoAuth> {
  const nombre = String(formData.get("nombre") ?? "");
  const correoTexto = String(formData.get("correo") ?? "");
  const valores = { nombre, correo: correoTexto };

  const resultado = esquemaRegistro.safeParse({
    nombre,
    correo: correoTexto,
    clave: String(formData.get("clave") ?? ""),
  });
  if (!resultado.success) {
    return { error: resultado.error.issues[0].message, valores };
  }

  const datos = resultado.data;
  const claveHash = await hashearClave(datos.clave);

  // onConflictDoNothing: si el correo ya existe no se inserta nada (sin condición de carrera)
  const [usuario] = await db
    .insert(usuarios)
    .values({ nombre: datos.nombre, correo: datos.correo, claveHash })
    .onConflictDoNothing({ target: usuarios.correo })
    .returning({ id: usuarios.id });

  if (!usuario) {
    return { error: "Ese correo ya está registrado", valores };
  }

  await crearSesion(usuario.id);
  redirect("/notas");
}

export async function iniciarSesionAction(
  _estado: EstadoAuth,
  formData: FormData,
): Promise<EstadoAuth> {
  const correoTexto = String(formData.get("correo") ?? "");
  const valores = { correo: correoTexto };

  const resultado = esquemaLogin.safeParse({
    correo: correoTexto,
    clave: String(formData.get("clave") ?? ""),
  });
  if (!resultado.success) {
    return { error: resultado.error.issues[0].message, valores };
  }

  const { correo: correoLimpio, clave } = resultado.data;

  // El límite se cuenta por el correo escrito, exista o no, para que el
  // bloqueo tampoco revele qué correos están registrados.
  const huella = huellaIntento(correoLimpio, await ipDelCliente());
  if (await estaBloqueado(huella)) {
    return {
      error: "Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.",
      valores,
    };
  }

  const [usuario] = await db
    .select({ id: usuarios.id, claveHash: usuarios.claveHash })
    .from(usuarios)
    .where(eq(usuarios.correo, correoLimpio));

  const coincide = await verificarClave(
    clave,
    usuario?.claveHash ?? (await hashDeRelleno()),
  );

  // Mensaje genérico: no revela si el correo existe
  if (!usuario || !coincide) {
    await registrarFallo(huella);
    return { error: "Correo o contraseña incorrectos", valores };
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

  await crearSesion(usuario.id);
  redirect("/notas");
}

export async function cerrarSesionAction() {
  await cerrarSesion();
  redirect("/login");
}
