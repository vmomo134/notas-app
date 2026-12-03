"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const ESPERA_MS = 300;

export function BuscadorNotas() {
  const router = useRouter();
  const pathname = usePathname();
  const qUrl = useSearchParams().get("q") ?? "";

  const [texto, setTexto] = useState(qUrl);
  const [qPrevia, setQPrevia] = useState(qUrl);
  const [ultimoEnviado, setUltimoEnviado] = useState(qUrl);
  const [pendiente, startTransition] = useTransition();
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Si la URL cambia desde fuera (enlace "Notas" de la navbar, botones
  // atrás/adelante), el campo se sincroniza. Si el cambio lo hicimos nosotros
  // al buscar, no se toca lo que la persona sigue escribiendo.
  if (qUrl !== qPrevia) {
    setQPrevia(qUrl);
    if (qUrl !== ultimoEnviado) {
      setTexto(qUrl);
      setUltimoEnviado(qUrl);
    }
  }

  useEffect(() => {
    return () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    };
  }, []);

  function alEscribir(valor: string) {
    setTexto(valor);

    // Debounce: se espera a que la persona deje de teclear un instante.
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      const limpio = valor.trim();
      if (limpio === ultimoEnviado) return;

      setUltimoEnviado(limpio);
      const destino = limpio
        ? `${pathname}?q=${encodeURIComponent(limpio)}`
        : pathname;
      // replace (no push): cada letra no añade una entrada al historial.
      startTransition(() => {
        router.replace(destino, { scroll: false });
      });
    }, ESPERA_MS);
  }

  return (
    <div role="search" className="flex min-w-48 max-w-md flex-1 items-center gap-3">
      <label htmlFor="buscar-notas" className="sr-only">
        Buscar notas
      </label>
      <input
        id="buscar-notas"
        type="search"
        value={texto}
        onChange={(e) => alEscribir(e.target.value)}
        placeholder="Buscar en título o contenido..."
        autoComplete="off"
        className="w-full rounded border p-2"
      />
      {pendiente && (
        <span aria-live="polite" className="text-sm text-zinc-500">
          Buscando...
        </span>
      )}
    </div>
  );
}
