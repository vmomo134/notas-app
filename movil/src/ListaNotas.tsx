import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { ErrorApi, borrarNota, listarNotas, type Nota, type Usuario } from "./api";
import { colores, estilos } from "./estilos";

type Props = {
  usuario: Usuario;
  alCrear: () => void;
  alEditar: (nota: Nota) => void;
  alCerrarSesion: () => void;
};

export function ListaNotas({ usuario, alCrear, alEditar, alCerrarSesion }: Props) {
  const [busqueda, setBusqueda] = useState("");
  const [notas, setNotas] = useState<Nota[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);

  const cargar = useCallback(async (texto: string) => {
    try {
      setNotas(await listarNotas(texto));
      setError(null);
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) return; // la app vuelve al login sola
      setError(e instanceof ErrorApi ? e.message : "No se pudieron cargar las notas");
    }
  }, []);

  // Busca 300 ms después de dejar de escribir (y carga al abrir la pantalla)
  useEffect(() => {
    const espera = setTimeout(() => void cargar(busqueda), busqueda ? 300 : 0);
    return () => clearTimeout(espera);
  }, [busqueda, cargar]);

  async function refrescar() {
    setActualizando(true);
    await cargar(busqueda);
    setActualizando(false);
  }

  function confirmarBorrado(nota: Nota) {
    Alert.alert("Borrar nota", `¿Borrar «${nota.titulo}»? No se puede deshacer.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: async () => {
          try {
            await borrarNota(nota.id);
            setNotas((actuales) => actuales?.filter((n) => n.id !== nota.id) ?? null);
          } catch (e) {
            if (e instanceof ErrorApi && e.estado === 401) return;
            Alert.alert("No se pudo borrar", e instanceof ErrorApi ? e.message : "Error desconocido");
          }
        },
      },
    ]);
  }

  return (
    <View style={estilos.pantalla}>
      <View style={[estilos.contenido, { paddingBottom: 0 }]}>
        <View style={[estilos.fila, { justifyContent: "space-between" }]}>
          <View style={{ flex: 1 }}>
            <Text style={estilos.titulo}>Mis notas</Text>
            <Text style={estilos.subtitulo} numberOfLines={1}>
              {usuario.nombre} · {usuario.correo}
            </Text>
          </View>
          <Pressable onPress={alCerrarSesion} accessibilityLabel="Cerrar sesión">
            <Text style={{ color: colores.primario, fontSize: 15 }}>Cerrar sesión</Text>
          </Pressable>
        </View>
        <Pressable style={estilos.boton} onPress={alCrear}>
          <Text style={estilos.botonTexto}>Nueva nota</Text>
        </Pressable>
        <TextInput
          style={estilos.campo}
          placeholder="Buscar notas"
          placeholderTextColor={colores.suave}
          autoCapitalize="none"
          autoCorrect={false}
          value={busqueda}
          onChangeText={setBusqueda}
        />
        {error && (
          <Text accessibilityRole="alert" style={estilos.error}>
            {error}
          </Text>
        )}
      </View>

      {notas === null && !error ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={notas ?? []}
          keyExtractor={(nota) => String(nota.id)}
          contentContainerStyle={estilos.contenido}
          refreshControl={<RefreshControl refreshing={actualizando} onRefresh={refrescar} />}
          ListEmptyComponent={
            <Text style={estilos.subtitulo}>
              {busqueda.trim() ? `No se encontraron notas para «${busqueda.trim()}».` : "Aún no tienes notas."}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => alEditar(item)}
              style={{ borderWidth: 1, borderColor: colores.borde, borderRadius: 8, padding: 12, gap: 4 }}
            >
              <Text style={{ fontSize: 17, fontWeight: "600", color: colores.texto }}>{item.titulo}</Text>
              <Text numberOfLines={2} style={{ color: colores.texto }}>
                {item.contenido}
              </Text>
              {item.latitud !== null && item.longitud !== null && (
                <Text style={estilos.subtitulo}>
                  Ubicación: {item.latitud.toFixed(5)}, {item.longitud.toFixed(5)}
                </Text>
              )}
              <View style={[estilos.fila, { justifyContent: "flex-end" }]}>
                <Pressable onPress={() => confirmarBorrado(item)} accessibilityLabel={`Borrar ${item.titulo}`}>
                  <Text style={{ color: colores.peligro }}>Borrar</Text>
                </Pressable>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
