-- Un pago puede salir por varios medios (parte en efectivo, parte por
-- transferencia) y un pago al proveedor puede cubrir varias compras. Cada
-- fila de purchase_payments sigue siendo un monto, por un medio, a una
-- compra, con su gasto; las filas que salieron juntas comparten payment_group.
ALTER TABLE purchase_payments ADD COLUMN IF NOT EXISTS payment_group TEXT;
CREATE INDEX IF NOT EXISTS idx_pp_group ON purchase_payments(payment_group);
