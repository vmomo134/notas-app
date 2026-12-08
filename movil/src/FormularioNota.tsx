import * as Location from "expo-location";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { ErrorApi, actualizarNota, crearNota, type Nota } from "./api";
import { colores, estilos } from "./estilos";

type Coordenadas = { latitud: number; longitud: number };

const TIEMPO_UBICACION_MS = 12000;

type Props = {
  nota?: Nota; // si viene, se edita; si no, se crea
  alTerminar: () => void;
};

export function FormularioNota({ nota, alTerminar }: Props) {
  const [titulo, setTitulo] = useState(nota?.titulo ?? "");
  const [contenido, setContenido] = useState(nota?.contenido ?? "");
  const [coords, setCoords] = useState<Coordenadas | null>(
    nota && nota.latitud !== null && nota.longitud !== null
      ? { latitud: nota.latitud, longitud: nota.longitud }
      : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [errorUbicacion, setErrorUbicacion] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  async function usarUbicacion() {
    setErrorUbicacion(null);
    setBuscando(true);
    try {
      const permiso = await Location.requestForegroundPermissionsAsync();
      if (!permiso.granted) {
        setErrorUbicacion("Permiso de ubicación denegado. Actívalo en los ajustes del teléfono.");
        return;
      }
      // Alta precisión (GPS), igual que la versión web, y con tiempo límite:
      // getCurrentPositionAsync no lo tiene y, si el sistema no entrega una
      // posición, el botón se quedaría esperando para siempre.
      const posicion = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<never>((_, rechazar) =>
          setTimeout(() => rechazar(new Error("tiempo_agotado")), TIEMPO_UBICACION_MS),
        ),
      ]);
      setCoords({ latitud: posicion.coords.latitude, longitud: posicion.coords.longitude });
    } catch (e) {
      setErrorUbicacion(
        e instanceof Error && e.message === "tiempo_agotado"
          ? "Tardó demasiado en obtener la ubicación. Inténtalo de nuevo."
          : "No se pudo obtener la ubicación. Revisa que el GPS esté activo.",
      );
    } finally {
      setBuscando(false);
    }
  }

  async function guardar() {
    if (guardando) return;
    setError(null);
    setGuardando(true);
    const datos = {
      titulo,
      contenido,
      latitud: coords?.latitud ?? null,
      longitud: coords?.longitud ?? null,
    };
    try {
      if (nota) await actualizarNota(nota.id, datos);
      else await crearNota(datos);
      alTerminar();
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 401) return; // la app vuelve al login sola
      // El servidor valida igual que la web: se muestra su mensaje tal cual
      setError(e instanceof ErrorApi ? e.message : "No se pudo guardar la nota");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={estilos.pantalla}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <Text style={estilos.titulo}>{nota ? "Editar nota" : "Nueva nota"}</Text>
        {error && (
          <Text accessibilityRole="alert" style={estilos.error}>
            {error}
          </Text>
        )}
        <TextInput
          style={estilos.campo}
          placeholder="Título"
          placeholderTextColor={colores.suave}
          maxLength={255}
          value={titulo}
          onChangeText={setTitulo}
        />
        <TextInput
          style={[estilos.campo, estilos.campoLargo]}
          placeholder="Contenido"
          placeholderTextColor={colores.suave}
          multiline
          value={contenido}
          onChangeText={setContenido}
        />

        <View style={{ gap: 8 }}>
          <View style={estilos.fila}>
            <Pressable
              style={[estilos.botonSecundario, buscando && { opacity: 0.6 }]}
              onPress={usarUbicacion}
              disabled={buscando}
            >
              <Text style={estilos.botonSecundarioTexto}>
                {buscando ? "Obteniendo ubicación..." : coords ? "Actualizar ubicación" : "Usar mi ubicación"}
              </Text>
            </Pressable>
            {coords && (
              <Pressable onPress={() => setCoords(null)}>
                <Text style={{ color: colores.primario }}>Quitar ubicación</Text>
              </Pressable>
            )}
          </View>
          {coords && (
            <Text style={estilos.subtitulo}>
              Ubicación: {coords.latitud.toFixed(5)}, {coords.longitud.toFixed(5)}
            </Text>
          )}
          {errorUbicacion && (
            <Text accessibilityRole="alert" style={{ color: colores.peligro }}>
              {errorUbicacion}
            </Text>
          )}
        </View>

        <View style={estilos.fila}>
          <Pressable style={[estilos.boton, guardando && { opacity: 0.6 }]} onPress={guardar} disabled={guardando}>
            {guardando ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={estilos.botonTexto}>{nota ? "Guardar cambios" : "Guardar"}</Text>
            )}
          </Pressable>
          <Pressable style={estilos.botonSecundario} onPress={alTerminar} disabled={guardando}>
            <Text style={estilos.botonSecundarioTexto}>Cancelar</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
