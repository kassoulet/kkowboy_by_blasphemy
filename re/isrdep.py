# isrdep.py NF : addresses written by the timer ISR (with the value changed) and read by the main thread during frame NF (EIP histogram)
import os
import pickle,struct,sys,collections
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568; PER=300000; NF=int(sys.argv[1])
inisr=[0]
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR); inisr[0]=1
nf=[0]; rets=set(); W=set(); rd=collections.Counter()
def snap(uc,a,s,u): nf[0]+=1
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
def isr_end(uc,a,s,u): inisr[0]=0
E.mu.hook_add(UC_HOOK_CODE,isr_end,begin=0x4e869,end=0x4e869)
def wr(uc,acc,addr,size,val,u):
    if nf[0]==NF and inisr[0]:
        for i in range(size): W.add(addr+i)
E.mu.hook_add(UC_HOOK_MEM_WRITE,wr,begin=0x100000,end=0x1818000)
def rdh(uc,acc,addr,size,val,u):
    if nf[0]==NF and not inisr[0]:
        if any((addr+i) in W for i in range(size)): rd[(hex(E.ireg('EIP')),hex(addr))]+=1
E.mu.hook_add(UC_HOOK_MEM_READ,rdh,begin=0x100000,end=0x1818000)
st=E.ireg('EIP')
for k in range(100000):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
    if nf[0]>NF: break
print(len(W)); 
for k,v in sorted(rd.items(), key=lambda x:-x[1])[:40]: print(k,v)
