# snap.py K OUT : restore $KK_DIR/ck.pkl, replay gold.py's schedule until the return of the K-th surface blit (0x59920), dump regs + non-zero 4K pages (flat guest memory).
# env KK_MEM=~/tmp/claude/kk/kk_clean.bin
import pickle,struct,sys,json,os
import emucore as E
from unicorn import *
K=int(sys.argv[1]); OUT=sys.argv[2]
r,mem,ar,pit,ex=E.load_ck()
E.mu.mem_write(E.ARENA,ar); E.mu.mem_write(0,mem)
for k,v in r.items(): E.w(k,v)
E.files.clear(); E.files.update(ex['files']); E.nextfd[:]=ex['nextfd']; E.arena_ptr[:]=ex['arena']; E.nextsel[:]=ex['nextsel']; E.dosptr[:]=ex['dosptr']; E.vectors.update(ex['vectors']); E.keybytes[:]=[]
ISR=0x4e568; PER=300000
def tick():
    esp=E.ireg('ESP')-12; fl=E.ireg('EFLAGS')|0x200
    E.mu.mem_write(esp,struct.pack('<III',E.ireg('EIP'),E.ireg('CS'),fl)); E.w('ESP',esp); E.w('EIP',ISR)
nf=[0]; ticks=[0]; rets=set()
def snap(uc,addr,size,u):
    if nf[0]==K:
        regs={x:E.ireg(x) for x in 'EAX ECX EDX EBX ESP EBP ESI EDI EIP EFLAGS'.split()}; regs['tick']=ticks[0]
        pages=[]; blob=bytearray()
        for base,end in ((0,0x5400000),(E.ARENA,E.arena_ptr[0])):
            for p in range(base,end,4096):
                b=bytes(E.mu.mem_read(p,4096))
                if any(b): pages.append(p); blob+=b
        json.dump({'regs':regs,'pages':pages,'vec8':E.vectors.get(('pm',8)),'cw':E.fpu_state()['cw']},open(OUT+'.json','w')); open(OUT+'.bin','wb').write(blob)
        # stack words for the call-chain walk
        open(OUT+'.stk','wb').write(bytes(E.mu.mem_read(regs['ESP'],0x400)))
        print('SNAP',K,'x87 control word',hex(E.fpu_state()['cw']),'stack top',(E.fpu_state()['sw']>>11)&7,regs,len(pages),flush=True); os._exit(0)
    nf[0]+=1
def entry(uc,addr,size,u):
    ra=E.u32(E.ireg('ESP'))
    if ra not in rets: rets.add(ra); E.mu.hook_add(UC_HOOK_CODE,snap,begin=ra,end=ra)
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x59920,end=0x59920)
st=E.ireg('EIP')
for k in range(100000):
    if k%(3000000//PER)==0 and E.u32(0x17f8ec4)==2: tick(); ticks[0]+=1; st=E.ireg('EIP')
    E.run(st,n=PER); st=E.ireg('EIP')
