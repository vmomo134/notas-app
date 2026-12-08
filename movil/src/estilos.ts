import { StyleSheet } from "react-native";

export const colores = {
  fondo: "#ffffff",
  texto: "#111827",
  suave: "#6b7280",
  borde: "#d1d5db",
  primario: "#2563eb",
  peligro: "#dc2626",
};

export const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo, paddingTop: 48 },
  contenido: { padding: 16, gap: 12 },
  titulo: { fontSize: 26, fontWeight: "700", color: colores.texto },
  subtitulo: { fontSize: 13, color: colores.suave },
  campo: {
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
    color: colores.texto,
  },
  campoLargo: { minHeight: 120, textAlignVertical: "top" },
  boton: {
    backgroundColor: colores.primario,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  botonTexto: { color: "#fff", fontSize: 16, fontWeight: "600" },
  botonSecundario: {
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  botonSecundarioTexto: { color: colores.texto, fontSize: 16 },
  error: {
    color: colores.peligro,
    borderWidth: 1,
    borderColor: colores.peligro,
    borderRadius: 8,
    padding: 10,
  },
  fila: { flexDirection: "row", alignItems: "center", gap: 12 },
});
