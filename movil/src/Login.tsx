import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { ErrorApi, iniciarSesion, type Usuario } from "./api";
import { colores, estilos } from "./estilos";

export function Login({ alIniciar }: { alIniciar: (usuario: Usuario) => void }) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    if (enviando) return;
    setError(null);
    setEnviando(true);
    try {
      const usuario = await iniciarSesion(correo.trim(), clave);
      setClave(""); // la contraseña no se queda en memoria de la pantalla
      alIniciar(usuario);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : "No se pudo iniciar sesión");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={estilos.pantalla}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={estilos.contenido}>
        <Text style={estilos.titulo}>Notas</Text>
        <Text style={estilos.subtitulo}>Inicia sesión con tu cuenta de la web</Text>
        {error && (
          <Text accessibilityRole="alert" style={estilos.error}>
            {error}
          </Text>
        )}
        <TextInput
          style={estilos.campo}
          placeholder="Correo electrónico"
          placeholderTextColor={colores.suave}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          value={correo}
          onChangeText={setCorreo}
        />
        <TextInput
          style={estilos.campo}
          placeholder="Contraseña"
          placeholderTextColor={colores.suave}
          secureTextEntry
          autoCapitalize="none"
          textContentType="password"
          value={clave}
          onChangeText={setClave}
          onSubmitEditing={enviar}
        />
        <Pressable
          style={[estilos.boton, enviando && { opacity: 0.6 }]}
          onPress={enviar}
          disabled={enviando || !correo || !clave}
        >
          {enviando ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={estilos.botonTexto}>Iniciar sesión</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
