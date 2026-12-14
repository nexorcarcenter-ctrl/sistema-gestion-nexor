#!/usr/bin/env node
/**
 * Copia los DATOS de production a Dev. Nunca al revés.
 *
 *   node scripts/sync-db.js
 *
 * Lee PROD_DB_URL y TEST_DB_URL de .env.sync (en la raíz, fuera de git).
 * Usar las URL PÚBLICAS de Railway (DATABASE_PUBLIC_URL de cada Postgres):
 * las internas (*.railway.internal) solo andan dentro de Railway.
 *
 * Qué hace:
 *  1. Abre production en modo SOLO LECTURA: Postgres rechaza cualquier
 *     escritura en esa conexión, así que production no se puede tocar.
 *  2. Vacía las tablas de Dev y les copia las filas de production. La
 *     estructura de Dev no se toca: si Dev tiene columnas o tablas nuevas que
 *     production todavía no tiene, quedan como están.
 *  3. Corre las migraciones de server/migrations sobre Dev, como al arrancar
 *     el servidor, para completar lo que esas novedades necesiten.
 *  4. Desactiva en Dev a los usuarios que no sean admin (o los que no estén
 *     en DEV_USUARIOS_ACTIVOS), para que nadie cargue cosas en Dev creyendo
 *     que está en el sistema real.
 *
 * Lo que se haya probado en Dev se pierde: Dev queda igual a production.
 */
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { Client } = require("pg");

const RAIZ = path.join(__dirname, "..");
const LOTE = 1000;

function leerEnv() {
  const archivo = path.join(RAIZ, ".env.sync");
  if (!fs.existsSync(archivo)) salir("No se encontró .env.sync en la raíz del proyecto.");
  const env = {};
  for (const linea of fs.readFileSync(archivo, "utf8").split("\n")) {
    const m = linea.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

function salir(msg) {
  console.error("ERROR: " + msg);
  process.exit(1);
}

const sinClave = (url) => url.replace(/:\/\/([^:]+):[^@]*@/, "://$1:***@");
const id = (s) => '"' + s.replace(/"/g, '""') + '"';
const ssl = (url) => (/localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false });

async function confirmar(pregunta) {
  if (process.argv.includes("--si")) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const r = await new Promise((ok) => rl.question(pregunta, ok));
  rl.close();
  return /^s$/i.test(r.trim());
}

async function tablas(c) {
  const { rows } = await c.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
  );
  return rows.map((r) => r.table_name);
}

async function columnas(c, tabla) {
  const { rows } = await c.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND is_generated = 'NEVER'
     ORDER BY ordinal_position`,
    [tabla]
  );
  return rows.map((r) => r.column_name);
}

async function main() {
  const env = leerEnv();
  const prodUrl = env.PROD_DB_URL;
  const devUrl = env.TEST_DB_URL;
  if (!prodUrl || !devUrl) salir("Faltan PROD_DB_URL o TEST_DB_URL en .env.sync");
  if (prodUrl === devUrl) salir("PROD_DB_URL y TEST_DB_URL son la misma base. No se hace nada.");

  console.log("Origen  (production, solo lectura): " + sinClave(prodUrl));
  console.log("Destino (Dev, se SOBREESCRIBE):     " + sinClave(devUrl));
  if (!(await confirmar("¿Copiar los datos de production a Dev? (s/N): "))) return console.log("Cancelado.");

  const prod = new Client({ connectionString: prodUrl, ssl: ssl(prodUrl), options: "-c default_transaction_read_only=on" });
  const dev = new Client({ connectionString: devUrl, ssl: ssl(devUrl) });
  await prod.connect();
  await dev.connect();

  // Solo lectura también explícito, y verificado: si no quedó puesto, no se sigue
  await prod.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
  const { rows: [ro] } = await prod.query("SHOW default_transaction_read_only");
  if (ro.default_transaction_read_only !== "on") salir("No se pudo abrir production en solo lectura. No se hace nada.");

  // Si por error las dos URL apuntan a la misma base con distinto texto
  const firma = "SELECT system_identifier::text || '/' || current_database() AS f FROM pg_control_system()";
  const [fp, fd] = await Promise.all([prod.query(firma).catch(() => null), dev.query(firma).catch(() => null)]);
  if (fp && fd && fp.rows[0].f === fd.rows[0].f) salir("Las dos URL apuntan a la misma base. No se hace nada.");

  // Una foto consistente de production, en una transacción de solo lectura
  await prod.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const enProd = new Set(await tablas(prod));
  const enDev = await tablas(dev);
  const comunes = enDev.filter((t) => enProd.has(t));
  const soloProd = [...enProd].filter((t) => !enDev.includes(t));
  if (soloProd.length) console.log("Aviso: tablas de production que Dev no tiene (no se copian): " + soloProd.join(", "));

  await dev.query("BEGIN");
  // Sin chequeos de claves foráneas ni triggers mientras se carga: el orden
  // de las tablas deja de importar
  // (hoy no hay claves foráneas; si el usuario no tiene permiso, se sigue igual)
  await dev.query("SAVEPOINT rol");
  await dev.query("SET LOCAL session_replication_role = replica").catch(() => dev.query("ROLLBACK TO SAVEPOINT rol"));
  await dev.query(`TRUNCATE ${comunes.map(id).join(", ")} RESTART IDENTITY CASCADE`);

  for (const t of comunes) {
    const cp = new Set(await columnas(prod, t));
    const cols = (await columnas(dev, t)).filter((c) => cp.has(c));
    const lista = cols.map(id).join(", ");
    await prod.query(`DECLARE cur NO SCROLL CURSOR FOR SELECT ${lista} FROM ${id(t)}`);
    let total = 0;
    for (;;) {
      // Las fotos pesan ~100 KB cada una: de a 1000 serian 100 MB por consulta
      const { rows } = await prod.query(`FETCH ${t === "product_images" ? 50 : LOTE} FROM cur`);
      if (!rows.length) break;
      await dev.query(
        `INSERT INTO ${id(t)} (${lista}) SELECT ${lista} FROM json_populate_recordset(NULL::${id(t)}, $1)`,
        [JSON.stringify(rows)]
      );
      total += rows.length;
    }
    await prod.query("CLOSE cur");
    console.log(`  ${t}: ${total}`);
  }

  // Secuencias (columnas serial): que sigan desde el máximo copiado
  const { rows: seqs } = await dev.query(`
    SELECT s.relname AS seq, t.relname AS tabla, a.attname AS col
    FROM pg_class s
    JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a', 'i')
    JOIN pg_class t ON t.oid = d.refobjid
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
    JOIN pg_namespace n ON n.oid = s.relnamespace
    WHERE s.relkind = 'S' AND n.nspname = 'public'
  `);
  for (const s of seqs) {
    await dev.query(`SELECT setval('${id(s.seq)}', COALESCE((SELECT MAX(${id(s.col)}) FROM ${id(s.tabla)}), 0) + 1, false)`);
  }

  await dev.query("COMMIT");
  await prod.query("COMMIT");
  await prod.end();

  // Lo que Dev tenga de nuevo (columnas con datos a completar) se aplica igual
  // que cuando arranca el servidor
  const dir = path.join(RAIZ, "server", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    try {
      await dev.query(fs.readFileSync(path.join(dir, f), "utf8"));
    } catch (err) {
      console.log(`Aviso: migración ${f} en Dev: ${err.message}`);
    }
  }

  const activos = (env.DEV_USUARIOS_ACTIVOS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const { rows: apagados } = await dev.query(
    activos.length
      ? "UPDATE users SET is_active = false WHERE LOWER(username) <> ALL($1) AND is_active IS NOT FALSE RETURNING username"
      : "UPDATE users SET is_active = false WHERE role <> 'admin' AND is_active IS NOT FALSE RETURNING username",
    activos.length ? [activos] : []
  );
  const { rows: quedan } = await dev.query("SELECT username FROM users WHERE is_active IS NOT FALSE ORDER BY username");
  console.log(`Usuarios desactivados en Dev: ${apagados.length}. Pueden entrar a Dev: ${quedan.map((u) => u.username).join(", ") || "nadie"}`);

  await dev.end();
  console.log("✓ Listo. Dev tiene los datos de production.");
}

main().catch((err) => {
  console.error("ERROR: " + err.message);
  console.error("No se completó la copia. Production no se tocó (la conexión era de solo lectura).");
  process.exit(1);
});
