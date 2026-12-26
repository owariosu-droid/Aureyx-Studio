// The app uses only the macOS system frameworks. On a Mac, use build-mac.sh.
#ifdef AU_CROSS
#import "cross/Interfaces.h"
#else
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#endif
#include <stdlib.h>
#include <unistd.h>
#include <errno.h>
#include <stdio.h>
#include <sys/stat.h>
#include <string.h>
#include <math.h>

@interface Studio : NSObject <NSApplicationDelegate,NSWindowDelegate,WKUIDelegate,WKScriptMessageHandlerWithReply>
{
    struct stat _savedInfo;
}
@property(copy) NSString *projectPath;
@property BOOL savingProject;
@property BOOL quickSave;
@property(strong) NSWindow *studioWindow;
@property(strong) WKWebView *editor;
@property BOOL dirty;
@property int file;
@property int launchAttempts;
@property(copy) NSString *tempPath;
@property(copy) NSString *destination;
@end

@implementation Studio
// Only the optional launch check polls. The first layout pass can have zero size.
- (void)checkEditor {
    NSString *script = @"(() => {"
        "const visible = el => el && el.getBoundingClientRect().width > 0;"
        "if (!visible(document.querySelector('.play')) || typeof window.macAction !== 'function') return -1;"
        "if (window.aureyxTestDrop) return visible(document.querySelector('.clip.focused')) && "
        "document.querySelector('.source-info')?.textContent.includes('48 kHz') ? 39 : -4;"
        "if (document.querySelectorAll('.strip').length !== 9) return -2;"
        "if (!visible(document.querySelector('.clip'))) return -3;"
        "const count=document.querySelectorAll('.clip').length;"
        "if(count===38){"
        "const data=new Uint8Array(96044);"
        "data.set(Uint8Array.from(atob('UklGRiR3AQBXQVZFZm10IBAAAAABAAEAgLsAAAB3AQACABAAZGF0YQB3AQA='), c=>c.charCodeAt(0)));"
        "const dt=new DataTransfer();"
        "dt.items.add(new File([data],'Launch check.wav',{type:'audio/wav'}));"
        "window.aureyxTestDrop=true;"
        "document.querySelector('.studio').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));"
        "}return count; })()";
    [_editor evaluateJavaScript:script completionHandler:^(id result, NSError *error) {
        if (error) {fputs("Unable to inspect the mounted editor.\n", stderr);exit(1);}
        int clips = [result intValue];
        fprintf(stderr,"Launch check %d, clip count or check result %d\n", ++self->_launchAttempts, clips);
        if (clips == 39) {
            puts("Aureyx editor ready, 48 kHz WAV drop passed");
            exit(0);
        }
        if (self->_launchAttempts >= 30) exit(1);
        [self performSelector:@selector(checkEditor) withObject:nil afterDelay:0.2];
    }];
}
- (BOOL)projectUnchanged {
    if (!_projectPath) return NO;
    struct stat info;
    if (lstat(_projectPath.fileSystemRepresentation, &info)) return NO;
    return S_ISREG(info.st_mode) && info.st_dev == _savedInfo.st_dev &&
        info.st_ino == _savedInfo.st_ino && info.st_size == _savedInfo.st_size &&
        info.st_mtimespec.tv_sec == _savedInfo.st_mtimespec.tv_sec &&
        info.st_mtimespec.tv_nsec == _savedInfo.st_mtimespec.tv_nsec;
}
- (void)discardTemporary {
    if (_file >= 0) close(_file);
    if (_tempPath) unlink(_tempPath.fileSystemRepresentation);
    _file = -1;
    self.tempPath = nil;
    self.destination = nil;
}
- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id, NSString *))reply {
    if (!message.frameInfo.isMainFrame || ![message.body isKindOfClass:[NSString class]]) {
        reply(nil, @"Invalid request"); return;
    }
    NSString *value = message.body;
    if ([value hasPrefix:@"dirty:"]) {
        _dirty = [value isEqualToString:@"dirty:yes"];
        [_studioWindow setDocumentEdited:_dirty];
        reply(@"ok", nil);
        const char *probe = getenv("AUREYX_LAUNCH_CHECK");
        if (probe && !strcmp(probe, "1") && !_launchAttempts)
            [self performSelector:@selector(checkEditor) withObject:nil afterDelay:0.2];
        return;
    }
    if ([value isEqualToString:@"forget-project"]) {
        self.projectPath=nil;
        reply(@"ok",nil);return;
    }
    BOOL again=[value hasPrefix:@"quick:"];
    if ([value hasPrefix:@"save:"] || again) {
        [self discardTemporary];
        NSString *name = [[value substringFromIndex:again ? 6 : 5] lastPathComponent];
        _savingProject=[name hasSuffix:@".aureyx"];
        _quickSave=again && _savingProject && [self projectUnchanged];
        if (_quickSave) self.destination=self.projectPath;
        else {
            NSSavePanel *panel = [NSSavePanel savePanel];
            panel.nameFieldStringValue = name;
            panel.canCreateDirectories = YES;
            if ([panel runModal] != NSModalResponseOK || !panel.URL) {reply(@"cancel",nil);return;}
            self.destination = panel.URL.path;
        }
        NSString *templ = [[_destination stringByDeletingLastPathComponent] stringByAppendingPathComponent:@".aureyx-XXXXXX"];
        char *path = strdup(templ.fileSystemRepresentation);
        if (!path) {reply(nil,@"Not enough memory for the requested export.");return;}
        _file = mkstemp(path);
        if (_file >= 0) self.tempPath = [NSString stringWithUTF8String:path];
        free(path);
        if (_file < 0 || !_tempPath) { [self discardTemporary]; reply(nil,@"Could not write in that folder."); return; }
        reply(@"ok",nil);return;
    }
    if ([value isEqualToString:@"abort"]) { [self discardTemporary];reply(@"ok",nil);return; }
    if (_file < 0) {reply(nil,@"Choose a destination first.");return;}
    if ([value hasPrefix:@"data:"]) {
        NSData *bytes = [[NSData alloc] initWithBase64EncodedString:[value substringFromIndex:5] options:0];
        if (!bytes || bytes.length > 1048576) { [self discardTemporary];reply(nil,@"Invalid export chunk.");return; }
        const char *at = bytes.bytes;
        size_t remaining = bytes.length;
        while (remaining) {
            ssize_t written = write(_file,at,remaining);
            if (written < 0 && errno == EINTR) continue;
            if (written <= 0) {[self discardTemporary];reply(nil,@"Write failed. Check free disk space.");return;}
            at += written; remaining -= written;
        }
        reply(@"ok",nil);return;
    }
    if ([value isEqualToString:@"finish"]) {
        if (_quickSave && ![self projectUnchanged]) {
            [self discardTemporary];
            reply(nil,@"The project changed on disk. Save As to keep both versions.");return;
        }
        int result = close(_file); _file = -1;
        if (result || rename(_tempPath.fileSystemRepresentation,_destination.fileSystemRepresentation)) {
            [self discardTemporary];reply(nil,@"Unable to finish saving. The previous file was preserved.");return;
        }
        if (_savingProject) {
            self.projectPath=lstat(_destination.fileSystemRepresentation, &_savedInfo) ? nil : _destination;
        }
        self.tempPath=nil; self.destination=nil;reply(@"ok",nil);return;
    }
    reply(nil,@"Unknown request");
}
- (void)webView:(WKWebView *)webView runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters
  initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> * _Nullable))handler {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection;
    panel.canChooseFiles = !parameters.allowsDirectories;
    panel.canChooseDirectories = parameters.allowsDirectories;
    handler([panel runModal] == NSModalResponseOK ? panel.URLs : nil);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"The editor stopped unexpectedly.";
    alert.informativeText = @"Reopen your last saved project to continue.";
    [alert runModal]; self.dirty=NO; [webView reload];
}
- (BOOL)canClose {
    if (!_dirty && _file < 0) return YES;
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"Close Aureyx Studio?";
    alert.informativeText = _file>=0 ? @"A file is still being written. Quitting will cancel the save." : @"This project has unsaved edits. Close it without saving?";
    [alert addButtonWithTitle:@"Keep Editing"];
    [alert addButtonWithTitle:@"Discard and Close"];
    return [alert runModal] == NSAlertSecondButtonReturn;
}
- (BOOL)windowShouldClose:(id)sender {
    if (![self canClose])return NO;
    self.dirty=NO;[self discardTemporary];return YES;
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)app {
    if (![self canClose])return NSTerminateCancel;
    [self discardTemporary];return NSTerminateNow;
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app {return YES;}
- (void)action:(NSMenuItem *)sender {
    NSString *js=[NSString stringWithFormat:@"window.macAction && window.macAction(%ld)", (long)sender.tag];
    [_editor evaluateJavaScript:js completionHandler:nil];
}
- (NSMenu *)submenu:(NSString *)name parent:(NSMenu *)parent {
    NSMenuItem *item=[parent addItemWithTitle:name action:NULL keyEquivalent:@""];
    NSMenu *menu=[[NSMenu alloc] initWithTitle:name];
    item.submenu=menu;return menu;
}
- (void)add:(NSString *)title to:(NSMenu *)menu key:(NSString *)key tag:(NSInteger)tag {
    NSMenuItem *item=[menu addItemWithTitle:title action:@selector(action:) keyEquivalent:key];
    item.target=self;item.tag=tag;
}
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    self.file = -1;
    NSApplication *app=[NSApplication sharedApplication];
    NSMenu *bar=[NSMenu new]; app.mainMenu=bar;
    NSMenu *main=[self submenu:@"Aureyx Studio" parent:bar];
    [self add:@"About Aureyx Studio" to:main key:@"" tag:0];
    [self add:@"Settings…" to:main key:@"," tag:1];
    [main addItem:[NSMenuItem separatorItem]];
    [main addItemWithTitle:@"Hide Aureyx Studio" action:@selector(hide:) keyEquivalent:@"h"];
    [main addItemWithTitle:@"Quit Aureyx Studio" action:@selector(terminate:) keyEquivalent:@"q"];
    NSMenu *file=[self submenu:@"File" parent:bar];
    [self add:@"New Project" to:file key:@"n" tag:2];
    [self add:@"Open or Import…" to:file key:@"o" tag:3];
    [self add:@"Save Project" to:file key:@"s" tag:4];
    [self add:@"Save Project As…" to:file key:@"S" tag:18];
    [self add:@"Export…" to:file key:@"e" tag:5];
    [file addItemWithTitle:@"Close Window" action:@selector(performClose:) keyEquivalent:@"w"];
    NSMenu *edit=[self submenu:@"Edit" parent:bar];
    [self add:@"Undo" to:edit key:@"z" tag:6];
    [self add:@"Redo" to:edit key:@"Z" tag:7];
    [edit addItem:[NSMenuItem separatorItem]];
    [self add:@"Cut" to:edit key:@"x" tag:8];
    [self add:@"Copy" to:edit key:@"c" tag:9];
    [self add:@"Paste" to:edit key:@"v" tag:10];
    [self add:@"Select All" to:edit key:@"a" tag:16];
    [self add:@"Find Command…" to:edit key:@"f" tag:17];
    NSMenu *menu=[self submenu:@"Studio" parent:bar];
    [self add:@"Arrangement" to:menu key:@"1" tag:11];
    [self add:@"Channel Rack" to:menu key:@"2" tag:12];
    [self add:@"Piano Roll" to:menu key:@"3" tag:13];
    [self add:@"Mixer" to:menu key:@"4" tag:14];
    [self add:@"Keyboard Shortcuts" to:menu key:@"/" tag:15];

    NSRect screen = [NSScreen mainScreen].visibleFrame;
    NSRect frame = NSMakeRect(0,0, fmin(1520,screen.size.width-32),fmin(968,screen.size.height-56));
    self.studioWindow=[[NSWindow alloc] initWithContentRect:frame styleMask:15 backing:NSBackingStoreBuffered defer:NO];
    _studioWindow.delegate=self;
    _studioWindow.title=@"Aureyx Studio";
    _studioWindow.releasedWhenClosed=NO;
    _studioWindow.contentMinSize=NSMakeSize(880,580);
    _studioWindow.appearance=[NSAppearance appearanceNamed:@"NSAppearanceNameDarkAqua"];
    [_studioWindow center];[_studioWindow setFrameAutosaveName:@"AureyxWorkspace"];
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    config.mediaTypesRequiringUserActionForPlayback=0;
    [config.userContentController addScriptMessageHandlerWithReply:self contentWorld:[WKContentWorld pageWorld] name:@"aureyx"];
    self.editor=[[WKWebView alloc] initWithFrame:frame configuration:config];
    _editor.UIDelegate=self;
    _studioWindow.contentView=_editor;
    NSURL *url=[[NSBundle mainBundle] URLForResource:@"index" withExtension:@"html"];
    [_editor loadFileURL:url allowingReadAccessToURL:url];
    [_studioWindow makeKeyAndOrderFront:nil]; [_studioWindow makeFirstResponder:_editor];[app activateIgnoringOtherApps:YES];
}
@end
static Studio *studio;
int main(void) {
    @autoreleasepool {
        NSApplication *app=[NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        studio=[Studio new];app.delegate=studio;
        [app run];
    }
    return 0;
}
