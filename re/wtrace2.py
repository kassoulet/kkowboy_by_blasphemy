# wtrace.py NFRAMES ADDR LEN : who writes [ADDR,ADDR+LEN) during the first NFRAMES frames (EIP histogram + first writer's return chain)
import os
import pickle,struct,sys,collections
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568; PER=300000; NF=int(sys.argv[1]); A=int(sys.argv[2],16); L=int(sys.argv[3],16)
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
nf=[0]; ticks=[0]; rets=set(); c=collections.Counter()
def snap(uc,a,s,u): nf[0]+=1
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
W=[]
def wr(uc,acc,addr,size,val,u):
    c[(nf[0],hex(E.ireg('EIP')))]+=1; W.append((nf[0],hex(E.ireg('EIP')),hex(addr),size,hex(val&0xffffffff),hex(E.ireg('EAX')),hex(E.ireg('EDX'))))
E.mu.hook_add(UC_HOOK_MEM_WRITE,wr,begin=A,end=A+L-1)
def rt(uc,a,sz,u):
    print('render nf',nf[0],'t',struct.unpack('<d',bytes(E.mu.mem_read(E.ireg('ESP'),8)))[0],'ticks',ticks[0],flush=True)
E.mu.hook_add(UC_HOOK_CODE,rt,begin=0x1da3c,end=0x1da3c)
st=E.ireg('EIP')
for k in range(100000):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); ticks[0]+=1; st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
    if nf[0]>=NF: break
for w in W: print(w)
