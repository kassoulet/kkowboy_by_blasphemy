// Runtime for the statically recompiled original code (sqr338.gen.mjs): flat memory + x87 stack. Adapted from ../_done/plastikx/web/js/x86rt.mjs. The guest x87 runs with 24-bit precision control: add/sub/mul/div/sqrt results are rounded to float32 (F). Memory = low 128 MB of the guest (re/snap2flat.py).
const MEM=0x30100000; export const buf=new ArrayBuffer(MEM), m8=new Uint8Array(buf), dv=new DataView(buf);
export const rd8=a=>m8[a],rd16=a=>dv.getUint16(a,true),rd32=a=>dv.getInt32(a,true),wr8=(a,v)=>{m8[a]=v;if(WL.on)L(a,1);},wr16=(a,v)=>{dv.setUint16(a,v,true);if(WL.on)L(a,2);},wr32=(a,v)=>{dv.setInt32(a,v,true);if(WL.on)L(a,4);};
export const rdf32=a=>dv.getFloat32(a,true),rdf64=a=>dv.getFloat64(a,true),wrf32=(a,v)=>{dv.setFloat32(a,C.cw&0xc00?f32rc(v):v,true);if(WL.on)L(a,4);},wrf64=(a,v)=>{if(v===XL.hi&&(C.cw&0xc00)){const l=XL.lo;if(l)v=rcn(v,Math.sign(l));}dv.setFloat64(a,v,true);if(WL.on)L(a,8);};
export const f=new Float64Array(16), S={sp:8,fsw:0,pos:()=>0,present:()=>{},blk:()=>{}};
export const fpush=v=>{if(v!==0)XL.hi=NaN;f[--S.sp]=v;}, fxch=i=>{const t=f[S.sp];f[S.sp]=f[S.sp+i];f[S.sp+i]=t;}, sx16=v=>v<<16>>16;
export const C={cw:0};
// write log (debug): WL.on -> L(a,n) records, per byte address in WL.lo..WL.hi, the changes of value (consecutive duplicates dropped) in WL.h (Map addr -> [values])
export const WL={on:false,lo:0x100000,hi:0x30000000,h:new Map()};
const L=(a,n)=>{if(a<WL.lo||a>=WL.hi)return;if(WL.w)WL.w(a,n);for(let i=0;i<n;i++){const k=a+i,v=m8[k];let l=WL.h.get(k);if(!l)WL.h.set(k,[v]);else if(l[l.length-1]!==v)l.push(v);}};
// fstp m32 honours the x87 rounding control (RC bits 10-11: 1 down, 2 up, 3 toward zero): directed rounding of the double to float32
const _f=new Float32Array(1),_i=new Uint32Array(_f.buffer);
const f32rc=v=>{_f[0]=v;const r=_f[0];if(r!==r||r===v||!isFinite(r))return v;const rc=(C.cw>>10)&3;
 const wantUp=rc===2||(rc===3&&v<0);                       // up, or truncation of a negative value
 if(wantUp?r>=v:r<=v)return v;                             // nearest already went the required way
 _f[0]=r;if(r===0){_i[0]=wantUp?1:0x80000001;return _f[0];}
 _i[0]+=((r>0)===wantUp)?1:-1;return _f[0];};   // x87 control word: RC (bits 10-11) picks the rounding of fist/fistp/frndint, PC (8-9) 24-bit vs wider results (see setcw)
const rnd=v=>{const rc=(C.cw>>10)&3;if(rc===1)return Math.floor(v);if(rc===2)return Math.ceil(v);if(rc===3)return Math.trunc(v);const r=Math.round(v);return (Math.abs(v-Math.trunc(v))===0.5&&(r&1))?r-1:r;};
export const fist=v=>{if(!(Math.abs(v)<2147483648))return -2147483648;return rnd(v)|0;};
export const rint=v=>rnd(v);
const F=Math.fround;
const _d=new Float64Array(1),_u=new Uint32Array(_d.buffer);
// 24-bit precision control: round a*b / a+b once to float32.  F(a*b) rounds twice (53 then 24 bits), which is wrong when the double result lands exactly on a float32 tie
// and an operand is not itself a float32 (fld qword, native results); an error term of the exact operation settles the tie.
const tie=p=>{_d[0]=p;return (_u[0]&0x1fffffff)===0x10000000;};
const nudge=(p,up)=>{_d[0]=p;_u[0]+=up?1:-1;return F(_d[0]);};
export let P53=false; export const setPC53=b=>{P53=b;}; export const setcw=v=>{C.cw=v&0xffff;if(!globalThis.KEEPPC)P53=((v>>8)&3)!==0;};   // PC=53 (CW 0x127f, the demo's real control word): results stay doubles, rounded to float32 only by the stores
// PC=3 (64-bit mantissa) / RC!=0: QEMU rounds every op (and fstp m64) with the control word, and keeps the extended result in ST0. xr(p,d): p = nearest double of the op, d = exact-p
// (error term). PC=3: result = p+d rounded to the 64-bit grid by RC, returned as its nearest double; the rest (lo, a multiple of ulp/2048) is remembered in XL so that a compare (fcomp ST0 vs a stored
// double, the demo's 0x1d6af time test) and fstp m64 (rounding by RC) see the extended value. XL holds the last inexact extended result; cleared by any fld of a nonzero value and by compares (adding 0.0 keeps it).
// PC=2 or other: directed rounding to 53 bits. ceil53(ceil64(x)) = ceil53(x).
const _b=new BigInt64Array(_d.buffer); export const XL={hi:NaN,lo:0};
const nx=(p,up)=>{_d[0]=p;_b[0]+=(up===(p>0))?1n:-1n;return _d[0];};
const rcn=(p,s)=>{if(s===0||p!==p||!isFinite(p)||p===0)return p;const rc=(C.cw>>10)&3,pos=p>0;
 const up=rc===2?s>0:rc===3?(!pos&&s>0):false,dn=rc===1?s<0:rc===3?(pos&&s<0):false;
 return up?nx(p,true):dn?nx(p,false):p;};
const xr=(p,d)=>{if(d===0||p!==p||!isFinite(p)||p===0)return p;
 if((C.cw&0x300)!==0x300)return(C.cw&0xc00)?rcn(p,Math.sign(d)):p;
 _d[0]=p;const g=2**(((_u[1]>>>20)&0x7ff)-1075-11),q=d/g,rc=(C.cw>>10)&3;
 const n=rc===2?Math.ceil(q):rc===1?Math.floor(q):rc===3?(p>0?Math.floor(q):Math.ceil(q)):(Math.abs(q%1)===0.5?2*Math.round(q/2):Math.round(q));
 const lo=n*g,h=p+lo;XL.hi=h;XL.lo=(p-h)+lo;return h;};
const dmul=(a,b)=>{const p=a*b;if(!(C.cw&0xf00))return p;let c=134217729*a,ah=c-(c-a),al=a-ah;c=134217729*b;const bh=c-(c-b),bl=b-bh;return xr(p,((ah*bh-p)+ah*bl+al*bh)+al*bl);};
const ddiv=(a,b)=>{const p=a/b;if(!(C.cw&0xf00))return p;let c=134217729*p,ph=c-(c-p),pl=p-ph;c=134217729*b;const bh=c-(c-b),bl=b-bh;const m=((ph*bh-p*b)+ph*bl+pl*bh)+pl*bl;return xr(p,((a-p*b)-m)/b);};
const dadd=(a,b)=>{if(b===0&&a===XL.hi)return a;const p=a+b;if(!(C.cw&0xf00))return p;const bb=p-a;return xr(p,(a-(p-bb))+(b-bb));};
const xcmp=a=>{if(a===XL.hi){const l=XL.lo;XL.hi=NaN;return l;}return 0;};   // low part of ST0 if it is the remembered extended result
const mulr=(a,b)=>{if(P53)return dmul(a,b);const p=a*b,r=F(p);if(F(a)===a&&F(b)===b||!tie(p))return r;
 let c=134217729*a,ah=c-(c-a),al=a-ah;c=134217729*b;const bh=c-(c-b),bl=b-bh;const e=((ah*bh-p)+ah*bl+al*bh)+al*bl;
 return e===0?r:nudge(p,(e>0)===(p>0));};
const divr=(a,b)=>{if(P53)return ddiv(a,b);const p=a/b,r=F(p);if(F(a)===a&&F(b)===b||!tie(p))return r;
 let c=134217729*p,ph=c-(c-p),pl=p-ph;c=134217729*b;const bh=c-(c-b),bl=b-bh;const m=((ph*bh-p*b)+ph*bl+pl*bh)+pl*bl;   // p*b = fl(p*b)+m exactly
 const e=(a-p*b)-m;return e===0?r:nudge(p,(e>0)===(b>0)===(p>0));};   // e = a-p*b: true quotient is above p when e has the sign of b
const addr=(a,b)=>{if(P53)return dadd(a,b);const p=a+b,r=F(p);if(F(a)===a&&F(b)===b||!tie(p))return r;
 const bb=p-a,e=(a-(p-bb))+(b-bb);return e===0?r:nudge(p,(e>0)===(p>0));};

export const fp_add=v=>{f[S.sp]=addr(f[S.sp],v);},fp_mul=v=>{f[S.sp]=mulr(f[S.sp],v);},fp_sub=v=>{f[S.sp]=addr(f[S.sp],-v);},fp_subr=v=>{f[S.sp]=addr(v,-f[S.sp]);},fp_div=v=>{f[S.sp]=divr(f[S.sp],v);},fp_div_raw=v=>{f[S.sp]=f[S.sp]/v;},fp_divr=v=>{f[S.sp]=divr(v,f[S.sp]);};
export const fp_add_st=i=>{f[S.sp]=addr(f[S.sp],f[S.sp+i]);},fp_mul_st=i=>{f[S.sp]=mulr(f[S.sp],f[S.sp+i]);},fp_sub_st=i=>{f[S.sp]=addr(f[S.sp],-f[S.sp+i]);},fp_subr_st=i=>{f[S.sp]=addr(f[S.sp+i],-f[S.sp]);},fp_div_st=i=>{f[S.sp]=divr(f[S.sp],f[S.sp+i]);},fp_divr_st=i=>{f[S.sp]=divr(f[S.sp+i],f[S.sp]);};
export const fp_add_to=i=>{f[S.sp+i]=addr(f[S.sp+i],f[S.sp]);},fp_mul_to=i=>{f[S.sp+i]=mulr(f[S.sp+i],f[S.sp]);},fp_sub_to=i=>{f[S.sp+i]=addr(f[S.sp+i],-f[S.sp]);},fp_subr_to=i=>{f[S.sp+i]=addr(f[S.sp],-f[S.sp+i]);},fp_div_to=i=>{f[S.sp+i]=divr(f[S.sp+i],f[S.sp]);},fp_divr_to=i=>{f[S.sp+i]=divr(f[S.sp],f[S.sp+i]);};
const cmp=(a,b)=>{if(a===b&&a===XL.hi){const l=xcmp(a);if(l){S.fsw=l>0?0:0x100;return;}}S.fsw=a!==a||b!==b?0x4500:a>b?0:a<b?0x100:0x4000;};
export const fp_com=v=>cmp(f[S.sp],v), fp_com_st=i=>cmp(f[S.sp],f[S.sp+i]);
export const n_fpatan=()=>{fxch(1);const x=f[S.sp],y=f[S.sp+1];f[S.sp+1]=datan2(y,x);S.sp++;};
export const n_pos=()=>S.pos(), n_present=()=>S.present();
// hooks the driver fills in: out(port,val) VGA ports, n_poll() frame poll 0x1ca79, n_open/n_read file loader, present(buf), memset, ext(addr) = call into code that was not recompiled
export const H={out(){},n_poll(){throw new Error('n_poll')},n_open(){throw new Error('n_open')},slurp(){throw new Error('slurp')},n_read(){},present(){},};
export const out=(p,v)=>H.out(p,v),n_poll=()=>H.n_poll(),n_open=a=>H.n_open(a),slurp=a=>H.slurp(a),n_read=(h,d,n)=>H.n_read(h,d,n),present=(b,e)=>H.present(b,e),memset=(a,v,n)=>{m8.fill(v,a,a+n);if(WL.on)L(a,n);},ext=a=>{throw new Error('call to non-recompiled code 0x'+a.toString(16));};

export const wrf64i=(a,v)=>{let r=rnd(v);const lo=((r%4294967296)+4294967296)%4294967296;dv.setUint32(a,lo,true);dv.setInt32(a+4,Math.floor(r/4294967296),true);if(WL.on)L(a,8);};   // fistp qword, round to nearest even
// libc/engine natives for the second scene (29a81): bump allocator (free is a no-op), memcpy, port input, indirect calls (unused)
let brk=0x6000000; export const MS={q:null,i:0};   // MS.q = [[size,addr]...]: replay the guest's own malloc results (guest-heap-layout-dependent reads past a buffer then see the same bytes as the original)
export const malloc=n=>{if(MS.q){let j=MS.i;while(j<MS.q.length&&MS.q[j][0]!==(n>>>0))j++;if(j<MS.q.length){MS.i=j+1;const a=MS.q[j][1];if(MS.q[j][2]){wr32(a-4,MS.q[j][2]);if(MS.q[j][3])wr32(a-4+(MS.q[j][2]&~1),MS.q[j][3]);}if(MS.q[j][4]){const t=atob(MS.q[j][4]);m8.fill(0,a,a+n);for(let i=0;i<t.length;i++)m8[a+i]=t.charCodeAt(i);if(WL.on)L(a,n);}return a;}}const p=brk;brk+=((n+15)&~15)+64;return p;}, memcpy=(d,s,n)=>{m8.copyWithin(d,s,s+n);if(WL.on)L(d,n);return d;}, inp=p=>H.inp?H.inp(p):0, ind=a=>H.ind(a);
// transcendental natives (the guest ran under QEMU/Unicorn: its x87 sin/exp are the host libm's double functions)
import {sin as dsin,cos as dcos,atan2 as datan2,pow2 as dpow2,log as dlog} from './libm.mjs';
export const cos=x=>dcos(x);
export const sin=x=>{let r=dsin(x);if(H.tlog)H.tlog('s',x,r);return r;}, exp=x=>{   // 0x3c4c2 = fmul log2e; frndint; fsub; f2xm1; fld1; fadd; fscale at 24-bit precision: the product and the +1 round to float32
  if(x<=-709.7827128933839)return 0; const t=F(x*Math.LOG2E); let n=Math.round(t); if(Math.abs(t-Math.trunc(t))===0.5&&(n&1))n-=1;
  const r=F(dpow2(F(t-n))-1+1)*Math.pow(2,n); if(H.tlog)H.tlog('e',x,r); return r;}, ln=x=>(dlog(x)/dlog(2))*Math.LN2;   // ln: fyl2x as Unicorn does it (host double log(x)/log(2)*ln2)
// 0x3c354 = pow(st0=x, st1=y) of the Watcom runtime: integer y with 1<=|y|<2^240 uses square-and-multiply with every fmul rounded to float32 (24-bit precision control); otherwise exp(F(ln2*y) * log2|x|)
export const pow=(x,y)=>{
  if(x===0)return 0;
  if(Number.isInteger(y)&&Math.abs(y)>=1&&Math.abs(y)<2**240){
    let k=Math.abs(y),a=x; while(!(k&1)&&k>1){a=F(a*a);k=Math.floor(k/2);}   // squarings while the low bit is 0
    k=Math.floor(k/2); let c=a, r=a; while(k){c=F(c*c); if(k&1)r=F(r*c); k=Math.floor(k/2);}
    return y<0?F(1/r):r;
  }
  return exp((dlog(Math.abs(x))/dlog(2))*F(Math.LN2*y));
};
export const n_atan2=()=>{const a=f[S.sp],b=f[S.sp+1];S.sp++;f[S.sp]=datan2(a,b);};   // fxch st1; fpatan
const FS=[]; export const fsave=()=>{FS.push([S.sp,Array.from(f)]);S.sp=8;}, frstor=()=>{const [sp,a]=FS.pop();S.sp=sp;f.set(a);};

export const fprem=()=>{const a=f[S.sp],b=f[S.sp+1],q=Math.trunc(a/b);f[S.sp]=a%b;S.fsw=((q&4)?0x100:0)|((q&1)?0x4000:0)|((q&2)?0x200:0);};   // fprem always completes (C2=0)
export const AR={p:0x10000000}; export const aalloc=n=>{const a=AR.p;AR.p+=(n+0xfff)&~0xfff;return a;};   // = emucore.aalloc
export const DSL={v:0x3fffffff};
export const fpatan=()=>{const x=f[S.sp],y=f[S.sp+1];f[S.sp+1]=datan2(y,x);S.sp++;};
export const rdf80=a=>{const lo=dv.getUint32(a,true),hi=dv.getUint32(a+4,true),se=dv.getUint16(a+8,true),e=se&0x7fff;if(e===0&&hi===0&&lo===0)return se&0x8000?-0:0;if(e===0x7fff)return(hi*4294967296+lo)%2**63===0?(se&0x8000?-Infinity:Infinity):NaN;const v=(hi*4294967296+lo)*Math.pow(2,e-16383-63);return se&0x8000?-v:v;};
export const wrf80=(a,v)=>{let s=v<0||Object.is(v,-0)?0x8000:0;v=Math.abs(v);let e=0,m=0n;if(v===Infinity){e=0x7fff;m=1n<<63n;}else if(v!==v){e=0x7fff;m=3n<<62n;}else if(v!==0){let ex=Math.floor(Math.log2(v));if(Math.pow(2,ex)>v)ex--;if(Math.pow(2,ex+1)<=v)ex++;e=ex+16383;m=BigInt(v/Math.pow(2,ex)*Math.pow(2,52))<<11n;}dv.setUint32(a,Number(m&0xffffffffn),true);dv.setUint32(a+4,Number(m>>32n),true);dv.setUint16(a+8,e|s,true);if(WL.on)L(a,10);};
export const pow2=dpow2, log=dlog;
export const SH={s:[],n:0};   // shadow call stack (only used by the SHADOW build)
export const getBrk=()=>brk, setBrk=v=>{brk=v;};
