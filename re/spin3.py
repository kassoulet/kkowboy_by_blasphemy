import struct
import emucore as E
from unicorn import *
E.keybytes[:]=[0,0x50]*12+[0x0d]
W=[]
def wh(uc,acc,a,sz,v,u):
    if a==0x17f8ec4: W.append((hex(E.ireg('EIP')),v))
E.mu.hook_add(UC_HOOK_MEM_WRITE,wh,begin=0x17f8ec4,end=0x17f8ec7)
n=[0]
def h():
    if (E.ireg('EAX')>>8)&0xff==0x0b:
        n[0]+=1
        if n[0]==3000: E.mu.emu_stop()
    return False
E.hooks_int[0x21]=h
E.run(0x5ab60,n=6000000000)
print('writes',W); print('val',[hex(struct.unpack('<I',bytes(E.mu.mem_read(0x17f8ec0+4*i,4)))[0]) for i in range(16)])
