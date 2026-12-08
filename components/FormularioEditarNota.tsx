"use client";

import { useActionState } from "react";
import Link from "next/link";
import { editarNotaAction } from "@/app/notas/actions";
import { BotonUbicacion } from "@/components/BotonUbicacion";
import type { EstadoFormulario } from "@/lib/formularios";

const estadoInicial: EstadoFormulario = { error: null };

// Solo recibe los datos que necesita, porque todo lo que se pasa por props
// a un Client Component llega al navegador.
export function FormularioEditarNota({
  nota,
}: {
  nota: {
    id: number;
    titulo: string;
    contenido: string;
    latitud: number | null;
    longitud: number | null;
  };
}) {
  // Sin .bind(null, nota.id): enlazar aquí hace que el servidor se quede en un
  // bucle al responder a un envío sin JavaScript con error (ver actions.ts).
  const [estado, accion, pendiente] = useActionState(
    editarNotaAction,
    estadoInicial,
  );

  return (
    <form action={accion} className="mt-4 flex max-w-xl flex-col gap-4">
      <input type="hidden" name="id" value={nota.id} />
      {estado.error && (
        <p
          role="alert"
          className="rounded border border-red-500 p-3 text-red-500"
        >
          {estado.error}
        </p>
      )}
      <input
        name="titulo"
        required
        maxLength={255}
        placeholder="Título"
        defaultValue={estado.valores?.titulo ?? nota.titulo}
        className="rounded border p-2"
      />
      <textarea
        name="contenido"
        required
        rows={5}
        placeholder="Contenido"
        defaultValue={estado.valores?.contenido ?? nota.contenido}
        className="rounded border p-2"
      />
      <BotonUbicacion
        latitudInicial={nota.latitud}
        longitudInicial={nota.longitud}
      />
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={pendiente}
          className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {pendiente ? "Guardando..." : "Guardar cambios"}
        </button>
        <Link
          href={`/notas/${nota.id}`}
          className="rounded border px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}
