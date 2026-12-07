import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Hash de contraseñas con scrypt (incluido en Node, sin dependencias externas).
// Formato guardado: "sal:hash", ambos en hexadecimal.
function derivar(clave: string, sal: Buffer): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    scrypt(clave, sal, 64, (error, llave) =>
      error ? rechazar(error) : resolver(llave),
    );
  });
}

export async function hashearClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const llave = await derivar(clave, sal);
  return `${sal.toString("hex")}:${llave.toString("hex")}`;
}

export async function verificarClave(
  clave: string,
  guardado: string,
): Promise<boolean> {
  const [salHex, llaveHex] = guardado.split(":");
  if (!salHex || !llaveHex) return false;
  const esperada = Buffer.from(llaveHex, "hex");
  const obtenida = await derivar(clave, Buffer.from(salHex, "hex"));
  // Comparación en tiempo constante
  return esperada.length === obtenida.length && timingSafeEqual(esperada, obtenida);
}

// Hash de relleno: al iniciar sesión con un correo que no existe también se
// calcula un scrypt, para que el tiempo de respuesta no revele qué correos existen.
let relleno: Promise<string> | undefined;
export function hashDeRelleno(): Promise<string> {
  return (relleno ??= hashearClave("relleno-para-igualar-tiempos"));
}
