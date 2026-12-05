#!/usr/bin/env bash
# Builds the bot's image, copies it to DEPLOY_HOST over SSH and (re)starts its container there with sudo.
set -euo pipefail

bot_dir="$(cd "$(dirname "$0")/.." && pwd)"
repo_dir="$(cd "$bot_dir/../.." && pwd)"

host="${DEPLOY_HOST:?Set DEPLOY_HOST to the SSH destination, e.g. pi@192.168.1.10}"
platform="${DEPLOY_PLATFORM:-linux/arm64}"
image="${DEPLOY_IMAGE:-mudae-watcher-bot:latest}"
container="${DEPLOY_CONTAINER:-mudae-watcher-bot}"
env_file="${DEPLOY_ENV_FILE:-$bot_dir/.env}"

if [[ ! -f "$env_file" ]]; then
  echo "Bot env file not found: $env_file (set DEPLOY_ENV_FILE)" >&2
  exit 1
fi

# Each remote `sudo -S` reads this line from stdin, so the rest of stdin still reaches its command.
sudo_password=""
if ! ssh "$host" sudo --non-interactive true 2>/dev/null; then
  read -rsp "sudo password for $host: " password
  echo
  sudo_password="$password"$'\n'
  if ! printf '%s' "$sudo_password" | ssh "$host" "sudo -S -p '' true" 2>/dev/null; then
    echo "Wrong sudo password for $host" >&2
    exit 1
  fi
fi

echo "Building $image for $platform"
docker buildx build --platform "$platform" --tag "$image" --load \
  --file "$bot_dir/Dockerfile" "$repo_dir"

echo "Copying $image to $host"
{ printf '%s' "$sudo_password"; docker save "$image"; } \
  | ssh "$host" "sudo -S -p '' docker load"

echo "Restarting $container on $host"
restart="docker rm --force $container >/dev/null 2>&1 || true; \
docker run --detach --init --restart unless-stopped --name $container --env-file /dev/stdin $image; \
docker image prune --force >/dev/null"
{ printf '%s' "$sudo_password"; cat "$env_file"; } \
  | ssh "$host" "sudo -S -p '' sh -c $(printf %q "$restart")"

echo "Deployed. Logs: ssh $host sudo docker logs --follow $container"
