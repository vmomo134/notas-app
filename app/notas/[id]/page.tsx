import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { obtenerNota } from "@/lib/notas";
import { requerirUsuario } from "@/lib/sesion";

async function Detalle({
  params,
}: {
  params: PageProps<"/notas/[id]">["params"];
}) {
  const usuario = await requerirUsuario();
  const { id } = await params;
  const nota = await obtenerNota(usuario.id, Number(id));

  if (!nota) {
    notFound();
  }

  return (
    <>
      <h1 className="text-3xl font-bold">{nota.titulo}</h1>
      <p className="mt-2">{nota.contenido}</p>
      <p className="mt-2 text-sm text-zinc-500">
        {nota.creadaEn.toLocaleDateString("es-MX", {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "America/Mexico_City",
        })}
      </p>
      {nota.latitud !== null && nota.longitud !== null && (
        <p className="mt-2 text-sm">
          Ubicación:{" "}
          <a
            href={`https://www.google.com/maps?q=${nota.latitud},${nota.longitud}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            {nota.latitud.toFixed(5)}, {nota.longitud.toFixed(5)}
          </a>
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href={`/notas/${nota.id}/editar`}
          className="rounded border px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Editar
        </Link>
        <Link
          href={`/notas/${nota.id}/borrar`}
          className="rounded border border-red-500 px-4 py-2 text-red-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Borrar
        </Link>
      </div>
      <Link href="/notas" className="mt-4 inline-block underline">
        Volver a las notas
      </Link>
    </>
  );
}

export default function NotaPage({ params }: PageProps<"/notas/[id]">) {
  return (
    <main className="break-words p-4 md:p-8">
      <Suspense fallback={<p>Cargando nota...</p>}>
        <Detalle params={params} />
      </Suspense>
    </main>
  );
}
