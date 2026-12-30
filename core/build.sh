#!/usr/bin/env bash
# Compile the algorithm core and its tests with the plain JDK (no Maven/Gradle needed). Run from anywhere.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf out out-test && mkdir -p out out-test
javac -Xlint:all -d out src/main/java/campusflow/core/*.java
javac -Xlint:all -d out-test -cp out src/test/java/campusflow/core/*.java
