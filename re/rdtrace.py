# rdtrace.py NFRAMES : replay the golden schedule from ck.pkl, log every read of the tick-driven globals (EIP, frame, ticks) -> summarised per site
import os
import pickle,struct,sys,collections
import emucore as E
from unicorn import *
from unicorn.x86_const import UC_X86_REG_FPCW
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568; PER=300000; NF=int(sys.argv[1])
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
cw=[]; nf=[0]; ticks=[0]; rets=set(); inisr=[0]; log=[]
def snap(uc,a,s,u):
    nf[0]+=1; cw.append(E.mu.reg_read(UC_X86_REG_FPCW))
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
def rd(uc,acc,addr,size,val,u):
    eip=E.ireg('EIP')
    if 0x4a000<=eip<0x5a000 and 0x4e000<=eip<0x4f000: return
    log.append((nf[0],ticks[0],hex(eip),hex(addr),E.u32(addr),E.u32(0x10c998)))
for a in (0x10c9a0,0x10bc8c,0x10c998,0x10c978):
    E.mu.hook_add(UC_HOOK_MEM_READ,rd,begin=a,end=a+3)
st=E.ireg('EIP')
for k in range(100000):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); ticks[0]+=1; st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
    if nf[0]>=NF: break
c=collections.Counter((l[2],l[3]) for l in log); print(c.most_common(30))
for l in log[:200]:
    if l[2] in('0x1de7d',) : print(l)

print('CW',[hex(c) for c in cw])
