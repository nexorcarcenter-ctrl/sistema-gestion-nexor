require("dotenv").config();
const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const path = require("path");
const pool = require("./db");
const fs = require("fs");

const app = express();

// CORS — en producción solo acepta requests del mismo origen (SPA servida por Express)
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",")
  : [];
app.use(cors({
  origin: allowedOrigins.length > 0 ? allowedOrigins : true,
  credentials: true
}));

app.use(express.json({ limit: "10mb" }));

// Rate limiting para login y PIN (máx 10 intentos por IP en 15 min)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: "Demasiados intentos. Intentá de nuevo en 15 minutos." },
  standardHeaders: true,
  legacyHeaders: false
});
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/verify-pin", authLimiter);

const authMiddleware = require("./middleware/auth");

// Auth routes (public)
app.use("/api/auth", require("./routes/auth"));

// Entity routes (protected)
app.use("/api/entities", authMiddleware, require("./routes/entity"));

// Stock routes (protected)
app.use("/api/stock", authMiddleware, require("./routes/stock"));

// Sequence routes (protected)
app.use("/api/sequence", authMiddleware, require("./routes/sequence"));

// Cotizacion del dolar (protected): la ultima consultada en internet
const cotizacion = require("./exchangeRate");
app.get("/api/exchange-rate", authMiddleware, async (req, res) => {
  try {
    res.json(await cotizacion.ultima());
  } catch (err) {
    res.status(500).json({ error: "No se pudo leer la cotización" });
  }
});
app.post("/api/exchange-rate/refresh", authMiddleware, async (req, res) => {
  try {
    await cotizacion.actualizar();
    res.json(await cotizacion.ultima());
  } catch (err) {
    res.status(500).json({ error: "No se pudo actualizar la cotización" });
  }
});

// Compra directa (protected): registra compra, stock, costo y gasto juntos
app.use("/api/purchases", authMiddleware, require("./routes/purchases"));

// Venta directa de contado (protected): venta, stock y pagos de la caja juntos
app.use("/api/sales", authMiddleware, require("./routes/sales"));

// Ventas a credito y cobros a clientes (protected)
app.use("/api/credit", authMiddleware, require("./routes/credit"));

// Fotos de productos: verlas es publico (un <img> no manda token),
// subirlas y quitarlas pide login. Ver routes/productImages.js
app.use("/api/product-images", require("./routes/productImages"));

// Reports routes (protected, solo admin)
app.use("/api/reports", authMiddleware, require("./routes/reports"));

// Health check
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Serve frontend
const distPath = path.join(__dirname, "../client/dist");
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get("*", (req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
}

// Corre todas las migraciones en orden alfabetico, en cada arranque.
//
// Estan escritas para poder ejecutarse repetidas veces sin efecto
// (CREATE TABLE IF NOT EXISTS, INSERT ... WHERE NOT EXISTS), asi que un
// deploy aplica solo lo que falte sin pasos manuales. Si una falla se
// registra y se sigue: mejor levantar con una tabla de menos que no levantar.
async function runMigrations() {
  const dir = path.join(__dirname, "migrations");
  let archivos;
  try {
    archivos = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  } catch (err) {
    console.error("No se pudo leer migrations/:", err.message);
    return;
  }
  for (const archivo of archivos) {
    try {
      await pool.query(fs.readFileSync(path.join(dir, archivo), "utf8"));
      console.log(`✓ ${archivo}`);
    } catch (err) {
      console.error(`Migration error en ${archivo}:`, err.message);
    }
  }
}

// Create default admin user if no users exist
async function seedAdmin() {
  try {
    const bcrypt = require("bcryptjs");
    const { rows } = await pool.query("SELECT id FROM users LIMIT 1");
    if (rows.length === 0) {
      const hash = await bcrypt.hash("admin123", 10);
      await pool.query(
        `INSERT INTO users (username, email, password_hash, full_name, cargo, role) VALUES ($1, $2, $3, $4, $5, 'admin')`,
        ["admin", "admin@taller.com", hash, "Admin", "admin"]
      );
      console.log("✓ Usuario admin creado — usuario: admin / pass: admin123");
    } else {
      // Backfill: asignar username a usuarios que no tengan
      await pool.query("UPDATE users SET username = email WHERE username IS NULL");
    }
  } catch (err) {
    console.error("Seed error:", err.message);
  }
}

// One-time: backfill sale_price in service_orders JSON using current product unit_price
async function backfillSalePrices() {
  try {
    const { rows: orders } = await pool.query(
      "SELECT id, services FROM service_orders WHERE services IS NOT NULL"
    );
    const { rows: products } = await pool.query("SELECT id, unit_price FROM products");
    const priceMap = {};
    for (const p of products) priceMap[String(p.id)] = Number(p.unit_price) || 0;

    let updated = 0;
    for (const order of orders) {
      let services;
      try { services = typeof order.services === "string" ? JSON.parse(order.services) : order.services; }
      catch { continue; }
      if (!Array.isArray(services)) continue;

      let changed = false;
      for (const svc of services) {
        if (!Array.isArray(svc.products)) continue;
        let productsTotal = 0;
        for (const p of svc.products) {
          const unitPrice = priceMap[String(p.product_id)];
          if (unitPrice !== undefined && (Number(p.sale_price) || 0) !== unitPrice) {
            p.sale_price = unitPrice;
            changed = true;
          }
          productsTotal += (Number(p.sale_price) || 0) * (Number(p.quantity) || 1);
        }
        // Recalc: sale_price del servicio = productos + mano de obra
        const labor = Number(svc.labor_cost) || Math.max(0, (Number(svc.sale_price) || 0) - productsTotal);
        if (!svc.labor_cost && labor > 0) svc.labor_cost = labor;
        const newSalePrice = productsTotal + (Number(svc.labor_cost) || 0);
        if (newSalePrice !== (Number(svc.sale_price) || 0)) {
          svc.sale_price = newSalePrice;
          changed = true;
        }
      }
      if (changed) {
        await pool.query("UPDATE service_orders SET services = $1, updated_at = NOW() WHERE id = $2",
          [JSON.stringify(services), order.id]);
        updated++;
      }
    }
    if (updated > 0) console.log(`✓ Backfill: ${updated} orden(es) actualizada(s) con precios de venta`);

    // Fix payment_status for orders that are fully paid but stuck as "partial"
    const { rowCount } = await pool.query(`
      UPDATE service_orders
      SET payment_status = 'paid', updated_at = NOW()
      WHERE payment_status = 'partial'
        AND COALESCE(paid_amount, 0) >= COALESCE(total_sale, 0)
        AND COALESCE(total_sale, 0) > 0
    `);
    if (rowCount > 0) console.log(`✓ Backfill: ${rowCount} orden(es) corregida(s) de partial → paid`);
  } catch (err) {
    console.error("Backfill sale prices error:", err.message);
  }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  await runMigrations();
  await seedAdmin();
  await backfillSalePrices();
  cotizacion.iniciar();
});
