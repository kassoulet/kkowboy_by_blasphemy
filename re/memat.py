# memat.py PC OUT [N] : dump 0..0x5400000 at the N-th execution of PC after the K0 snapshot point (same schedule as snap.py)
import pickle,struct,sys,json
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
PC=int(sys.argv[1],16); OUT=sys.argv[2]; N=int(sys.argv[3]) if len(sys.argv)>3 else 1
ISR=0x4e568; PER=300000
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
nf=[0]; rets=set(); cnt=[0]
def snap(uc,a,s,u): nf[0]+=1
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
def at(uc,a,s,u):
    if nf[0]>=1:
        cnt[0]+=1
        if cnt[0]==N:
            open(OUT,'wb').write(bytes(E.mu.mem_read(0,0x5400000))); print('DUMPED',nf[0],flush=True); import os; os._exit(0)
E.mu.hook_add(UC_HOOK_CODE,at,begin=PC,end=PC)
st=E.ireg('EIP')
for k in range(100000):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
