import os
import pickle,struct,sys
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar)
E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568; ring=[]
def hk(uc,a,s,u): ring.append(a); del ring[:-40]
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
E.mu.hook_add(UC_HOOK_CODE,hk)
io=[]
def ihk(uc,no,u):
    if no==0x21:
        ah=(E.ireg('EAX')>>8)&255
        if ah in (0x3f,0x42,0x3d,0x3e): f=E.files.get(E.ireg('EBX')); io.append((hex(E.ireg('EAX')&0xffff),'bx',E.ireg('EBX'),'cx',hex(E.ireg('ECX')),'dx',hex(E.ireg('EDX')),'pos',f[1] if f else None,'len',len(f[0]) if f else None)); del io[:-30]
E.mu.hook_add(UC_HOOK_INTR,ihk)
st=E.ireg('EIP')
for k in range(int(sys.argv[1])):
    if struct.unpack('<I',bytes(E.mu.mem_read(0x17f8ec4,4)))[0]==2 and True: tick(); st=E.ireg('EIP')
    E.run(st,n=3000000); st=E.ireg('EIP')
    if len(sys.argv)>2 and E.mu.reg_read(0)==0xdead: break
print('ring',[hex(x) for x in ring])
print({x:hex(E.ireg(x)) for x in ('EAX','ESP','SS','EIP','EFLAGS','CS','DS')})
a=E.ireg('EAX'); print(bytes(E.mu.mem_read(a,0x40)).hex())
sp=E.ireg('ESP'); print('stack',[hex(x) for x in struct.unpack('<40I',bytes(E.mu.mem_read(sp,160)))])

for x in io: print('IO',x)
for x in struct.unpack('<200I',bytes(E.mu.mem_read(sp,800))):
    if 0x100000<=x<0x180000:
        b=bytes(E.mu.mem_read(x,60)).split(b'\0')[0]
        if len(b)>3 and all(32<=c<127 for c in b): print('STR',hex(x),b)
