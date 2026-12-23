import os
import pickle,struct,sys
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
n=[0]
def hk(uc,a,s,u):
    n[0]+=1
    if n[0]<=2: 
        sp=E.ireg('ESP'); ret=[hex(E.u32(sp+4*i)) for i in range(6)]
        d=E.u32(sp+16); print('DST',[hex(E.u32(d+4*i)) for i in range(8)]); print('CONV ecx',E.ireg('ECX'),'esi',hex(E.ireg('ESI')),'edi',hex(E.ireg('EDI')),'ret',ret,flush=True)
E.mu.hook_add(UC_HOOK_CODE,hk,begin=0x66323,end=0x66323)
wl=[]
def wh(uc,acc,a,sz,v,u):
    wl.append(1)
    if len(wl)<=6: print('WR',hex(a),'eip',hex(E.ireg('EIP')),'val',hex(v&0xffffffff),'ret',[hex(E.u32(E.ireg('ESP')+4*i)) for i in range(4)],flush=True)
E.mu.hook_add(UC_HOOK_MEM_WRITE,wh,begin=0x181a7ac,end=0x181a7af)
def h2(uc,a,sz,u):
    o=E.ireg('EAX'); vt=E.u32(o+0x10); print('GETPITCH obj',hex(o),'vt',hex(vt),'fn',hex(E.u32(vt+8)),'obj dump',[hex(E.u32(o+4*i)) for i in range(0,16)],flush=True)
E.mu.hook_add(UC_HOOK_CODE,h2,begin=0x4a5d3,end=0x4a5d3)
st=E.ireg('EIP')
for k in range(int(sys.argv[1])):
    if k%30==0 and E.u32(0x17f8ec4)==2: tick(); st=E.ireg('EIP')
    E.run(st,n=100000); st=E.ireg('EIP')
    if n[0]>8: break
print('calls',n[0])
