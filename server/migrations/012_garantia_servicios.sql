-- Garantia de la mano de obra de una orden de servicio, en meses (3, 6 o 12).
-- La elige Alexander en el detalle de la orden; se guarda para que al
-- reimprimir el certificado salga igual. NULL = todavia no se eligio (se usa 12).
--
-- Los productos usados en la orden guardan su propia garantia dentro de
-- services[].products[].warranty_months, copiada del producto al agregarlo.
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS warranty_months INTEGER;
