import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Hash de contraseñas con scrypt (incluido en Node, sin dependencias externas).
//
// Formato actual:  "v2$N$r$p$sal$hash"  (sal y hash en hexadecimal). Los
// parámetros viajan en el propio valor guardado, así se pueden subir en el
// futuro sin romper los hashes ya existentes.
// Formato anterior (etapas 6c a 9): "sal:hash", calculado con los valores por
// defecto de Node (N=16384, r=8, p=1). Se sigue aceptando al verificar.
const LONGITUD_LLAVE = 64;
const BYTES_SAL = 16;

type Parametros = { N: number; r: number; p: number };

// Recomendación de OWASP para scrypt cuando no se usa Argon2id: N=2^17 (128 MiB
// de memoria por cálculo), r=8, p=1.
const ACTUALES: Parametros = { N: 2 ** 17, r: 8, p: 1 };
const ANTERIORES: Parametros = { N: 16384, r: 8, p: 1 };

// Límites al leer parámetros de un valor guardado: un valor corrupto no debe
// poder pedir gigabytes de memoria.
const MAX_N = 2 ** 18;
const MAX_R = 8;
const MAX_P = 2;

function derivar(clave: string, sal: Buffer, { N, r, p }: Parametros): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    // scrypt usa unos 128 * N * r bytes; el maxmem por defecto de Node (32 MiB)
    // no alcanza para N=2^17, así que se fija con margen (el doble).
    scrypt(clave, sal, LONGITUD_LLAVE, { N, r, p, maxmem: 256 * N * r }, (error, llave) =>
      error ? rechazar(error) : resolver(llave),
    );
  });
}

type Guardado = { version: 1 | 2; parametros: Parametros; sal: Buffer; llave: Buffer };

function leerHex(texto: string | undefined): Buffer | null {
  if (!texto || texto.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(texto)) return null;
  return Buffer.from(texto, "hex");
}

function entero(texto: string | undefined): number | null {
  return texto !== undefined && /^\d+$/.test(texto) ? Number(texto) : null;
}

function leerGuardado(guardado: string): Guardado | null {
  if (guardado.startsWith("v2$")) {
    const partes = guardado.split("$");
    if (partes.length !== 6) return null;
    const N = entero(partes[1]);
    const r = entero(partes[2]);
    const p = entero(partes[3]);
    const sal = leerHex(partes[4]);
    const llave = leerHex(partes[5]);
    if (N === null || r === null || p === null || !sal || !llave) return null;
    // N debe ser potencia de 2 y todos los valores deben estar dentro de los límites
    if (N < 2 || (N & (N - 1)) !== 0 || N > MAX_N) return null;
    if (r < 1 || r > MAX_R || p < 1 || p > MAX_P) return null;
    return { version: 2, parametros: { N, r, p }, sal, llave };
  }

  const partes = guardado.split(":");
  if (partes.length !== 2) return null;
  const sal = leerHex(partes[0]);
  const llave = leerHex(partes[1]);
  if (!sal || !llave) return null;
  return { version: 1, parametros: ANTERIORES, sal, llave };
}

export async function hashearClave(clave: string): Promise<string> {
  const sal = randomBytes(BYTES_SAL);
  const llave = await derivar(clave, sal, ACTUALES);
  const { N, r, p } = ACTUALES;
  return `v2$${N}$${r}$${p}$${sal.toString("hex")}$${llave.toString("hex")}`;
}

export async function verificarClave(
  clave: string,
  guardado: string,
): Promise<boolean> {
  const datos = leerGuardado(guardado);
  if (!datos) return false;
  const obtenida = await derivar(clave, datos.sal, datos.parametros);
  // Comparación en tiempo constante
  return (
    datos.llave.length === obtenida.length && timingSafeEqual(datos.llave, obtenida)
  );
}

// true si el valor guardado usa el formato anterior o parámetros más débiles que
// los actuales. Al iniciar sesión con éxito se vuelve a guardar con los nuevos.
export function necesitaRehash(guardado: string): boolean {
  const datos = leerGuardado(guardado);
  if (!datos) return false;
  const { N, r, p } = datos.parametros;
  return (
    datos.version !== 2 || N !== ACTUALES.N || r !== ACTUALES.r || p !== ACTUALES.p
  );
}

// Hash de relleno: al iniciar sesión con un correo que no existe también se
// calcula un scrypt, para que el tiempo de respuesta no revele qué correos existen.
let relleno: Promise<string> | undefined;
export function hashDeRelleno(): Promise<string> {
  return (relleno ??= hashearClave("relleno-para-igualar-tiempos"));
}
