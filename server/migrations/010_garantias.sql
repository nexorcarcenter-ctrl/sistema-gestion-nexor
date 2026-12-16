-- Garantia de cada producto, en meses: 3, 6 o 12. NULL o 0 = sin garantia.
--
-- Al vender, cada linea de la venta se queda con una copia del plazo
-- (items_json.warranty_months): si despues cambia la garantia del producto,
-- las ventas viejas conservan la que tenian.
ALTER TABLE products ADD COLUMN IF NOT EXISTS warranty_months INTEGER;
