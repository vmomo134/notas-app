import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FormularioAuth } from "@/components/FormularioAuth";
import { obtenerUsuarioActual } from "@/lib/sesion";

// Si ya hay una sesión válida, se va directo a las notas.
async function RedirigirSiHaySesion() {
  const usuario = await obtenerUsuarioActual();
  if (usuario) redirect("/notas");
  return null;
}

export default function RegistroPage() {
  return (
    <main className="p-4 md:p-8">
      <h1 className="text-3xl font-bold">Crear cuenta</h1>
      <Suspense fallback={null}>
        <RedirigirSiHaySesion />
      </Suspense>
      <FormularioAuth modo="registro" />
    </main>
  );
}
