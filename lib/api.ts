import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { esIdValido, type Nota } from "@/lib/notas";
import { obtenerUsuarioDeApi, type UsuarioActual } from "@/lib/sesion";

// Utilidades de la API (app/api/**). Todas las respuestas son JSON, nunca se
// guardan en caché (son datos privados de cada usuario) y los errores siempre
// tienen la misma forma:
//   { "error": { "codigo": "...", "mensaje": "...", "campos": { "titulo": ["..."] } } }

// Un Route Handler no limita el tamaño del cuerpo (las Server Actions sí).
export const MAX_CUERPO_BYTES = 256 * 1024;

export function respuestaJson(datos: unknown, init: ResponseInit = {}): Response {
  const cabeceras = new Headers(init.headers);
  cabeceras.set("Cache-Control", "no-store");
  return Response.json(datos, { ...init, headers: cabeceras });
}

export function errorApi(
  estado: number,
  codigo: string,
  mensaje: string,
  campos?: Record<string, string[]>,
): Response {
  return respuestaJson(
    { error: { codigo, mensaje, ...(campos ? { campos } : {}) } },
    { status: estado },
  );
}

// Agrupa los problemas de validación por campo; "mensaje" es el primero, igual
// que en los formularios.
export function errorDeValidacion(error: z.ZodError): Response {
  const campos: Record<string, string[]> = {};
  for (const problema of error.issues) {
    const campo = String(problema.path[0] ?? "cuerpo");
    (campos[campo] ??= []).push(problema.message);
  }
  return errorApi(422, "validacion", error.issues[0].message, campos);
}

// Solo se exponen los campos públicos de la nota (no usuarioId ni archivada).
export function notaAJson(nota: Nota) {
  return {
    id: nota.id,
    titulo: nota.titulo,
    contenido: nota.contenido,
    creadaEn: nota.creadaEn.toISOString(),
    latitud: nota.latitud,
    longitud: nota.longitud,
  };
}

// En la URL un id es un entero positivo escrito solo con dígitos y sin ceros a
// la izquierda ("1e3", "01" o "1.5" no son ids); además debe estar en el rango
// de PostgreSQL. Cualquier otra cosa se trata como una nota que no existe.
export function leerId(texto: string): number | null {
  if (!/^[1-9]\d*$/.test(texto)) return null;
  const id = Number(texto);
  return esIdValido(id) ? id : null;
}

export const notaNoEncontrada = () =>
  errorApi(404, "no_encontrada", "La nota no existe");

type ResultadoJson =
  | { ok: true; datos: unknown }
  | { ok: false; respuesta: Response };

// Lee el cuerpo como JSON: exige Content-Type application/json (un formulario
// de otro sitio no puede enviarlo sin permiso del navegador), corta si pasa del
// máximo y distingue cuerpo vacío o mal formado.
export async function leerJson(request: Request): Promise<ResultadoJson> {
  const tipo = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (tipo !== "application/json") {
    return {
      ok: false,
      respuesta: errorApi(
        415,
        "tipo_no_soportado",
        "El Content-Type debe ser application/json",
      ),
    };
  }

  const demasiadoGrande = () => ({
    ok: false as const,
    respuesta: errorApi(
      413,
      "cuerpo_demasiado_grande",
      `El cuerpo no puede pasar de ${MAX_CUERPO_BYTES / 1024} KiB`,
    ),
  });

  const declarado = Number(request.headers.get("content-length"));
  if (declarado > MAX_CUERPO_BYTES) return demasiadoGrande();

  const lector = request.body?.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  if (lector) {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_CUERPO_BYTES) {
        await lector.cancel();
        return demasiadoGrande();
      }
      trozos.push(value);
    }
  }

  const texto = new TextDecoder().decode(Buffer.concat(trozos));
  if (texto.trim() === "") {
    return {
      ok: false,
      respuesta: errorApi(400, "json_invalido", "El cuerpo está vacío"),
    };
  }
  try {
    return { ok: true, datos: JSON.parse(texto) };
  } catch {
    return {
      ok: false,
      respuesta: errorApi(400, "json_invalido", "El cuerpo no es JSON válido"),
    };
  }
}

// El cuerpo de POST y PATCH debe ser un objeto ({...}), no un arreglo ni un valor suelto.
export function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

export const cuerpoNoEsObjeto = () =>
  errorApi(422, "validacion", "El cuerpo debe ser un objeto JSON");

// Convierte cualquier fallo inesperado en un 500 genérico, sin detalles internos.
export async function conManejoDeErrores(
  tarea: () => Promise<Response>,
): Promise<Response> {
  try {
    return await tarea();
  } catch (error) {
    // No tragarse las señales internas de Next.js (redirecciones, prerender)
    unstable_rethrow(error);
    console.error("Error inesperado en la API", error);
    return errorApi(500, "error_interno", "Error interno del servidor");
  }
}

export const noAutenticado = () =>
  errorApi(401, "no_autenticado", "Inicia sesión para usar la API");

// Envuelve cada handler que necesita sesión: la identifica con la cabecera
// "Authorization: Bearer <token>" (app móvil) o con la cookie (web) y responde
// 401 en JSON, en vez de redirigir a /login, porque el cliente de una API no es
// un navegador.
export function conSesion(
  tarea: (usuario: UsuarioActual) => Promise<Response>,
): Promise<Response> {
  return conManejoDeErrores(async () => {
    const usuario = await obtenerUsuarioDeApi();
    if (!usuario) return noAutenticado();
    return tarea(usuario);
  });
}
