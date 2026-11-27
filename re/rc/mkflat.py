# mkflat.py SNAP FLAT.bin : first 0x200000 bytes of the snapshot (code + rodata + data) for the recompiler (switch tables)
import json,sys
j=json.load(open(sys.argv[1]+'.json')); b=open(sys.argv[1]+'.bin','rb').read(); out=bytearray(0x200000)
for i,p in enumerate(j['pages']):
    if p<0x200000: out[p:p+4096]=b[i*4096:i*4096+4096]
open(sys.argv[2],'wb').write(out)
