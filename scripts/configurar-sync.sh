#!/bin/bash
# Guarda en .env.sync las URL de las bases para scripts/sync-db.sh, tomándolas
# del portapapeles. No las muestra en pantalla.
# Uso: bash scripts/configurar-sync.sh

ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env.sync"

leer() {
  local nombre="$1" donde="$2" url
  echo ""
  echo "→ En Railway, entorno $donde: servicio Postgres → Variables → DATABASE_PUBLIC_URL → copiala."
  read -p "  Cuando la tengas copiada, apretá Enter… " _
  url="$(pbpaste | tr -d '[:space:]')"
  if [[ ! "$url" =~ ^postgres(ql)?:// ]]; then
    echo "  ✗ Lo copiado no parece una URL de Postgres (tiene que empezar con postgresql://). Probá de nuevo." >&2
    return 1
  fi
  if [[ "$url" == *".railway.internal"* ]]; then
    echo "  ✗ Esa es la URL interna (DATABASE_URL). Copiá DATABASE_PUBLIC_URL." >&2
    return 1
  fi
  echo "  ✓ Tomada ($(echo "$url" | sed -E 's#^(postgres(ql)?://[^:]+):[^@]*@([^/]+).*#\1:***@\3#'))"
  printf -v "$nombre" '%s' "$url"
}

until leer PROD "PRODUCTION"; do :; done
until leer TEST "Dev"; do :; done

if [ "$PROD" == "$TEST" ]; then
  echo "✗ Copiaste la misma URL dos veces. No se guardó nada." >&2
  exit 1
fi

ACTIVOS="$(grep -E '^DEV_USUARIOS_ACTIVOS=' "$ENV_FILE" 2>/dev/null | cut -d= -f2-)"
umask 077
cat > "$ENV_FILE" <<EOF
# Copiar datos de production a Dev: bash scripts/sync-db.sh
# Este archivo NO se sube a git.
PROD_DB_URL=$PROD
TEST_DB_URL=$TEST
# Opcional: usuarios que quedan activos en Dev, separados por coma. Vacío = solo los admin.
DEV_USUARIOS_ACTIVOS=$ACTIVOS
EOF
printf '' | pbcopy
echo ""
echo "✓ Guardado en .env.sync (y vacié el portapapeles)."
echo "  Para copiar los datos: bash scripts/sync-db.sh"
