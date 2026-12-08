import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { notas } from "@/db/schema";

export type Nota = typeof notas.$inferSelect;

// En LIKE/ILIKE, % y _ son comodines y \ es el carácter de escape. Se escapan
// para que buscar "%" o "_" encuentre ese texto literal y no todas las notas.
function escaparComodines(texto: string) {
  return texto.replace(/[\\%_]/g, "\\$&");
}

// Todas las consultas reciben el id del usuario y lo incluyen en el where:
// un usuario nunca puede leer, editar ni borrar las notas de otro.
export async function obtenerNotas(
  usuarioId: number,
  busqueda?: string,
): Promise<Nota[]> {
  const texto = busqueda?.trim();
  const propiasActivas = and(
    eq(notas.usuarioId, usuarioId),
    eq(notas.archivada, false),
  );

  if (!texto) {
    return db.select().from(notas).where(propiasActivas).orderBy(notas.id);
  }

  // ILIKE no distingue mayúsculas de minúsculas y unaccent() quita los acentos
  // de ambos lados ("cafe" encuentra "Café"). Requiere la extensión unaccent de
  // PostgreSQL (ver README). El patrón sigue siendo un parámetro, nunca texto
  // pegado en el SQL, y ya lleva los comodines del usuario escapados.
  const patron = `%${escaparComodines(texto)}%`;
  const coincide = (columna: typeof notas.titulo | typeof notas.contenido) =>
    sql`unaccent(${columna}) ILIKE unaccent(${patron})`;
  return db
    .select()
    .from(notas)
    .where(
      and(propiasActivas, or(coincide(notas.titulo), coincide(notas.contenido))),
    )
    .orderBy(notas.id);
}

// Máximo del tipo integer de PostgreSQL. Un id mayor no puede existir y
// consultarlo provoca un error de base de datos en lugar de "no encontrada".
export const ID_MAXIMO = 2_147_483_647;

export function esIdValido(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= ID_MAXIMO;
}

export async function obtenerNota(
  usuarioId: number,
  id: number,
): Promise<Nota | undefined> {
  if (!esIdValido(id)) return undefined;
  const [nota] = await db
    .select()
    .from(notas)
    .where(and(eq(notas.id, id), eq(notas.usuarioId, usuarioId)));
  return nota;
}

export type DatosNota = {
  titulo: string;
  contenido: string;
  latitud?: number | null;
  longitud?: number | null;
};

export async function crearNota(
  usuarioId: number,
  datos: DatosNota,
): Promise<Nota> {
  const [nota] = await db
    .insert(notas)
    .values({
      usuarioId,
      titulo: datos.titulo,
      contenido: datos.contenido,
      latitud: datos.latitud ?? null,
      longitud: datos.longitud ?? null,
    })
    .returning();
  return nota;
}

export async function actualizarNota(
  usuarioId: number,
  id: number,
  datos: DatosNota,
): Promise<boolean> {
  // creadaEn no se toca: la fecha de creación no cambia al editar.
  const filas = await db
    .update(notas)
    .set({
      titulo: datos.titulo,
      contenido: datos.contenido,
      latitud: datos.latitud ?? null,
      longitud: datos.longitud ?? null,
    })
    .where(and(eq(notas.id, id), eq(notas.usuarioId, usuarioId)))
    .returning({ id: notas.id });
  return filas.length > 0;
}

export async function borrarNota(
  usuarioId: number,
  id: number,
): Promise<boolean> {
  const filas = await db
    .delete(notas)
    .where(and(eq(notas.id, id), eq(notas.usuarioId, usuarioId)))
    .returning({ id: notas.id });
  return filas.length > 0;
}
