import { FormularioCrearNota } from "@/components/FormularioCrearNota";

export default function NuevaNotaPage() {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Nueva nota</h1>
      <FormularioCrearNota />
    </main>
  );
}
