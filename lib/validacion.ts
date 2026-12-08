import { z } from "zod";

// Reglas de validación de una nota, compartidas por los formularios (Server
// Actions) y la API (Route Handlers). Lo único que cambia es cómo llegan las
// coordenadas: como texto desde un formulario, o como número (o null) en JSON.

// Correo: se recorta, se pasa a minúsculas y se valida el formato.
export const correo = z
  .string("El correo debe ser un texto")
  .trim()
  .toLowerCase()
  .max(255, "El correo es demasiado largo")
  .pipe(z.email("El correo no es válido"));

export const esquemaLogin = z.object({
  correo,
  clave: z
    .string("La contraseña debe ser un texto")
    .min(1, "La contraseña es obligatoria"),
});

const titulo = z
  .string("El título debe ser un texto")
  .trim()
  .min(1, "El título es obligatorio")
  .max(255, "El título es demasiado largo");

const contenido = z
  .string("El contenido debe ser un texto")
  .trim()
  .min(1, "El contenido es obligatorio");

const numeroEnRango = (min: number, max: number) =>
  z
    .number("La ubicación no es válida")
    .min(min, "La ubicación no es válida")
    .max(max, "La ubicación no es válida");

// Formulario: llegan como texto en campos ocultos; vacío = sin ubicación.
const coordenadaDeFormulario = (min: number, max: number) =>
  z.preprocess(
    (valor) =>
      typeof valor === "string" && valor.trim() !== ""
        ? Number(valor)
        : undefined,
    numeroEnRango(min, max).optional(),
  );

// API: número JSON; null o ausente = sin ubicación.
const coordenadaDeApi = (min: number, max: number) =>
  numeroEnRango(min, max).nullish();

// Latitud y longitud van juntas: las dos o ninguna.
const ubicacionCompleta = (d: {
  latitud?: number | null;
  longitud?: number | null;
}) => (d.latitud == null) === (d.longitud == null);

const ubicacionIncompleta = {
  message: "La ubicación está incompleta",
  path: ["ubicacion"],
};

export const esquemaNota = z
  .object({
    titulo,
    contenido,
    latitud: coordenadaDeFormulario(-90, 90),
    longitud: coordenadaDeFormulario(-180, 180),
  })
  .refine(ubicacionCompleta, ubicacionIncompleta);

export const esquemaNotaApi = z
  .object({
    titulo,
    contenido,
    latitud: coordenadaDeApi(-90, 90),
    longitud: coordenadaDeApi(-180, 180),
  })
  .refine(ubicacionCompleta, ubicacionIncompleta);
