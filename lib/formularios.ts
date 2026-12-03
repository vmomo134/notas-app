// Estado que devuelven las Server Actions de los formularios (useActionState).
// `valores` permite volver a mostrar lo que la persona escribió cuando hay un error.
export type EstadoFormulario = {
  error: string | null;
  valores?: { titulo: string; contenido: string };
};
