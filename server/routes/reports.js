const router = require("express").Router();
const pool = require("../db");
const permisos = require("../permissions");

// Reportes y rentabilidad se comercializa como modulo aparte: quien puede
// verlo se define en permissions.js, no acá.
function requiereVerReportes(req, res, next) {
  if (!permisos.puede(req.user?.role, "verReportes")) {
    return res.status(403).json({ error: "Requiere permisos de administrador" });
  }
  next();
}
router.use(requiereVerReportes);

// Ventas cobradas del período + sus líneas que son productos del catálogo.
// Las líneas de servicio no matchean products (guardan un service_type_id),
// por eso el ingreso por servicios se deduce restando, y así no se pierde
// plata de las ventas que quedaron sin detalle de ítems cargado.
const CTE_BASE = `
  WITH v AS (
    SELECT s.id, s.total, s.items_json, s.payments_json, s.payment_type
    FROM sales s
    WHERE s.status = 'completed'
      AND COALESCE(s.sale_date, s.created_at) >= $1::date
      AND COALESCE(s.sale_date, s.created_at) <  ($2::date + 1)
  ),
  items AS (
    SELECT v.id AS sale_id, e AS item
    FROM v
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN v.items_json IS NULL OR v.items_json = '' THEN '[]'::jsonb
           ELSE v.items_json::jsonb END
    ) e
  ),
  prod AS (
    SELECT
      p.id                                              AS product_id,
      p.name                                            AS nombre,
      p.category                                        AS categoria,
      COALESCE((i.item->>'total')::numeric, 0)          AS venta,
      COALESCE(p.cost_price, 0)
        * COALESCE((i.item->>'quantity')::numeric, 0)   AS costo,
      COALESCE((i.item->>'quantity')::numeric, 0)       AS cantidad
    FROM items i
    JOIN products p ON p.id::text = i.item->>'product_id'
  ),
  svc AS (
    SELECT
      st.name                                           AS nombre,
      COALESCE((i.item->>'total')::numeric, 0)          AS venta,
      COALESCE((i.item->>'quantity')::numeric, 0)       AS cantidad
    FROM items i
    JOIN service_types st ON st.id::text = i.item->>'product_id'
  ),
  -- Lo cobrado por forma de pago: las ventas de contado el dia de la venta,
  -- las ventas a credito el dia de cada cobro
  pagos AS (
    SELECT
      COALESCE(NULLIF(e->>'method_name', ''), 'Sin especificar') AS nombre,
      COALESCE((e->>'amount_uyu')::numeric, 0)                   AS monto
    FROM v
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN v.payments_json IS NULL OR v.payments_json = '' THEN '[]'::jsonb
           ELSE v.payments_json::jsonb END
    ) e
    WHERE v.payment_type IS DISTINCT FROM 'credito'
    UNION ALL
    SELECT COALESCE(NULLIF(pm.payment_method_name, ''), 'Sin especificar'), COALESCE(pm.amount_uyu_equivalent, 0)
    FROM payments pm
    JOIN sales sc ON sc.id::text = pm.sale_id
    WHERE sc.payment_type = 'credito' AND sc.status = 'completed'
      AND pm.payment_date >= $1::date AND pm.payment_date <= $2::date
  )
`;

// Totales de un período. Devuelve siempre números, nunca null.
async function totales(desde, hasta) {
  const { rows } = await pool.query(`
    ${CTE_BASE}
    SELECT
      (SELECT COUNT(*)                 FROM v)    AS ventas,
      (SELECT COALESCE(SUM(total),0)   FROM v)    AS vendido,
      (SELECT COALESCE(SUM(total),0)   FROM v WHERE payment_type IS DISTINCT FROM 'credito') AS contado,
      (SELECT COALESCE(SUM(pm.amount_uyu_equivalent),0)
         FROM payments pm JOIN sales sc ON sc.id::text = pm.sale_id
        WHERE sc.payment_type = 'credito' AND sc.status = 'completed'
          AND pm.payment_date >= $1::date AND pm.payment_date <= $2::date) AS cobros_credito,
      (SELECT COALESCE(SUM(venta),0)   FROM prod) AS ingresos_productos,
      (SELECT COALESCE(SUM(costo),0)   FROM prod) AS costo_productos
  `, [desde, hasta]);

  // Los gastos de la empresa no dependen de las ventas, van por su cuenta
  // Se separan los operativos de las compras de mercaderia: los dos restan,
  // pero hay que poder ver cuanto es cada cosa.
  const { rows: filasGastos } = await pool.query(`
    SELECT COALESCE(SUM(amount_uyu), 0) AS gastos,
           COALESCE(SUM(amount_uyu) FILTER (WHERE expense_type = 'compra'), 0) AS compras
    FROM expenses
    WHERE expense_date >= $1::date AND expense_date <= $2::date
  `, [desde, hasta]);

  const r = rows[0] || {};
  const ventas            = Number(r.ventas) || 0;
  // Dos cifras distintas: lo vendido en el periodo (para la rentabilidad) y
  // lo que efectivamente entro (para el resultado). Solo difieren por las
  // ventas a credito, que ingresan a medida que se cobran.
  const vendido           = Number(r.vendido) || 0;
  const cobrosCredito     = Number(r.cobros_credito) || 0;
  const ingresos          = (Number(r.contado) || 0) + cobrosCredito;
  const ingresosProductos = Number(r.ingresos_productos) || 0;
  const costoProductos    = Number(r.costo_productos) || 0;
  const gastos            = Number(filasGastos[0]?.gastos) || 0;
  const compras           = Number(filasGastos[0]?.compras) || 0;

  // La mano de obra es ganancia pura: no se le imputa costo.
  // Se calcula por diferencia para no perder las ventas sin ítems cargados.
  const ingresosServicios = Math.max(vendido - ingresosProductos, 0);

  // El costo de la mercaderia se descuenta una sola vez: cuando se compra.
  // Las compras ya estan dentro de gastos (expense_type = 'compra'), asi que
  // el resultado neto es lo que entro menos todo lo que salio.
  //
  // La utilidad (venta menos costo de lo vendido) se sigue calculando, pero
  // es informativa: dice cuanto deja cada venta, no se vuelve a restar. Si se
  // restara ademas, la mercaderia quedaria contada dos veces.
  const utilidad      = vendido - costoProductos;
  const resultadoNeto = ingresos - gastos;

  return {
    ventas,
    ingresos,
    vendido,
    cobros_credito: cobrosCredito,
    ingresos_productos: ingresosProductos,
    ingresos_servicios: ingresosServicios,
    costo_productos: costoProductos,
    utilidad,
    margen: vendido > 0 ? (utilidad / vendido) * 100 : 0,
    gastos,
    gastos_operativos: gastos - compras,
    compras,
    resultado_neto: resultadoNeto,
    margen_neto: ingresos > 0 ? (resultadoNeto / ingresos) * 100 : 0,
    ticket_promedio: ventas > 0 ? vendido / ventas : 0,
  };
}

// Período anterior de igual duración, inmediatamente previo
function periodoAnterior(desde, hasta) {
  const d = new Date(`${desde}T00:00:00Z`);
  const h = new Date(`${hasta}T00:00:00Z`);
  const dias = Math.round((h - d) / 86400000) + 1;
  const finPrev = new Date(d.getTime() - 86400000);
  const iniPrev = new Date(finPrev.getTime() - (dias - 1) * 86400000);
  const iso = (x) => x.toISOString().slice(0, 10);
  return { desde: iso(iniPrev), hasta: iso(finPrev) };
}

function rangoValido(desde, hasta) {
  return /^\d{4}-\d{2}-\d{2}$/.test(desde) && /^\d{4}-\d{2}-\d{2}$/.test(hasta) && desde <= hasta;
}

// GET /api/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get("/summary", async (req, res) => {
  const { from, to } = req.query;
  if (!rangoValido(from, to)) {
    return res.status(400).json({ error: "Rango de fechas inválido (se espera from y to como YYYY-MM-DD)" });
  }
  try {
    const prev = periodoAnterior(from, to);
    const [actual, anterior, aCobrar, inventario] = await Promise.all([
      totales(from, to),
      totales(prev.desde, prev.hasta),
      pool.query(`
        SELECT COALESCE(SUM(total - COALESCE(paid_amount, 0)), 0) AS a_cobrar
        FROM sales WHERE payment_type = 'credito' AND status = 'completed' AND payment_status <> 'paid'
      `).then(({ rows }) => Number(rows[0].a_cobrar) || 0),
      pool.query(`
        SELECT
          COUNT(*)                                                             AS productos,
          COALESCE(SUM(COALESCE(cost_price,0) * COALESCE(stock_quantity,0)),0) AS valor_inventario,
          COUNT(*) FILTER (WHERE COALESCE(stock_quantity,0) <= COALESCE(min_stock,0)) AS stock_bajo
        FROM products
        WHERE is_active IS NOT FALSE
      `).then(({ rows }) => ({
        productos: Number(rows[0].productos) || 0,
        valor_inventario: Number(rows[0].valor_inventario) || 0,
        stock_bajo: Number(rows[0].stock_bajo) || 0,
      })),
    ]);
    res.json({ periodo: { desde: from, hasta: to }, actual, anterior, inventario: { ...inventario, a_cobrar: aCobrar } });
  } catch (err) {
    console.error("Reports summary error:", err);
    res.status(500).json({ error: "Error al calcular el resumen" });
  }
});

// GET /api/reports/timeseries?months=6 — evolución mensual
router.get("/timeseries", async (req, res) => {
  const meses = Math.min(Math.max(parseInt(req.query.months, 10) || 6, 1), 36);
  try {
    const { rows } = await pool.query(`
      WITH meses AS (
        SELECT generate_series(
          date_trunc('month', CURRENT_DATE) - make_interval(months => $1::int - 1),
          date_trunc('month', CURRENT_DATE),
          '1 month'
        ) AS mes
      ),
      v AS (
        SELECT date_trunc('month', COALESCE(s.sale_date, s.created_at)) AS mes,
               s.id, s.total, s.items_json, s.payment_type
        FROM sales s
        WHERE s.status = 'completed'
          AND COALESCE(s.sale_date, s.created_at) >= date_trunc('month', CURRENT_DATE) - make_interval(months => $1::int - 1)
      ),
      costos AS (
        SELECT v.mes,
               SUM(COALESCE(p.cost_price,0) * COALESCE((e.item->>'quantity')::numeric,0)) AS costo
        FROM v
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN v.items_json IS NULL OR v.items_json = '' THEN '[]'::jsonb ELSE v.items_json::jsonb END
        ) AS e(item)
        JOIN products p ON p.id::text = e.item->>'product_id'
        GROUP BY v.mes
      ),
      vendidos AS (
        SELECT mes, SUM(total) AS vendido FROM v GROUP BY mes
      ),
      -- Lo que entro cada mes: contado el mes de la venta, credito el mes del cobro
      ingresos AS (
        SELECT mes, SUM(ingresos) AS ingresos, SUM(ventas) AS ventas FROM (
          SELECT mes, SUM(total) FILTER (WHERE payment_type IS DISTINCT FROM 'credito') AS ingresos, COUNT(*) AS ventas
          FROM v GROUP BY mes
          UNION ALL
          SELECT date_trunc('month', pm.payment_date), SUM(pm.amount_uyu_equivalent), 0
          FROM payments pm JOIN sales sc ON sc.id::text = pm.sale_id
          WHERE sc.payment_type = 'credito' AND sc.status = 'completed'
            AND pm.payment_date >= date_trunc('month', CURRENT_DATE) - make_interval(months => $1::int - 1)
          GROUP BY 1
        ) x GROUP BY mes
      ),
      gastos AS (
        SELECT date_trunc('month', expense_date) AS mes, SUM(amount_uyu) AS gastos,
               COALESCE(SUM(amount_uyu) FILTER (WHERE expense_type = 'compra'), 0) AS compras
        FROM expenses
        WHERE expense_date >= date_trunc('month', CURRENT_DATE) - make_interval(months => $1::int - 1)
        GROUP BY 1
      )
      SELECT
        to_char(m.mes, 'YYYY-MM')                AS mes,
        COALESCE(i.ingresos, 0)                  AS ingresos,
        COALESCE(c.costo, 0)                     AS costo,
        COALESCE(vd.vendido, 0) - COALESCE(c.costo, 0) AS utilidad,
        COALESCE(g.gastos, 0)                    AS gastos,
        COALESCE(g.compras, 0)                   AS compras,
        COALESCE(i.ingresos, 0) - COALESCE(g.gastos, 0) AS resultado,
        COALESCE(i.ventas, 0)                    AS ventas
      FROM meses m
      LEFT JOIN ingresos i ON i.mes = m.mes
      LEFT JOIN costos   c ON c.mes = m.mes
      LEFT JOIN vendidos vd ON vd.mes = m.mes
      LEFT JOIN gastos   g ON g.mes = m.mes
      ORDER BY m.mes
    `, [meses]);

    res.json(rows.map((r) => ({
      mes: r.mes,
      ingresos: Number(r.ingresos) || 0,
      costo: Number(r.costo) || 0,
      utilidad: Number(r.utilidad) || 0,
      gastos: Number(r.gastos) || 0,
      compras: Number(r.compras) || 0,
      resultado: Number(r.resultado) || 0,
      ventas: Number(r.ventas) || 0,
    })));
  } catch (err) {
    console.error("Reports timeseries error:", err);
    res.status(500).json({ error: "Error al calcular la evolución mensual" });
  }
});

// GET /api/reports/top?from&to&limit=6 — rankings de productos y servicios
router.get("/top", async (req, res) => {
  const { from, to } = req.query;
  const limite = Math.min(Math.max(parseInt(req.query.limit, 10) || 6, 1), 50);
  if (!rangoValido(from, to)) {
    return res.status(400).json({ error: "Rango de fechas inválido (se espera from y to como YYYY-MM-DD)" });
  }
  try {
    const { rows: productos } = await pool.query(`
      ${CTE_BASE}
      SELECT nombre, categoria,
             SUM(cantidad)        AS cantidad,
             SUM(venta)           AS venta,
             SUM(venta - costo)   AS utilidad
      FROM prod
      GROUP BY nombre, categoria
      ORDER BY utilidad DESC
      LIMIT ${limite}
    `, [from, to]);

    const { rows: servicios } = await pool.query(`
      ${CTE_BASE}
      SELECT nombre, SUM(cantidad) AS cantidad, SUM(venta) AS venta
      FROM svc
      GROUP BY nombre
      ORDER BY venta DESC
      LIMIT ${limite}
    `, [from, to]);

    const { rows: categorias } = await pool.query(`
      ${CTE_BASE}
      SELECT COALESCE(NULLIF(categoria,''), 'Sin categoría') AS nombre, SUM(venta) AS venta
      FROM prod
      GROUP BY 1
      ORDER BY venta DESC
    `, [from, to]);

    const { rows: formasPago } = await pool.query(`
      ${CTE_BASE}
      SELECT nombre, SUM(monto) AS monto, COUNT(*) AS operaciones
      FROM pagos
      GROUP BY nombre
      ORDER BY monto DESC
    `, [from, to]);

    const { rows: gastos } = await pool.query(`
      SELECT COALESCE(NULLIF(category_name, ''), 'Sin categoría') AS nombre,
             CASE WHEN expense_type = 'compra' THEN 'compra' ELSE 'operativo' END AS tipo,
             SUM(amount_uyu) AS monto,
             COUNT(*)        AS cantidad
      FROM expenses
      WHERE expense_date >= $1::date AND expense_date <= $2::date
      GROUP BY 1, 2
      ORDER BY monto DESC
    `, [from, to]);

    // Compras por proveedor: lo comprado en el período (en pesos, con la
    // cotización de cada compra) y lo que se le debe hoy, por moneda. Un
    // proveedor con deuda aparece aunque no se le haya comprado en el período.
    // Solo para quien puede ver compras.
    let proveedores = [];
    if (permisos.puedeUsuario(req.user, "gestionarCompras")) {
      ({ rows: proveedores } = await pool.query(`
        WITH comp AS (
          SELECT supplier_id, MAX(supplier_name) AS nombre, COUNT(*) AS compras,
                 SUM(COALESCE(total_uyu, total)) AS total
          FROM purchase_orders
          WHERE status = 'received' AND supplier_id IS NOT NULL
            AND order_date >= $1::date AND order_date <= $2::date
          GROUP BY supplier_id
        ),
        deu AS (
          SELECT supplier_id, MAX(supplier_name) AS nombre,
                 SUM(total - COALESCE(paid_amount, 0)) FILTER (WHERE COALESCE(currency, 'UYU') <> 'USD') AS debe_uyu,
                 SUM(total - COALESCE(paid_amount, 0)) FILTER (WHERE currency = 'USD') AS debe_usd,
                 BOOL_OR(due_date < CURRENT_DATE) AS vencida
          FROM purchase_orders
          WHERE status = 'received' AND payment_type = 'credito' AND payment_status <> 'paid' AND supplier_id IS NOT NULL
          GROUP BY supplier_id
        )
        SELECT COALESCE(c.supplier_id, d.supplier_id) AS id,
               COALESCE(s.name, c.nombre, d.nombre) AS nombre,
               COALESCE(c.compras, 0) AS compras,
               COALESCE(c.total, 0) AS total,
               COALESCE(d.debe_uyu, 0) AS debe_uyu,
               COALESCE(d.debe_usd, 0) AS debe_usd,
               COALESCE(d.vencida, false) AS vencida
        FROM comp c
        FULL JOIN deu d ON d.supplier_id = c.supplier_id
        LEFT JOIN suppliers s ON s.id::text = COALESCE(c.supplier_id, d.supplier_id)
        ORDER BY total DESC, debe_uyu DESC, debe_usd DESC
      `, [from, to]));
    }

    const num = (r, ...ks) => ks.reduce((o, k) => ({ ...o, [k]: Number(r[k]) || 0 }), { ...r });
    res.json({
      proveedores: proveedores.map((r) => num(r, "compras", "total", "debe_uyu", "debe_usd")),
      productos: productos.map((r) => num(r, "cantidad", "venta", "utilidad")),
      servicios: servicios.map((r) => num(r, "cantidad", "venta")),
      categorias: categorias.map((r) => num(r, "venta")),
      formas_pago: formasPago.map((r) => num(r, "monto", "operaciones")),
      gastos: gastos.map((r) => num(r, "monto", "cantidad")),
    });
  } catch (err) {
    console.error("Reports top error:", err);
    res.status(500).json({ error: "Error al calcular los rankings" });
  }
});

module.exports = router;
