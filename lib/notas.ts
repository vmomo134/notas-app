import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { notas } from "@/db/schema";

export type Nota = typeof notas.$inferSelect;

// En LIKE/ILIKE, % y _ son comodines y \ es el carácter de escape. Se escapan
// para que buscar "%" o "_" encuentre ese texto literal y no todas las notas.
function escaparComodines(texto: string) {
  return texto.replace(/[\\%_]/g, "\\$&");
}

export async function obtenerNotas(busqueda?: string): Promise<Nota[]> {
  const texto = busqueda?.trim();
  const noArchivada = eq(notas.archivada, false);

  if (!texto) {
    return db.select().from(notas).where(noArchivada).orderBy(notas.id);
  }

  // ILIKE no distingue mayúsculas de minúsculas; el filtrado ocurre en PostgreSQL.
  const patron = `%${escaparComodines(texto)}%`;
  return db
    .select()
    .from(notas)
    .where(
      and(
        noArchivada,
        or(ilike(notas.titulo, patron), ilike(notas.contenido, patron)),
      ),
    )
    .orderBy(notas.id);
}

export async function obtenerNota(id: number): Promise<Nota | undefined> {
  if (!Number.isInteger(id)) return undefined;
  const [nota] = await db.select().from(notas).where(eq(notas.id, id));
  return nota;
}

export type DatosNota = {
  titulo: string;
  contenido: string;
  latitud?: number | null;
  longitud?: number | null;
};

export async function crearNota(datos: DatosNota) {
  await db.insert(notas).values({
    titulo: datos.titulo,
    contenido: datos.contenido,
    latitud: datos.latitud ?? null,
    longitud: datos.longitud ?? null,
  });
}

export async function actualizarNota(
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
    .where(eq(notas.id, id))
    .returning({ id: notas.id });
  return filas.length > 0;
}

export async function borrarNota(id: number): Promise<boolean> {
  const filas = await db
    .delete(notas)
    .where(eq(notas.id, id))
    .returning({ id: notas.id });
  return filas.length > 0;
}
