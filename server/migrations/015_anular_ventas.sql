-- Anular una venta: no se borra, queda con status 'cancelled' y estos datos.
-- Al anular se devuelve el stock y se deshacen los cobros (ver POST /api/sales/:id/cancel).
ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
