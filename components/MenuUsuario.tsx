import Link from "next/link";
import { cerrarSesionAction } from "@/app/auth/actions";
import { obtenerUsuarioActual } from "@/lib/sesion";

// Lee la sesión (cookies), por eso se usa dentro de <Suspense> en el layout.
export async function MenuUsuario() {
  const usuario = await obtenerUsuarioActual();

  if (!usuario) {
    return (
      <div className="ml-auto flex gap-4">
        <Link href="/login">Iniciar sesión</Link>
        <Link href="/registro">Registrarse</Link>
      </div>
    );
  }

  return (
    <div className="ml-auto flex items-center gap-3">
      <span className="max-w-40 truncate text-sm text-zinc-500">
        {usuario.nombre}
      </span>
      <form action={cerrarSesionAction}>
        <button type="submit" className="underline">
          Cerrar sesión
        </button>
      </form>
    </div>
  );
}
