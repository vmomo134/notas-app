// Estado que devuelven las Server Actions de los formularios (useActionState).
// `valores` permite volver a mostrar lo que la persona escribió cuando hay un error.
export type EstadoFormulario = {
  error: string | null;
  valores?: { titulo: string; contenido: string };
};

// Estado de los formularios de registro e inicio de sesión.
// Nunca se devuelve la contraseña.
export type EstadoAuth = {
  error: string | null;
  valores?: { nombre?: string; correo: string };
};
