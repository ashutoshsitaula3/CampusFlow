#!/usr/bin/env bash
# Usage: core/run-benchmark.sh [--sizes 1000,10000,100000] [--queries 200] [--rounds 5] [--seed 20260101] [--out ../benchmarks/results]
# Default output directory is benchmarks/results at the repository root.
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
if [[ " $* " != *" --out "* ]]; then set -- "$@" --out ../benchmarks/results; fi
java -cp out campusflow.core.Benchmark "$@"
