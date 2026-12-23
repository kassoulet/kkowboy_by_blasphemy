# gold3.py OUT NFRAMES : "flip-locked tick" golden (same idea as ../acme_303/re/gold2.py). Phase 1 = gold.py/snap.py schedule (ISR every 3M instructions) until the
# return of blit 0. After that the ISR is NOT injected on an instruction grid: it is injected only the first time the frame-wait loop (0x1d450) is reached after a blit,
# d[k] times (d = tick counts per frame of golden/run2/ev.jsonl), each run to completion (iret back to 0x1d450). The recompile does exactly this (R.H.tick), so no
# instruction counting is needed. Writes OUT/frames.zl + OUT/ev.jsonl (same formats as gold.py).
import pickle,struct,sys,json,os,zlib
import emucore as E
from unicorn import *
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb'))
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
HERE=os.path.dirname(os.path.abspath(__file__))
OUT=sys.argv[1]; NF=int(sys.argv[2]); os.makedirs(OUT,exist_ok=True)
old=[json.loads(l) for l in open(HERE+'/golden/run2/ev.jsonl')]
d=[0]+[old[i][2]-old[i-1][2] for i in range(1,len(old))]
ISR=0x4e568; PER=300000
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
fb=open(OUT+'/frames.zl','wb'); evf=open(OUT+'/ev.jsonl','w'); nf=[0]; ticks=[0]; rets=set()
st={'mode':'run','skip':0,'deliv':False,'phase':1,'sk4':0}
X0,Y0=64,112
def snap(uc,addr,size,u):
    if st['sk4']: st['sk4']=0; return
    st['sk4']=1
    dd=b''.join(bytes(E.mu.mem_read(E.LFB+((Y0+y)*640+X0)*3,512*3)) for y in range(256))
    z=zlib.compress(dd,1); fb.write(struct.pack('<I',len(z))+z); fb.flush()
    evf.write(json.dumps([nf[0],E.u32(0x10c998),ticks[0]])+'\n'); evf.flush(); nf[0]+=1
    st['deliv']=False
    if os.environ.get('MEMK') and nf[0]-1==int(os.environ['MEMK']): open(OUT+'/mem.bin','wb').write(bytes(E.mu.mem_read(0,0x5400000))); print('MEM dumped',nf[0]-1,'ticks',ticks[0],flush=True); os._exit(0)
    if nf[0]==int(os.environ['FPK'])+1: json.dump(FPL,open(OUT+'/fpl.json','w')); os._exit(0)
    uc.emu_stop()
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
def wait(uc,addr,size,u):
    if st['skip']: st['skip']=0; return
    if st['phase']==1: return
    if st['mode']=='isr': uc.emu_stop()
    elif not st['deliv']: st['deliv']=True; uc.emu_stop()
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
E.mu.hook_add(UC_HOOK_CODE,wait,begin=0x1d450,end=0x1d450)

from unicorn.x86_const import *
FPL=[]
def mwr(uc,acc,addr,size,val,u):
    if nf[0]!=int(os.environ['FPK']): return
    top=(E.mu.reg_read(UC_X86_REG_FPSW)>>11)&7; m,e=E.mu.reg_read(UC_X86_REG_FP0+top)
    FPL.append([addr,size,val&0xffffffffffffffff,E.ireg('EIP'),'%x:%x'%(m,e)])
if os.environ.get('FPW'):
    lo,hi=[int(x,16) for x in os.environ['FPW'].split(',')]
    E.mu.hook_add(UC_HOOK_MEM_WRITE,mwr,begin=lo,end=hi)
def fpl2(uc,addr,size,u):
    if nf[0]!=int(os.environ['FPK']): return
    top=(E.mu.reg_read(UC_X86_REG_FPSW)>>11)&7; m,e=E.mu.reg_read(UC_X86_REG_FP0+top)
    es=E.ireg('ESP'); FPL.append([addr,'%x:%x'%(m,e),E.mu.reg_read(UC_X86_REG_FPCW),'%x'%(E.u32(es+0x20)|(E.u32(es+0x24)<<32)),'%x'%(E.u32(es+0x30)|(E.u32(es+0x34)<<32))])
    if len(FPL)>=int(os.environ.get('FPN','100000')): json.dump(FPL,open(OUT+'/fpl.json','w')); os._exit(0)
if os.environ.get('FPL2'):
    for a in os.environ['FPL2'].split(','): E.mu.hook_add(UC_HOOK_CODE,fpl2,begin=int(a,16),end=int(a,16))
def fpl(uc,addr,size,u):
    if nf[0]!=int(os.environ['FPK']): return
    top=(E.mu.reg_read(UC_X86_REG_FPSW)>>11)&7; m,e=E.mu.reg_read(UC_X86_REG_FP0+top)
    if os.environ.get('FPR'):
        FPL.append([E.ireg(r) for r in ('EAX','EBX','ECX','EDX')]); return
    if os.environ.get('FPM'):
        ea=E.ireg('EAX'); es=E.ireg('ESP'); FPL.append([ea,[E.u32(ea+4*i) for i in range(16)],[E.u32(es+4+4*i) for i in range(16)]]); return
    FPL.append([E.ireg('ECX')-16,'%x:%x'%(m,e),E.mu.reg_read(UC_X86_REG_FPCW),E.u32(E.ireg('ESP'))])
    if len(FPL)>=int(os.environ.get('FPN','100000')): json.dump(FPL,open(OUT+'/fpl.json','w')); os._exit(0)
if os.environ.get('FPA'): E.mu.hook_add(UC_HOOK_CODE,fpl,begin=int(os.environ['FPA'],16),end=int(os.environ['FPA'],16))
eip=E.ireg('EIP')
for k in range(100000):                      # phase 1 (as snap.py)
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); ticks[0]+=1
    E.run(E.ireg('EIP'),n=PER)
    if nf[0]>=1: break
st['phase']=2; print('phase 2 from tick',ticks[0],'clk',E.clk[0],flush=True)
n=0
while nf[0]<NF:
    n+=1
    if n%5000==0: print('chunk',n,'frames',nf[0],hex(E.u32(0x10c998)),flush=True)
    pc=E.ireg("EIP"); nb=nf[0]
    E.run(pc,n=50_000_000)
    if E.ireg('EIP')==0x1d450 and st['deliv'] and nf[0]==nb and st['mode']=='run':
        st['mode']='isr'
        for i in range(d[nf[0]]):
            tick(); st['skip']=0; E.run(ISR,n=50_000_000)
            assert E.ireg('EIP')==0x1d450,hex(E.ireg('EIP'))
            ticks[0]+=1
        st['mode']='run'; st['skip']=1
    elif E.ireg('EIP')==0x1d450 and nf[0]==nb: st['skip']=1

