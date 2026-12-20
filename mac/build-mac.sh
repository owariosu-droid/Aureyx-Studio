#!/bin/sh
# Run on macOS with Apple Command Line Tools and Node 22.13+ installed.
set -eu
cd "$(dirname "$0")/.."
npm ci
npm run build
mkdir -p mac/build
xcrun clang -fobjc-arc -fblocks -Os -mmacosx-version-min=11.0 -arch arm64 -arch x86_64 -framework AppKit -framework WebKit mac/Studio.m -o mac/build/Aureyx
node scripts/bundle.mjs
codesign --force -s - 'mac/build/Aureyx Studio.app'
codesign --verify --strict 'mac/build/Aureyx Studio.app'
ditto -c -k --keepParent 'mac/build/Aureyx Studio.app' 'mac/build/Aureyx-Studio-macOS.zip'
