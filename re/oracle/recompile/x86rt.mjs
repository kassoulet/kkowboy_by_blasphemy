// Runtime for the statically recompiled original code (sqr338.gen.mjs): flat memory + x87 stack. Adapted from ../_done/plastikx/web/js/x86rt.mjs. The guest x87 runs with 24-bit precision control: add/sub/mul/div/sqrt results are rounded to float32 (F). Memory = low 128 MB of the guest (re/snap2flat.py).
const MEM=0x30100000; export const buf=new ArrayBuffer(MEM), m8=new Uint8Array(buf), dv=new DataView(buf);
export const rd8=a=>m8[a],rd16=a=>dv.getUint16(a,true),rd32=a=>dv.getInt32(a,true),wr8=(a,v)=>{m8[a]=v;if(WL.on)L(a,1);},wr16=(a,v)=>{dv.setUint16(a,v,true);if(WL.on)L(a,2);},wr32=(a,v)=>{dv.setInt32(a,v,true);if(WL.on)L(a,4);};
export const rdf32=a=>dv.getFloat32(a,true),rdf64=a=>dv.getFloat64(a,true),wrf32=(a,v)=>{dv.setFloat32(a,f32p(v,lowOf(v)),true);if(WL.on)L(a,4);},wrf64=(a,v)=>{if(C.cw&0xc00){const a0=S.sp;if(v===f[a0]&&v===gh[a0]&&g[a0]!==0)v=rcn(v,Math.sign(g[a0]));}dv.setFloat64(a,v,true);if(WL.on)L(a,8);};
export const f=new Float64Array(16), S={sp:8,fsw:0,pos:()=>0,present:()=>{},blk:()=>{}};
// x87 extended-precision low parts: with PC=3 (64-bit mantissa, the demo's scene 2) every register holds f[i] + g[i] (g multiple of ulp/2048); g is valid only while gh[i]===f[i] (any plain write of another value invalidates it)
export const g=new Float64Array(16), gh=new Float64Array(16).fill(NaN);
const L1=i=>f[i]===gh[i]?g[i]:0;
export const fpush=v=>{f[--S.sp]=v;gh[S.sp]=NaN;}, fxch=i=>{const a=S.sp,b=a+i,t=f[a],tg=g[a],th=gh[a];f[a]=f[b];g[a]=g[b];gh[a]=gh[b];f[b]=t;g[b]=tg;gh[b]=th;},
 fpushst=i=>{const j=S.sp+i,h=f[j],l=L1(j);f[--S.sp]=h;g[S.sp]=l;gh[S.sp]=l?h:NaN;}, fstpst=i=>{const a=S.sp,l=L1(a),h=f[a];f[a+i]=h;g[a+i]=l;gh[a+i]=l?h:NaN;},
 fchs=()=>{const a=S.sp;f[a]=-f[a];g[a]=-g[a];gh[a]=-gh[a];}, fabs=()=>{const a=S.sp;if(f[a]<0||Object.is(f[a],-0))fchs();}, sx16=v=>v<<16>>16;
export const C={cw:0};
// write log (debug): WL.on -> L(a,n) records, per byte address in WL.lo..WL.hi, the changes of value (consecutive duplicates dropped) in WL.h (Map addr -> [values])
export const WL={on:false,lo:0x100000,hi:0x30000000,h:new Map()};
const L=(a,n)=>{if(a<WL.lo||a>=WL.hi)return;if(WL.w)WL.w(a,n);for(let i=0;i<n;i++){const k=a+i,v=m8[k];let l=WL.h.get(k);if(!l)WL.h.set(k,[v]);else if(l[l.length-1]!==v)l.push(v);}};
// fstp m32 honours the x87 rounding control (RC bits 10-11: 1 down, 2 up, 3 toward zero): directed rounding of the double to float32
const _f=new Float32Array(1),_i=new Uint32Array(_f.buffer);
const f32rc=v=>{const r=Math.fround(v);if(r!==r||r===v||!isFinite(r))return v;const rc=(C.cw>>10)&3;
 const wantUp=rc===2||(rc===3&&v<0);                       // up, or truncation of a negative value
 if(wantUp?r>=v:r<=v)return v;                             // nearest already went the required way
 _f[0]=r;if(r===0){_i[0]=wantUp?1:0x80000001;return _f[0];}
 _i[0]+=((r>0)===wantUp)?1:-1;return _f[0];};   // x87 control word: RC (bits 10-11) picks the rounding of fist/fistp/frndint, PC (8-9) 24-bit vs wider results (see setcw)
const rnd=v=>{const rc=(C.cw>>10)&3;if(rc===1)return Math.floor(v);if(rc===2)return Math.ceil(v);if(rc===3)return Math.trunc(v);const r=Math.round(v);return (Math.abs(v-Math.trunc(v))===0.5&&(r&1))?r-1:r;};
export const fist=v=>{const l=lowOf(v);if(!(Math.abs(v)<2147483648))return -2147483648;return rndp(v,l)|0;};
export const rint=v=>{const a=S.sp,l=lowOf(v);if(v===f[a])gh[a]=NaN;return rndp(v,l);};   // frndint of ST0 (emitted as f[S.sp]=R.rint(f[S.sp])): rounds hi+lo, result exact (low part dropped)
const F=Math.fround;
const _d=new Float64Array(1),_u=new Uint32Array(_d.buffer);
// 24-bit precision control: round a*b / a+b once to float32.  F(a*b) rounds twice (53 then 24 bits), which is wrong when the double result lands exactly on a float32 tie
// and an operand is not itself a float32 (fld qword, native results); an error term of the exact operation settles the tie.
const tie=p=>{_d[0]=p;return (_u[0]&0x1fffffff)===0x10000000;};
const nudge=(p,up)=>{_d[0]=p;_u[0]+=up?1:-1;return F(_d[0]);};
export let P53=false; export const setPC53=b=>{P53=b;}; export const setcw=v=>{C.cw=v&0xffff;if(!globalThis.KEEPPC)P53=((v>>8)&3)!==0;};   // PC=53 (CW 0x127f, the demo's real control word): results stay doubles, rounded to float32 only by the stores
// PC=3 (64-bit mantissa) with RC: QEMU rounds every op to the 64-bit mantissa by the control word's RC and keeps it in the register. put(i,h,l): the exact result h+l (double-double) is rounded to the
// 64-bit grid (ulp/2048 of h) and stored in slot i as nearest double + low part (g). PC=2 or other: directed rounding to 53 bits. ceil53(ceil64(x)) = ceil53(x).
const _b=new BigInt64Array(_d.buffer), PW=new Float64Array(2048), IPW=new Float64Array(2048);
for(let E=64;E<=2046;E++){PW[E]=2**(E-1086);IPW[E]=2**(1086-E);}
const nx=(p,up)=>{_d[0]=p;_b[0]+=(up===(p>0))?1n:-1n;return _d[0];};
const rcn=(p,s)=>{if(s===0||p!==p||!isFinite(p)||p===0)return p;const rc=(C.cw>>10)&3,pos=p>0;
 const up=rc===2?s>0:rc===3?(!pos&&s>0):false,dn=rc===1?s<0:rc===3?(pos&&s<0):false;
 return up?nx(p,true):dn?nx(p,false):p;};
const put=(i,h,l)=>{if(l===0||h!==h||!isFinite(h)){f[i]=h;gh[i]=NaN;return;}
 const s=h+l;l-=s-h;h=s;if(l===0||h===0||!isFinite(h)){f[i]=h;gh[i]=NaN;return;}
 if((C.cw&0x300)!==0x300){f[i]=(C.cw&0xc00)?rcn(h,Math.sign(l)):h;gh[i]=NaN;return;}
 _d[0]=h;const E=(_u[1]>>>20)&0x7ff;let gg,q;if(E>=64&&E<=2046){gg=PW[E];q=l*IPW[E];}else{gg=2**(E-1086);q=l/gg;}const rc=(C.cw>>10)&3;   // gg = 2^(E-1086) from a table (2** was 90 % of put); l*2^-k === l/2^k exactly
 const n=rc===2?Math.ceil(q):rc===1?Math.floor(q):rc===3?(h>0?Math.floor(q):Math.ceil(q)):(Math.abs(q-Math.trunc(q))===0.5?2*Math.round(q/2):Math.round(q));
 const lo=n*gg;if(lo===0){f[i]=h;gh[i]=NaN;return;}
 const hh=h+lo;f[i]=hh;g[i]=(h-hh)+lo;gh[i]=hh;};
// (l===0 is put's first exit, tested here so that exact results do not pay the call)
const xadd=(i,ah,al,bh,bl)=>{const s=ah+bh,bb=s-ah,l=(((ah-(s-bb))+(bh-bb))+al)+bl;if(l===0){f[i]=s;gh[i]=NaN;}else put(i,s,l);};
const xmul=(i,ah,al,bh,bl)=>{const p=ah*bh;let c=134217729*ah;const a1=c-(c-ah),a2=ah-a1;c=134217729*bh;const b1=c-(c-bh),b2=bh-b1;const l=((((a1*b1-p)+a1*b2+a2*b1)+a2*b2)+ah*bl)+al*bh;if(l===0){f[i]=p;gh[i]=NaN;}else put(i,p,l);};
const xdiv=(i,ah,al,bh,bl)=>{const q=ah/bh,p=q*bh;let c=134217729*q;const q1=c-(c-q),q2=q-q1;c=134217729*bh;const b1=c-(c-bh),b2=bh-b1;const ep=((q1*b1-p)+q1*b2+q2*b1)+q2*b2;put(i,q,((((ah-p)-ep)+al)-q*bl)/bh);};
// Register-pair twins of put/xadd/xmul/wrf64 for native loops (the result is the pair (f[i], L1(i)) put would leave in slot i, in RH/RL): same operations as above
const RR=new Float64Array(2);   // RR[0], RR[1] = result pair (a typed array: module-level let doubles were boxed on every store)
const putR=(h,l)=>{if(l===0||h!==h||!isFinite(h)){RR[0]=h;RR[1]=0;return;}
 const s=h+l;l-=s-h;h=s;if(l===0||h===0||!isFinite(h)){RR[0]=h;RR[1]=0;return;}
 if((C.cw&0x300)!==0x300){RR[0]=(C.cw&0xc00)?rcn(h,Math.sign(l)):h;RR[1]=0;return;}
 _d[0]=h;const E=(_u[1]>>>20)&0x7ff;let gg,q;if(E>=64&&E<=2046){gg=PW[E];q=l*IPW[E];}else{gg=2**(E-1086);q=l/gg;}const rc=(C.cw>>10)&3;
 const n=rc===2?Math.ceil(q):rc===1?Math.floor(q):rc===3?(h>0?Math.floor(q):Math.ceil(q)):(Math.abs(q-Math.trunc(q))===0.5?2*Math.round(q/2):Math.round(q));
 const lo=n*gg;if(lo===0){RR[0]=h;RR[1]=0;return;}
 const hh=h+lo;RR[0]=hh;RR[1]=(h-hh)+lo;};
const xaddR=(ah,al,bh,bl)=>{const s=ah+bh,bb=s-ah,l=(((ah-(s-bb))+(bh-bb))+al)+bl;if(l===0){RR[0]=s;RR[1]=0;}else putR(s,l);};
const xmulR=(ah,al,bh,bl)=>{const p=ah*bh;let c=134217729*ah;const a1=c-(c-ah),a2=ah-a1;c=134217729*bh;const b1=c-(c-bh),b2=bh-b1;const l=((((a1*b1-p)+a1*b2+a2*b1)+a2*b2)+ah*bl)+al*bh;if(l===0){RR[0]=p;RR[1]=0;}else putR(p,l);};
// Native twin of the per-pixel light/blend loops 0x319f0 (f_319cc, mode 0: dest [edi], edi+=4) and 0x318b8 (f_31898, mode 1: dest [edi+ecx*4]), PC=64 only (P53):
// 4 texels of the 0x1718ec0 map and the destination pixel are packed into denormal doubles (B,R in the low dword, G in the high one), weighted by float32
// bilinear weights and summed on the x87; the x87 ops are the pair twins above, in the guest's order.  Results (registers) in LR; the x87 slots below ST0 are left as the guest leaves them.
export const LR={eax:0,ebx:0,edx:0,esi:0,ebp:0,edi:0,cf:false};
export const litLoop=(mode,esi,ebp,edi,ecx,eax,ebx)=>{
 const sp0=S.sp;let edx=0,cf=false,pH=0,pL=0,sH=0,sL=0;
 do{
  ebx=esi;eax=esi>>>4;ebx=esi>>>16;eax=(eax&~0xff)|((ebp>>8)&0xff);const dlo=ebp>>>16;ebx=(ebx<<9)|0;ebx=(ebx+dlo)|0;eax&=0xff0;
  edx=dv.getInt32((ebx*4)+0x1718ec0|0,true);m8[0x1062a8]=(edx>>8)&0xff;edx&=0xffff00ff;dv.setInt32(0x1062a4,edx,true);
  edx=dv.getInt32((ebx*4)+0x1718ec4|0,true);m8[0x1062b0]=(edx>>8)&0xff;edx&=0xffff00ff;dv.setInt32(0x1062ac,edx,true);
  edx=dv.getInt32((ebx*4)+0x17196c0|0,true);m8[0x1062b8]=(edx>>8)&0xff;edx&=0xffff00ff;dv.setInt32(0x1062b4,edx,true);
  edx=dv.getInt32((ebx*4)+0x17196c4|0,true);m8[0x1062c0]=(edx>>8)&0xff;edx&=0xffff00ff;dv.setInt32(0x1062bc,edx,true);
  const da=mode?(edi+(ecx*4)|0):edi;
  edx=dv.getInt32(da,true);m8[0x1062c8]=(edx>>8)&0xff;edx&=0xffff00ff;dv.setInt32(0x1062c4,edx,true);
  xmulR(dv.getFloat32(eax+0x17ddec0|0,true),0,dv.getFloat64(0x1062a4,true),0);sH=RR[0];sL=RR[1];
  xmulR(dv.getFloat32(eax+0x17ddec4|0,true),0,dv.getFloat64(0x1062ac,true),0);xaddR(sH,sL,RR[0],RR[1]);sH=RR[0];sL=RR[1];
  xmulR(dv.getFloat32(eax+0x17ddec8|0,true),0,dv.getFloat64(0x1062b4,true),0);xaddR(sH,sL,RR[0],RR[1]);sH=RR[0];sL=RR[1];
  xmulR(dv.getFloat32(eax+0x17ddecc|0,true),0,dv.getFloat64(0x1062bc,true),0);xaddR(sH,sL,RR[0],RR[1]);sH=RR[0];sL=RR[1];
  xmulR(dv.getFloat32(0x17e1ee0,true),0,dv.getFloat64(0x1062c4,true),0);pH=RR[0];pL=RR[1];xaddR(sH,sL,pH,pL);sH=RR[0];sL=RR[1];
  {let v=sH;if(C.cw&0xc00){if(sL!==0)v=rcn(v,Math.sign(sL));}dv.setFloat64(0x1062cc,v,true);if(WL.on)L(0x1062cc,8);}
  esi=(esi+dv.getInt32(0x17e1ec8,true))|0;ebp=(ebp+dv.getInt32(0x17e1ecc,true))|0;
  edx=dv.getInt32(0x1062cc,true)&0xff00ff;ebx=(dv.getInt32(0x1062d0,true)<<8)&0xffff;
  cf=((edx>>>0)+(ebx>>>0))>0xffffffff;edx=(edx+ebx)|0;dv.setInt32(da,edx,true);
  if(!mode){cf=((edi>>>0)+4)>0xffffffff;edi=(edi+4)|0;}
  ecx=(ecx-1)|0;
 }while(ecx!==0);
 const a=sp0-1,b=sp0-2;f[a]=sH;g[a]=sL;gh[a]=sL!==0?sH:NaN;f[b]=pH;g[b]=pL;gh[b]=pL!==0?pH:NaN;
 LR.eax=eax;LR.ebx=ebx;LR.edx=edx;LR.esi=esi;LR.ebp=ebp;LR.edi=edi;LR.cf=cf;};
export const isP53=()=>P53;
// Low part of ST0 when v is ST0's double-double head (0 otherwise).  Stores and fist round the exact pair hi+lo:
// |lo| <= half a double ulp, so when hi is not itself a rounding point (a float32 / an integer, or a .5 / float32 midpoint for round-to-nearest)
// rounding hi alone is exact; when it is one, the sign of lo picks the side.  (A former stand-in, hi nudged one double ulp toward lo, was wrong
// when the nudge landed exactly on a rounding point: frame 1938, fstp m32 with RC=up of 0x...f48851|0000000599 stored ...51 instead of ...52.)
const lowOf=v=>{const a=S.sp;return (v===f[a]&&v===gh[a])?g[a]:0;};
const n32=(x,up)=>{_f[0]=x;if(x===0){_i[0]=up?1:0x80000001;return _f[0];}_i[0]+=((x>0)===up)?1:-1;return _f[0];};
const f32p=(v,l)=>{const rc=(C.cw>>10)&3,r=F(v);if(!l||v!==v||!isFinite(v))return rc?f32rc(v):v;
 if(rc===0){if(r===v)return v;const o=n32(r,v>r);return (v-r===o-v)?(l>0?Math.max(r,o):Math.min(r,o)):r;}
 if(r!==v)return f32rc(v);
 if(rc===2)return l>0?n32(v,true):v; if(rc===1)return l<0?n32(v,false):v; return (v>0&&l<0)?n32(v,false):(v<0&&l>0)?n32(v,true):v;};
const rndp=(v,l)=>{if(!l||!isFinite(v))return rnd(v);const rc=(C.cw>>10)&3;
 if(Number.isInteger(v)){if(rc===1)return l<0?v-1:v;if(rc===2)return l>0?v+1:v;if(rc===3)return (v>0&&l<0)?v-1:(v<0&&l>0)?v+1:v;return v;}
 if(rc===0&&Math.abs(v-Math.trunc(v))===0.5)return l>0?Math.floor(v)+1:Math.floor(v);
 return rnd(v);};
const mulr=(a,b)=>{const p=a*b,r=F(p);if(F(a)===a&&F(b)===b||!tie(p))return r;
 let c=134217729*a,ah=c-(c-a),al=a-ah;c=134217729*b;const bh=c-(c-b),bl=b-bh;const e=((ah*bh-p)+ah*bl+al*bh)+al*bl;
 return e===0?r:nudge(p,(e>0)===(p>0));};
const divr=(a,b)=>{const p=a/b,r=F(p);if(F(a)===a&&F(b)===b||!tie(p))return r;
 let c=134217729*p,ph=c-(c-p),pl=p-ph;c=134217729*b;const bh=c-(c-b),bl=b-bh;const m=((ph*bh-p*b)+ph*bl+pl*bh)+pl*bl;   // p*b = fl(p*b)+m exactly
 const e=(a-p*b)-m;return e===0?r:nudge(p,(e>0)===(b>0)===(p>0));};   // e = a-p*b: true quotient is above p when e has the sign of b
const addr=(a,b)=>{const p=a+b,r=F(p);if(F(a)===a&&F(b)===b||!tie(p))return r;
 const bb=p-a,e=(a-(p-bb))+(b-bb);return e===0?r:nudge(p,(e>0)===(p>0));};

// i = destination slot; x = (xh,xl), y = (yh,yl)
const OPS=[xadd,xmul,xdiv];
const bin=(k,i,xh,xl,yh,yl)=>OPS[k](i,xh,xl,yh,yl);
// fsqrt: sqrt of the double-double st0 (residual correction), rounded like the other ops; PC=24 keeps the float32 model
export const fsqrt=()=>{const a=S.sp,h=f[a],l=L1(a);if(!P53){f[a]=F(Math.sqrt(h));return;}const s=Math.sqrt(h);if(!(h>0)||!isFinite(h)||s===0){f[a]=s;gh[a]=NaN;return;}
 const p=s*s;let c=134217729*s;const s1=c-(c-s),s2=s-s1;const pe=((s1*s1-p)+2*s1*s2)+s2*s2;put(a,s,((h-p)-pe+l)/(2*s));};
export const fp_add=v=>{const a=S.sp;if(P53)xadd(a,f[a],L1(a),v,0);else f[a]=addr(f[a],v);},fp_mul=v=>{const a=S.sp;if(P53)xmul(a,f[a],L1(a),v,0);else f[a]=mulr(f[a],v);},
 fp_sub=v=>{const a=S.sp;if(P53)xadd(a,f[a],L1(a),-v,0);else f[a]=addr(f[a],-v);},fp_subr=v=>{const a=S.sp;if(P53)xadd(a,v,0,-f[a],-L1(a));else f[a]=addr(v,-f[a]);},
 fp_div=v=>{const a=S.sp;if(P53)xdiv(a,f[a],L1(a),v,0);else f[a]=divr(f[a],v);},fp_div_raw=v=>{f[S.sp]=f[S.sp]/v;},fp_divr=v=>{const a=S.sp;if(P53)xdiv(a,v,0,f[a],L1(a));else f[a]=divr(v,f[a]);};
// st(0) = st(0) op st(i)
export const fp_add_st=i=>{const a=S.sp,b=a+i;if(P53)xadd(a,f[a],L1(a),f[b],L1(b));else f[a]=addr(f[a],f[b]);},fp_mul_st=i=>{const a=S.sp,b=a+i;if(P53)xmul(a,f[a],L1(a),f[b],L1(b));else f[a]=mulr(f[a],f[b]);},
 fp_sub_st=i=>{const a=S.sp,b=a+i;if(P53)xadd(a,f[a],L1(a),-f[b],-L1(b));else f[a]=addr(f[a],-f[b]);},fp_subr_st=i=>{const a=S.sp,b=a+i;if(P53)xadd(a,f[b],L1(b),-f[a],-L1(a));else f[a]=addr(f[b],-f[a]);},
 fp_div_st=i=>{const a=S.sp,b=a+i;if(P53)xdiv(a,f[a],L1(a),f[b],L1(b));else f[a]=divr(f[a],f[b]);},fp_divr_st=i=>{const a=S.sp,b=a+i;if(P53)xdiv(a,f[b],L1(b),f[a],L1(a));else f[a]=divr(f[b],f[a]);};
// st(i) = st(i) op st(0)
export const fp_add_to=i=>{const a=S.sp,b=a+i;if(P53)xadd(b,f[b],L1(b),f[a],L1(a));else f[b]=addr(f[b],f[a]);},fp_mul_to=i=>{const a=S.sp,b=a+i;if(P53)xmul(b,f[b],L1(b),f[a],L1(a));else f[b]=mulr(f[b],f[a]);},
 fp_sub_to=i=>{const a=S.sp,b=a+i;if(P53)xadd(b,f[b],L1(b),-f[a],-L1(a));else f[b]=addr(f[b],-f[a]);},fp_subr_to=i=>{const a=S.sp,b=a+i;if(P53)xadd(b,f[a],L1(a),-f[b],-L1(b));else f[b]=addr(f[a],-f[b]);},
 fp_div_to=i=>{const a=S.sp,b=a+i;if(P53)xdiv(b,f[b],L1(b),f[a],L1(a));else f[b]=divr(f[b],f[a]);},fp_divr_to=i=>{const a=S.sp,b=a+i;if(P53)xdiv(b,f[a],L1(a),f[b],L1(b));else f[b]=divr(f[a],f[b]);};
const cmp=(a,b,la,lb)=>{S.fsw=a!==a||b!==b?0x4500:a>b?0:a<b?0x100:la>lb?0:la<lb?0x100:0x4000;};
export const fp_com=v=>cmp(f[S.sp],v,L1(S.sp),0), fp_com_st=i=>cmp(f[S.sp],f[S.sp+i],L1(S.sp),L1(S.sp+i));
export const n_fpatan=()=>{fxch(1);const x=f[S.sp],y=f[S.sp+1];f[S.sp+1]=datan2(y,x);S.sp++;};
export const n_pos=()=>S.pos(), n_present=()=>S.present();
// hooks the driver fills in: out(port,val) VGA ports, n_poll() frame poll 0x1ca79, n_open/n_read file loader, present(buf), memset, ext(addr) = call into code that was not recompiled
export const H={out(){},n_poll(){throw new Error('n_poll')},n_open(){throw new Error('n_open')},slurp(){throw new Error('slurp')},n_read(){},present(){},};
export const out=(p,v)=>H.out(p,v),n_poll=()=>H.n_poll(),n_open=a=>H.n_open(a),slurp=a=>H.slurp(a),n_read=(h,d,n)=>H.n_read(h,d,n),present=(b,e)=>H.present(b,e),memset=(a,v,n)=>{m8.fill(v,a,a+n);if(WL.on)L(a,n);},ext=a=>{throw new Error('call to non-recompiled code 0x'+a.toString(16));};

export const wrf64i=(a,v)=>{let r=rndp(v,lowOf(v));const lo=((r%4294967296)+4294967296)%4294967296;dv.setUint32(a,lo,true);dv.setInt32(a+4,Math.floor(r/4294967296),true);if(WL.on)L(a,8);};   // fistp qword, round to nearest even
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
// fld/fstp tbyte: the 64-bit mantissa is split into a double and a low part (exact: hi*2^32 and lo are doubles, their sum is a two-sum)
export const fld80=a=>{const lo=dv.getUint32(a,true),hi=dv.getUint32(a+4,true),se=dv.getUint16(a+8,true),e=se&0x7fff;
 if(e===0&&hi===0&&lo===0){fpush(se&0x8000?-0:0);return;}
 if(e===0x7fff){fpush((hi*4294967296+lo)%2**63===0?(se&0x8000?-Infinity:Infinity):NaN);return;}
 const A=hi*4294967296,s=A+lo,bb=s-A,er=(A-(s-bb))+(lo-bb),sc=Math.pow(2,e-16383-63),neg=se&0x8000?-1:1,h=neg*s*sc,l=neg*er*sc;
 f[--S.sp]=h;g[S.sp]=l;gh[S.sp]=l?h:NaN;};
export const rdf80=a=>{const lo=dv.getUint32(a,true),hi=dv.getUint32(a+4,true),se=dv.getUint16(a+8,true),e=se&0x7fff;if(e===0&&hi===0&&lo===0)return se&0x8000?-0:0;if(e===0x7fff)return(hi*4294967296+lo)%2**63===0?(se&0x8000?-Infinity:Infinity):NaN;const v=(hi*4294967296+lo)*Math.pow(2,e-16383-63);return se&0x8000?-v:v;};
export const wrf80=(a,v)=>{const a0=S.sp,l=(v===f[a0]&&v===gh[a0])?g[a0]:0;let s=v<0||Object.is(v,-0)?0x8000:0;v=Math.abs(v);let e=0,m=0n;if(v===Infinity){e=0x7fff;m=1n<<63n;}else if(v!==v){e=0x7fff;m=3n<<62n;}else if(v!==0){let ex=Math.floor(Math.log2(v));if(Math.pow(2,ex)>v)ex--;if(Math.pow(2,ex+1)<=v)ex++;
 m=BigInt(v*Math.pow(2,52-ex))<<11n;if(l){m+=BigInt(Math.round((s?-l:l)*Math.pow(2,63-ex)));if(m>=1n<<64n){m>>=1n;ex++;}else if(m<1n<<63n){m<<=1n;ex--;}}e=ex+16383;}
 dv.setUint32(a,Number(m&0xffffffffn),true);dv.setUint32(a+4,Number(m>>32n),true);dv.setUint16(a+8,e|s,true);if(WL.on)L(a,10);};
export const pow2=dpow2, log=dlog;
export const SH={s:[],n:0};   // shadow call stack (only used by the SHADOW build)
export const getBrk=()=>brk, setBrk=v=>{brk=v;};
