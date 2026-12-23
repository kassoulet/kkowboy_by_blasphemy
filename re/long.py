import os
import sys,time,hashlib
import emucore as E
from PIL import Image
E.keybytes[:]=[0,0x50]*12+[0x0d]
t=time.time(); step=int(sys.argv[1]); st=0x5ab60
for k in range(int(sys.argv[2])):
    E.run(st,n=step); st=E.ireg('EIP')
    d=bytes(E.mu.mem_read(E.LFB,640*480*3)); print(k,'%ds'%(time.time()-t),hex(st),sum(1 for b in d if b),hashlib.md5(d).hexdigest()[:6],dict(E.cnt),flush=True)
    Image.frombytes('RGB',(640,480),d).save(os.path.expanduser('~/tmp/claude/kk/o/l%03d.png')%k)
