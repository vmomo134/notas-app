import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Comprobación optimista: sin cookie de sesión, /notas redirige a /login.
// La validación real (que la sesión exista y no haya vencido) se hace en cada
// página y acción con requerirUsuario(), porque la cookie por sí sola no basta.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("sesion")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/notas/:path*"],
};
