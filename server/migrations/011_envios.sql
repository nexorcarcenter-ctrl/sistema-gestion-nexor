-- Ventas con envio a domicilio y su etiqueta de 10x15.
--
-- Los datos del envio se guardan en la venta (no se leen de la ficha del
-- cliente al imprimir): si el cliente cambia de direccion, la etiqueta de una
-- venta vieja sigue diciendo a donde se mando.
--
-- Si el cliente paga despues (transferencia o contra entrega), la venta se
-- guarda como venta a credito: queda en Cuentas a cobrar y el cobro se
-- registra ahi cuando llega la plata.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS shipping BOOLEAN DEFAULT FALSE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_name TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_doc TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_phone TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_address TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_department TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_locality TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_agency TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_packages INTEGER DEFAULT 1;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_notes TEXT;
CREATE INDEX IF NOT EXISTS idx_sales_shipping ON sales(shipping) WHERE shipping;

-- El departamento y la localidad del cliente, para proponerlos al enviarle
ALTER TABLE customers ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS locality TEXT;
