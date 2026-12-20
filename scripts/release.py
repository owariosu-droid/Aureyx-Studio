"""Create archive downloads without carrying over local permissions or build caches."""
import stat,subprocess,zipfile
from pathlib import Path
root=Path(__file__).resolve().parent.parent
out=root.parent
app=root/'mac/build/Aureyx Studio.app'
def add(archive,path,arc):
 z=zipfile.ZipInfo.from_file(path,str(arc))
 z.create_system=3
 if path.is_dir():
  z.external_attr=(stat.S_IFDIR|0o755)<<16|0x10
  archive.writestr(z,b'')
 else:
  z.external_attr=(stat.S_IFREG|(0o755 if path.name in ['Aureyx','build-mac.sh'] else 0o644))<<16
  archive.writestr(z,path.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(out/'Aureyx-Studio-macOS.zip','w') as z:
 for f in [app,*sorted(app.rglob('*'))]:add(z,f,f.relative_to(app.parent))
 add(z,root/'QUICKSTART.md','Getting Started.txt')
with zipfile.ZipFile(out/'Aureyx-Studio-source.zip','w') as z:
 for name in subprocess.check_output(['git','ls-files','-z'],cwd=root).decode().split('\0'):
  if name:add(z,root/name,Path('aureyx-studio')/name)
for f in ['Aureyx-Studio-macOS.zip','Aureyx-Studio-source.zip']:
 with zipfile.ZipFile(out/f) as z:
  assert z.testzip() is None
  print(f,len(z.infolist()),(out/f).stat().st_size,'bytes')
