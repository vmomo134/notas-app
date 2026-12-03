import { Suspense } from "react";
import Link from "next/link";
import { obtenerNotas } from "@/lib/notas";

async function ListaNotas() {
  const notas = await obtenerNotas();
  return (
    <ul className="mt-4 flex flex-col gap-3">
      {notas.map((nota) => (
        <li key={nota.id} className="break-words rounded-lg border p-4">
          <Link href={`/notas/${nota.id}`}>{nota.titulo}</Link>
        </li>
      ))}
    </ul>
  );
}

export default function NotasPage() {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Mis notas</h1>
      <Suspense fallback={<p className="mt-4">Cargando notas...</p>}>
        <ListaNotas />
      </Suspense>
    </main>
  );
}   