#!/usr/bin/env python3
"""KKOWBOY.DAT = 'Blasphemy Library File': payload XOR 0x2a (PNG images), trailing plain directory of 21-byte entries
(name[13] NUL-padded, u32 size, u32 offset). Usage: extract_dat.py KKOWBOY.DAT outdir"""
import sys,os,struct,re
raw=open(sys.argv[1],'rb').read(); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
i=raw.find(b'ABC8'); n=0
while re.fullmatch(rb'[A-Z0-9_]+\.[A-Z0-9]{3}\0*',raw[i:i+13]):
    name=raw[i:i+13].split(b'\0')[0].decode(); sz,off=struct.unpack('<II',raw[i+13:i+21]); i+=21
    open(f'{out}/{name}','wb').write(bytes(b^0x2a for b in raw[off:off+sz])); n+=1; print(name,sz,off)
print(n,'files; trailer',raw[i:])
