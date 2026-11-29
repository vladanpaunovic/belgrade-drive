# Invoked inside the VM with a process-wide flock, including during startup.
set -eu
cd /vercel/sandbox
if [ ! -f city/revision ] || [ "$(cat city/revision)" != "$CITY_REVISION" ]; then
  mkdir -p stage
  rm -rf stage/city
  mkdir stage/city
  curl -fsSL --retry 2 --max-time 75 "$CITY_BUNDLE" | tar -xz -C stage/city
  printf '%s' "$CITY_REVISION" > stage/city/revision
  rm -rf city
  mv stage/city city
fi
umask 077
printf '%s' "$CITY_LEASE_KEY" > /tmp/belgrade-lease
cd city
exec node server/multiplayer/index.js
