# cwlog.py : where the x87 control word comes from while the program starts and loads (full.py with CWLOG=file imports it). Three code hooks only: every hook slows
# each instruction of a counted run. Logged: the three places that set a new word for good (0x5bb02 fninit of MIDAS' CPU test, 0x69f3d fldcw of the Watcom start-up,
# operand on the stack, 0x3d016 finit of the normals routine), and the word at the end of every chunk of instructions when it differs from the last one. All other fldcw of the
# loading code sit in pairs around one frndint / fistp and put the old word back (seen with hooks on all of them for the first 20 chunks).
import emucore as E
from unicorn import *
from unicorn.x86_const import *
cw=lambda: E.mu.reg_read(UC_X86_REG_FPCW)
seen={}; last=[None]; f=[None]
def log(*a): print(*a,file=f[0],flush=True)
def install(path):
    f[0]=open(path,'w')
    def site(uc,addr,size,u):
        k=(addr,cw()); seen[k]=seen.get(k,0)+1
        if seen[k]==1: log('at %x: control word before %x, word at [esp] %x, called from %x'%(addr,cw(),E.u32(E.ireg('ESP'))&0xffff,E.u32(E.ireg('EBP')+4) if E.ireg('EBP')<0x4000000 else 0))
    for a in (0x5bb02,0x69f3d,0x3d016): E.mu.hook_add(UC_HOOK_CODE,site,begin=a,end=a)
def chunk(k):
    if cw()!=last[0]: last[0]=cw(); log('end of chunk %d: control word %x, eip %x'%(k,cw(),E.ireg('EIP')))
