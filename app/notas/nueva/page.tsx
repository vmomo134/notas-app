import { crearNotaAction } from "@/app/notas/actions";

export default function NuevaNotaPage() {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Nueva nota</h1>
      <form
        action={crearNotaAction}
        className="mt-4 flex max-w-xl flex-col gap-4"
      >
        <input
          name="titulo"
          required
          maxLength={255}
          placeholder="Título"
          className="rounded border p-2"
        />
        <textarea
          name="contenido"
          required
          rows={5}
          placeholder="Contenido"
          className="rounded border p-2"
        />
        <button
          type="submit"
          className="self-start rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
        >
          Guardar
        </button>
      </form>
    </main>
  );
}
