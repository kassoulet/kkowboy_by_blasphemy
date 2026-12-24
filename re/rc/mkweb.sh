#!/bin/sh
# mkweb.sh CKDIR : copy the recompile + the data the offline oracle needs into ../oracle/recompile.  CKDIR = output of mkck.mjs (chains.json, ck.json, ck/).
# needs ~/tmp/claude/kk/s/k0.{json,bin} (re/snap.py 0) and js/kk.gen.mjs built by gen.sh (production build, entries must include the resume pcs of chains.json: see NOTES Session 11)
cd "$(dirname "$0")" || exit 1; W=../oracle/recompile; mkdir -p $W/ck
cp core.mjs js/x86rt.mjs js/libm.mjs js/kk.gen.mjs ticks.json $W/
cp $1/chains.json $1/ck.json $W/; cp $1/ck/*.bin $W/ck/
cp $HOME/tmp/claude/kk/s/k0.json $W/snap.json
python3 -c "import zlib,sys;d=open('$HOME/tmp/claude/kk/s/k0.bin','rb').read();c=zlib.compressobj(9,zlib.DEFLATED,-15);open(sys.argv[1],'wb').write(c.compress(d)+c.flush())" $W/snap.bin.z
du -sh $W
