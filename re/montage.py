# montage of ~16 evenly spaced golden frames -> assets/gold_montage.png ; usage: montage.py golden/run
import sys,struct,zlib,json
from PIL import Image
D=sys.argv[1]; fr=[]; b=open(D+'/frames.zl','rb').read(); p=0
while p+4<=len(b):
    n=struct.unpack_from('<I',b,p)[0]
    if p+4+n>len(b): break
    fr.append((p+4,n)); p+=4+n
ev=[json.loads(l) for l in open(D+'/ev.jsonl')][:len(fr)]
sel=[fr.index(f) for f in fr[::max(1,len(fr)//16)]][:16]
M=Image.new('RGB',(4*256,4*128))
for i,k in enumerate(sel):
    o,n=fr[k]; M.paste(Image.frombytes('RGB',(512,256),zlib.decompress(b[o:o+n])).resize((256,128)),((i%4)*256,(i//4)*128))
M.save('assets/gold_montage.png'); print(len(fr),[hex(ev[k][1]) for k in sel])
