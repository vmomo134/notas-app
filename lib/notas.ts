export type Nota = {
  id: number;
  titulo: string;
  contenido: string;
  creadaEn: Date;
  archivada: boolean;
};

const datos: Nota[] = [
  { id: 1, titulo: "Comprar café", contenido: "Granos medianos, 1 kg.", creadaEn: new Date("2026-09-12"), archivada: false },
  { id: 2, titulo: "Estudiar", contenido: "Repasar layouts y rutas.", creadaEn: new Date("2026-09-08"), archivada: false },
  { id: 3, titulo: "Llamar al médico", contenido: "Pedir cita para el viernes.", creadaEn: new Date("2026-10-08"), archivada: false },
];

export async function obtenerNotas(): Promise<Nota[]> {
  return datos;
}

export async function obtenerNota(id: number): Promise<Nota | undefined> {
  if (!Number.isInteger(id)) return undefined;
  return datos.find((n) => n.id === id);
}
