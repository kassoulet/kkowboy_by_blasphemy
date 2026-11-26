# golden capture from /tmp/kk/ck.pkl: frame = LFB snapshot each time the screen blit (0x59920) finishes a pass, with MIDAS order/row
import pickle,struct,sys,json,os
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open('/tmp/kk/ck.pkl','rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568; OUT=sys.argv[1]; N=int(sys.argv[2]); PER=int(sys.argv[3]); os.makedirs(OUT,exist_ok=True)
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
ev=[]; fb=open(OUT+'/frames.bin','wb'); last=[b'']
def snap(k):   # called between chunks: keep a frame if LFB changed
    d=bytes(E.mu.mem_read(E.LFB,640*480*3))
    if d!=last[0]: last[0]=d; fb.write(d); ev.append((k,E.u32(0x10c998)))
st=E.ireg('EIP')
for k in range(N):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP'); snap(k)
    if k%50==0: print(k,len(ev),hex(E.u32(0x10c998)),flush=True)
json.dump(ev,open(OUT+'/ev.json','w')); print('FRAMES',len(ev))
