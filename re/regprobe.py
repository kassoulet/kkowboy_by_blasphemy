# regprobe.py OUT : gold3.py schedule + a code hook. env RPK=frame, RPA=hex code addrs (comma), RPR=regs (comma, default EAX,EBX,ECX,EDX,ESI,EDI), RPM=hex dword addrs, RPS=n stack dwords from esp. RPF=1 adds ST0 (80-bit) after the address. Trace mode: see RPT below. FRAMES=dir also writes dir/frames.zl + ev.jsonl (gold3 format) from the start frame on.
# CKOUT=file:K[,K2..] (file may contain %d = frame) saves a full checkpoint (CPU, x87, memory, arena, emucore + schedule state) at the return of blit K; CKIN=file starts from such a checkpoint
# (skips the replay from ~/tmp/claude/kk/ck.pkl, ~20 min to frame 1900 -> seconds).
# Writes one line per hit during frame RPK (hex values) to OUT and exits at the end of that frame. Derived from gold3.py: "flip-locked tick" golden (same idea as ../acme_303/re/gold2.py). Phase 1 = gold.py/snap.py schedule (ISR every 3M instructions) until the
# return of blit 0. After that the ISR is NOT injected on an instruction grid: it is injected only the first time the frame-wait loop (0x1d450) is reached after a blit,
# d[k] times (d = tick counts per frame of golden/run2/ev.jsonl), each run to completion (iret back to 0x1d450). The recompile does exactly this (R.H.tick), so no
# instruction counting is needed. Writes OUT/frames.zl + OUT/ev.jsonl (same formats as gold.py).
import pickle,struct,sys,json,os,zlib
import emucore as E
from unicorn import *
from unicorn.x86_const import *
RG=['EAX','EBX','ECX','EDX','ESI','EDI','EBP','ESP','EIP','EFLAGS','CS','DS','ES','SS','FS','GS']
FPR=[UC_X86_REG_FP0+i for i in range(8)]
CKIN=os.environ.get('CKIN')
r,mem,ar,pit,ex=pickle.load(open(os.path.expanduser('~/tmp/claude/kk/ck.pkl'),'rb')) if not CKIN else pickle.load(open(CKIN,'rb'))[:5]
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
HERE=os.path.dirname(os.path.abspath(__file__))
OUT=sys.argv[1]; NF=10**9; RPK=int(os.environ['RPK']); LOG=[]
old=[json.loads(l) for l in open(HERE+'/golden/run2/ev.jsonl')]
d=[0]+[old[i][2]-old[i-1][2] for i in range(1,len(old))]
ISR=0x4e568; PER=300000
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
FR=os.environ.get('FRAMES'); FR and os.makedirs(FR,exist_ok=True)
fb=open(FR+'/frames.zl','wb') if FR else open(os.devnull,'wb'); evf=open(FR+'/ev.jsonl','w') if FR else open(os.devnull,'w'); nf=[0]; ticks=[0]; rets=set()
st={'mode':'run','skip':0,'deliv':False,'phase':1,'sk4':0,'spin':0,'debt':0,'borrow':False}
X0,Y0=64,112
def snap(uc,addr,size,u):
    if st['sk4']: st['sk4']=0; return
    st['sk4']=1
    dd=b''.join(bytes(E.mu.mem_read(E.LFB+((Y0+y)*640+X0)*3,512*3)) for y in range(256))
    z=zlib.compress(dd,1); fb.write(struct.pack('<I',len(z))+z); fb.flush()
    evf.write(json.dumps([nf[0],E.u32(0x10c998),ticks[0]])+'\n'); evf.flush(); nf[0]+=1
    st['deliv']=False
    if os.environ.get('CKOUT') and str(nf[0]-1) in os.environ['CKOUT'].split(':')[1].split(','): save_ck(os.environ['CKOUT'].split(':')[0].replace('%d',str(nf[0]-1)))
    if nf[0]==RPK+1: open(OUT,'w').write('\n'.join(LOG)+'\n'); print('probe done',len(LOG),flush=True); os._exit(0)
    if os.environ.get('MEMK') and nf[0]-1==int(os.environ['MEMK']): open(OUT+'/mem.bin','wb').write(bytes(E.mu.mem_read(0,0x5400000))); print('MEM dumped',nf[0]-1,'ticks',ticks[0],flush=True); os._exit(0)
    uc.emu_stop()
def save_ck(path):
    fpu={'fp':[E.mu.reg_read(r) for r in FPR],'cw':E.mu.reg_read(UC_X86_REG_FPCW),'sw':E.mu.reg_read(UC_X86_REG_FPSW),'tag':E.mu.reg_read(UC_X86_REG_FPTAG)}
    py={'nf':nf[0],'ticks':ticks[0],'st':dict(st),'rets':sorted(rets),'clk':E.clk[0]}
    pickle.dump(({r:E.ireg(r) for r in RG},bytes(E.mu.mem_read(0,0x5400000)),bytes(E.mu.mem_read(E.ARENA,E.arena_ptr[0]-E.ARENA)),[],{'files':E.files,'nextfd':E.nextfd,'arena':E.arena_ptr,'nextsel':E.nextsel,'dosptr':E.dosptr,'vectors':E.vectors},fpu,py),open(path,'wb'))
    print('checkpoint',path,'frame',nf[0]-1,flush=True)
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
def wait(uc,addr,size,u):
    if st['skip']: st['skip']=0; return
    if st['phase']==1: return
    if st['mode']=='isr': uc.emu_stop()
    elif not st['deliv']: st['deliv']=True; st['spin']=0; uc.emu_stop()
    else:   # same rule as rc/core.mjs: a frame whose table count is 0 (5552) would wait forever; at the 1000th spin one ISR is borrowed from the next frame
        st['spin']+=1
        if st['spin']==1000: st['borrow']=True; uc.emu_stop()
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
E.mu.hook_add(UC_HOOK_CODE,wait,begin=0x1d450,end=0x1d450)
RPR=os.environ.get('RPR','EAX,EBX,ECX,EDX,ESI,EDI').split(','); RPM=[int(a,16) for a in os.environ.get('RPM','').split(',') if a]
def rp(uc,addr,size,u):
    if nf[0]!=RPK: return
    LOG.append(' '.join(['%x'%addr]+([f80(0)] if os.environ.get('RPF') else [])+['%x'%E.ireg(r) for r in RPR]+['%x'%E.u32(a) for a in RPM]+['%x'%E.u32(E.ireg('ESP')+4*i) for i in range(int(os.environ.get('RPS','0')))]))
for a in os.environ.get('RPA','').split(','):
    if a: E.mu.hook_add(UC_HOOK_CODE,rp,begin=int(a,16),end=int(a,16))
# trace mode: RPT=lo-hi (hex code range), RPC=hex entry of the traced function, RPN=which call of it in frame RPK (0-based):
# one line per instruction executed in [lo,hi] during that call: addr, ST0 and ST1 as mantissa:exponent (80-bit), FPCW.
def f80(i):
    top=(E.mu.reg_read(UC_X86_REG_FPSW)>>11)&7; m,e=E.mu.reg_read(UC_X86_REG_FP0+((top+i)&7)); return '%x:%x'%(m,e)
cn=[-1]
def rpc(uc,addr,size,u):
    if nf[0]==RPK: cn[0]+=1
def rpt(uc,addr,size,u):
    if nf[0]!=RPK or cn[0]!=int(os.environ['RPN']): return
    LOG.append('%x %s %s %x'%(addr,f80(0),f80(1),E.mu.reg_read(UC_X86_REG_FPCW)))
if os.environ.get('RPT'):
    lo,hi=[int(x,16) for x in os.environ['RPT'].split('-')]
    E.mu.hook_add(UC_HOOK_CODE,rpc,begin=int(os.environ['RPC'],16),end=int(os.environ['RPC'],16))
    E.mu.hook_add(UC_HOOK_CODE,rpt,begin=lo,end=hi)
eip=E.ireg('EIP')
if CKIN:
    _,_,_,_,_,fpu,py=pickle.load(open(CKIN,'rb'))
    E.mu.reg_write(UC_X86_REG_FPCW,fpu['cw']); E.mu.reg_write(UC_X86_REG_FPTAG,fpu['tag'])
    for rr,v in zip(FPR,fpu['fp']): E.mu.reg_write(rr,v)
    E.mu.reg_write(UC_X86_REG_FPSW,fpu['sw'])
    assert [E.mu.reg_read(rr) for rr in FPR]==fpu['fp'] and E.mu.reg_read(UC_X86_REG_FPSW)==fpu['sw'], 'x87 restore'
    nf[0]=py['nf']; ticks[0]=py['ticks']; st.update(py['st']); st['sk4']=1; E.clk[0]=py['clk']
    for ra in py['rets']: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
for k in range(0 if CKIN else 100000):                      # phase 1 (as snap.py)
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
    if E.ireg('EIP')==0x1d450 and st['borrow']:
        st['borrow']=False; st['mode']='isr'; tick(); st['skip']=0; E.run(ISR,n=50_000_000)
        assert E.ireg('EIP')==0x1d450,hex(E.ireg('EIP'))
        ticks[0]+=1; st['debt']+=1; st['mode']='run'; st['skip']=1; print('borrowed one ISR at frame',nf[0],flush=True)
    elif E.ireg('EIP')==0x1d450 and st['deliv'] and nf[0]==nb and st['mode']=='run':
        st['mode']='isr'
        nt=d[nf[0]]; p=min(nt,st['debt']); nt-=p; st['debt']-=p
        for i in range(nt):
            tick(); st['skip']=0; E.run(ISR,n=50_000_000)
            assert E.ireg('EIP')==0x1d450,hex(E.ireg('EIP'))
            ticks[0]+=1
        st['mode']='run'; st['skip']=1
    elif E.ireg('EIP')==0x1d450 and nf[0]==nb: st['skip']=1
print('FRAMES',nf[0])
