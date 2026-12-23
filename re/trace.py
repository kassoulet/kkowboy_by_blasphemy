# trace.py NF OUT : function-entry sequence of the emulator between blit NF-1 and blit NF (entries = the recompiler's function list in rc/js/kk.gen.mjs)
import os
import pickle,struct,sys,re,collections
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
GEN=sys.argv[3] if len(sys.argv)>3 else os.path.expanduser('~/tmp/claude/kk/dbg/rc/js/kk.gen.mjs')
src=open(GEN).read(); fn=[int(x,16) for x in re.search(r'export const FN=\{(.*?)\};',src).group(1).replace('0x','').split(',') if x] if False else [int(m,16) for m in re.findall(r'0x([0-9a-f]+):f_',src.split('export const FN=')[1])]
ISR=0x4e568; PER=300000; NF=int(sys.argv[1]); OUT=sys.argv[2]
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
nf=[0]; ticks=[0]; rets=set(); tr=[]
def snap(uc,a,s,u): nf[0]+=1
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
inisr=[0]
def fe(uc,a,s,u):
    if nf[0]==NF and not inisr[0]: tr.append(a)
def isr_in(uc,a,s,u): inisr[0]+=1
for a in fn:
    if a==ISR: continue
    E.mu.hook_add(UC_HOOK_CODE,fe,begin=a,end=a)
st=E.ireg('EIP')
for k in range(100000):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); ticks[0]+=1; st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
    if nf[0]>=NF+1: break
open(OUT,'w').write('\n'.join('%x'%x for x in tr))
