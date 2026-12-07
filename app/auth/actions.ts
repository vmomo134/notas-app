"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { hashDeRelleno, hashearClave, verificarClave } from "@/lib/clave";
import { cerrarSesion, crearSesion } from "@/lib/sesion";
import type { EstadoAuth } from "@/lib/formularios";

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
    return { error: "Correo o contraseña incorrectos", valores };
  }

  await crearSesion(usuario.id);
  redirect("/notas");
}

export async function cerrarSesionAction() {
  await cerrarSesion();
  redirect("/login");
}
