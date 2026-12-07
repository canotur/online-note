#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="$ROOT/etherpad"
if [ -d "$TARGET/.git" ]; then echo "Etherpad repository already exists: $TARGET"; exit 0; fi
git clone --branch v3.3.3 --depth 1 https://github.com/ether/etherpad.git "$TARGET"
echo "Etherpad v3.3.3 checked out at: $TARGET"
