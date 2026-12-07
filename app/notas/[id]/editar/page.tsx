import { Suspense } from "react";
import { notFound } from "next/navigation";
import { FormularioEditarNota } from "@/components/FormularioEditarNota";
import { obtenerNota } from "@/lib/notas";
import { requerirUsuario } from "@/lib/sesion";

async function Editor({
  params,
}: {
  params: PageProps<"/notas/[id]/editar">["params"];
}) {
  const usuario = await requerirUsuario();
  const { id } = await params;
  const nota = await obtenerNota(usuario.id, Number(id));

  if (!nota) {
    notFound();
  }

  // key={nota.id}: sin ella React puede conservar el estado del formulario
  // (por ejemplo, un mensaje de error) al pasar de editar una nota a editar otra.
  return (
    <FormularioEditarNota
      key={nota.id}
      nota={{
        id: nota.id,
        titulo: nota.titulo,
        contenido: nota.contenido,
        latitud: nota.latitud,
        longitud: nota.longitud,
      }}
    />
  );
}

export default function EditarNotaPage({
  params,
}: PageProps<"/notas/[id]/editar">) {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Editar nota</h1>
      <Suspense fallback={<p className="mt-4">Cargando nota...</p>}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}
