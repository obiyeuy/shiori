#!/bin/sh
# One project per Docker host. Never delete volumes or unrelated Docker resources.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
ENV_FILE=${SITE_ENV_FILE:-.local/site.env}
compose() {
  docker compose --project-name personal-site --env-file "$ENV_FILE" -f "$ROOT/compose.yaml" --profile web "$@"
}
case "${1:-status}" in
  status) compose ps ;;
  logs) compose logs --tail 100 web ;;
  deploy)
    compose config --quiet
    compose build web
    # Retain old images and unrelated services; migrations are an explicit step.
    compose up -d --wait --wait-timeout 120 web
    compose ps
    ;;
  *) printf '%s\n' 'Usage: sh ops/site.sh [status|logs|deploy]' >&2; exit 2 ;;
esac
