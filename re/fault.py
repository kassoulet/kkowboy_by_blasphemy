import struct,sys
import emucore as E
from unicorn import *
E.keybytes[:]=[0,0x50]*12+[0x0d]
ISR=0x4e568
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
def mf(uc,acc,addr,sz,val,u):
    esp=E.ireg('ESP'); st=struct.unpack('<48I',bytes(E.mu.mem_read(esp,192)))
    p=E.u32(0x17f8e38); print('P',hex(p),[hex(E.u32(p+4*i)) for i in range(0,40)]); print('FAULT eip',hex(E.ireg('EIP')),'ebx',hex(E.ireg('EBX')),'var',hex(E.u32(0x17f8e2c)),'stack',[hex(x) for x in st if 0x10000<x<0x60000][:12],'state',E.u32(0x17f8ec4)); print('RING',[hex(x) for x in ring],{r:hex(E.ireg(r)) for r in ('EAX','EBX','ECX','EDX','ESI','EDI','EBP')}); uc.emu_stop(); return False
E.mu.hook_add(UC_HOOK_MEM_READ_UNMAPPED,mf)
ring=[]
hk=[]
def addhook():
    if not hk: hk.append(E.mu.hook_add(UC_HOOK_CODE,lambda uc,a,sz,u:(ring.append(a),ring.__delitem__(slice(0,-14)))))
start=0x5ab60
for k in range(3000):
    if k and E.u32(0x17f8ec4)==2: addhook(); tick(); start=E.ireg('EIP')
    E.run(start,n=3000000); start=E.ireg('EIP')
    if k%100==0: print('k',k,hex(start),flush=True)
