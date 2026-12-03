import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { notas } from "./schema";

const db = drizzle({
  connection: { connectionString: process.env.DATABASE_URL! },
});

async function main() {
  await db.insert(notas).values([
    { titulo: "Comprar café", contenido: "Granos medianos, 1 kg." },
    { titulo: "Estudiar Next.js", contenido: "Repasar layouts y rutas." },
    { titulo: "Llamar al médico", contenido: "Pedir cita para el viernes." },
  ]);
  console.log("Notas insertadas");
  process.exit(0);
}

main();