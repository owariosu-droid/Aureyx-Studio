#!/bin/sh
set -eu
uname -m
mkdir -p "$RUNNER_TEMP/launch"
ditto -x -k mac/build/Aureyx-Studio-macOS.zip "$RUNNER_TEMP/launch"
cd "$RUNNER_TEMP/launch"
codesign --verify --strict --verbose=2 'Aureyx Studio.app'
lipo 'Aureyx Studio.app/Contents/MacOS/Aureyx' -verify_arch arm64 x86_64
python3 - <<'PY'
import os, subprocess
result = subprocess.run(
    ["Aureyx Studio.app/Contents/MacOS/Aureyx"],
    env={**os.environ, "AUREYX_LAUNCH_CHECK": "1"},
    check=True, timeout=60, stdout=subprocess.PIPE, text=True,
)
print(result.stdout)
assert "48 kHz WAV drop passed" in result.stdout
PY
