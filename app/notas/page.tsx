import { Suspense } from "react";
import Link from "next/link";
import { BuscadorNotas } from "@/components/BuscadorNotas";
import { TablaNotas } from "@/components/TablaNotas";
import { obtenerNotas } from "@/lib/notas";
import { requerirUsuario } from "@/lib/sesion";

// searchParams es una promesa: se espera dentro de un componente con Suspense,
// igual que params en el detalle.
async function ListaNotas({
  searchParams,
}: {
  searchParams: PageProps<"/notas">["searchParams"];
}) {
  const usuario = await requerirUsuario();
  const { q } = await searchParams;
  const busqueda = (typeof q === "string" ? q : "").trim().slice(0, 100);
  const notas = await obtenerNotas(usuario.id, busqueda);

  if (notas.length === 0 && busqueda) {
    return (
      <p className="mt-4 text-zinc-500">
        No se encontraron notas para «{busqueda}».
      </p>
    );
  }

  return (
    <>
      {notas.length > 0 && (
        <p className="mt-4 text-sm text-zinc-500" aria-live="polite">
          {notas.length} {notas.length === 1 ? "nota" : "notas"}
        </p>
      )}
      <TablaNotas notas={notas} />
    </>
  );
}

export default function NotasPage({ searchParams }: PageProps<"/notas">) {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Mis notas</h1>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href="/notas/nueva"
          className="inline-block rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
        >
          Nueva nota
        </Link>
        {/* useSearchParams en un Client Component requiere un Suspense */}
        <Suspense fallback={<div className="h-10 min-w-48 max-w-md flex-1" />}>
          <BuscadorNotas />
        </Suspense>
      </div>
      <Suspense fallback={<p className="mt-4">Cargando notas...</p>}>
        <ListaNotas searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
