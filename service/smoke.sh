#!/usr/bin/env bash
set -euo pipefail
url=http://127.0.0.1:8081/api
route="$url/route?from=college-union-building&to=pennsylvania-hall"
auth="planner:${API_PASSWORD:?}"
for i in $(seq 1 60); do
  if curl -sf -u "$auth" "$route" >/dev/null; then break; fi
  sleep 1
done
test "$(curl -s -o /dev/null -w '%{http_code}' -H 'Accept: application/json' "$route")" = 401
curl -fsS -u "$auth" "$route" | jq -e '.metres > 343.60 and .metres < 343.62 and .path[0] == "college-union-building"'
curl -fsS -u "$auth" "$url/nearby?lat=39.8349268&lon=-77.2368843" | jq -e '.[0].id == "science-center" and .[0].metres < 1'
test "$(curl -su "$auth" -o /dev/null -w '%{http_code}' "$url/nearby?lat=95&lon=0")" = 400
test "$(curl -su "$auth" -o /dev/null -w '%{http_code}' "$url/route?from=missing&to=hanson-hall")" = 404
