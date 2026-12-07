import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { borrarNotaAction } from "@/app/notas/actions";
import { obtenerNota } from "@/lib/notas";
import { requerirUsuario } from "@/lib/sesion";

async function Confirmacion({
  params,
}: {
  params: PageProps<"/notas/[id]/borrar">["params"];
}) {
  const usuario = await requerirUsuario();
  const { id } = await params;
  const nota = await obtenerNota(usuario.id, Number(id));

  if (!nota) {
    notFound();
  }

  return (
    <>
      <p className="mt-4 break-words">
        ¿Seguro que quieres borrar la nota <strong>«{nota.titulo}»</strong>?
        Esta acción no se puede deshacer.
      </p>
      {/* Borrar es un formulario (POST), no un enlace (GET): abrir un enlace
          nunca debe modificar datos. */}
      <form
        action={borrarNotaAction.bind(null, nota.id)}
        className="mt-6 flex flex-wrap gap-3"
      >
        <button
          type="submit"
          className="rounded bg-red-600 px-4 py-2 text-white hover:bg-red-700"
        >
          Sí, borrar
        </button>
        <Link
          href={`/notas/${nota.id}`}
          className="rounded border px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Cancelar
        </Link>
      </form>
    </>
  );
}

export default function BorrarNotaPage({
  params,
}: PageProps<"/notas/[id]/borrar">) {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Borrar nota</h1>
      <Suspense fallback={<p className="mt-4">Cargando nota...</p>}>
        <Confirmacion params={params} />
      </Suspense>
    </main>
  );
}
