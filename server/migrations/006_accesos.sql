-- Registro de accesos de los usuarios.
--
-- La sesion dura 30 dias, asi que alguien puede usar el sistema un mes sin
-- volver a loguearse: por eso se guardan dos cosas distintas. El ultimo
-- ingreso (cuando puso usuario y contraseña) y el ultimo uso (cualquier
-- pedido con sesion valida, anotado como mucho cada 5 minutos).

ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_count INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS user_logins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  username TEXT,
  logged_at TIMESTAMPTZ DEFAULT NOW(),
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_user_logins_user ON user_logins(user_id, logged_at DESC);
