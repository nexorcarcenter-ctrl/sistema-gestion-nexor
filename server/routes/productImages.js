const express = require("express");
const pool = require("../db");
const authMiddleware = require("../middleware/auth");

const router = express.Router();

// El navegador ya la achica (unos 800 px, 50-150 KB); esto es solo un tope
const MAX_BYTES = 1.5 * 1024 * 1024;
const TIPOS = ["image/jpeg", "image/png", "image/webp"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sin login: un <img> no manda el token. El id es un UUID, no se adivina, y
// son fotos de productos. El link cambia (?v=) cada vez que cambia la foto,
// asi que se puede cachear para siempre.
router.get("/:id", async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).end();
  try {
    const { rows } = await pool.query("SELECT mime, data FROM product_images WHERE product_id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).end();
    res.set("Content-Type", rows[0].mime);
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.send(Buffer.from(rows[0].data, "base64"));
  } catch (err) {
    res.status(500).end();
  }
});

// Subir o cambiar la foto. Cuerpo: { data: "data:image/jpeg;base64,..." }
router.put("/:id", authMiddleware, async (req, res) => {
  const id = req.params.id;
  if (!UUID.test(id)) return res.status(400).json({ error: "Producto inválido" });
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.data || "");
  if (!m || !TIPOS.includes(m[1])) return res.status(400).json({ error: "La foto tiene que ser JPG, PNG o WebP" });
  if (Buffer.byteLength(m[2], "base64") > MAX_BYTES) return res.status(413).json({ error: "La foto es demasiado grande" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query("SELECT id FROM products WHERE id = $1 FOR UPDATE", [id]);
    if (!rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Producto no encontrado" });
    }
    await client.query(
      `INSERT INTO product_images (product_id, mime, data, updated_at) VALUES ($1, $2, $3, NOW())
       ON CONFLICT (product_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = NOW()`,
      [id, m[1], m[2]]
    );
    const imageUrl = `/api/product-images/${id}?v=${Date.now()}`;
    await client.query("UPDATE products SET image_url = $2, updated_at = NOW() WHERE id = $1", [id, imageUrl]);
    await client.query("COMMIT");
    res.json({ image_url: imageUrl });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(500).json({ error: "No se pudo guardar la foto" });
  } finally {
    client.release();
  }
});

router.delete("/:id", authMiddleware, async (req, res) => {
  const id = req.params.id;
  if (!UUID.test(id)) return res.status(400).json({ error: "Producto inválido" });
  try {
    await pool.query("DELETE FROM product_images WHERE product_id = $1", [id]);
    await pool.query("UPDATE products SET image_url = NULL, updated_at = NOW() WHERE id = $1", [id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "No se pudo quitar la foto" });
  }
});

module.exports = router;
