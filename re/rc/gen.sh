#!/bin/sh
# re/rc/gen.sh : recompile the code of KKOWBOY.EXE (0x10000-0x6c000) -> js/kk.gen.mjs.  needs ~/tmp/claude/kk/s/flat.bin (mkflat.py) and code.dis (objdump of the image, see NOTES)
cd "$(dirname "$0")" || exit 1
export CLO=10000 CHI=78000 FP24=1
ENTRIES=${ENTRIES:-$(cat entries.txt)}
export ENTRIES
python3 mk_fix.py ${FLAT:-$HOME/tmp/claude/kk/s/flat.bin} code.dis code.fix >/dev/null
FLAT=${FLAT:-$HOME/tmp/claude/kk/s/flat.bin} PATCHES="4a61c=R.H.frame();@@1d450=R.H.tick();@@$(cat patches.txt | tr -d '\n' )${EXTRAP}" RANGE=10000-78000 NATIVES="$(cat natives.env)" python3 x86js.py ${OUT:-js/kk.gen.mjs} code.dis code.fix -- 4a61c 1d47a 313e9 1da3f 4e568 ${ENTRIES} | grep -v '^called'
