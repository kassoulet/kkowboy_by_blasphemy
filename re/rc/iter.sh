#!/bin/sh
# iter.sh N : regenerate and run N frames; each "ind to non-function 0xADDR" is appended to entries.txt and retried
cd "$(dirname "$0")"; for i in $(seq 1 ${MAXIT:-40}); do ./gen.sh >/dev/null 2>&1; out=$(node run.mjs $HOME/tmp/claude/kk/s/k0 ../golden/run2 $1 2>&1); echo "$out" | tail -4
 a=$(echo "$out" | sed -n 's/.*ind to non-function 0x\([0-9a-f]*\).*/\1/p' | head -1); [ -z "$a" ] && break; echo " $a" >> entries.txt; tr '\n' ' ' < entries.txt > e2; mv e2 entries.txt; done
