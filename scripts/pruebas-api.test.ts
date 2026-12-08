// Pruebas de la API (/api/notas) por HTTP contra un servidor que ya esté corriendo:
//
//   npm run build && npm start      (en otra terminal)
//   npm run test:api                (usa http://localhost:3000; otra URL con API_URL)
//
// Crean usuarios y sesiones temporales (@test.invalid) directamente en la base y
// los borran al terminar, así que no tocan los datos de demostración.
import "dotenv/config";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { intentosLogin, sesiones, usuarios } from "@/db/schema";
import { hashearClave } from "@/lib/clave";
import { huellaIntento } from "@/lib/intentos";

const BASE = process.env.API_URL ?? "http://localhost:3000";
const sufijo = randomBytes(4).toString("hex");

type Sesion = { id: number; cookie: string };
let ana: Sesion;
let luis: Sesion;

// Igual que lib/sesion.ts: en la base solo se guarda el SHA-256 del token.
async function crearUsuarioConSesion(nombre: string): Promise<Sesion> {
  const [u] = await db
    .insert(usuarios)
    .values({
      nombre,
      correo: `${nombre}-${sufijo}@test.invalid`,
      claveHash: "no-se-usa",
    })
    .returning({ id: usuarios.id });
  const token = randomBytes(32).toString("base64url");
  await db.insert(sesiones).values({
    id: createHash("sha256").update(token).digest("hex"),
    usuarioId: u.id,
    expiraEn: sql`now() + interval '1 hour'`,
  });
  return { id: u.id, cookie: `sesion=${token}` };
}

type NotaJson = {
  id: number;
  titulo: string;
  contenido: string;
  creadaEn: string;
  latitud: number | null;
  longitud: number | null;
};

// Forma de las respuestas JSON de la API (en las pruebas se afirma lo que existe).
type Cuerpo = {
  nota: NotaJson;
  notas: NotaJson[];
  total: number;
  token: string;
  usuario: { id: number; nombre: string; correo: string };
  error: { codigo: string; mensaje: string; campos: Record<string, string[]> };
};

type Opciones = {
  metodo?: string;
  sesion?: Sesion | string | null; // Sesion, cookie en texto, o null = sin cookie
  json?: unknown;
  cuerpo?: string;
  tipo?: string | null; // null = sin Content-Type
  cabeceras?: Record<string, string>; // por ejemplo Authorization o X-Forwarded-For
};

async function api(ruta: string, o: Opciones = {}) {
  const cabeceras: Record<string, string> = { ...o.cabeceras };
  if (o.sesion) {
    cabeceras.cookie = typeof o.sesion === "string" ? o.sesion : o.sesion.cookie;
  }
  const metodo = o.metodo ?? "GET";
  // GET y HEAD no pueden llevar cuerpo (fetch lo rechaza)
  const sinCuerpo = metodo === "GET" || metodo === "HEAD";
  const cuerpo = sinCuerpo
    ? undefined
    : (o.cuerpo ?? (o.json !== undefined ? JSON.stringify(o.json) : undefined));
  if (cuerpo !== undefined && o.tipo !== null) {
    cabeceras["content-type"] = o.tipo ?? "application/json";
  }
  const res = await fetch(`${BASE}${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: cuerpo,
    redirect: "manual",
  });
  const texto = await res.text();
  let json = {} as Cuerpo;
  try {
    if (texto) json = JSON.parse(texto) as Cuerpo;
  } catch {
    // no era JSON
  }
  return { estado: res.status, json, texto, cabeceras: res.headers };
}

async function crear(sesion: Sesion, datos: Record<string, unknown>) {
  const r = await api("/api/notas", { metodo: "POST", sesion, json: datos });
  assert.equal(r.estado, 201, `no se pudo crear la nota: ${r.texto}`);
  return r.json.nota;
}

before(async () => {
  try {
    await fetch(`${BASE}/login`);
  } catch {
    throw new Error(
      `No hay un servidor en ${BASE}. Ejecuta "npm run build && npm start" en otra terminal.`,
    );
  }
  ana = await crearUsuarioConSesion("ana");
  luis = await crearUsuarioConSesion("luis");
});

// Usuarios y huellas de intentos que crean las pruebas de sesión con token
const usuariosExtra: number[] = [];
const huellasUsadas: string[] = [];

after(async () => {
  // Sesiones y notas se borran en cascada con el usuario
  await db
    .delete(usuarios)
    .where(inArray(usuarios.id, [ana.id, luis.id, ...usuariosExtra]));
  if (huellasUsadas.length > 0) {
    await db.delete(intentosLogin).where(inArray(intentosLogin.huella, huellasUsadas));
  }
  await db.$client.end();
});

describe("autenticación", () => {
  const endpoints: [string, string][] = [
    ["GET", "/api/notas"],
    ["POST", "/api/notas"],
    ["GET", "/api/notas/1"],
    ["PATCH", "/api/notas/1"],
    ["DELETE", "/api/notas/1"],
  ];

  for (const [metodo, ruta] of endpoints) {
    test(`${metodo} ${ruta} sin cookie devuelve 401 en JSON (no redirige)`, async () => {
      const r = await api(ruta, { metodo, json: {} });
      assert.equal(r.estado, 401);
      assert.equal(r.json.error.codigo, "no_autenticado");
      assert.equal(typeof r.json.error.mensaje, "string");
    });

    test(`${metodo} ${ruta} con una cookie inventada devuelve 401`, async () => {
      const r = await api(ruta, { metodo, json: {}, sesion: "sesion=token-inventado" });
      assert.equal(r.estado, 401);
      assert.equal(r.json.error.codigo, "no_autenticado");
    });
  }

  test("una sesión vencida devuelve 401", async () => {
    const token = randomBytes(32).toString("base64url");
    await db.insert(sesiones).values({
      id: createHash("sha256").update(token).digest("hex"),
      usuarioId: ana.id,
      expiraEn: sql`now() - interval '1 minute'`,
    });
    const r = await api("/api/notas", { sesion: `sesion=${token}` });
    assert.equal(r.estado, 401);
  });
});

describe("crear (POST /api/notas)", () => {
  test("crea la nota: 201, Location y solo los campos públicos", async () => {
    const r = await api("/api/notas", {
      metodo: "POST",
      sesion: ana,
      json: { titulo: "  Comprar pan  ", contenido: "Integral" },
    });
    assert.equal(r.estado, 201);
    const nota = r.json.nota;
    assert.equal(nota.titulo, "Comprar pan", "el título se recorta");
    assert.equal(nota.contenido, "Integral");
    assert.equal(nota.latitud, null);
    assert.equal(nota.longitud, null);
    assert.equal(typeof nota.id, "number");
    assert.ok(!Number.isNaN(Date.parse(nota.creadaEn)));
    assert.equal(r.cabeceras.get("location"), `/api/notas/${nota.id}`);
    assert.deepEqual(Object.keys(nota).sort(), [
      "contenido", "creadaEn", "id", "latitud", "longitud", "titulo",
    ]);
  });

  test("guarda la ubicación", async () => {
    const nota = await crear(ana, {
      titulo: "Con ubicación",
      contenido: "x",
      latitud: 19.4326,
      longitud: -99.1332,
    });
    const r = await api(`/api/notas/${nota.id}`, { sesion: ana });
    assert.equal(r.json.nota.latitud, 19.4326);
    assert.equal(r.json.nota.longitud, -99.1332);
  });

  test("ignora campos que no son suyos (usuarioId, id): la nota es de quien la crea", async () => {
    const r = await api("/api/notas", {
      metodo: "POST",
      sesion: ana,
      json: { titulo: "Intento", contenido: "x", usuarioId: luis.id, id: 1, archivada: true },
    });
    assert.equal(r.estado, 201);
    const deLuis = await api("/api/notas?q=Intento", { sesion: luis });
    assert.equal(deLuis.json.total, 0, "Luis no debe recibir la nota");
    const deAna = await api("/api/notas?q=Intento", { sesion: ana });
    assert.equal(deAna.json.total, 1);
  });

  const invalidos: [string, unknown, string][] = [
    ["sin título", { contenido: "x" }, "titulo"],
    ["título en blanco", { titulo: "   ", contenido: "x" }, "titulo"],
    ["título que no es texto", { titulo: 5, contenido: "x" }, "titulo"],
    ["título de más de 255 caracteres", { titulo: "a".repeat(256), contenido: "x" }, "titulo"],
    ["sin contenido", { titulo: "t" }, "contenido"],
    ["contenido en blanco", { titulo: "t", contenido: " " }, "contenido"],
    ["latitud fuera de rango", { titulo: "t", contenido: "x", latitud: 91, longitud: 0 }, "latitud"],
    ["longitud fuera de rango", { titulo: "t", contenido: "x", latitud: 0, longitud: 181 }, "longitud"],
    ["latitud como texto", { titulo: "t", contenido: "x", latitud: "10", longitud: 10 }, "latitud"],
    ["solo latitud", { titulo: "t", contenido: "x", latitud: 10 }, "ubicacion"],
    ["solo longitud", { titulo: "t", contenido: "x", longitud: 10 }, "ubicacion"],
  ];
  for (const [nombre, json, campo] of invalidos) {
    test(`rechaza con 422: ${nombre}`, async () => {
      const r = await api("/api/notas", { metodo: "POST", sesion: ana, json });
      assert.equal(r.estado, 422);
      assert.equal(r.json.error.codigo, "validacion");
      assert.equal(typeof r.json.error.mensaje, "string");
      assert.ok(Array.isArray(r.json.error.campos[campo]), `falta campos.${campo}: ${r.texto}`);
    });
  }

  test("un cuerpo que no es un objeto se rechaza con 422", async () => {
    for (const json of [[], "texto", 5, null]) {
      const r = await api("/api/notas", { metodo: "POST", sesion: ana, json });
      assert.equal(r.estado, 422, `cuerpo ${JSON.stringify(json)}`);
      assert.equal(r.json.error.codigo, "validacion");
    }
  });

  test("sin Content-Type JSON responde 415", async () => {
    for (const tipo of [null, "text/plain", "application/x-www-form-urlencoded"]) {
      const r = await api("/api/notas", {
        metodo: "POST", sesion: ana, cuerpo: '{"titulo":"t","contenido":"x"}', tipo,
      });
      assert.equal(r.estado, 415, `tipo ${tipo}`);
      assert.equal(r.json.error.codigo, "tipo_no_soportado");
    }
  });

  test("acepta application/json con charset", async () => {
    const r = await api("/api/notas", {
      metodo: "POST", sesion: ana, cuerpo: '{"titulo":"Con charset","contenido":"x"}',
      tipo: "application/json; charset=utf-8",
    });
    assert.equal(r.estado, 201);
  });

  test("JSON mal formado o cuerpo vacío responde 400", async () => {
    for (const cuerpo of ["{titulo:", "", "   "]) {
      const r = await api("/api/notas", { metodo: "POST", sesion: ana, cuerpo });
      assert.equal(r.estado, 400, `cuerpo ${JSON.stringify(cuerpo)}`);
      assert.equal(r.json.error.codigo, "json_invalido");
    }
  });

  test("un cuerpo de más de 256 KiB responde 413", async () => {
    const r = await api("/api/notas", {
      metodo: "POST", sesion: ana,
      json: { titulo: "grande", contenido: "x".repeat(300 * 1024) },
    });
    assert.equal(r.estado, 413);
    assert.equal(r.json.error.codigo, "cuerpo_demasiado_grande");
  });
});

describe("listar y buscar (GET /api/notas)", () => {
  before(async () => {
    await crear(ana, { titulo: "Café con leche", contenido: "desayuno" });
    await crear(ana, { titulo: "Reunión 100% lista", contenido: "preparar" });
    await crear(ana, { titulo: "snake_case", contenido: "nombres" });
    await crear(ana, { titulo: "snakeXcase", contenido: "otro" });
    await crear(luis, { titulo: "Café secreto de Luis", contenido: "solo Luis" });
  });

  const titulos = (r: { json: Cuerpo }) => r.json.notas.map((n) => n.titulo).sort();

  test("lista solo las notas propias, con total y sin guardarse en caché", async () => {
    const r = await api("/api/notas", { sesion: ana });
    assert.equal(r.estado, 200);
    assert.equal(r.json.total, r.json.notas.length);
    assert.ok(!titulos(r).includes("Café secreto de Luis"));
    assert.match(r.cabeceras.get("cache-control") ?? "", /no-store/);
    assert.match(r.cabeceras.get("content-type") ?? "", /application\/json/);
    for (const n of r.json.notas) {
      assert.ok(!("usuarioId" in n) && !("archivada" in n));
    }
  });

  test("?q= no distingue mayúsculas ni acentos", async () => {
    for (const q of ["cafe", "CAFÉ", "café"]) {
      const r = await api(`/api/notas?q=${encodeURIComponent(q)}`, { sesion: ana });
      assert.deepEqual(titulos(r), ["Café con leche"], `q=${q}`);
    }
  });

  test("?q= trata % y _ como texto literal", async () => {
    const pct = await api(`/api/notas?q=${encodeURIComponent("%")}`, { sesion: ana });
    assert.deepEqual(titulos(pct), ["Reunión 100% lista"]);
    const guion = await api(`/api/notas?q=${encodeURIComponent("_")}`, { sesion: ana });
    assert.deepEqual(titulos(guion), ["snake_case"]);
  });

  test("?q= nunca devuelve notas de otro usuario", async () => {
    const r = await api("/api/notas?q=secreto", { sesion: ana });
    assert.equal(r.json.total, 0);
    const deLuis = await api("/api/notas?q=secreto", { sesion: luis });
    assert.equal(deLuis.json.total, 1);
  });
});

describe("una nota (GET/PATCH/DELETE /api/notas/:id)", () => {
  test("GET devuelve la nota propia", async () => {
    const nota = await crear(ana, { titulo: "Individual", contenido: "x" });
    const r = await api(`/api/notas/${nota.id}`, { sesion: ana });
    assert.equal(r.estado, 200);
    assert.equal(r.json.nota.titulo, "Individual");
  });

  const idsRaros = ["abc", "0", "-1", "1.5", "01", "1e3", "99999999999", "2147483648", "%20"];
  for (const id of idsRaros) {
    test(`un id como "${id}" responde 404 en los tres métodos (nunca 500)`, async () => {
      for (const metodo of ["GET", "PATCH", "DELETE"]) {
        const r = await api(`/api/notas/${id}`, { metodo, sesion: ana, json: { titulo: "x" } });
        assert.equal(r.estado, 404, `${metodo} /api/notas/${id}: ${r.texto}`);
        assert.equal(r.json.error.codigo, "no_encontrada");
      }
    });
  }

  test("una nota de otro usuario es un 404 en GET, PATCH y DELETE, y no se modifica", async () => {
    const nota = await crear(ana, { titulo: "Solo de Ana", contenido: "privada" });
    const ruta = `/api/notas/${nota.id}`;

    assert.equal((await api(ruta, { sesion: luis })).estado, 404);
    const patch = await api(ruta, { metodo: "PATCH", sesion: luis, json: { titulo: "Hackeada" } });
    assert.equal(patch.estado, 404);
    assert.equal(patch.json.error.codigo, "no_encontrada");
    assert.equal((await api(ruta, { metodo: "DELETE", sesion: luis })).estado, 404);

    const intacta = await api(ruta, { sesion: ana });
    assert.equal(intacta.estado, 200, "la nota debe seguir existiendo");
    assert.equal(intacta.json.nota.titulo, "Solo de Ana");
    assert.equal(intacta.json.nota.contenido, "privada");
  });

  test("PATCH cambia solo los campos enviados y conserva la fecha", async () => {
    const nota = await crear(ana, { titulo: "Antes", contenido: "Contenido original" });
    const antes = await api(`/api/notas/${nota.id}`, { sesion: ana });
    const r = await api(`/api/notas/${nota.id}`, {
      metodo: "PATCH", sesion: ana, json: { titulo: "Después" },
    });
    assert.equal(r.estado, 200);
    assert.equal(r.json.nota.titulo, "Después");
    assert.equal(r.json.nota.contenido, "Contenido original");
    assert.equal(r.json.nota.creadaEn, antes.json.nota.creadaEn);
    const leida = await api(`/api/notas/${nota.id}`, { sesion: ana });
    assert.equal(leida.json.nota.titulo, "Después", "el cambio debe estar guardado");
  });

  test("PATCH pone y quita la ubicación", async () => {
    const nota = await crear(ana, { titulo: "Ubicable", contenido: "x" });
    const ruta = `/api/notas/${nota.id}`;
    const con = await api(ruta, { metodo: "PATCH", sesion: ana, json: { latitud: 10, longitud: 20 } });
    assert.deepEqual([con.json.nota.latitud, con.json.nota.longitud], [10, 20]);
    const sin = await api(ruta, { metodo: "PATCH", sesion: ana, json: { latitud: null, longitud: null } });
    assert.deepEqual([sin.json.nota.latitud, sin.json.nota.longitud], [null, null]);
    const leida = await api(ruta, { sesion: ana });
    assert.deepEqual([leida.json.nota.latitud, leida.json.nota.longitud], [null, null]);
  });

  const parchesInvalidos: [string, unknown, string][] = [
    ["vacío", {}, "cuerpo"],
    ["sin campos reconocidos", { id: 5, usuarioId: 1 }, "cuerpo"],
    ["título en blanco", { titulo: "  " }, "titulo"],
    ["título que no es texto", { titulo: 5 }, "titulo"],
    ["solo la latitud en una nota sin ubicación", { latitud: 10 }, "ubicacion"],
    ["latitud fuera de rango", { latitud: 95, longitud: 0 }, "latitud"],
  ];
  for (const [nombre, json, campo] of parchesInvalidos) {
    test(`PATCH rechaza con 422: ${nombre}`, async () => {
      const nota = await crear(ana, { titulo: "Para parchear", contenido: "x" });
      const r = await api(`/api/notas/${nota.id}`, { metodo: "PATCH", sesion: ana, json });
      assert.equal(r.estado, 422);
      assert.ok(Array.isArray(r.json.error.campos[campo]), `falta campos.${campo}: ${r.texto}`);
      const intacta = await api(`/api/notas/${nota.id}`, { sesion: ana });
      assert.equal(intacta.json.nota.titulo, "Para parchear", "no debe cambiar nada");
    });
  }

  test("PATCH con un arreglo, JSON roto o sin Content-Type JSON", async () => {
    const nota = await crear(ana, { titulo: "Parche malo", contenido: "x" });
    const ruta = `/api/notas/${nota.id}`;
    assert.equal((await api(ruta, { metodo: "PATCH", sesion: ana, json: [] })).estado, 422);
    assert.equal((await api(ruta, { metodo: "PATCH", sesion: ana, cuerpo: "{" })).estado, 400);
    assert.equal(
      (await api(ruta, { metodo: "PATCH", sesion: ana, cuerpo: '{"titulo":"x"}', tipo: "text/plain" })).estado,
      415,
    );
  });

  test("DELETE responde 204 sin cuerpo y luego la nota ya no existe", async () => {
    const nota = await crear(ana, { titulo: "Borrable", contenido: "x" });
    const ruta = `/api/notas/${nota.id}`;
    const r = await api(ruta, { metodo: "DELETE", sesion: ana });
    assert.equal(r.estado, 204);
    assert.equal(r.texto, "");
    assert.equal((await api(ruta, { sesion: ana })).estado, 404);
    assert.equal((await api(ruta, { metodo: "DELETE", sesion: ana })).estado, 404);
  });
});

describe("sesión con token (app móvil): /api/sesion", () => {
  const CLAVE = "clave-movil-123";
  // Hash producido por la implementación anterior (formato "sal:hash") para "clave-vieja-123"
  const HASH_ANTIGUO =
    "635efdd62929cc28533ece30503681a0:4aaf045d017357d5103ef30dbe8d9fc26b8631aee01898e1fbe646f7a6614d51033f44b4a03c88c40796e7e164eb29577670fdc22c9bfe1f4939bdf6c583b365";
  let correo = "";
  let idUsuario = 0;
  let ipSeq = 0;

  // IP de prueba distinta en cada llamada: el límite de intentos es por correo + IP
  const nuevaIp = () => `203.0.113.${(ipSeq = (ipSeq % 250) + 1)}`;

  async function iniciarSesion(c: string, clave: string, ip = nuevaIp()) {
    huellasUsadas.push(huellaIntento(c, ip));
    return api("/api/sesion", {
      metodo: "POST",
      json: { correo: c, clave },
      cabeceras: { "x-forwarded-for": ip },
    });
  }

  const conToken = (token: string) => ({ authorization: `Bearer ${token}` });
  const sha256 = (t: string) => createHash("sha256").update(t).digest("hex");

  type Inicio = {
    token: string;
    tipo: string;
    expiraEn: string;
    usuario: { id: number; nombre: string; correo: string };
  };
  async function obtenerToken(): Promise<string> {
    const r = await iniciarSesion(correo, CLAVE);
    assert.equal(r.estado, 200, r.texto);
    return (r.json as unknown as Inicio).token;
  }

  before(async () => {
    correo = `movil-${sufijo}@test.invalid`;
    const [u] = await db
      .insert(usuarios)
      .values({ nombre: "Movil", correo, claveHash: await hashearClave(CLAVE) })
      .returning({ id: usuarios.id });
    idUsuario = u.id;
    usuariosExtra.push(u.id);
  });

  test("el login devuelve un token, la caducidad y el usuario, y no pone cookie", async () => {
    const r = await iniciarSesion(correo, CLAVE);
    assert.equal(r.estado, 200);
    const cuerpo = r.json as unknown as Inicio;
    assert.match(cuerpo.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(cuerpo.tipo, "Bearer");
    assert.deepEqual(cuerpo.usuario, { id: idUsuario, nombre: "Movil", correo });
    const dias = (Date.parse(cuerpo.expiraEn) - Date.now()) / 86_400_000;
    assert.ok(dias > 6.9 && dias < 7.1, `caduca en ${dias} días`);
    assert.equal(r.cabeceras.get("set-cookie"), null, "no debe crear cookie");
    assert.match(r.cabeceras.get("cache-control") ?? "", /no-store/);
    assert.ok(!r.texto.includes(CLAVE) && !/hash/i.test(r.texto), "no devuelve la clave ni su hash");
  });

  test("en la base solo se guarda el hash SHA-256 del token, nunca el token", async () => {
    const token = await obtenerToken();
    const [guardada] = await db.select().from(sesiones).where(eq(sesiones.id, sha256(token)));
    assert.ok(guardada, "debe existir la fila con el hash del token");
    assert.equal(guardada.usuarioId, idUsuario);
    const [enClaro] = await db.select().from(sesiones).where(eq(sesiones.id, token));
    assert.equal(enClaro, undefined, "el token en claro no debe estar en la base");
  });

  test("el token sirve en todos los endpoints de notas (crear, listar, ver, cambiar, borrar)", async () => {
    const token = await obtenerToken();
    const h = conToken(token);
    const creada = await api("/api/notas", {
      metodo: "POST", cabeceras: h, json: { titulo: "Desde el móvil", contenido: "token" },
    });
    assert.equal(creada.estado, 201, creada.texto);
    const id = creada.json.nota.id;
    assert.equal((await api("/api/notas", { cabeceras: h })).json.total >= 1, true);
    assert.equal((await api(`/api/notas/${id}`, { cabeceras: h })).estado, 200);
    const cambiada = await api(`/api/notas/${id}`, {
      metodo: "PATCH", cabeceras: h, json: { titulo: "Cambiada" },
    });
    assert.equal(cambiada.json.nota.titulo, "Cambiada");
    assert.equal((await api(`/api/notas/${id}`, { metodo: "DELETE", cabeceras: h })).estado, 204);
    assert.equal((await api(`/api/notas/${id}`, { cabeceras: h })).estado, 404);
  });

  test("con token cada usuario ve solo sus notas (no las de Ana)", async () => {
    const deAna = await crear(ana, { titulo: "Solo de Ana (token)", contenido: "privada" });
    const h = conToken(await obtenerToken());
    assert.equal((await api(`/api/notas/${deAna.id}`, { cabeceras: h })).estado, 404);
    const lista = await api("/api/notas?q=Solo%20de%20Ana", { cabeceras: h });
    assert.equal(lista.json.total, 0);
  });

  test("el esquema Bearer no distingue mayúsculas", async () => {
    const token = await obtenerToken();
    const r = await api("/api/notas", { cabeceras: { authorization: `bearer ${token}` } });
    assert.equal(r.estado, 200);
  });

  test("credenciales incorrectas y correo inexistente dan exactamente la misma respuesta (401)", async () => {
    const mala = await iniciarSesion(correo, "clave-equivocada");
    const inexistente = await iniciarSesion(`nadie-${sufijo}@test.invalid`, "clave-equivocada");
    assert.equal(mala.estado, 401);
    assert.equal(inexistente.estado, 401);
    assert.equal(mala.json.error.codigo, "credenciales_invalidas");
    assert.deepEqual(mala.json, inexistente.json, "no debe revelar si el correo existe");
    assert.ok(!("token" in mala.json));
  });

  const loginsInvalidos: [string, unknown][] = [
    ["sin correo", { clave: "x" }],
    ["sin clave", { correo: "a@b.co" }],
    ["correo mal formado", { correo: "no-es-correo", clave: "x" }],
    ["clave que no es texto", { correo: "a@b.co", clave: 123 }],
    ["clave vacía", { correo: "a@b.co", clave: "" }],
  ];
  for (const [nombre, json] of loginsInvalidos) {
    test(`login rechaza con 422: ${nombre}`, async () => {
      const r = await api("/api/sesion", { metodo: "POST", json });
      assert.equal(r.estado, 422);
      assert.equal(r.json.error.codigo, "validacion");
    });
  }

  test("login con cuerpo que no es objeto (422) o sin Content-Type JSON (415)", async () => {
    assert.equal((await api("/api/sesion", { metodo: "POST", json: [] })).estado, 422);
    const r = await api("/api/sesion", {
      metodo: "POST", cuerpo: `{"correo":"${correo}","clave":"${CLAVE}"}`, tipo: "text/plain",
    });
    assert.equal(r.estado, 415);
  });

  test("tras 5 intentos fallidos el login se bloquea con 429 y Retry-After, incluso con la clave correcta", async () => {
    const ip = nuevaIp();
    for (let i = 0; i < 5; i++) {
      assert.equal((await iniciarSesion(correo, "mala", ip)).estado, 401, `intento ${i + 1}`);
    }
    const bloqueado = await iniciarSesion(correo, CLAVE, ip);
    assert.equal(bloqueado.estado, 429);
    assert.equal(bloqueado.json.error.codigo, "demasiados_intentos");
    assert.equal(bloqueado.cabeceras.get("retry-after"), "900");
    assert.ok(!("token" in bloqueado.json));
    // El límite es por correo + IP: otra IP no está bloqueada
    assert.equal((await iniciarSesion(correo, CLAVE, nuevaIp())).estado, 200);
  });

  test("un login correcto reinicia el contador de fallos", async () => {
    const ip = nuevaIp();
    for (let i = 0; i < 4; i++) await iniciarSesion(correo, "mala", ip);
    assert.equal((await iniciarSesion(correo, CLAVE, ip)).estado, 200);
    for (let i = 0; i < 4; i++) {
      assert.equal((await iniciarSesion(correo, "mala", ip)).estado, 401);
    }
  });

  test("un login correcto con hash antiguo (sal:hash) lo actualiza al formato v2", async () => {
    const correoViejo = `viejo-${sufijo}@test.invalid`;
    const [u] = await db
      .insert(usuarios)
      .values({ nombre: "Viejo", correo: correoViejo, claveHash: HASH_ANTIGUO })
      .returning({ id: usuarios.id });
    usuariosExtra.push(u.id);
    const r = await iniciarSesion(correoViejo, "clave-vieja-123");
    assert.equal(r.estado, 200, r.texto);
    const [fila] = await db.select({ h: usuarios.claveHash }).from(usuarios).where(eq(usuarios.id, u.id));
    assert.match(fila.h, /^v2\$131072\$8\$1\$/);
  });

  const cabecerasInvalidas: [string, string][] = [
    ["token inventado", `Bearer ${"a".repeat(43)}`],
    ["token demasiado corto", "Bearer abc"],
    ["sin token", "Bearer"],
    ["esquema Basic", `Basic ${"a".repeat(43)}`],
    ["token con caracteres no permitidos", `Bearer ${"a".repeat(42)}!`],
    ["token seguido de texto", `Bearer ${"a".repeat(43)} extra`],
    ["vacía", ""],
  ];
  for (const [nombre, valor] of cabecerasInvalidas) {
    test(`Authorization inválida responde 401: ${nombre}`, async () => {
      const r = await api("/api/notas", { cabeceras: { authorization: valor } });
      assert.equal(r.estado, 401);
      assert.equal(r.json.error.codigo, "no_autenticado");
    });
  }

  test("una cabecera Authorization inválida NO cae a la cookie, aunque la cookie sea válida", async () => {
    const invalidas: [string, string][] = [
      ["bien formada pero desconocida", `Bearer ${"a".repeat(43)}`],
      ["token demasiado corto (mal formada)", "Bearer abc"],
      ["esquema distinto", `Basic ${"a".repeat(43)}`],
      ["sin token", "Bearer"],
      ["vacía", ""],
    ];
    for (const [nombre, valor] of invalidas) {
      const r = await api("/api/notas", { sesion: ana, cabeceras: { authorization: valor } });
      assert.equal(r.estado, 401, `Authorization ${nombre}: "${valor}"`);
    }
    // Sin cabecera, la misma cookie sí funciona
    assert.equal((await api("/api/notas", { sesion: ana })).estado, 200);
  });

  test("con cabecera Bearer válida se usa ese usuario, no el de la cookie", async () => {
    const h = conToken(await obtenerToken());
    const creada = await api("/api/notas", {
      metodo: "POST", sesion: ana, cabeceras: h, json: { titulo: "Quién soy", contenido: "x" },
    });
    assert.equal(creada.estado, 201);
    const deAna = await api("/api/notas?q=Qui%C3%A9n%20soy", { sesion: ana });
    assert.equal(deAna.json.total, 0, "la nota no debe ser de Ana");
    const delToken = await api("/api/notas?q=Qui%C3%A9n%20soy", { cabeceras: h });
    assert.equal(delToken.json.total, 1);
  });

  test("un token vencido responde 401", async () => {
    const token = randomBytes(32).toString("base64url");
    await db.insert(sesiones).values({
      id: sha256(token),
      usuarioId: idUsuario,
      expiraEn: sql`now() - interval '1 minute'`,
    });
    const r = await api("/api/notas", { cabeceras: conToken(token) });
    assert.equal(r.estado, 401);
  });

  test("GET /api/sesion devuelve el usuario con token o cookie, y 401 sin sesión", async () => {
    const token = await obtenerToken();
    const conTokenR = await api("/api/sesion", { cabeceras: conToken(token) });
    assert.equal(conTokenR.estado, 200);
    assert.equal(conTokenR.json.usuario.correo, correo);
    const conCookie = await api("/api/sesion", { sesion: ana });
    assert.equal(conCookie.estado, 200);
    assert.equal((await api("/api/sesion")).estado, 401);
  });

  test("DELETE /api/sesion cierra solo ese token: después deja de servir y no afecta a otro", async () => {
    const t1 = await obtenerToken();
    const t2 = await obtenerToken();
    assert.notEqual(t1, t2);
    assert.equal((await api("/api/sesion", { metodo: "DELETE", cabeceras: conToken(t1) })).estado, 204);
    assert.equal((await api("/api/notas", { cabeceras: conToken(t1) })).estado, 401, "t1 ya no sirve");
    assert.equal((await api("/api/sesion", { metodo: "DELETE", cabeceras: conToken(t1) })).estado, 401, "segundo cierre");
    assert.equal((await api("/api/notas", { cabeceras: conToken(t2) })).estado, 200, "t2 sigue sirviendo");
  });

  test("DELETE /api/sesion exige el token Bearer: la cookie sola no cierra nada", async () => {
    const r = await api("/api/sesion", { metodo: "DELETE", sesion: ana });
    assert.equal(r.estado, 401);
    assert.equal((await api("/api/notas", { sesion: ana })).estado, 200, "la cookie de Ana sigue válida");
  });

  test("métodos no admitidos en /api/sesion responden 405", async () => {
    assert.equal((await api("/api/sesion", { metodo: "PUT", json: {} })).estado, 405);
    assert.equal((await api("/api/sesion", { metodo: "PATCH", json: {} })).estado, 405);
  });
});

describe("métodos no permitidos", () => {
  test("PUT y DELETE sobre la colección responden 405", async () => {
    assert.equal((await api("/api/notas", { metodo: "PUT", sesion: ana, json: {} })).estado, 405);
    assert.equal((await api("/api/notas", { metodo: "DELETE", sesion: ana })).estado, 405);
  });
  test("POST y PUT sobre una nota responden 405", async () => {
    assert.equal((await api("/api/notas/1", { metodo: "POST", sesion: ana, json: {} })).estado, 405);
    assert.equal((await api("/api/notas/1", { metodo: "PUT", sesion: ana, json: {} })).estado, 405);
  });
});
