"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actualizarNota, borrarNota, crearNota } from "@/lib/notas";
import type { EstadoFormulario } from "@/lib/formularios";

const esquemaNota = z.object({
  titulo: z.string().trim().min(1, "El título es obligatorio").max(255),
  contenido: z.string().trim().min(1, "El contenido es obligatorio"),
});

// El id llega desde el navegador: se puede manipular, así que se valida siempre.
// Un id inválido es una petición manipulada: se lanza (no se muestra en el formulario).
function validarId(id: number) {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("Id de nota inválido");
  }
}

function leerValores(formData: FormData) {
  return {
    titulo: String(formData.get("titulo") ?? ""),
    contenido: String(formData.get("contenido") ?? ""),
  };
}

// Con useActionState la acción recibe primero el estado anterior y después el FormData.
// Un error de validación se devuelve (es un fallo de la persona y se muestra en el formulario).
export async function crearNotaAction(
  _estado: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const valores = leerValores(formData);
  const resultado = esquemaNota.safeParse(valores);

  if (!resultado.success) {
    return { error: resultado.error.issues[0].message, valores };
  }

  await crearNota(resultado.data);
  revalidatePath("/notas");
  redirect("/notas");
}

// Se usa con .bind(null, nota.id): la acción recibe el id, luego el estado y el FormData.
export async function editarNotaAction(
  id: number,
  _estado: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  validarId(id);

  const valores = leerValores(formData);
  const resultado = esquemaNota.safeParse(valores);

  if (!resultado.success) {
    return { error: resultado.error.issues[0].message, valores };
  }

  const existe = await actualizarNota(id, resultado.data);
  if (!existe) {
    throw new Error("Nota no encontrada");
  }

  revalidatePath("/notas");
  revalidatePath(`/notas/${id}`);
  redirect(`/notas/${id}`);
}

export async function borrarNotaAction(id: number) {
  validarId(id);

  const existia = await borrarNota(id);
  if (!existia) {
    throw new Error("Nota no encontrada");
  }

  revalidatePath("/notas");
  redirect("/notas");
}
