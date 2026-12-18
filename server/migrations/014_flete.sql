-- Quien paga el flete del envio (aparte de si el producto esta pago):
--   'destino' = lo paga quien recibe (lo normal)
--   'pago'    = lo paga Nexor (excepciones: reenvios, reposiciones)
-- ship_freight_amount: lo que tiene que cobrar el cadete por el flete, si se
-- carga (cadeteria propia en Montevideo). Vacio = lo cobra la agencia segun su tarifa.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_freight TEXT DEFAULT 'destino';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_freight_amount NUMERIC;
