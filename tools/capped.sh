#!/bin/sh
# tools/capped.sh CMD... : run CMD in its own systemd scope with a hard memory limit (MEMCAP, default 3G, no swap). A runaway is then
# killed alone (exit 137) instead of exhausting the machine and taking the terminal with it. node's --max-old-space-size does not do
# this: typed arrays live outside the V8 heap.
exec systemd-run --user --scope -q -p MemoryMax="${MEMCAP:-3G}" -p MemorySwapMax=0 -- "$@"
