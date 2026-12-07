"use client";

import { useActionState } from "react";
import Link from "next/link";
import { iniciarSesionAction, registrarAction } from "@/app/auth/actions";
import type { EstadoAuth } from "@/lib/formularios";

const estadoInicial: EstadoAuth = { error: null };

export function FormularioAuth({ modo }: { modo: "login" | "registro" }) {
  const esRegistro = modo === "registro";
  const [estado, accion, pendiente] = useActionState(
    esRegistro ? registrarAction : iniciarSesionAction,
    estadoInicial,
  );

  return (
    <form action={accion} className="mt-4 flex max-w-sm flex-col gap-4">
      {estado.error && (
        <p
          role="alert"
          className="rounded border border-red-500 p-3 text-red-500"
        >
          {estado.error}
        </p>
      )}
      {esRegistro && (
        <input
          name="nombre"
          required
          maxLength={100}
          autoComplete="name"
          aria-label="Nombre"
          placeholder="Nombre"
          defaultValue={estado.valores?.nombre}
          className="rounded border p-2"
        />
      )}
      <input
        name="correo"
        type="email"
        required
        maxLength={255}
        autoComplete="email"
        aria-label="Correo electrónico"
        placeholder="Correo electrónico"
        defaultValue={estado.valores?.correo}
        className="rounded border p-2"
      />
      <input
        name="clave"
        type="password"
        required
        minLength={esRegistro ? 8 : undefined}
        autoComplete={esRegistro ? "new-password" : "current-password"}
        aria-label="Contraseña"
        placeholder={esRegistro ? "Contraseña (mínimo 8 caracteres)" : "Contraseña"}
        className="rounded border p-2"
      />
      <button
        type="submit"
        disabled={pendiente}
        className="self-start rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {pendiente
          ? "Enviando..."
          : esRegistro
            ? "Crear cuenta"
            : "Iniciar sesión"}
      </button>
      <p className="text-sm text-zinc-500">
        {esRegistro ? "¿Ya tienes cuenta? " : "¿No tienes cuenta? "}
        <Link href={esRegistro ? "/login" : "/registro"} className="underline">
          {esRegistro ? "Inicia sesión" : "Regístrate"}
        </Link>
      </p>
    </form>
  );
}
