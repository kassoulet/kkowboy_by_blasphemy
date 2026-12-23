#!/bin/sh
# mkdis.sh SNAP : flat.bin + code.dis (objdump of 0x10000-0x78000 of the snapshot) for gen.sh.   SNAP = ~/tmp/claude/kk/s/k0 (re/snap.py 0 ~/tmp/claude/kk/s/k0)
cd "$(dirname "$0")"; python3 mkflat.py "$1" $HOME/tmp/claude/kk/s/flat.bin
python3 -c "b=open('$HOME/tmp/claude/kk/s/flat.bin','rb').read();open('$HOME/tmp/claude/kk/s/code.bin','wb').write(b[0x10000:0x78000])"
objdump -D -b binary -mi386 -Mintel --adjust-vma=0x10000 $HOME/tmp/claude/kk/s/code.bin > code.dis
