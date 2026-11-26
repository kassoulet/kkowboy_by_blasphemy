import sys,hashlib
import emucore as E
from PIL import Image
OUT=sys.argv[1]; E.keybytes[:]=[0,0x50]*12+[0x0d]
start=0x5ab60; last=None
for k in range(int(sys.argv[2])):
    E.run(start,n=300000000); start=E.ireg('EIP')
    d=bytes(E.mu.mem_read(E.LFB,640*480*3)); h=hashlib.md5(d).hexdigest()[:8]
    print(k,hex(start),sum(1 for b in d if b),h,dict(list(E.cnt.items())[-3:]),flush=True)
    if h!=last: Image.frombytes('RGB',(640,480),d).save(f'{OUT}_{k:03d}.png'); last=h
