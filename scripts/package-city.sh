#!/bin/sh
# Only production serves the sandbox runtime. Include the server's installed
# dependencies so waking up doesn't depend on npm or a Git checkout.
set -eu
[ "${VERCEL_ENV:-}" = production ] || exit 0
release=${VERCEL_GIT_COMMIT_SHA:-${VERCEL_DEPLOYMENT_ID:?}}
deps=$(npm query '#ws, #ws *, #three, #three *, #parse5, #parse5 *, #gtfs-realtime-bindings, #gtfs-realtime-bindings *' |
  node -e "let s='';process.stdin.on('data',b=>s+=b);process.stdin.on('end',()=>console.log(JSON.parse(s).map(p=>p.location).join('\n')))")
[ -n "$deps" ]
printf '%s\n' "$deps" | tar -czf "dist/city-server-$release.tgz" -T - \
  package.json server src public/data/stari-grad.json public/data/elevation.json \
  public/data/transit.json public/data/transit-fleet.json.gz public/data/city
