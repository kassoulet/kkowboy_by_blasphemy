import sys,struct,hashlib
import emucore as E
from PIL import Image
OUT=sys.argv[1]; NCH=int(sys.argv[2]); PER=int(sys.argv[3])
E.keybytes[:]=[0,0x50]*12+[0x0d]
ISR=0x4e568; pit=[]
def _o(p,v):
    if p==0x40: pit.append(v)
E.extra_out.append(_o)
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
import collections
from unicorn import *
lw=collections.Counter(); lwv=[0,0]
def wh(uc,acc,addr,size,val,u):
    lw[E.ireg('EIP')>>4]+=1
    if val: lwv[0]+=1
E.mu.hook_add(UC_HOOK_MEM_WRITE,wh,begin=E.LFB,end=E.LFB+640*480*3-1)
import os; CK=int(os.environ.get('CK',-1)); start=0x5ab60; last=None; since=None; DELAY=int(sys.argv[4]) if len(sys.argv)>4 else 10
if os.environ.get('CWLOG'): import cwlog; cwlog.install(os.environ['CWLOG'])
for k in range(NCH):
    if k and struct.unpack('<I',bytes(E.mu.mem_read(0x17f8ec4,4)))[0]==2:
        if since is None: since=k
        if k-since>=DELAY: tick(); start=E.ireg('EIP')
    E.run(start,n=PER); start=E.ireg('EIP')
    if os.environ.get('CWLOG'): cwlog.chunk(k)
    if k==CK:
        import pickle; R=['EAX','EBX','ECX','EDX','ESI','EDI','EBP','ESP','EIP','EFLAGS','CS','DS','ES','SS','FS','GS']
        pickle.dump(({r:E.ireg(r) for r in R},bytes(E.mu.mem_read(0,0x5400000)),bytes(E.mu.mem_read(E.ARENA,E.arena_ptr[0]-E.ARENA)),list(pit),{'files':E.files,'nextfd':E.nextfd,'arena':E.arena_ptr,'nextsel':E.nextsel,'dosptr':E.dosptr,'vectors':E.vectors},E.fpu_state()),open(E.WORK+'/ck.pkl','wb')); print('x87 control word',hex(E.fpu_state()['cw'])); print('CKPT',k,flush=True)
    if k%20==0:
        d=bytes(E.mu.mem_read(E.LFB,640*480*3)); h=hashlib.md5(d).hexdigest()[:8]
        print(k,hex(start),sum(1 for b in d if b),h,'pit',pit[-4:],'pos',hex(E.u32(0x10c998)),'lfbw',sum(lw.values()),'nzw',lwv[0],[(hex(a<<4),n) for a,n in lw.most_common(3)],flush=True); lw.clear(); lwv[0]=0
        if h!=last: Image.frombytes('RGB',(640,480),d).save(f'{OUT}_{k:05d}.png'); last=h
