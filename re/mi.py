import sys,struct
import emucore as E
from unicorn import *
orig=E.vbe; blks=set(); log=[]
def hkr(uc,acc,addr,size,val,u):
    log.append((hex(E.ireg('EIP')),hex(addr),size))
    if len(log)<=1: print('RD',hex(E.ireg('EIP')),hex(addr),'EDI',hex(E.ireg('EDI')),'ESI',hex(E.ireg('ESI')),flush=True)
def vbe(no,a,st):
    ax=st[7]&0xffff
    if ax==0x4f01:
        es=struct.unpack('<H',bytes(E.mu.mem_read(a+0x22,2)))[0]; di=st[0]&0xffff
        p=(es<<4)+di; m=st[6]&0xffff
        print('4F01 mode',hex(m),'buf',hex(p),flush=True)
        if p not in blks:
            blks.add(p); E.mu.hook_add(UC_HOOK_MEM_READ,hkr,begin=p,end=p+0xff)
    return orig(no,a,st)
E.vbe=vbe
E.keybytes[:]=[0,0x50]*12+[0x0d]
start=0x5ab60
for k in range(int(sys.argv[1])):
    E.run(start,n=3000000); start=E.ireg('EIP')
    if len(log)>1: break
