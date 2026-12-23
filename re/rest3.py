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
smp=[]
lw=collections.Counter(); hot=collections.Counter(); nz=[0]
amin=[1<<40,0]
def wh(uc,acc,addr,size,val,u):
    lw[E.ireg('EIP')>>4]+=1; amin[0]=min(amin[0],addr); amin[1]=max(amin[1],addr)
    if len(smp)<6 and val: smp.append((hex(addr),hex(val),size,hex(E.ireg('ECX'))))
E.mu.hook_add(UC_HOOK_MEM_WRITE,wh,begin=0x30000000,end=0x3012bfff)
st=E.ireg('EIP'); N=int(sys.argv[1]); t0=time.time()
for k in range(N):
    if E.u32(0x17f8ec4)==2: tick(); st=E.ireg('EIP')
    E.run(st,n=3000000); st=E.ireg('EIP'); hot[st>>8]+=1
    if k%10==9:
        lfb=bytes(E.mu.mem_read(0x30000000,640*480*3)); print(k,int(time.time()-t0),'s eip',hex(st),'nz',sum(1 for b in lfb[::97] if b),'lfbw',sum(lw.values()),'pos',hex(E.u32(0x10c998)),flush=True)
print('range',hex(amin[0]),hex(amin[1]),smp); print('LFB writers',[(hex(a<<4),n) for a,n in lw.most_common(8)]); print('hot',[(hex(a<<8),n) for a,n in hot.most_common(8)])
