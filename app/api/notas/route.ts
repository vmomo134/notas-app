import type { NextRequest } from "next/server";
import {
  conSesion,
  cuerpoNoEsObjeto,
  errorDeValidacion,
  esObjeto,
  leerJson,
  notaAJson,
  respuestaJson,
} from "@/lib/api";
import { crearNota, obtenerNotas } from "@/lib/notas";
import { esquemaNotaApi } from "@/lib/validacion";

// GET /api/notas            -> lista de las notas del usuario
// GET /api/notas?q=texto    -> solo las que contienen el texto (sin distinguir mayúsculas ni acentos)
export function GET(request: NextRequest) {
  return conSesion(async (usuario) => {
    const busqueda = request.nextUrl.searchParams.get("q") ?? undefined;
    const lista = await obtenerNotas(usuario.id, busqueda);
    return respuestaJson({ notas: lista.map(notaAJson), total: lista.length });
  });
}

// POST /api/notas  { "titulo", "contenido", "latitud"?, "longitud"? } -> 201 con la nota creada
export function POST(request: NextRequest) {
  return conSesion(async (usuario) => {
    const cuerpo = await leerJson(request);
    if (!cuerpo.ok) return cuerpo.respuesta;
    if (!esObjeto(cuerpo.datos)) return cuerpoNoEsObjeto();

    const resultado = esquemaNotaApi.safeParse(cuerpo.datos);
    if (!resultado.success) return errorDeValidacion(resultado.error);

    const nota = await crearNota(usuario.id, resultado.data);
    return respuestaJson(
      { nota: notaAJson(nota) },
      { status: 201, headers: { Location: `/api/notas/${nota.id}` } },
    );
  });
}
