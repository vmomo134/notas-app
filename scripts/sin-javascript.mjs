// Prueba de regresión: envío de formularios SIN JavaScript (como un navegador con
// JS desactivado o curl) contra un servidor que ya esté corriendo.
//
//   npm run build && npm start          (en otra terminal)
//   npm run test:sin-js                 (usa http://localhost:3000)
//   node scripts/sin-javascript.mjs http://localhost:3000
//
// Necesita el usuario de demostración ana@example.com (db/seed.ts) con su nota 1
// (o indica otra con NOTA_ID). No modifica ninguna nota: solo envía formularios
// con el título en blanco, que el servidor rechaza.
//
// Historia: enlazar la acción con .bind(null, id) dentro del componente cliente
// de editar hacía que la respuesta a un envío con error de validación no
// terminara nunca (bucle infinito en el renderizado del servidor). Esta prueba
// falla si la respuesta no termina en LIMITE_MS.
const base = process.argv[2] ?? "http://localhost:3000";
const notaId = process.env.NOTA_ID ?? "1";
const LIMITE_MS = 10000;
let fallos = 0;

function comprobar(ok, texto) {
  console.log(`${ok ? "OK   " : "FALLO"}  ${texto}`);
  if (!ok) fallos++;
}

// Lee la respuesta completa, con límite de tiempo, y dice si el stream terminó.
async function pedir(url, opciones = {}) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), LIMITE_MS);
  const r = { estado: null, cuerpo: "", terminado: false, cookies: [] };
  try {
    const res = await fetch(url, {
      ...opciones,
      redirect: "manual",
      signal: control.signal,
    });
    r.estado = res.status;
    r.cookies = res.headers.getSetCookie();
    const lector = res.body.getReader();
    const decodificador = new TextDecoder();
    for (;;) {
      const { done, value } = await lector.read();
      if (done) {
        r.terminado = true;
        break;
      }
      r.cuerpo += decodificador.decode(value, { stream: true });
    }
  } catch (error) {
    if (error.name !== "AbortError") throw error;
  } finally {
    clearTimeout(temporizador);
  }
  return r;
}

const decodificar = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

// Campos ocultos ($ACTION_*, id, latitud...) del <form> que contiene `campo`.
// No se toma la página entera: la barra de navegación tiene otro formulario
// (cerrar sesión) cuyo $ACTION_ID_* haría ejecutar la acción equivocada.
function camposOcultos(html, campo) {
  const posicion = html.indexOf(`name="${campo}"`);
  if (posicion < 0) throw new Error(`No hay un campo "${campo}" en la página`);
  const formulario = html.slice(
    html.lastIndexOf("<form", posicion),
    html.indexOf("</form>", posicion),
  );
  const campos = [];
  for (const [etiqueta] of formulario.matchAll(/<input\b[^>]*>/g)) {
    if (!/type="hidden"/.test(etiqueta)) continue;
    const nombre = /name="([^"]*)"/.exec(etiqueta)?.[1];
    const valor = /value="([^"]*)"/.exec(etiqueta)?.[1] ?? "";
    if (nombre !== undefined) campos.push([decodificar(nombre), decodificar(valor)]);
  }
  return campos;
}

async function enviar(url, campoClave, valores, cabeceras = {}) {
  const pagina = await pedir(url, { headers: cabeceras });
  const datos = new FormData();
  for (const [nombre, valor] of camposOcultos(pagina.cuerpo, campoClave)) {
    datos.append(nombre, valor);
  }
  for (const [nombre, valor] of Object.entries(valores)) datos.set(nombre, valor);
  return pedir(url, { method: "POST", headers: cabeceras, body: datos });
}

// 1. Iniciar sesión (también sin JavaScript)
const login = await enviar(`${base}/login`, "correo", {
  correo: "ana@example.com",
  clave: "ana12345",
});
const cookie = login.cookies.find((c) => c.startsWith("sesion="))?.split(";")[0];
if (!cookie) {
  console.error(`No se pudo iniciar sesión (HTTP ${login.estado}). ¿Está el servidor corriendo y sembrada la base?`);
  process.exit(2);
}
const cabeceras = { cookie };

// 2. Editar con el título en blanco: debe responder, terminar y mostrar el error
const editar = await enviar(
  `${base}/notas/${notaId}/editar`,
  "titulo",
  { titulo: "   ", contenido: "x" },
  cabeceras,
);
comprobar(editar.terminado, "editar con título en blanco: la respuesta termina (no se cuelga)");
comprobar(editar.estado === 200, `editar con título en blanco: HTTP 200 (fue ${editar.estado})`);
comprobar(
  /<p role="alert"[^>]*>El título es obligatorio<\/p>/.test(editar.cuerpo),
  "editar con título en blanco: el error aparece dentro del formulario",
);

// 3. Crear con el título en blanco (control: mismo patrón sin bind)
const crear = await enviar(
  `${base}/notas/nueva`,
  "titulo",
  { titulo: "   ", contenido: "x" },
  cabeceras,
);
comprobar(crear.terminado, "crear con título en blanco: la respuesta termina");
comprobar(
  /<p role="alert"[^>]*>El título es obligatorio<\/p>/.test(crear.cuerpo),
  "crear con título en blanco: el error aparece dentro del formulario",
);

console.log(fallos === 0 ? "\nTodo bien." : `\n${fallos} comprobación(es) fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
