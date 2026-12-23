const router = require("express").Router();
const permisos = require("../permissions");
const {
  redondear, fallar, enTransaccion, datosUsuario, siguienteNumeroVenta,
  leerItems, descontarStock, agregarGarantias, leerEnvio, guardarEnvio, leerMedioDePago, cajaAbierta,
  hoy, leerCobro, guardarCobro, actualizarEstadoVenta,
} = require("../lib/ventas");

/**
 * Cobro de contado de un monto: arma el detalle de las formas de pago para
 * payments_json. Lo que se entrega de más vuelve en efectivo, en pesos, y se
 * descuenta del efectivo en pesos (así "formas de pago" en Reportes suma lo
 * que realmente quedó).
 */
function armarPagosContado(pagos, total) {
  const cobrado = redondear(pagos.reduce((s, p) => s + p.enPesos, 0));
  if (cobrado < total - 0.009) fallar(400, `Falta cobrar $${redondear(total - cobrado)}`);
  const vuelto = redondear(cobrado - total);
  const pagosJson = pagos.map((p) => ({
    method_id: String(p.metodo.id), method_name: p.metodo.name, type: p.metodo.type,
    currency: p.moneda, amount: p.monto, exchange_rate: p.tc, amount_uyu: p.enPesos,
  }));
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
  return { pagosJson, cobrado, vuelto, dolares };
}

/**
 * Guarda un cobro de contado en la caja: un pago por cada forma de pago (la
 * caja arma el arqueo desde payments), el vuelto en negativo y el contador de
 * la caja, sumado en la base y no desde una copia de la pantalla.
 */
async function registrarPagosContado(client, { venta, caja, pagos, vuelto, dolares, nota, usuario }) {
  const insertar = (monto, moneda, tipo, metodoId, metodoNombre, tc, enPesos, notas) => client.query(
    `INSERT INTO payments (sale_id, order_number, cash_register_id, customer_name, amount, currency, payment_method,
       payment_method_id, payment_method_name, exchange_rate, amount_uyu_equivalent, paid_at, payment_date, notes,
       created_by, created_by_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW()::text,(NOW() AT TIME ZONE 'America/Montevideo')::date,$12,$13,$14)`,
    [String(venta.id), venta.sale_number, caja, venta.customer_name || null, monto, moneda, tipo, metodoId, metodoNombre,
     tc, enPesos, notas, usuario.id, usuario.nombre]
  );
  for (const p of pagos) {
    await insertar(p.monto, p.moneda, p.metodo.type, String(p.metodo.id), p.metodo.name, p.tc, p.enPesos, nota);
  }
  if (vuelto > 0.009) {
    await insertar(-vuelto, "UYU", "cash", null, "Vuelto", 1, -vuelto, `Vuelto de ${venta.sale_number}`);
  }
  const pesos = redondear(pagos.filter((p) => p.moneda === "UYU").reduce((s, p) => s + p.monto, 0));
  const dolaresEnPesos = redondear(pagos.filter((p) => p.moneda === "USD").reduce((s, p) => s + p.enPesos, 0));
  await client.query(
    "UPDATE cash_registers SET total_uyu = COALESCE(total_uyu, 0) + $1, total_usd = COALESCE(total_usd, 0) + $2, updated_at = NOW() WHERE id::text = $3",
    [redondear(pesos + dolaresEnPesos - vuelto), dolares, caja]
  );
}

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
    const { pagosJson, cobrado, vuelto, dolares } = armarPagosContado(pagos, total);

    const numero = await siguienteNumeroVenta(client);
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
    await registrarPagosContado(client, { venta, caja, pagos, vuelto, dolares, nota: "Venta directa", usuario });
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
 * POST /api/sales/:id/items — agregar productos a una venta ya hecha (el
 * cliente pide algo más antes de que salga el envío).
 *
 * Suma las líneas a la misma venta (si es el mismo producto al mismo precio,
 * suma la cantidad), descuenta el stock y recalcula el total. La etiqueta, el
 * recibo y la garantía salen con el pedido completo.
 * - Venta de contado: lo agregado se cobra en el momento, en la caja abierta.
 * - Venta a crédito / contra reembolso: lo agregado queda debiendo (el monto
 *   a cobrar de la etiqueta sube solo) o se cobra en el momento.
 */
router.post("/:id/items", async (req, res) => {
  const b = req.body || {};
  const usuario = await datosUsuario(req);
  const venta = await enTransaccion(res, async (client) => {
    const { rows } = await client.query("SELECT * FROM sales WHERE id::text = $1 FOR UPDATE", [req.params.id]);
    const v = rows[0];
    if (!v) fallar(404, "La venta no existe");
    if (v.status === "cancelled") fallar(409, "La venta está anulada");
    if (v.sale_type === "with_service") fallar(409, "Esta venta es de una orden de servicio: se maneja desde la orden");
    const numero = v.sale_number;

    const nuevas = await agregarGarantias(client, leerItems(b.items));
    const agregado = redondear(nuevas.reduce((s, i) => s + i.total, 0));
    const subAgregado = redondear(nuevas.reduce((s, i) => s + i.quantity * i.unit_price, 0));
    let lineas = [];
    try { lineas = JSON.parse(v.items_json || "[]"); } catch { lineas = []; }
    for (const n of nuevas) {
      const igual = n.product_id && !n.discount_pct && lineas.find((l) =>
        String(l.product_id || "") === n.product_id && Number(l.unit_price) === n.unit_price && !l.discount_pct);
      if (igual) {
        igual.quantity = Number(igual.quantity) + n.quantity;
        igual.total = redondear(Number(igual.total) + n.total);
        if (n.warranty_months) igual.warranty_months = n.warranty_months;
      } else {
        lineas.push(n);
      }
    }
    const total = redondear(Number(v.total) + agregado);
    const subtotal = redondear(Number(v.subtotal ?? v.total) + subAgregado);
    await client.query(
      `UPDATE sales SET items_json = $2, items_count = $3, total = $4, subtotal = $5, discount_amount = $6, updated_at = NOW()
       WHERE id = $1`,
      [v.id, JSON.stringify(lineas), lineas.length, total, subtotal, redondear(subtotal - total)]
    );
    await descontarStock(client, nuevas, numero, `Agregado a ${numero}`);

    const listaPagos = (Array.isArray(b.pagos) ? b.pagos : []).filter((p) => Number(p.amount) > 0);
    if (v.payment_type === "credito") {
      const cobros = [];
      for (const p of listaPagos) cobros.push(await leerCobro(client, p, b.cash_register_id));
      const entregado = redondear(cobros.reduce((s, c) => s + c.enPesos, 0));
      const saldo = redondear(total - Number(v.paid_amount || 0));
      if (entregado > saldo + 0.009) fallar(400, `El cobro supera lo que se debe ($${saldo})`);
      for (const c of cobros) await guardarCobro(client, v, c, hoy(), `Agregado a ${numero}`, usuario);
      await actualizarEstadoVenta(client, v.id);
    } else {
      const caja = await cajaAbierta(client, b.cash_register_id);
      if (!caja) fallar(409, "No hay caja abierta: abrila para cobrar lo agregado");
      const pagos = [];
      for (const p of listaPagos) pagos.push(await leerMedioDePago(client, p));
      const { pagosJson, cobrado, vuelto, dolares } = armarPagosContado(pagos, agregado);
      await registrarPagosContado(client, { venta: v, caja, pagos, vuelto, dolares, nota: `Agregado a ${numero}`, usuario });
      let anteriores = [];
      try { anteriores = JSON.parse(v.payments_json || "[]"); } catch { anteriores = []; }
      await client.query(
        `UPDATE sales SET payments_json = $2, total_uyu = COALESCE(total_uyu, 0) + $3, total_usd = COALESCE(total_usd, 0) + $4,
           paid_amount = $5, payment_status = 'paid', updated_at = NOW() WHERE id = $1`,
        [v.id, JSON.stringify([...anteriores, ...pagosJson]), cobrado, dolares, total]
      );
    }
    const { rows: [final] } = await client.query("SELECT * FROM sales WHERE id = $1", [v.id]);
    return final;
  }, "Sales");
  if (venta) res.json(venta);
});

/**
 * POST /api/sales/:id/items/remove — sacar productos de una venta ya hecha.
 * body: { quitar: [{ index, quantity }], devolucion: { method_id, exchange_rate }, cash_register_id }
 *
 * Saca las cantidades pedidas (index = posición en items_json), devuelve el
 * stock y recalcula el total. Si ya se había cobrado más que el nuevo total,
 * la diferencia se devuelve: queda como un pago en negativo con la forma de
 * pago elegida (en efectivo, en la caja abierta). Para sacar todo, se anula.
 * Como puede devolver plata, lo hacen los mismos que pueden anular.
 */
router.post("/:id/items/remove", async (req, res) => {
  if (!permisos.puede(req.user?.role, "anularVentas")) {
    return res.status(403).json({ error: "No tenés permisos para sacar productos de una venta" });
  }
  const b = req.body || {};
  const usuario = await datosUsuario(req);
  const venta = await enTransaccion(res, async (client) => {
    const { rows } = await client.query("SELECT * FROM sales WHERE id::text = $1 FOR UPDATE", [req.params.id]);
    const v = rows[0];
    if (!v) fallar(404, "La venta no existe");
    if (v.status === "cancelled") fallar(409, "La venta está anulada");
    if (v.sale_type === "with_service") fallar(409, "Esta venta es de una orden de servicio: se maneja desde la orden");
    const numero = v.sale_number;

    let lineas = [];
    try { lineas = JSON.parse(v.items_json || "[]"); } catch { lineas = []; }
    const pedidos = (Array.isArray(b.quitar) ? b.quitar : [])
      .map((q) => ({ index: parseInt(q.index, 10), quantity: Number(q.quantity) }))
      .filter((q) => q.quantity > 0);
    if (!pedidos.length) fallar(400, "Elegí qué sacar");
    const quitado = new Map();
    for (const q of pedidos) {
      const l = lineas[q.index];
      if (!l) fallar(400, "Ese producto ya no está en la venta");
      if (!Number.isInteger(q.quantity)) fallar(400, "Las cantidades tienen que ser enteras");
      quitado.set(q.index, (quitado.get(q.index) || 0) + q.quantity);
      if (quitado.get(q.index) > Number(l.quantity)) fallar(400, `De ${l.product_name} hay ${l.quantity}`);
    }

    let menosTotal = 0, menosSubtotal = 0;
    const devueltos = [];
    lineas = lineas.map((l, i) => {
      const q = quitado.get(i);
      if (!q) return l;
      const cant = Number(l.quantity);
      // Proporcional: respeta el descuento por volumen que tenga la línea
      const parte = redondear(Number(l.total) * q / cant);
      menosTotal += parte;
      menosSubtotal += q * Number(l.unit_price);
      devueltos.push({ ...l, quantity: q });
      return cant - q > 0 ? { ...l, quantity: cant - q, total: redondear(Number(l.total) - parte) } : null;
    }).filter(Boolean);
    if (!lineas.length) fallar(400, "Para sacar todo, anulá la venta");

    const total = redondear(Number(v.total) - menosTotal);
    const subtotal = redondear(Number(v.subtotal ?? v.total) - menosSubtotal);
    await client.query(
      `UPDATE sales SET items_json = $2, items_count = $3, total = $4, subtotal = $5, discount_amount = $6, updated_at = NOW()
       WHERE id = $1`,
      [v.id, JSON.stringify(lineas), lineas.length, total, subtotal, redondear(subtotal - total)]
    );

    // Stock de vuelta
    for (const i of devueltos.filter((l) => l.product_id)) {
      const { rows: pr } = await client.query(
        "SELECT id, name, sku, stock_quantity FROM products WHERE id::text = $1 FOR UPDATE", [String(i.product_id)]
      );
      if (!pr[0]) continue;
      const anterior = Number(pr[0].stock_quantity) || 0;
      const nuevo = anterior + Number(i.quantity);
      await client.query("UPDATE products SET stock_quantity = $1, updated_at = NOW() WHERE id = $2", [nuevo, pr[0].id]);
      await client.query(
        `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity, previous_stock, new_stock,
           reference_type, reference_number, reason, created_at, updated_at)
         VALUES ($1,$2,$3,'sale_return',$4,$5,$6,'sale',$7,$8,NOW(),NOW())`,
        [pr[0].id, pr[0].name, pr[0].sku || "", Number(i.quantity), anterior, nuevo, numero, `Sacado de ${numero}`]
      );
    }

    // ¿Hay que devolver plata? Lo cobrado de más que el nuevo total
    const devolver = redondear(Number(v.paid_amount || 0) - total);
    if (devolver > 0.009) {
      const d = b.devolucion || {};
      const { rows: m } = await client.query("SELECT id, name, type, currency FROM payment_methods WHERE id::text = $1", [String(d.method_id || "")]);
      const metodo = m[0];
      if (!metodo) fallar(400, `Elegí cómo se devuelven $${devolver}`);
      const moneda = metodo.currency === "USD" ? "USD" : "UYU";
      const tc = moneda === "USD" ? Number(d.exchange_rate) : 1;
      if (!(tc > 0)) fallar(400, "Poné el tipo de cambio");
      const monto = redondear(devolver / tc);
      // De contado el contador de la caja se mueve; en efectivo la plata sale de la caja
      const necesitaCaja = metodo.type === "cash" || v.payment_type !== "credito";
      const caja = necesitaCaja ? await cajaAbierta(client, b.cash_register_id) : null;
      if (necesitaCaja && !caja) fallar(409, `Abrí la caja para registrar la devolución de $${devolver}`);
      await client.query(
        `INSERT INTO payments (sale_id, customer_id, order_number, cash_register_id, customer_name, amount, currency,
           payment_method, payment_method_id, payment_method_name, exchange_rate, amount_uyu_equivalent,
           paid_at, payment_date, notes, created_by, created_by_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW()::text,(NOW() AT TIME ZONE 'America/Montevideo')::date,$13,$14,$15)`,
        [String(v.id), v.customer_id || null, numero, caja, v.customer_name || null, -monto, moneda, metodo.type,
         String(metodo.id), metodo.name, tc, -devolver, `Devolución por productos sacados de ${numero}`, usuario.id, usuario.nombre]
      );
      if (v.payment_type === "credito") {
        await actualizarEstadoVenta(client, v.id);
      } else {
        const col = moneda === "USD" ? "total_usd" : "total_uyu";
        await client.query(`UPDATE cash_registers SET ${col} = COALESCE(${col}, 0) - $1, updated_at = NOW() WHERE id::text = $2`, [monto, caja]);
        let anteriores = [];
        try { anteriores = JSON.parse(v.payments_json || "[]"); } catch { anteriores = []; }
        anteriores.push({ method_id: String(metodo.id), method_name: metodo.name, type: metodo.type, currency: moneda,
          amount: -monto, exchange_rate: tc, amount_uyu: -devolver, devolucion: true });
        await client.query(
          `UPDATE sales SET payments_json = $2, ${moneda === "USD" ? "total_usd" : "total_uyu"} = COALESCE(${moneda === "USD" ? "total_usd" : "total_uyu"}, 0) - $3,
             paid_amount = $4, payment_status = 'paid', updated_at = NOW() WHERE id = $1`,
          [v.id, JSON.stringify(anteriores), moneda === "USD" ? monto : devolver, total]
        );
      }
    } else if (v.payment_type === "credito") {
      await actualizarEstadoVenta(client, v.id);
    }
    const { rows: [final] } = await client.query("SELECT * FROM sales WHERE id = $1", [v.id]);
    return final;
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
