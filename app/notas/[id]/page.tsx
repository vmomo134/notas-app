import { Suspense } from "react";
import { notFound } from "next/navigation";
import { obtenerNota } from "@/lib/notas";

async function Detalle({
  params,
}: {
  params: PageProps<"/notas/[id]">["params"];
}) {
  const { id } = await params;
  const nota = await obtenerNota(Number(id));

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
        })}
      </p>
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