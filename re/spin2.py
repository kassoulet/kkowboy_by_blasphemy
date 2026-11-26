import sys,struct
import emucore as E
E.keybytes[:]=[0,0x50]*12+[0x0d]
base=86896
init=bytes(E.mu.mem_read(base,2048))
outs=[]
def _o(p,v): 
    if p in(0x40,0x43,0x21,0xa1,0x20): outs.append((hex(p),hex(v),hex(E.ireg('EIP'))))
E.extra_out.append(_o)
n=[0]
def h():
    if (E.ireg('EAX')>>8)&0xff==0x0b:
        n[0]+=1
        if n[0]==3000: E.mu.emu_stop()
    return False
E.hooks_int[0x21]=h
E.run(0x5ab60,n=6000000000)
cur=bytes(E.mu.mem_read(base,2048))
for i in range(256):
    a,b=init[i*8:i*8+8],cur[i*8:i*8+8]
    if a!=b: print('IDT',hex(i),b.hex())
print(outs[:30]); print('vectors',E.vectors)
