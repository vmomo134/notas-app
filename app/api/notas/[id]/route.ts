import type { NextRequest } from "next/server";
import {
  conSesion,
  cuerpoNoEsObjeto,
  errorApi,
  errorDeValidacion,
  esObjeto,
  leerId,
  leerJson,
  notaAJson,
  notaNoEncontrada,
  respuestaJson,
} from "@/lib/api";
import { actualizarNota, borrarNota, obtenerNota } from "@/lib/notas";
import { esquemaNotaApi } from "@/lib/validacion";

// Una nota de otro usuario se trata igual que una que no existe (404), igual
// que en las páginas: así no se revela qué ids existen.

// GET /api/notas/:id
export function GET(_request: NextRequest, ctx: RouteContext<"/api/notas/[id]">) {
  return conSesion(async (usuario) => {
    const id = leerId((await ctx.params).id);
    const nota = id === null ? undefined : await obtenerNota(usuario.id, id);
    if (!nota) return notaNoEncontrada();
    return respuestaJson({ nota: notaAJson(nota) });
  });
}

const CAMPOS = ["titulo", "contenido", "latitud", "longitud"] as const;

// PATCH /api/notas/:id  { cualquiera de "titulo", "contenido", "latitud", "longitud" }
// Cambia solo los campos enviados. "latitud": null y "longitud": null quitan la ubicación.
export function PATCH(request: NextRequest, ctx: RouteContext<"/api/notas/[id]">) {
  return conSesion(async (usuario) => {
    const id = leerId((await ctx.params).id);
    const actual = id === null ? undefined : await obtenerNota(usuario.id, id);
    if (id === null || !actual) return notaNoEncontrada();

    const cuerpo = await leerJson(request);
    if (!cuerpo.ok) return cuerpo.respuesta;
    if (!esObjeto(cuerpo.datos)) return cuerpoNoEsObjeto();
    const datos = cuerpo.datos;

    const enviados = CAMPOS.filter((campo) => campo in datos);
    if (enviados.length === 0) {
      return errorApi(422, "validacion", "Envía al menos un campo para cambiar", {
        cuerpo: [`Campos permitidos: ${CAMPOS.join(", ")}`],
      });
    }

    // Se parte de la nota actual y se aplican encima los campos enviados; el
    // resultado se valida completo con las mismas reglas que al crear.
    const resultado = esquemaNotaApi.safeParse({
      titulo: actual.titulo,
      contenido: actual.contenido,
      latitud: actual.latitud,
      longitud: actual.longitud,
      ...Object.fromEntries(enviados.map((campo) => [campo, datos[campo]])),
    });
    if (!resultado.success) return errorDeValidacion(resultado.error);

    const existe = await actualizarNota(usuario.id, id, resultado.data);
    if (!existe) return notaNoEncontrada(); // la borraron entre la lectura y la escritura

    return respuestaJson({
      nota: notaAJson({
        ...actual,
        titulo: resultado.data.titulo,
        contenido: resultado.data.contenido,
        latitud: resultado.data.latitud ?? null,
        longitud: resultado.data.longitud ?? null,
      }),
    });
  });
}

// DELETE /api/notas/:id -> 204 sin cuerpo
export function DELETE(_request: NextRequest, ctx: RouteContext<"/api/notas/[id]">) {
  return conSesion(async (usuario) => {
    const id = leerId((await ctx.params).id);
    const existia = id === null ? false : await borrarNota(usuario.id, id);
    if (!existia) return notaNoEncontrada();
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  });
}
