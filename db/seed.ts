import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { hashearClave } from "../lib/clave";
import { notas, usuarios } from "./schema";

const db = drizzle({
  connection: { connectionString: process.env.DATABASE_URL! },
});

// Dos usuarios de demostración (solo para desarrollo local) para comprobar
// que cada persona ve únicamente sus notas.
const demo = [
  {
    nombre: "Ana",
    correo: "ana@example.com",
    clave: "ana12345",
    notas: [
      { titulo: "Comprar café", contenido: "Granos medianos, 1 kg." },
      { titulo: "Estudiar Next.js", contenido: "Repasar layouts y rutas." },
    ],
  },
  {
    nombre: "Luis",
    correo: "luis@example.com",
    clave: "luis12345",
    notas: [
      { titulo: "Llamar al médico", contenido: "Pedir cita para el viernes." },
      { titulo: "Pagar la luz", contenido: "Vence el día 15." },
    ],
  },
];

async function main() {
  for (const u of demo) {
    const [usuario] = await db
      .insert(usuarios)
      .values({
        nombre: u.nombre,
        correo: u.correo,
        claveHash: await hashearClave(u.clave),
      })
      .onConflictDoNothing({ target: usuarios.correo })
      .returning({ id: usuarios.id });

    if (!usuario) {
      console.log(`Ya existe ${u.correo}, se omite`);
      continue;
    }
    await db
      .insert(notas)
      .values(u.notas.map((n) => ({ ...n, usuarioId: usuario.id })));
    console.log(`Usuario ${u.correo} creado con ${u.notas.length} notas`);
  }
  process.exit(0);
}

main();
