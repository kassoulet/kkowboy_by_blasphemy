import sys,struct
import emucore as E
from unicorn import *
n=[0]
def hkr(uc,acc,addr,size,val,u):
    if E.ireg('EIP')==0x66ddc: return
    n[0]+=1
    if n[0]<=40: print('RD',hex(E.ireg('EIP')),'off',hex(addr-0x40410c8),size,flush=True)
E.mu.hook_add(UC_HOOK_MEM_READ,hkr,begin=0x40410c8,end=0x40410c8+0xff)
E.keybytes[:]=[0,0x50]*12+[0x0d]
start=0x5ab60
for k in range(400):
    E.run(start,n=3000000); start=E.ireg('EIP')
    if n[0]>40: break
