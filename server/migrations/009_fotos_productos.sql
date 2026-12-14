-- Foto de cada producto. Va en una tabla aparte y no en products para que
-- listar productos no arrastre las imagenes: products.image_url guarda solo
-- el link (/api/product-images/<id>?v=<fecha>), que es lo que ya leen el
-- Punto de Venta y la lista de productos.
-- La imagen va en base64 (TEXT) y no en BYTEA: scripts/sync-db.js copia las
-- filas como JSON, y un BYTEA no sobrevive ese viaje.
CREATE TABLE IF NOT EXISTS product_images (
  product_id UUID PRIMARY KEY,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
