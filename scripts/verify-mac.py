"""Check the ad-hoc CodeDirectory pages, special slots and sealed resources.
Developer ID trust and Gatekeeper policy must be checked on the Mac itself.
"""
from pathlib import Path
import struct, plistlib,hashlib,sys
base=Path(sys.argv[1] if len(sys.argv)>1 else 'mac/build/Aureyx Studio.app')/'Contents'
plist=plistlib.loads((base/'Info.plist').read_bytes())
resources=(base/'_CodeSignature/CodeResources').read_bytes()
def digest(data):
 return hashlib.sha256(data).digest()
files=plistlib.loads(resources)['files2']
for name,value in files.items():
 assert digest((base/name).read_bytes())==value['hash2'], name
assert all('Resources/'+f in files for f in ['index.html','Aureyx.icns','NOTICES.txt'])
exe=(base/'MacOS'/plist['CFBundleExecutable']).read_bytes()
assert struct.unpack_from('>II',exe)==(0xcafebabe,2)
for i,expected in enumerate((0x1000007,0x100000c)):
 cpu,sub,off,size,align=struct.unpack_from('>IIIII',exe,8+i*20)
 assert cpu==expected and off%(1<<align)==0
 code=exe[off:off+size]
 assert struct.unpack_from('<II',code)==(0xfeedfacf,cpu)
 pos=32
 sig=None
 for j in range(struct.unpack_from('<I',code,16)[0]):
  cmd,n=struct.unpack_from('<II',code,pos)
  if cmd==0x32:assert struct.unpack_from('<I',code,pos+12)[0]==0x0b0000
  if cmd==0x1d:
   first,length=struct.unpack_from('<II',code,pos+8)
   sig=code[first:first+length]
  pos+=n
 assert sig
 magic,total,count=struct.unpack_from('>III',sig)
 assert magic==0xfade0cc0 and total<=len(sig)
 blocks={}
 for j in range(count):
  kind,start=struct.unpack_from('>II',sig,12+j*8)
  length=struct.unpack_from('>I',sig,start+4)[0];blocks[kind]=sig[start:start+length]
 directory=blocks[0]
 magic,_,version,flags,hashoff,ident,nextra,npages,limit,hlen,kind,platform,pow2=struct.unpack_from('>9I4B',directory)
 assert magic==0xfade0c02 and flags&2 and kind==2 and hlen==32 and limit==first
 assert directory[ident:].split(b'\0')[0].decode()==plist['CFBundleIdentifier']
 assert npages==(limit+(1<<pow2)-1)//(1<<pow2)
 for j in range(npages):
  assert digest(code[j<<pow2:min(limit,(j+1)<<pow2)])==directory[hashoff+j*hlen:hashoff+(j+1)*hlen]
 for j,content in [(1,(base/'Info.plist').read_bytes()),(2,blocks[2]),(3,resources)]:
  assert digest(content)==directory[hashoff-j*hlen:hashoff-(j-1)*hlen]
 print(['Intel','Apple Silicon'][i],npages,'signed pages, special slots and',len(files),'resources match')
