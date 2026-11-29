-- Compras y Proveedores se habilitan por rol, pero a veces hay que dejar
-- afuera a una persona puntual sin cambiarle el rol (sigue siendo gerente
-- para todo lo demas). Con esta marca, esa persona ve "Proximamente" en
-- Compras y Proveedores y el servidor le rechaza esos pedidos.

ALTER TABLE users ADD COLUMN IF NOT EXISTS compras_ocultas BOOLEAN NOT NULL DEFAULT FALSE;
