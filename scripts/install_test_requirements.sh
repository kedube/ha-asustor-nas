#!/usr/bin/env bash
# Install requirements_test.txt with the library versions Home Assistant uses.
#
# Home Assistant pins libraries such as habluetooth in its constraints file,
# not in its package metadata, so a plain install takes the newest release of
# each, including ones the pinned Home Assistant does not work with. The file
# comes with Home Assistant, so install once to get it and again to apply it.
set -euo pipefail

cd "$(dirname "$0")/.."

python -m pip install -r requirements_test.txt
home_assistant="$(python -c 'import homeassistant; print(homeassistant.__path__[0])')"
python -m pip install -r requirements_test.txt \
  -c "$home_assistant/package_constraints.txt"
