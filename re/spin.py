import sys,struct
import emucore as E
E.keybytes[:]=[0,0x50]*12+[0x0d]
n=[0]
def h():
    if (E.ireg('EAX')>>8)&0xff==0x0b:
        n[0]+=1
        if n[0]==20000:
            esp=E.ireg('ESP'); st=struct.unpack('<64I',bytes(E.mu.mem_read(esp,256)))
            print('STACK',[hex(x) for x in st if 0x10000<x<0x60000]); E.mu.emu_stop()
    return False
E.hooks_int[0x21]=h
E.run(0x5ab60,n=6000000000)
