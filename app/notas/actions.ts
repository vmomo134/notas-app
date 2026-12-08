"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actualizarNota, borrarNota, crearNota } from "@/lib/notas";
import { requerirUsuario } from "@/lib/sesion";
import type { EstadoFormulario } from "@/lib/formularios";

// Las coordenadas llegan como texto en campos ocultos; vacío = sin ubicación.
const coordenada = (min: number, max: number) =>
  z.preprocess(
    (valor) =>
      typeof valor === "string" && valor.trim() !== ""
        ? Number(valor)
        : undefined,
    z
      .number("La ubicación no es válida")
      .min(min, "La ubicación no es válida")
      .max(max, "La ubicación no es válida")
      .optional(),
  );

const esquemaNota = z
  .object({
    titulo: z.string().trim().min(1, "El título es obligatorio").max(255),
    contenido: z.string().trim().min(1, "El contenido es obligatorio"),
    latitud: coordenada(-90, 90),
    longitud: coordenada(-180, 180),
  })
  .refine((d) => (d.latitud === undefined) === (d.longitud === undefined), {
    message: "La ubicación está incompleta",
  });

// El id llega desde el navegador: se puede manipular, así que se valida siempre.
// Un id inválido es una petición manipulada: se lanza (no se muestra en el formulario).
function validarId(id: number) {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("Id de nota inválido");
  }
}

// Lo que se vuelve a mostrar en el formulario si hay un error.
function leerValores(formData: FormData) {
  return {
    titulo: String(formData.get("titulo") ?? ""),
    contenido: String(formData.get("contenido") ?? ""),
  };
}

// Todo lo que se valida en el servidor (incluida la ubicación).
function leerDatos(formData: FormData) {
  return {
    ...leerValores(formData),
    latitud: formData.get("latitud"),
    longitud: formData.get("longitud"),
  };
}

// Con useActionState la acción recibe primero el estado anterior y después el FormData.
// Un error de validación se devuelve (es un fallo de la persona y se muestra en el formulario).
export async function crearNotaAction(
  _estado: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const usuario = await requerirUsuario();
  const valores = leerValores(formData);
  const resultado = esquemaNota.safeParse(leerDatos(formData));

  if (!resultado.success) {
    return { error: resultado.error.issues[0].message, valores };
  }

  await crearNota(usuario.id, resultado.data);
  revalidatePath("/notas");
  redirect("/notas");
}

// El id llega en un campo oculto del formulario y NO con .bind(null, id) en el
// componente cliente. Con useActionState, una acción enlazada dentro del
// componente hace que React (Fizz) entre en un bucle infinito al renderizar en
// el servidor la respuesta de un envío sin JavaScript con error de validación:
// ver "Limitaciones conocidas" en el README.
export async function editarNotaAction(
  _estado: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const usuario = await requerirUsuario();
  const id = Number(formData.get("id"));
  validarId(id);

  const valores = leerValores(formData);
  const resultado = esquemaNota.safeParse(leerDatos(formData));

  if (!resultado.success) {
    return { error: resultado.error.issues[0].message, valores };
  }

  const existe = await actualizarNota(usuario.id, id, resultado.data);
  if (!existe) {
    throw new Error("Nota no encontrada");
  }

  revalidatePath("/notas");
  revalidatePath(`/notas/${id}`);
  redirect(`/notas/${id}`);
}

export async function borrarNotaAction(id: number) {
  const usuario = await requerirUsuario();
  validarId(id);

  const existia = await borrarNota(usuario.id, id);
  if (!existia) {
    throw new Error("Nota no encontrada");
  }

  revalidatePath("/notas");
  redirect("/notas");
}
