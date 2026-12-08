import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, Text, View } from "react-native";
import {
  ErrorApi,
  avisarSiExpiraLaSesion,
  cargarToken,
  cerrarSesion,
  sesionActual,
  type Nota,
  type Usuario,
} from "./src/api";
import { estilos } from "./src/estilos";
import { FormularioNota } from "./src/FormularioNota";
import { ListaNotas } from "./src/ListaNotas";
import { Login } from "./src/Login";

type Pantalla =
  | { tipo: "cargando" }
  | { tipo: "sinConexion"; mensaje: string }
  | { tipo: "login" }
  | { tipo: "lista"; usuario: Usuario }
  | { tipo: "formulario"; usuario: Usuario; nota?: Nota };

export default function App() {
  const [pantalla, setPantalla] = useState<Pantalla>({ tipo: "cargando" });

  const arrancar = useCallback(async () => {
    setPantalla({ tipo: "cargando" });
    try {
      if (!(await cargarToken())) return setPantalla({ tipo: "login" });
      const usuario = await sesionActual();
      setPantalla(usuario ? { tipo: "lista", usuario } : { tipo: "login" });
    } catch (e) {
      setPantalla({
        tipo: "sinConexion",
        mensaje: e instanceof ErrorApi ? e.message : "No se pudo abrir la app",
      });
    }
  }, []);

  useEffect(() => {
    // Si el servidor rechaza el token (vencido o cerrado), se vuelve al login
    avisarSiExpiraLaSesion(() => setPantalla({ tipo: "login" }));
    void arrancar();
  }, [arrancar]);

  // Botón "atrás" de Android: del formulario vuelve a la lista
  useEffect(() => {
    if (pantalla.tipo !== "formulario") return;
    const suscripcion = BackHandler.addEventListener("hardwareBackPress", () => {
      setPantalla({ tipo: "lista", usuario: pantalla.usuario });
      return true;
    });
    return () => suscripcion.remove();
  }, [pantalla]);

  let contenido;
  switch (pantalla.tipo) {
    case "cargando":
      contenido = (
        <View style={[estilos.pantalla, { justifyContent: "center" }]}>
          <ActivityIndicator />
        </View>
      );
      break;
    case "sinConexion":
      contenido = (
        <View style={[estilos.pantalla, estilos.contenido]}>
          <Text style={estilos.titulo}>Sin conexión</Text>
          <Text style={estilos.error}>{pantalla.mensaje}</Text>
          <Pressable style={estilos.boton} onPress={arrancar}>
            <Text style={estilos.botonTexto}>Reintentar</Text>
          </Pressable>
        </View>
      );
      break;
    case "login":
      contenido = <Login alIniciar={(usuario) => setPantalla({ tipo: "lista", usuario })} />;
      break;
    case "lista":
      contenido = (
        <ListaNotas
          usuario={pantalla.usuario}
          alCrear={() => setPantalla({ tipo: "formulario", usuario: pantalla.usuario })}
          alEditar={(nota) => setPantalla({ tipo: "formulario", usuario: pantalla.usuario, nota })}
          alCerrarSesion={async () => {
            await cerrarSesion();
            setPantalla({ tipo: "login" });
          }}
        />
      );
      break;
    case "formulario":
      contenido = (
        <FormularioNota
          key={pantalla.nota?.id ?? "nueva"}
          nota={pantalla.nota}
          alTerminar={() => setPantalla({ tipo: "lista", usuario: pantalla.usuario })}
        />
      );
      break;
  }

  return (
    <>
      {contenido}
      <StatusBar style="auto" />
    </>
  );
}
