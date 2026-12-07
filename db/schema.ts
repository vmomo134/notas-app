import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

export const usuarios = pgTable("usuarios", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  nombre: varchar({ length: 100 }).notNull(),
  correo: varchar({ length: 255 }).notNull().unique(),
  // scrypt: "sal:hash" en hexadecimal. Nunca se guarda la contraseña.
  claveHash: text("clave_hash").notNull(),
  creadoEn: timestamp("creado_en", { withTimezone: true }).defaultNow().notNull(),
});

export const sesiones = pgTable("sesiones", {
  // SHA-256 del token de la cookie: si se filtra la base, los tokens no sirven.
  id: text().primaryKey(),
  usuarioId: integer("usuario_id")
    .notNull()
    .references(() => usuarios.id, { onDelete: "cascade" }),
  expiraEn: timestamp("expira_en", { withTimezone: true }).notNull(),
});

export const notas = pgTable(
  "notas",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    titulo: varchar({ length: 255 }).notNull(),
    contenido: text().notNull(),
    creadaEn: timestamp("creada_en", { withTimezone: true }).defaultNow().notNull(),
    archivada: boolean().notNull().default(false),
    // Ubicación opcional (geolocalización del navegador)
    latitud: doublePrecision(),
    longitud: doublePrecision(),
    // Cada nota pertenece a un usuario: nadie más puede verla ni modificarla.
    usuarioId: integer("usuario_id")
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
  },
  (t) => [index("notas_usuario_id_idx").on(t.usuarioId)],
);