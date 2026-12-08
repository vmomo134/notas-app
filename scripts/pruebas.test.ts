// Pruebas automáticas con el ejecutor de Node (node:test), sin dependencias nuevas.
// Se ejecutan con:  npm test
//
// Usan la base de DATABASE_URL (.env) y la extensión unaccent. Crean usuarios
// temporales con correos únicos (@test.invalid) y los borran al terminar, así
// que no tocan los datos de demostración.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { intentosLogin, usuarios } from "@/db/schema";
import { hashearClave, necesitaRehash, verificarClave } from "@/lib/clave";
import {
  MAX_FALLOS,
  estaBloqueado,
  huellaIntento,
  limpiarFallos,
  registrarFallo,
} from "@/lib/intentos";
import {
  actualizarNota,
  borrarNota,
  crearNota,
  obtenerNota,
  obtenerNotas,
} from "@/lib/notas";

const sufijo = randomBytes(4).toString("hex");
let idA = 0;
let idB = 0;
const huellasUsadas: string[] = [];

async function crearUsuario(nombre: string): Promise<number> {
  const [u] = await db
    .insert(usuarios)
    .values({
      nombre,
      correo: `${nombre}-${sufijo}@test.invalid`,
      claveHash: "no-se-usa",
    })
    .returning({ id: usuarios.id });
  return u.id;
}

function titulos(lista: { titulo: string }[]): string[] {
  return lista.map((n) => n.titulo).sort();
}

before(async () => {
  idA = await crearUsuario("a");
  idB = await crearUsuario("b");
});

after(async () => {
  // Las notas se borran en cascada al borrar el usuario
  await db.delete(usuarios).where(inArray(usuarios.id, [idA, idB]));
  if (huellasUsadas.length > 0) {
    await db.delete(intentosLogin).where(inArray(intentosLogin.huella, huellasUsadas));
  }
  await db.$client.end();
});

describe("aislamiento entre usuarios", () => {
  test("un usuario no puede ver, editar ni borrar las notas de otro", async () => {
    await crearNota(idA, { titulo: "Secreta de A", contenido: "solo para A" });
    const [nota] = await obtenerNotas(idA, "Secreta de A");
    assert.ok(nota, "A debe ver su propia nota");

    assert.deepEqual(await obtenerNotas(idB), [], "B no debe listar la nota de A");
    assert.deepEqual(await obtenerNotas(idB, "Secreta"), [], "B no debe encontrarla buscando");
    assert.equal(await obtenerNota(idB, nota.id), undefined, "B no debe leerla por id");

    const editada = await actualizarNota(idB, nota.id, {
      titulo: "Hackeada",
      contenido: "cambiada por B",
    });
    assert.equal(editada, false, "B no debe poder editarla");
    assert.equal(await borrarNota(idB, nota.id), false, "B no debe poder borrarla");

    const intacta = await obtenerNota(idA, nota.id);
    assert.equal(intacta?.titulo, "Secreta de A");
    assert.equal(intacta?.contenido, "solo para A");
  });

  test("la búsqueda de un usuario nunca devuelve notas de otro", async () => {
    await crearNota(idB, { titulo: "Café secreto de B", contenido: "solo para B" });
    const deA = await obtenerNotas(idA, "cafe");
    assert.ok(deA.every((n) => n.usuarioId === idA));
    assert.ok(!titulos(deA).includes("Café secreto de B"));
  });
});

describe("ids de nota inválidos", () => {
  test("un id fuera de rango o que no es entero positivo es 'no encontrada', no un error de base de datos", async () => {
    // 2147483647 es el máximo del integer de PostgreSQL; más allá la consulta fallaba
    for (const id of [0, -1, 1.5, Number.NaN, 2147483648, 99999999999, Number.MAX_SAFE_INTEGER]) {
      assert.equal(await obtenerNota(idA, id), undefined, `id ${id}`);
    }
  });

  test("el id máximo válido se consulta sin error", async () => {
    assert.equal(await obtenerNota(idA, 2147483647), undefined);
  });
});

describe("búsqueda", () => {
  before(async () => {
    const lista = [
      { titulo: "Café con leche", contenido: "desayuno" },
      { titulo: "CAFÉ FUERTE", contenido: "doble" },
      { titulo: "Reunión 100% lista", contenido: "preparar" },
      { titulo: "snake_case", contenido: "nombres" },
      { titulo: "snakeXcase", contenido: "otro" },
      { titulo: "Ruta", contenido: "C:\\datos\\notas" },
      { titulo: "Cita", contenido: "Médico a las 5" },
      { titulo: "Cumpleaños del niño", contenido: "regalo" },
    ];
    for (const n of lista) await crearNota(idA, n);
  });

  test("sin acentos ni mayúsculas: cafe, CAFE, café y CAFÉ encuentran Café", async () => {
    const esperado = ["CAFÉ FUERTE", "Café con leche"];
    for (const q of ["cafe", "CAFE", "café", "CAFÉ", "  cafe  "]) {
      assert.deepEqual(titulos(await obtenerNotas(idA, q)), esperado, `q=${q}`);
    }
  });

  test("también busca en el contenido y sin acentos", async () => {
    assert.deepEqual(titulos(await obtenerNotas(idA, "medico")), ["Cita"]);
    assert.deepEqual(titulos(await obtenerNotas(idA, "MÉDICO")), ["Cita"]);
  });

  test("la ñ se trata como n (nino encuentra niño)", async () => {
    assert.deepEqual(titulos(await obtenerNotas(idA, "nino")), ["Cumpleaños del niño"]);
    assert.deepEqual(titulos(await obtenerNotas(idA, "cumpleanos")), ["Cumpleaños del niño"]);
  });

  test("% se busca como texto literal, no como comodín", async () => {
    assert.deepEqual(titulos(await obtenerNotas(idA, "%")), ["Reunión 100% lista"]);
    assert.deepEqual(titulos(await obtenerNotas(idA, "100%")), ["Reunión 100% lista"]);
  });

  test("_ se busca como texto literal, no como un carácter cualquiera", async () => {
    assert.deepEqual(titulos(await obtenerNotas(idA, "_")), ["snake_case"]);
    assert.deepEqual(titulos(await obtenerNotas(idA, "snake_case")), ["snake_case"]);
  });

  test("la barra invertida se busca como texto literal", async () => {
    assert.deepEqual(titulos(await obtenerNotas(idA, "\\")), ["Ruta"]);
    assert.deepEqual(titulos(await obtenerNotas(idA, "C:\\datos")), ["Ruta"]);
  });

  test("una búsqueda vacía o de espacios devuelve todas las notas del usuario", async () => {
    const todas = await obtenerNotas(idA);
    assert.ok(todas.length >= 9);
    assert.equal((await obtenerNotas(idA, "   ")).length, todas.length);
  });

  test("una búsqueda sin coincidencias devuelve una lista vacía", async () => {
    assert.deepEqual(await obtenerNotas(idA, "zzz-no-existe"), []);
  });
});

describe("contraseñas", () => {
  // Hash producido por la implementación anterior (etapas 6c a 9) para "clave-vieja-123"
  const antiguo =
    "635efdd62929cc28533ece30503681a0:4aaf045d017357d5103ef30dbe8d9fc26b8631aee01898e1fbe646f7a6614d51033f44b4a03c88c40796e7e164eb29577670fdc22c9bfe1f4939bdf6c583b365";

  test("un hash nuevo usa el formato v2 con N=2^17, r=8, p=1", async () => {
    const hash = await hashearClave("mi-clave-segura");
    assert.match(hash, /^v2\$131072\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    assert.equal(necesitaRehash(hash), false);
  });

  test("un hash nuevo verifica la clave correcta y rechaza una incorrecta", async () => {
    const hash = await hashearClave("mi-clave-segura");
    assert.equal(await verificarClave("mi-clave-segura", hash), true);
    assert.equal(await verificarClave("otra-clave", hash), false);
    assert.equal(await verificarClave("", hash), false);
  });

  test("dos hashes de la misma clave son distintos (sal aleatoria)", async () => {
    assert.notEqual(await hashearClave("repetida"), await hashearClave("repetida"));
  });

  test("un hash en el formato anterior sal:hash sigue siendo válido", async () => {
    assert.equal(await verificarClave("clave-vieja-123", antiguo), true);
    assert.equal(await verificarClave("clave-vieja-124", antiguo), false);
  });

  test("solo el formato anterior pide volver a guardar el hash", () => {
    assert.equal(necesitaRehash(antiguo), true);
  });

  test("valores guardados mal formados se rechazan sin lanzar errores", async () => {
    const malos = [
      "",
      "abc",
      "a:b:c",
      "zz:zz",
      "v2$131072$8$1$aa",
      "v2$131072$8$1$zz$zz",
      "v2$100$8$1$aabb$ccdd", // N no es potencia de 2
      "v2$1073741824$8$1$aabb$ccdd", // N enorme: no debe reservar memoria
      "v2$131072$8$1$aabb$ccdd$extra",
    ];
    for (const malo of malos) {
      assert.equal(await verificarClave("x", malo), false, `valor: ${malo}`);
      assert.equal(necesitaRehash(malo), false, `valor: ${malo}`);
    }
  });
});

describe("límite de intentos de inicio de sesión", () => {
  function nuevaHuella(ip = "10.0.0.1"): string {
    const h = huellaIntento(`limite-${sufijo}-${randomBytes(3).toString("hex")}@test.invalid`, ip);
    huellasUsadas.push(h);
    return h;
  }

  test("se bloquea al llegar al máximo de fallos, no antes", async () => {
    const huella = nuevaHuella();
    for (let i = 1; i < MAX_FALLOS; i++) {
      await registrarFallo(huella);
      assert.equal(await estaBloqueado(huella), false, `tras ${i} fallos`);
    }
    await registrarFallo(huella);
    assert.equal(await estaBloqueado(huella), true, `tras ${MAX_FALLOS} fallos`);
  });

  test("el bloqueo es por correo + IP: otra IP u otro correo no se ven afectados", async () => {
    const correo = `par-${sufijo}@test.invalid`;
    const bloqueada = huellaIntento(correo, "10.0.0.1");
    const otraIp = huellaIntento(correo, "10.0.0.2");
    const otroCorreo = huellaIntento(`otro-${sufijo}@test.invalid`, "10.0.0.1");
    huellasUsadas.push(bloqueada, otraIp, otroCorreo);

    for (let i = 0; i < MAX_FALLOS; i++) await registrarFallo(bloqueada);
    assert.equal(await estaBloqueado(bloqueada), true);
    assert.equal(await estaBloqueado(otraIp), false);
    assert.equal(await estaBloqueado(otroCorreo), false);
  });

  test("un inicio de sesión correcto reinicia el contador", async () => {
    const huella = nuevaHuella();
    for (let i = 0; i < MAX_FALLOS; i++) await registrarFallo(huella);
    assert.equal(await estaBloqueado(huella), true);
    await limpiarFallos(huella);
    assert.equal(await estaBloqueado(huella), false);
  });

  test("los fallos de hace más de 15 minutos no cuentan; los de hace menos, sí", async () => {
    const viejos = nuevaHuella();
    const recientes = nuevaHuella();
    await db.insert(intentosLogin).values(
      Array.from({ length: MAX_FALLOS }, () => ({
        huella: viejos,
        creadoEn: sql`now() - interval '16 minutes'`,
      })),
    );
    await db.insert(intentosLogin).values(
      Array.from({ length: MAX_FALLOS }, () => ({
        huella: recientes,
        creadoEn: sql`now() - interval '14 minutes'`,
      })),
    );
    assert.equal(await estaBloqueado(viejos), false);
    assert.equal(await estaBloqueado(recientes), true);
  });
});
