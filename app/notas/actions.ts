"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { crearNota } from "@/lib/notas";

const esquemaNota = z.object({
  titulo: z.string().trim().min(1, "El título es obligatorio").max(255),
  contenido: z.string().trim().min(1, "El contenido es obligatorio"),
});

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
