# restore ck.pkl, run N chunks with LFB-write + EIP histogram
import os
import pickle,struct,sys,time,collections
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
amin=[1<<40,0]; last=[]
lw=collections.Counter(); hot=collections.Counter(); nz=[0]
def wh(uc,acc,addr,size,val,u):
    lw[E.ireg('EIP')>>4]+=1; amin[0]=min(amin[0],addr); amin[1]=max(amin[1],addr); last[:]=[(hex(addr),hex(val),size)]
E.mu.hook_add(UC_HOOK_MEM_WRITE,wh,begin=0x30000000,end=0x3012bfff)
from PIL import Image
st=E.ireg('EIP'); N=int(sys.argv[1]); PER=int(sys.argv[2]); best=0; saved=0
for k in range(N):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
    lfb=bytes(E.mu.mem_read(0x30000000,640*480*3)); nz=sum(1 for b in lfb[::97] if b)
    if k<12: print(k,'nz',nz,'full',sum(1 for b in lfb if b),'wr',hex(amin[0]),hex(amin[1]),last,hex(E.ireg('EIP')),flush=True); amin[:]=[1<<40,0]
    if nz>best*1.5 and nz>50:
        best=nz; Image.frombytes('RGB',(640,480),lfb).save(os.path.expanduser('~/tmp/claude/kk/g_%04d.png')%k); saved+=1; print('FRAME',k,nz,hex(E.u32(0x10c998)),flush=True)
    if k%100==0: print(k,nz,flush=True)
