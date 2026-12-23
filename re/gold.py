# golden capture from ~/tmp/claude/kk/ck.pkl: frame = LFB snapshot each time the screen blit (0x59920) finishes a pass, with MIDAS order/row
import pickle,struct,sys,json,os
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568; OUT=sys.argv[1]; N=int(sys.argv[2]); PER=int(sys.argv[3]); os.makedirs(OUT,exist_ok=True); import zlib
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)

# one snapshot per surface blit (0x59920) return; record = u32 len + zlib(512x256x3), ev.jsonl = frame,order/row,tick,instr
fb=open(OUT+'/frames.zl','ab'); evf=open(OUT+'/ev.jsonl','a'); nf=[0]; ticks=[0]; rets=set(); pend=[None]
X0,Y0=64,112
def snap(uc,addr,size,u):
    d=b''.join(bytes(E.mu.mem_read(E.LFB+((Y0+y)*640+X0)*3,512*3)) for y in range(256))
    z=zlib.compress(d,1); fb.write(struct.pack('<I',len(z))+z); fb.flush()
    evf.write(json.dumps([nf[0],E.u32(0x10c998),ticks[0],ticks[0]*3000000])+'\n'); evf.flush(); nf[0]+=1
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
st=E.ireg('EIP')
for k in range(N):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); ticks[0]+=1; st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
    if k%50==0: print(k,nf[0],hex(E.u32(0x10c998)),flush=True)
print('FRAMES',nf[0])
