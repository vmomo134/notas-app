import Link from "next/link";

export default function NotaNoEncontrada() {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Nota no encontrada</h1>
      <Link href="/notas" className="mt-2 inline-block underline">
        Volver a las notas
      </Link>
    </main>
  );
}