import type { NextRequest } from "next/server";
import {
  conManejoDeErrores,
  conSesion,
  cuerpoNoEsObjeto,
  errorApi,
  errorDeValidacion,
  esObjeto,
  leerJson,
  noAutenticado,
  respuestaJson,
} from "@/lib/api";
import {
  MENSAJE_BLOQUEO,
  MENSAJE_CREDENCIALES,
  autenticar,
} from "@/lib/autenticacion";
import { VENTANA_MINUTOS } from "@/lib/intentos";
import { ipDelCliente } from "@/lib/ip";
import {
  cerrarSesionPorToken,
  crearTokenSesion,
  tokenDeAutorizacion,
} from "@/lib/sesion";
import { esquemaLogin } from "@/lib/validacion";

// Sesión para clientes que no son un navegador (la app móvil). En vez de una
// cookie, el cliente recibe un token y lo envía en cada petición como
// "Authorization: Bearer <token>". Es el mismo token de sesión que usa la web:
// en la base solo se guarda su hash SHA-256 y caduca a los 7 días.

// POST /api/sesion  { "correo", "clave" }
// -> 200 { token, tipo: "Bearer", expiraEn, usuario: { id, nombre, correo } }
// Usa el mismo límite de intentos y el mismo mensaje genérico que el login de la web.
export function POST(request: NextRequest) {
  return conManejoDeErrores(async () => {
    const cuerpo = await leerJson(request);
    if (!cuerpo.ok) return cuerpo.respuesta;
    if (!esObjeto(cuerpo.datos)) return cuerpoNoEsObjeto();

    const datos = esquemaLogin.safeParse(cuerpo.datos);
    if (!datos.success) return errorDeValidacion(datos.error);

    const resultado = await autenticar(
      datos.data.correo,
      datos.data.clave,
      await ipDelCliente(),
    );
    if (!resultado.ok) {
      if (resultado.motivo === "bloqueado") {
        const respuesta = errorApi(429, "demasiados_intentos", MENSAJE_BLOQUEO);
        respuesta.headers.set("Retry-After", String(VENTANA_MINUTOS * 60));
        return respuesta;
      }
      return errorApi(401, "credenciales_invalidas", MENSAJE_CREDENCIALES);
    }

    const { token, expiraEn } = await crearTokenSesion(resultado.usuario.id);
    return respuestaJson({
      token,
      tipo: "Bearer",
      expiraEn: expiraEn.toISOString(),
      usuario: resultado.usuario,
    });
  });
}

// GET /api/sesion -> 200 { usuario } si la sesión (token o cookie) es válida.
// La app móvil lo usa al arrancar para saber si el token guardado sigue sirviendo.
export function GET() {
  return conSesion(async (usuario) => respuestaJson({ usuario }));
}

// DELETE /api/sesion (con Authorization: Bearer) -> 204. Invalida ese token.
export function DELETE(request: NextRequest) {
  return conManejoDeErrores(async () => {
    const token = tokenDeAutorizacion(request.headers.get("authorization"));
    if (!token || !(await cerrarSesionPorToken(token))) return noAutenticado();
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  });
}
