import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// Dirección de la API. En el emulador de Android el PC (host) se ve como
// 10.0.2.2; en iOS o en la web, como localhost. Para otro servidor o un
// celular físico: EXPO_PUBLIC_API_URL=https://... (con HTTPS, porque el token
// viaja en cada petición).
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === "android" ? "http://10.0.2.2:3000" : "http://localhost:3000");

const CLAVE_TOKEN = "sesion_token";
const TIEMPO_MAXIMO_MS = 15000;

export type Nota = {
  id: number;
  titulo: string;
  contenido: string;
  creadaEn: string;
  latitud: number | null;
  longitud: number | null;
};

export type DatosNota = {
  titulo: string;
  contenido: string;
  latitud: number | null;
  longitud: number | null;
};

export type Usuario = { id: number; nombre: string; correo: string };

export class ErrorApi extends Error {
  constructor(
    public estado: number, // 0 = no hubo respuesta (sin conexión, tiempo agotado)
    public codigo: string,
    mensaje: string,
    public campos?: Record<string, string[]>,
  ) {
    super(mensaje);
  }
}

// El token se guarda en el almacén seguro del sistema (Keystore en Android,
// Keychain en iOS): nunca en AsyncStorage ni en un archivo normal, y nunca se
// escribe en los registros.
let token: string | null = null;
let alExpirarSesion: (() => void) | null = null;

export function avisarSiExpiraLaSesion(accion: () => void) {
  alExpirarSesion = accion;
}

export async function cargarToken(): Promise<boolean> {
  token = await SecureStore.getItemAsync(CLAVE_TOKEN);
  return token !== null;
}

async function olvidarToken() {
  token = null;
  await SecureStore.deleteItemAsync(CLAVE_TOKEN);
}

async function pedir<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown; conSesion?: boolean } = {},
): Promise<T> {
  const conSesion = opciones.conSesion ?? true;
  const cabeceras: Record<string, string> = { Accept: "application/json" };
  if (opciones.cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
  if (conSesion && token) cabeceras.Authorization = `Bearer ${token}`;

  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
  let respuesta: Response;
  try {
    respuesta = await fetch(`${API_URL}${ruta}`, {
      method: opciones.metodo ?? "GET",
      headers: cabeceras,
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
      signal: control.signal,
    });
  } catch {
    throw new ErrorApi(0, "sin_conexion", "No se pudo conectar con el servidor. Revisa la conexión.");
  } finally {
    clearTimeout(temporizador);
  }

  if (respuesta.status === 204) return undefined as T;
  let json: unknown = null;
  try {
    json = await respuesta.json();
  } catch {
    // el cuerpo no era JSON
  }

  if (!respuesta.ok) {
    const error = (json as { error?: { codigo?: string; mensaje?: string; campos?: Record<string, string[]> } } | null)?.error;
    // Un 401 con sesión iniciada significa que el token ya no sirve (vencido o
    // cerrado desde otro sitio): se descarta y la app vuelve al login.
    if (respuesta.status === 401 && conSesion && token) {
      await olvidarToken();
      alExpirarSesion?.();
    }
    throw new ErrorApi(
      respuesta.status,
      error?.codigo ?? "error",
      error?.mensaje ?? `Error ${respuesta.status} del servidor`,
      error?.campos,
    );
  }
  return json as T;
}

export async function iniciarSesion(correo: string, clave: string): Promise<Usuario> {
  const datos = await pedir<{ token: string; usuario: Usuario }>("/api/sesion", {
    metodo: "POST",
    cuerpo: { correo, clave },
    conSesion: false,
  });
  token = datos.token;
  await SecureStore.setItemAsync(CLAVE_TOKEN, datos.token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return datos.usuario;
}

// Comprueba que el token guardado sigue valiendo (al abrir la app).
export async function sesionActual(): Promise<Usuario | null> {
  if (!token) return null;
  try {
    return (await pedir<{ usuario: Usuario }>("/api/sesion")).usuario;
  } catch (error) {
    // Sin conexión no se borra el token: puede ser un problema pasajero
    if (error instanceof ErrorApi && error.estado === 0) throw error;
    return null;
  }
}

export async function cerrarSesion(): Promise<void> {
  try {
    await pedir("/api/sesion", { metodo: "DELETE" }); // invalida el token en el servidor
  } catch {
    // si no hay conexión, igualmente se olvida el token en este dispositivo
  }
  await olvidarToken();
}

export async function listarNotas(busqueda?: string): Promise<Nota[]> {
  const q = busqueda?.trim() ? `?q=${encodeURIComponent(busqueda.trim())}` : "";
  return (await pedir<{ notas: Nota[] }>(`/api/notas${q}`)).notas;
}

export async function crearNota(datos: DatosNota): Promise<Nota> {
  return (await pedir<{ nota: Nota }>("/api/notas", { metodo: "POST", cuerpo: datos })).nota;
}

export async function actualizarNota(id: number, datos: DatosNota): Promise<Nota> {
  return (await pedir<{ nota: Nota }>(`/api/notas/${id}`, { metodo: "PATCH", cuerpo: datos })).nota;
}

export async function borrarNota(id: number): Promise<void> {
  await pedir(`/api/notas/${id}`, { metodo: "DELETE" });
}
