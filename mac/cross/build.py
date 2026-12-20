"""Cross build Mach-O executables with Zig Clang. No Apple SDK needed here."""
import struct,os,subprocess,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
out=root/'build'
out.mkdir(exist_ok=True)
targets='[ arm64-macos, x86_64-macos ]'
def tbd(name,lib,classes='',symbols=''):
 path=out/('lib'+name+'.tbd')
 data=f"""--- !tapi-tbd
tbd-version: 4
targets: {targets}
install-name: '{lib}'
exports:
  - targets: {targets}
"""
 if classes:data+='    objc-classes: [ '+', '.join(classes.split())+' ]\n'
 if symbols:data+='    symbols: [ '+', '.join(symbols.split())+' ]\n'
 path.write_text(data+'...\n')
for name,classes in [('WebKit','WKWebView WKContentWorld WKWebViewConfiguration'),('AppKit','NSApplication NSMenuItem NSMenu NSWindow NSAlert NSAppearance NSScreen NSSavePanel NSOpenPanel'),('Foundation','NSBundle NSString NSData')]:
 tbd(name,'/System/Library/Frameworks/'+name+'.framework/Versions/'+('C' if name in ('Foundation','AppKit') else 'A')+'/'+name,classes)
tbd('CoreFoundation','/System/Library/Frameworks/CoreFoundation.framework/Versions/A/CoreFoundation',symbols='___CFConstantStringClassReference')
tbd('objcrt','/usr/lib/libobjc.A.dylib','NSObject','_objc_msgSend _objc_msgSendSuper2 _objc_msgSend_stret _objc_retain _objc_release _objc_autoreleaseReturnValue _objc_retainAutoreleasedReturnValue _objc_retainAutoreleaseReturnValue _objc_retainAutorelease _objc_storeStrong _objc_setProperty_nonatomic_copy _objc_setProperty_nonatomic _objc_autoreleasePoolPush _objc_autoreleasePoolPop __objc_empty_cache __objc_empty_vtable _objc_opt_class _objc_opt_new _objc_alloc _objc_alloc_init _objc_opt_isKindOfClass _objc_retainBlock _objc_storeWeak _objc_destroyWeak _objc_loadWeakRetained _objc_getProperty _objc_setProperty_atomic _objc_unsafeClaimAutoreleasedReturnValue _objc_setProperty_atomic_copy')
parts=[]
for arch in ['x86_64','aarch64']:
 exe=out/arch
 subprocess.run([os.environ.get('ZIG','zig'),'cc','-target',arch+'-macos.11.0','-DAU_CROSS','-fobjc-arc','-fblocks','-Os','-Wl,-headerpad,0x400','-fno-objc-arc-exceptions','-Wno-undeclared-selector',str(root/'Studio.m'),'-L'+str(out),'-lobjcrt','-lAppKit','-lFoundation','-lCoreFoundation','-lWebKit','-o',str(exe)],check=True)
 parts.append(exe.read_bytes())
buf=bytearray(struct.pack('>II',0xcafebabe,len(parts)))
offset=16384
for data in parts:
 cpu,sub=struct.unpack_from('<II',data,4)
 buf+=struct.pack('>IIIII',cpu,sub,offset,len(data),14)
 offset+=(len(data)+16383)//16384*16384
for data in parts:
 buf+=bytes(-len(buf)%16384)+data
(out/'Aureyx').write_bytes(buf)
(out/'Aureyx').chmod(0o755)
