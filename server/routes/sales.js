const router = require("express").Router();
const permisos = require("../permissions");
const {
  redondear, fallar, enTransaccion, datosUsuario, siguienteNumeroVenta,
  leerItems, descontarStock, agregarGarantias, leerEnvio, guardarEnvio, leerMedioDePago, cajaAbierta,
} = require("../lib/ventas");

/**
 * Venta directa de contado.
 *
 * Antes la pantalla guardaba la venta, el stock y el contador de la caja en
 * pedidos separados, y no dejaba ningun pago registrado: como la caja arma
 * el arqueo desde la tabla payments, las ventas directas no aparecian en el
 * arqueo. Ahora todo va en una transaccion y cada forma de pago queda como
 * un pago de la caja, igual que los cobros de las ordenes de servicio.
 */

// POST /api/sales/direct
router.post("/direct", async (req, res) => {
  const b = req.body || {};
  const usuario = await datosUsuario(req);

  const id = await enTransaccion(res, async (client) => {
    const caja = await cajaAbierta(client, b.cash_register_id);
    if (!caja) fallar(409, "No hay caja abierta: abrila antes de registrar una venta");

    const lineas = await agregarGarantias(client, leerItems(b.items));
    const envio = leerEnvio(b.envio);
    if (envio) envio.ship_cod = false; // de contado ya está pago: no cobra la agencia
    const total = redondear(lineas.reduce((s, i) => s + i.total, 0));
    // Antes de los descuentos por volumen: subtotal - descuento = total
    const subtotal = redondear(lineas.reduce((s, i) => s + i.quantity * i.unit_price, 0));
    const pagos = [];
    for (const p of (Array.isArray(b.pagos) ? b.pagos : [])) pagos.push(await leerMedioDePago(client, p));
    const cobrado = redondear(pagos.reduce((s, p) => s + p.enPesos, 0));
    if (cobrado < total - 0.009) fallar(400, `Falta cobrar $${redondear(total - cobrado)}`);
    // Lo que se entrego de mas vuelve en efectivo, en pesos
    const vuelto = redondear(cobrado - total);

    const numero = await siguienteNumeroVenta(client);
    const pagosJson = pagos.map((p) => ({
      method_id: String(p.metodo.id), method_name: p.metodo.name, type: p.metodo.type,
      currency: p.moneda, amount: p.monto, exchange_rate: p.tc, amount_uyu: p.enPesos,
    }));
    // En el detalle de la venta el vuelto se descuenta del efectivo en pesos:
    // asi "formas de pago" en Reportes suma lo que realmente quedo
    if (vuelto > 0.009) {
      const efectivo = pagosJson.find((p) => p.type === "cash" && p.currency === "UYU" && p.amount >= vuelto);
      if (efectivo) {
        efectivo.amount = redondear(efectivo.amount - vuelto);
        efectivo.amount_uyu = efectivo.amount;
        efectivo.vuelto = vuelto;
      } else {
        pagosJson.push({ method_id: null, method_name: "Vuelto", type: "cash", currency: "UYU", amount: -vuelto, exchange_rate: 1, amount_uyu: -vuelto });
      }
    }
    const dolares = redondear(pagos.filter((p) => p.moneda === "USD").reduce((s, p) => s + p.monto, 0));
    const { rows: [venta] } = await client.query(
      `INSERT INTO sales (sale_number, sale_date, sale_type, customer_name, customer_phone, vehicle, items_json, items_count,
         payments_json, total_uyu, total_usd, total, subtotal, discount_amount, payment_type, paid_amount, payment_status,
         status, cash_register_id, notes, cashier)
       VALUES ($1, NOW(), 'direct', $2, $3, $4, $5, $6, $7, $8, $9, $10, $14, $15, 'contado', $10, 'paid', 'completed', $11, $12, $13)
       RETURNING *`,
      [numero, (b.customer_name || "").trim(), (b.customer_phone || "").trim(), (b.vehicle || "").trim(),
       JSON.stringify(lineas), lineas.length, JSON.stringify(pagosJson), cobrado, dolares, total, caja,
       (b.notes || "").trim() || null, usuario.nombre, subtotal, redondear(subtotal - total)]
    );

    const conEnvio = await guardarEnvio(client, venta.id, envio);
    if (conEnvio) Object.assign(venta, conEnvio);

    await descontarStock(client, lineas, numero, b.origen === "pos" ? "Punto de Venta" : "Venta directa");

    // Un pago de la caja por cada forma de pago, como hacen las ordenes
    const insertar = (monto, moneda, tipo, metodoId, metodoNombre, tc, enPesos, nota) => client.query(
      `INSERT INTO payments (sale_id, order_number, cash_register_id, customer_name, amount, currency, payment_method,
         payment_method_id, payment_method_name, exchange_rate, amount_uyu_equivalent, paid_at, payment_date, notes,
         created_by, created_by_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW()::text,(NOW() AT TIME ZONE 'America/Montevideo')::date,$12,$13,$14)`,
      [String(venta.id), numero, caja, venta.customer_name || null, monto, moneda, tipo, metodoId, metodoNombre,
       tc, enPesos, nota, usuario.id, usuario.nombre]
    );
    for (const p of pagos) {
      await insertar(p.monto, p.moneda, p.metodo.type, String(p.metodo.id), p.metodo.name, p.tc, p.enPesos, "Venta directa");
    }
    // El vuelto sale del efectivo en pesos: se registra en negativo para que
    // el arqueo espere lo que de verdad queda en la caja
    if (vuelto > 0.009) {
      await insertar(-vuelto, "UYU", "cash", null, "Vuelto", 1, -vuelto, `Vuelto de ${numero}`);
    }

    // Contador de la caja, sumado en la base y no desde una copia de la pantalla
    const pesos = redondear(pagos.filter((p) => p.moneda === "UYU").reduce((s, p) => s + p.monto, 0));
    const dolaresEnPesos = redondear(pagos.filter((p) => p.moneda === "USD").reduce((s, p) => s + p.enPesos, 0));
    await client.query(
      "UPDATE cash_registers SET total_uyu = COALESCE(total_uyu, 0) + $1, total_usd = COALESCE(total_usd, 0) + $2, updated_at = NOW() WHERE id::text = $3",
      [redondear(pesos + dolaresEnPesos - vuelto), dolares, caja]
    );
    return venta;
  }, "Sales");
  if (id) res.status(201).json(id);
});

// PUT /api/sales/:id/envio — corregir los datos del envio (o agregarlo) despues de vender
router.put("/:id/envio", async (req, res) => {
  const venta = await enTransaccion(res, async (client) => {
    const { rows } = await client.query("SELECT id, payment_type FROM sales WHERE id::text = $1 FOR UPDATE", [req.params.id]);
    if (!rows[0]) fallar(404, "La venta no existe");
    const envio = leerEnvio({ ...(req.body || {}), activo: true });
    if (rows[0].payment_type !== "credito") envio.ship_cod = false;
    return guardarEnvio(client, rows[0].id, envio);
  }, "Sales");
  if (venta) res.json(venta);
});

/**
 * POST /api/sales/:id/cancel — anular una venta.
 *
 * No se borra: queda con status 'cancelled' (los reportes, la caja, Cuentas a
 * cobrar y el listado ya solo cuentan las 'completed') y se deshace lo que movió:
 * - el stock de cada producto vuelve, con su movimiento;
 * - los cobros de una caja todavía abierta se sacan (la plata no salió del día);
 * - los cobros de una caja ya cerrada no se tocan (son parte de un arqueo): la
 *   devolución se registra en negativo en la caja abierta de hoy.
 * Las ventas de una orden de servicio se manejan desde la orden.
 */
router.post("/:id/cancel", async (req, res) => {
  if (!permisos.puede(req.user?.role, "anularVentas")) {
    return res.status(403).json({ error: "No tenés permisos para anular ventas" });
  }
  const usuario = await datosUsuario(req);
  const motivo = String(req.body?.motivo || "").trim().slice(0, 300) || null;
  const venta = await enTransaccion(res, async (client) => {
    const { rows } = await client.query("SELECT * FROM sales WHERE id::text = $1 FOR UPDATE", [req.params.id]);
    const v = rows[0];
    if (!v) fallar(404, "La venta no existe");
    if (v.status === "cancelled") fallar(409, "La venta ya estaba anulada");
    if (v.sale_type === "with_service") fallar(409, "Esta venta es de una orden de servicio: se maneja desde la orden");
    const numero = v.sale_number;

    // Cobros: los de caja abierta se sacan; los de caja cerrada se devuelven hoy
    const { rows: pagos } = await client.query(
      `SELECT p.*, c.status AS caja_estado FROM payments p
       LEFT JOIN cash_registers c ON c.id::text = p.cash_register_id
       WHERE p.sale_id = $1`, [String(v.id)]
    );
    const aSacar = pagos.filter((p) => p.cash_register_id && p.caja_estado === "open");
    const aDevolver = pagos.filter((p) => !aSacar.includes(p) && Number(p.amount) !== 0);
    let cajaHoy = null;
    if (aDevolver.length) {
      const { rows: c } = await client.query(
        "SELECT id FROM cash_registers WHERE status = 'open' ORDER BY opened_at DESC NULLS LAST, created_at DESC LIMIT 1"
      );
      if (!c[0]) {
        const total = redondear(aDevolver.reduce((s, p) => s + Number(p.amount_uyu_equivalent ?? p.amount), 0));
        fallar(409, `Abrí la caja para anular: hay que registrar la devolución de $${total}`);
      }
      cajaHoy = String(c[0].id);
    }
    // El contador de la caja solo lo mueven las ventas de contado (los cobros a crédito no lo tocan)
    const contador = async (caja, moneda, monto) => {
      if (v.payment_type === "credito" || !caja) return;
      const col = moneda === "USD" ? "total_usd" : "total_uyu";
      await client.query(
        `UPDATE cash_registers SET ${col} = COALESCE(${col}, 0) + $1, updated_at = NOW() WHERE id::text = $2`,
        [monto, caja]
      );
    };
    for (const p of aSacar) {
      await client.query("DELETE FROM payments WHERE id = $1", [p.id]);
      await contador(p.cash_register_id, p.currency, -Number(p.amount));
    }
    for (const p of aDevolver) {
      await client.query(
        `INSERT INTO payments (sale_id, customer_id, order_number, cash_register_id, customer_name, amount, currency,
           payment_method, payment_method_id, payment_method_name, exchange_rate, amount_uyu_equivalent,
           paid_at, payment_date, notes, created_by, created_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW()::text,(NOW() AT TIME ZONE 'America/Montevideo')::date,$13,$14,$15)`,
        [String(v.id), p.customer_id, numero, cajaHoy, p.customer_name, -Number(p.amount), p.currency,
         p.payment_method, p.payment_method_id, p.payment_method_name, p.exchange_rate,
         -Number(p.amount_uyu_equivalent ?? p.amount), `Devolución por anulación de ${numero}`, usuario.id, usuario.nombre]
      );
      await contador(cajaHoy, p.currency, -Number(p.amount));
    }

    // Stock de vuelta
    let lineas = [];
    try { lineas = JSON.parse(v.items_json || "[]"); } catch { lineas = []; }
    for (const i of lineas.filter((l) => l.product_id && Number(l.quantity) > 0)) {
      const { rows: pr } = await client.query(
        "SELECT id, name, sku, stock_quantity FROM products WHERE id::text = $1 FOR UPDATE", [String(i.product_id)]
      );
      if (!pr[0]) continue; // producto que ya no existe: no hay stock que devolver
      const anterior = Number(pr[0].stock_quantity) || 0;
      const nuevo = anterior + Number(i.quantity);
      await client.query("UPDATE products SET stock_quantity = $1, updated_at = NOW() WHERE id = $2", [nuevo, pr[0].id]);
      await client.query(
        `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity, previous_stock, new_stock,
           reference_type, reference_number, reason, created_at, updated_at)
         VALUES ($1,$2,$3,'sale_cancel',$4,$5,$6,'sale',$7,$8,NOW(),NOW())`,
        [pr[0].id, pr[0].name, pr[0].sku || "", Number(i.quantity), anterior, nuevo, numero, `Anulación de ${numero}`]
      );
    }

    const { rows: [anulada] } = await client.query(
      `UPDATE sales SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = $2, cancel_reason = $3, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [v.id, usuario.nombre, motivo]
    );
    return anulada;
  }, "Sales");
  if (venta) res.json(venta);
});

module.exports = router;
