import Link from "next/link";
import type { Nota } from "@/lib/notas";

// Se fija la zona horaria: al desplegar, el servidor suele estar en UTC y una
// fecha cercana a medianoche podría mostrarse con el día cambiado.
function formatearFecha(fecha: Date) {
  return fecha.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "America/Mexico_City",
  });
}

function Acciones({ id, titulo }: { id: number; titulo: string }) {
  return (
    <div className="flex gap-4 text-sm">
      <Link
        href={`/notas/${id}/editar`}
        aria-label={`Editar la nota ${titulo}`}
        className="underline"
      >
        Editar
      </Link>
      <Link
        href={`/notas/${id}/borrar`}
        aria-label={`Borrar la nota ${titulo}`}
        className="text-red-500 underline"
      >
        Borrar
      </Link>
    </div>
  );
}

export function TablaNotas({ notas }: { notas: Nota[] }) {
  if (notas.length === 0) {
    return <p className="mt-4 text-zinc-500">Aún no tienes notas.</p>;
  }

  return (
    <>
      {/* Tarjetas: solo en pantallas pequeñas */}
      <ul className="mt-4 flex flex-col gap-3 md:hidden">
        {notas.map((nota) => (
          <li key={nota.id} className="break-words rounded-lg border p-4">
            <Link href={`/notas/${nota.id}`} className="font-medium">
              {nota.titulo}
            </Link>
            <p className="mt-1 line-clamp-2 text-zinc-500">{nota.contenido}</p>
            <p className="mt-2 text-sm text-zinc-500">
              {formatearFecha(nota.creadaEn)}
            </p>
            <div className="mt-3 border-t pt-3">
              <Acciones id={nota.id} titulo={nota.titulo} />
            </div>
          </li>
        ))}
      </ul>

      {/* Tabla: desde md en adelante */}
      <div className="mt-4 hidden overflow-hidden rounded-lg border md:block">
        <table className="w-full table-fixed text-left">
          <caption className="sr-only">Lista de notas</caption>
          <thead className="bg-zinc-100 text-sm dark:bg-zinc-900">
            <tr>
              <th scope="col" className="w-1/4 px-4 py-3 font-semibold">
                Título
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Contenido
              </th>
              <th scope="col" className="w-28 px-4 py-3 font-semibold">
                Fecha
              </th>
              <th scope="col" className="w-36 px-4 py-3 font-semibold">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {notas.map((nota) => (
              <tr
                key={nota.id}
                className="border-t hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                <td className="truncate px-4 py-3 font-medium">
                  <Link href={`/notas/${nota.id}`}>{nota.titulo}</Link>
                </td>
                <td className="truncate px-4 py-3 text-zinc-500">
                  {nota.contenido}
                </td>
                <td className="px-4 py-3 text-sm text-zinc-500">
                  {formatearFecha(nota.creadaEn)}
                </td>
                <td className="px-4 py-3">
                  <Acciones id={nota.id} titulo={nota.titulo} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
