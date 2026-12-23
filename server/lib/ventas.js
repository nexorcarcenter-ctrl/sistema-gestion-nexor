const pool = require("../db");

/**
 * Piezas comunes a las ventas directas (de contado y a credito): numero de
 * venta, stock, formas de pago y transacciones.
 */

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Fecha de hoy en Uruguay: el servidor corre en UTC y despues de las 21 hs
// ya seria "mañana"
const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Montevideo" });

function fallar(status, mensaje, extra) {
  const err = new Error(mensaje);
  err.status = status;
  err.extra = extra;
  throw err;
}

async function enTransaccion(res, fn, etiqueta = "Ventas") {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await fn(client);
    await client.query("COMMIT");
    return r;
  } catch (err) {
    await client.query("ROLLBACK");
    if (!err.status) console.error(`${etiqueta} error:`, err);
    res.status(err.status || 500).json({ error: err.status ? err.message : "Error al guardar", ...(err.extra || {}) });
    return undefined;
  } finally {
    client.release();
  }
}

async function datosUsuario(req) {
  const { rows } = await pool.query("SELECT full_name FROM users WHERE id = $1", [req.user.id]);
  return { id: String(req.user.id), nombre: rows[0]?.full_name || req.user.username || "" };
}

// Mismo formato que sequence.js (V-000123), pero con lock: dos ventas a la
// vez no pueden salir con el mismo numero
async function siguienteNumeroVenta(client) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('sale_number'))");
  const { rows } = await client.query(`
    SELECT COALESCE(MAX(NULLIF(regexp_replace(sale_number, '^V-', ''), '')::int), 0) AS ultimo
    FROM sales WHERE sale_number ~ '^V-[0-9]+$'
  `);
  return `V-${String(Number(rows[0].ultimo) + 1).padStart(6, "0")}`;
}

// Valida los items que manda la pantalla. discount_pct es el descuento por
// volumen del producto (Punto de Venta): el total de la linea ya lo descuenta.
function leerItems(lista) {
  const items = (Array.isArray(lista) ? lista : []).map((i) => ({
    product_id: i.product_id ? String(i.product_id) : "",
    product_name: (i.product_name || "").trim(),
    sku: i.sku || "",
    quantity: Number(i.quantity),
    unit_price: redondear(i.unit_price),
    discount_pct: Number(i.discount_pct) || 0,
  }));
  if (!items.length) fallar(400, "Agregá al menos un producto");
  if (items.some((i) => !i.product_name)) fallar(400, "Hay un ítem sin descripción");
  if (items.some((i) => !Number.isInteger(i.quantity) || i.quantity <= 0)) fallar(400, "Las cantidades tienen que ser enteros mayores a cero");
  if (items.some((i) => i.unit_price < 0)) fallar(400, "Hay un precio negativo");
  if (items.some((i) => i.discount_pct < 0 || i.discount_pct >= 100)) fallar(400, "Hay un descuento inválido");
  return items.map((i) => {
    const linea = { ...i, total: redondear(i.quantity * i.unit_price * (1 - i.discount_pct / 100)) };
    if (!linea.discount_pct) delete linea.discount_pct;
    return linea;
  });
}

// Descuenta el stock de lo vendido, con el mismo registro que routes/stock.js
async function descontarStock(client, lineas, numero, motivo) {
  for (const i of lineas.filter((l) => l.product_id)) {
    const { rows } = await client.query("SELECT id, name, sku, stock_quantity FROM products WHERE id::text = $1 FOR UPDATE", [i.product_id]);
    const p = rows[0];
    if (!p) fallar(400, `El producto ${i.product_name} ya no existe`);
    const anterior = Number(p.stock_quantity) || 0;
    const nuevo = Math.max(0, anterior - i.quantity);
    await client.query("UPDATE products SET stock_quantity = $1, updated_at = NOW() WHERE id = $2", [nuevo, p.id]);
    await client.query(
      `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity, previous_stock, new_stock,
         reference_type, reference_number, reason, created_at, updated_at)
       VALUES ($1,$2,$3,'sale',$4,$5,$6,'sale',$7,$8,NOW(),NOW())`,
      [p.id, p.name, p.sku || "", nuevo - anterior, anterior, nuevo, numero, motivo]
    );
  }
}

// Una forma de pago de la base con su monto pasado a pesos
async function leerMedioDePago(client, pago) {
  const monto = redondear(pago.amount);
  if (!(monto > 0)) fallar(400, "Los montos tienen que ser mayores a cero");
  const { rows } = await client.query(
    "SELECT id, name, type, currency FROM payment_methods WHERE id::text = $1",
    [String(pago.method_id || "")]
  );
  const metodo = rows[0];
  if (!metodo) fallar(400, "Elegí la forma de pago");
  const moneda = metodo.currency === "USD" ? "USD" : "UYU";
  const tc = moneda === "USD" ? Number(pago.exchange_rate) : 1;
  if (!(tc > 0)) fallar(400, "Poné el tipo de cambio");
  return { metodo, moneda, tc, monto, enPesos: redondear(monto * tc) };
}

async function cajaAbierta(client, cajaId) {
  if (!cajaId) return null;
  const { rows } = await client.query("SELECT id FROM cash_registers WHERE id::text = $1 AND status = 'open'", [String(cajaId)]);
  return rows[0] ? String(rows[0].id) : null;
}

// Copia a cada linea la garantia que tiene hoy su producto. Se lee de la
// base y no de lo que manda la pantalla, para que no se pueda inventar.
async function agregarGarantias(client, lineas) {
  const ids = [...new Set(lineas.filter((l) => l.product_id).map((l) => l.product_id))];
  if (!ids.length) return lineas;
  const { rows } = await client.query("SELECT id::text AS id, warranty_months FROM products WHERE id::text = ANY($1)", [ids]);
  const meses = new Map(rows.map((r) => [r.id, Number(r.warranty_months) || 0]));
  for (const l of lineas) {
    const m = meses.get(l.product_id);
    if (m > 0) l.warranty_months = m;
  }
  return lineas;
}

/**
 * Datos del envio a domicilio de una venta, o null si no tiene envio.
 * Devuelve las columnas ship_* de sales.
 */
function leerEnvio(e) {
  if (!e || !e.activo) return null;
  const t = (v, max = 200) => (v == null ? "" : String(v)).trim().slice(0, max);
  const envio = {
    ship_name: t(e.nombre), ship_doc: t(e.documento, 40), ship_phone: t(e.telefono, 40),
    ship_address: t(e.direccion, 400), ship_department: t(e.departamento, 60), ship_locality: t(e.localidad, 80),
    ship_agency: t(e.agencia, 40), ship_notes: t(e.nota, 110),
    ship_packages: Math.min(Math.max(parseInt(e.bultos, 10) || 1, 1), 20),
    // Contra reembolso: cobra la agencia al entregar. Solo tiene sentido en
    // ventas que quedan debiendo; la venta de contado lo pone en false.
    ship_cod: !!e.contraReembolso,
    // Flete: 'destino' (paga quien recibe) o 'pago' (paga Nexor). El monto es
    // opcional y solo con flete destino.
    ship_freight: e.flete === "pago" ? "pago" : "destino",
    ship_freight_amount: null,
  };
  const monto = Math.round(Number(String(e.fleteMonto ?? "").replace(",", ".")) * 100) / 100;
  if (envio.ship_freight === "destino" && monto > 0) {
    if (monto > 100000) fallar(400, "Revisá el monto del flete");
    envio.ship_freight_amount = monto;
  }
  if (!envio.ship_name) fallar(400, "Falta el nombre del destinatario del envío");
  if (!envio.ship_address) fallar(400, "Falta la dirección del envío");
  if (!envio.ship_department) fallar(400, "Falta el departamento del envío");
  return envio;
}

// Guarda el envio en una venta ya insertada (misma transaccion)
async function guardarEnvio(client, ventaId, envio) {
  if (!envio) return null;
  const cols = Object.keys(envio);
  const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
  const { rows } = await client.query(
    `UPDATE sales SET shipping = TRUE, ${sets} WHERE id = $1 RETURNING *`,
    [ventaId, ...cols.map((c) => envio[c])]
  );
  return rows[0];
}

// Cobros de ventas a crédito (entregas, cobros y lo agregado a un pedido)
/**
 * Lee un cobro y lo deja listo para guardar. Si es en efectivo exige una caja
 * abierta; si es con otro medio la caja no hace falta.
 */
async function leerCobro(client, pago, cajaId) {
  const cobro = await leerMedioDePago(client, pago);
  cobro.caja = null;
  if (cobro.metodo.type === "cash") {
    if (!cajaId) fallar(409, "Para cobrar en efectivo tiene que haber una caja abierta");
    cobro.caja = await cajaAbierta(client, cajaId);
    if (!cobro.caja) fallar(409, "La caja no está abierta: abrila para cobrar en efectivo");
  }
  return cobro;
}

async function guardarCobro(client, venta, cobro, fecha, notas, usuario) {
  const { rows: [p] } = await client.query(
    `INSERT INTO payments (sale_id, customer_id, order_number, cash_register_id, customer_name, amount, currency,
       payment_method, payment_method_id, payment_method_name, exchange_rate, amount_uyu_equivalent,
       paid_at, payment_date, notes, created_by, created_by_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW()::text,$13,$14,$15,$16) RETURNING *`,
    [String(venta.id), venta.customer_id, venta.sale_number, cobro.caja, venta.customer_name, cobro.monto,
     cobro.moneda, cobro.metodo.type, String(cobro.metodo.id), cobro.metodo.name, cobro.tc, cobro.enPesos,
     fecha, notas || null, usuario.id, usuario.nombre]
  );
  return p;
}

// Lo cobrado, el estado y los cobros como historial dentro de la venta
async function actualizarEstadoVenta(client, ventaId) {
  const { rows: [v] } = await client.query("SELECT total FROM sales WHERE id = $1", [ventaId]);
  const { rows: cobros } = await client.query(
    `SELECT payment_method_id AS method_id, payment_method_name AS method_name, payment_method AS type,
            currency, amount, amount_uyu_equivalent AS amount_uyu, exchange_rate, payment_date
     FROM payments WHERE sale_id = $1 ORDER BY payment_date, created_at`,
    [String(ventaId)]
  );
  const cobrado = redondear(cobros.reduce((s, c) => s + Number(c.amount_uyu), 0));
  const total = redondear(v.total);
  const estado = cobrado >= total - 0.009 ? "paid" : cobrado > 0 ? "partial" : "pending";
  const pesos = cobros.filter((c) => c.currency !== "USD").reduce((s, c) => s + Number(c.amount), 0);
  const dolares = cobros.filter((c) => c.currency === "USD").reduce((s, c) => s + Number(c.amount), 0);
  await client.query(
    `UPDATE sales SET paid_amount = $1, payment_status = $2, payments_json = $3,
       total_uyu = $4, total_usd = $5, updated_at = NOW() WHERE id = $6`,
    [cobrado, estado, JSON.stringify(cobros), redondear(pesos), redondear(dolares), ventaId]
  );
}

module.exports = {
  leerCobro, guardarCobro, actualizarEstadoVenta,
  agregarGarantias, leerEnvio, guardarEnvio,
  redondear, hoy, fallar, enTransaccion, datosUsuario, siguienteNumeroVenta,
  leerItems, descontarStock, leerMedioDePago, cajaAbierta,
};
