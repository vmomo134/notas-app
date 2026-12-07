// Service worker de Notas App.
// - Solo atiende peticiones GET del mismo origen. Las Server Actions (POST) y
//   los datos de la API siempre van a la red.
// - Las páginas NO se guardan en caché: contienen notas privadas de cada usuario.
//   Si no hay conexión, se muestra /offline.html.
// - Solo se guardan en caché archivos estáticos (JS/CSS de Next e iconos).
const VERSION = "v1";
const CACHE = `notas-estatico-${VERSION}`;
const PAGINA_OFFLINE = "/offline.html";

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([PAGINA_OFFLINE, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(
          claves
            .filter((c) => c.startsWith("notas-estatico-") && c !== CACHE)
            .map((c) => caches.delete(c)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  const peticion = evento.request;
  if (peticion.method !== "GET") return;

  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) return;

  // Navegación: red primero; sin conexión, página de aviso.
  if (peticion.mode === "navigate") {
    evento.respondWith(
      fetch(peticion).catch(() => caches.match(PAGINA_OFFLINE)),
    );
    return;
  }

  // Estáticos: caché primero, y se guardan al descargarlos.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/")
  ) {
    evento.respondWith(
      caches.match(peticion).then(
        (guardado) =>
          guardado ||
          fetch(peticion).then((respuesta) => {
            if (respuesta.ok) {
              const copia = respuesta.clone();
              caches.open(CACHE).then((cache) => cache.put(peticion, copia));
            }
            return respuesta;
          }),
      ),
    );
  }
});
