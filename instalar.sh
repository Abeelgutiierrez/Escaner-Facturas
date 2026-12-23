#!/bin/sh
# Instala o actualiza ANAX Facturas en un servidor Linux con Docker.
#   sh instalar.sh
set -eu
cd "$(dirname "$0")"

docker compose version >/dev/null 2>&1 || {
  echo "Falta Docker con Compose. Instálalo y vuelve a ejecutar: https://docs.docker.com/engine/install/"
  exit 1
}

secreto() { # pregunta, sin mostrar lo que se escribe
  printf '%s' "$1" >&2
  [ -t 0 ] && stty -echo
  read -r valor || valor=
  [ -t 0 ] && stty echo
  echo >&2
  printf '%s' "$valor"
}
entre_comillas() { # valor literal para .env
  printf "'%s'" "$(printf '%s' "$1" | sed "s/'/\\\\'/g")"
}

if [ ! -f .env ]; then
  clave=$(secreto "Contraseña para entrar, mínimo 8 caracteres (Intro para crearla al abrir la aplicación): ")
  while [ -n "$clave" ] && [ ${#clave} -lt 8 ]; do
    clave=$(secreto "Demasiado corta. Mínimo 8 caracteres, o Intro: ")
  done
  api=$(secreto "Clave de la API de Anthropic, opcional (Intro para la lectura gratuita): ")
  printf 'Dominio, por ejemplo facturas.minegocio.es (Intro si no tienes): '
  read -r dominio || dominio=
  umask 077
  {
    echo "PANEL_PASSWORD=$(entre_comillas "$clave")"
    echo "ANTHROPIC_API_KEY=$(entre_comillas "$api")"
    echo "DOMINIO=$dominio"
  } >.env
fi

dominio=$(sed -n 's/^DOMINIO=//p' .env)
if [ -n "$dominio" ]; then
  docker compose --profile https up -d --build --wait
  echo "Listo: https://$dominio"
else
  docker compose up -d --build --wait
  echo "Listo: http://localhost:3000 (solo desde este equipo; para usarlo desde fuera añade DOMINIO en .env)"
fi
