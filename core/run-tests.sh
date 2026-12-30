#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
java -cp out:out-test campusflow.core.CoreTests ../docs/data/campus.csv
