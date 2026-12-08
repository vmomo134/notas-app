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
import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { sesiones, usuarios } from "@/db/schema";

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
  error: { codigo: string; mensaje: string; campos: Record<string, string[]> };
};

type Opciones = {
  metodo?: string;
  sesion?: Sesion | string | null; // Sesion, cookie en texto, o null = sin cookie
  json?: unknown;
  cuerpo?: string;
  tipo?: string | null; // null = sin Content-Type
};

async function api(ruta: string, o: Opciones = {}) {
  const cabeceras: Record<string, string> = {};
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

after(async () => {
  // Sesiones y notas se borran en cascada con el usuario
  await db.delete(usuarios).where(inArray(usuarios.id, [ana.id, luis.id]));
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
