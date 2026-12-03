"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actualizarNota, borrarNota, crearNota } from "@/lib/notas";

const esquemaNota = z.object({
  titulo: z.string().trim().min(1, "El título es obligatorio").max(255),
  contenido: z.string().trim().min(1, "El contenido es obligatorio"),
});

// El id llega desde el navegador: se puede manipular, así que se valida siempre.
function validarId(id: number) {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("Id de nota inválido");
  }
}

export async function crearNotaAction(formData: FormData) {
  const resultado = esquemaNota.safeParse({
    titulo: formData.get("titulo"),
    contenido: formData.get("contenido"),
  });

  if (!resultado.success) {
    throw new Error(resultado.error.issues[0].message);
  }

  await crearNota(resultado.data);
  revalidatePath("/notas");
  redirect("/notas");
}

// Se usa con .bind(null, nota.id): la acción recibe el id y después el FormData.
export async function editarNotaAction(id: number, formData: FormData) {
  validarId(id);

  const resultado = esquemaNota.safeParse({
    titulo: formData.get("titulo"),
    contenido: formData.get("contenido"),
  });

  if (!resultado.success) {
    throw new Error(resultado.error.issues[0].message);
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
