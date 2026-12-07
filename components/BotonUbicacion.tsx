"use client";

import { useState } from "react";

type Coordenadas = { latitud: number; longitud: number };

function mensajeDeError(error: GeolocationPositionError) {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return "Permiso de ubicación denegado. Actívalo en la configuración del navegador.";
    case error.POSITION_UNAVAILABLE:
      return "No se pudo determinar tu ubicación. Revisa que el GPS esté activo.";
    case error.TIMEOUT:
      return "Tardó demasiado en obtener la ubicación. Inténtalo de nuevo.";
    default:
      return "No se pudo obtener la ubicación.";
  }
}

// Usa la API de geolocalización del navegador (solo funciona en HTTPS o localhost).
// Las coordenadas viajan al servidor en dos campos ocultos del formulario.
export function BotonUbicacion({
  latitudInicial = null,
  longitudInicial = null,
}: {
  latitudInicial?: number | null;
  longitudInicial?: number | null;
}) {
  const [coords, setCoords] = useState<Coordenadas | null>(
    latitudInicial !== null && longitudInicial !== null
      ? { latitud: latitudInicial, longitud: longitudInicial }
      : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);

  function obtenerUbicacion() {
    if (!("geolocation" in navigator)) {
      setError("Tu navegador no admite geolocalización.");
      return;
    }

    setBuscando(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      (posicion) => {
        setCoords({
          latitud: posicion.coords.latitude,
          longitud: posicion.coords.longitude,
        });
        setBuscando(false);
      },
      (fallo) => {
        setError(mensajeDeError(fallo));
        setBuscando(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="latitud" value={coords?.latitud ?? ""} />
      <input type="hidden" name="longitud" value={coords?.longitud ?? ""} />

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={obtenerUbicacion}
          disabled={buscando}
          className="rounded border px-4 py-2 hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-zinc-800"
        >
          {buscando
            ? "Obteniendo ubicación..."
            : coords
              ? "Actualizar ubicación"
              : "Usar mi ubicación"}
        </button>
        {coords && (
          <button
            type="button"
            onClick={() => setCoords(null)}
            className="text-sm underline"
          >
            Quitar ubicación
          </button>
        )}
      </div>

      {coords && (
        <p role="status" className="text-sm text-zinc-500">
          Ubicación: {coords.latitud.toFixed(5)}, {coords.longitud.toFixed(5)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
