-- Envio contra reembolso: la agencia le cobra al cliente al entregar y despues
-- le gira la plata a Nexor. Distinto de "paga despues" (el cliente le paga a
-- Nexor directo, por ejemplo por transferencia): ahi la agencia NO cobra.
--
-- Las ventas con envio a credito hechas antes de separar las dos opciones se
-- imprimian con "COBRAR": quedan como contra reembolso.
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_cod BOOLEAN;
UPDATE sales SET ship_cod = (COALESCE(shipping, FALSE) AND payment_type = 'credito') WHERE ship_cod IS NULL;
ALTER TABLE sales ALTER COLUMN ship_cod SET DEFAULT FALSE;
