#!/usr/bin/env bash
# Runs on the blog host. Install as /usr/local/bin/blog-deploy and restrict the
# deploy key to this command. Reads /etc/blog-deploy.env; see the README CD section.
set -euo pipefail

CONFIG_FILE="${BLOG_DEPLOY_CONFIG:-/etc/blog-deploy.env}"
if [[ -r "$CONFIG_FILE" ]]; then
  # shellcheck disable=SC1090
  . "$CONFIG_FILE"
fi

: "${COMPOSE_DIR:?COMPOSE_DIR is not set in $CONFIG_FILE}"
: "${IMAGE_REPO:?IMAGE_REPO is not set in $CONFIG_FILE}"
STATE_DIR="${STATE_DIR:-/var/lib/blog-deploy}"
LOCAL_IMAGE="${LOCAL_IMAGE:-changye-blog:local}"
ROLLBACK_TAG="${ROLLBACK_TAG:-blog-deploy:rollback}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"
HEALTH_URLS="${HEALTH_URLS:-http://127.0.0.1/favicon.svg}"
HEALTH_HOST="${HEALTH_HOST:-}"
COMPOSE_ENV_FILE="${COMPOSE_ENV_FILE:-$COMPOSE_DIR/.env}"

log() { printf '[blog-deploy] %s\n' "$*"; }
die() { log "ERROR: $*"; exit 1; }

valid_tag() {
  [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$ ]]
}

compose() {
  local args=(--project-directory "$COMPOSE_DIR" --env-file "$COMPOSE_ENV_FILE")
  if [[ -n "${COMPOSE_PROJECT_NAME:-}" ]]; then
    args=(--project-name "$COMPOSE_PROJECT_NAME" "${args[@]}")
  fi
  docker compose "${args[@]}" "$@"
}

write_state() {
  local name="$1"
  shift
  printf '%s\n' "$@" > "$STATE_DIR/$name.tmp"
  mv "$STATE_DIR/$name.tmp" "$STATE_DIR/$name"
}

read_state_value() {
  local file="$1" key="$2"
  [[ -r "$file" ]] || return 0
  sed -n "s/^$key=//p" "$file" | head -n 1
}

running_image_id() {
  docker inspect --format '{{.Image}}' blog 2>/dev/null || true
}

wait_healthy() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT)) cid status url
  while (( SECONDS < deadline )); do
    cid=$(compose ps -q blog 2>/dev/null || true)
    if [[ -n "$cid" ]]; then
      status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || true)
      if [[ "$status" == "healthy" ]]; then
        for url in $HEALTH_URLS; do
          if [[ -n "$HEALTH_HOST" ]]; then
            curl -fsS --max-time 10 -H "Host: $HEALTH_HOST" "$url" >/dev/null || return 1
          else
            curl -fsS --max-time 10 "$url" >/dev/null || return 1
          fi
        done
        return 0
      fi
    fi
    sleep 3
  done
  return 1
}

switch_to() {
  local image="$1"
  log "switching blog to $image"
  docker tag "$image" "$LOCAL_IMAGE"
  compose up -d --no-build blog
}

reconcile_pending() {
  local pending="$STATE_DIR/pending" rollback_id target
  [[ -f "$pending" ]] || return 0
  rollback_id=$(read_state_value "$pending" rollback)
  target=$(read_state_value "$pending" target)
  log "found an unfinished deploy (target: ${target:-unknown})"
  if [[ -n "$rollback_id" ]] && docker image inspect "$rollback_id" >/dev/null 2>&1; then
    log "restoring $rollback_id"
    docker tag "$rollback_id" "$LOCAL_IMAGE"
    compose up -d --no-build blog || die "could not restore the unfinished deploy"
    wait_healthy || die "restored blog is not healthy"
  else
    log "no rollback image for the unfinished deploy; leaving the running container"
  fi
  rm -f "$pending"
}

deploy() {
  local tag="$1" image rollback_id
  valid_tag "$tag" || die "invalid image tag: $tag"
  image="$IMAGE_REPO:$tag"

  mkdir -p "$STATE_DIR"
  exec 9>"$STATE_DIR/deploy.lock"
  flock -n 9 || die "another deploy is running"

  reconcile_pending

  log "pulling $image"
  docker pull "$image"

  rollback_id=$(running_image_id)
  if [[ -n "$rollback_id" ]]; then
    docker tag "$rollback_id" "$ROLLBACK_TAG"
    log "saved the running image $rollback_id"
  else
    log "no running blog container; this deploy has no automatic rollback target"
  fi
  write_state pending "rollback=$rollback_id" "target=$image"

  if switch_to "$image" && wait_healthy; then
    rm -f "$STATE_DIR/pending"
    write_state current "$image"
    log "deployed $image"
    return 0
  fi

  log "deploy of $image failed"
  if [[ -z "$rollback_id" ]]; then
    die "no rollback image; the blog container is left on the failed image"
  fi
  log "rolling back to $rollback_id"
  docker tag "$rollback_id" "$LOCAL_IMAGE"
  compose up -d --no-build blog || die "rollback container failed to start"
  wait_healthy || die "rollback container is not healthy"
  rm -f "$STATE_DIR/pending"
  log "rollback is healthy; the deploy still failed"
  exit 1
}

rollback() {
  mkdir -p "$STATE_DIR"
  exec 9>"$STATE_DIR/deploy.lock"
  flock -n 9 || die "another deploy is running"
  reconcile_pending
  docker image inspect "$ROLLBACK_TAG" >/dev/null 2>&1 || die "no rollback image at $ROLLBACK_TAG"
  switch_to "$ROLLBACK_TAG"
  wait_healthy || die "rollback container is not healthy"
  write_state current "$ROLLBACK_TAG"
  log "rollback is healthy"
}

command -v docker >/dev/null || die "docker is required"
command -v flock >/dev/null || die "flock is required"
command -v curl >/dev/null || die "curl is required"

cmd="${SSH_ORIGINAL_COMMAND:-}"
if [[ -z "$cmd" ]]; then
  cmd="$*"
fi
[[ -n "$cmd" ]] || die "usage: deploy <tag> | rollback"
read -r action arg rest <<<"$cmd"
case "$action" in
  deploy)
    [[ -n "${arg:-}" && -z "${rest:-}" ]] || die "usage: deploy <tag>"
    deploy "$arg"
    ;;
  rollback)
    [[ -z "${arg:-}" && -z "${rest:-}" ]] || die "usage: rollback"
    rollback
    ;;
  *)
    die "unknown command: $cmd"
    ;;
esac