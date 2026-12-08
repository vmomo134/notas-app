import { headers } from "next/headers";

// IP del cliente para el límite de intentos. Detrás de un proxy o túnel (por
// ejemplo cloudflared) cada proxy añade la IP que vio al final de
// X-Forwarded-For, así que se usa la última entrada: lo que un cliente escriba
// por su cuenta queda antes. Si la app se expone directamente sin proxy, esa
// cabecera la controla el cliente y el límite por IP se puede esquivar.
export async function ipDelCliente(): Promise<string> {
  const cabeceras = await headers();
  const reenviada = cabeceras.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return reenviada || cabeceras.get("x-real-ip") || "desconocida";
}
