// Minimal ABI descriptions for Linux cross-builds. macOS builds use SDK headers.
#import <objc/objc.h>
#import <objc/NSObject.h>
typedef signed long NSInteger;
typedef unsigned long NSUInteger, NSApplicationTerminateReply;
typedef struct {double x,y;} NSPoint;
typedef struct {double width,height;} NSSize;
typedef struct {NSPoint origin;NSSize size;} NSRect;
#define NSMakeSize(w,h) ((NSSize){w,h})
#define NSMakeRect(x,y,w,h) ((NSRect){{x,y},{w,h}})
enum { NSApplicationActivationPolicyRegular=0, NSModalResponseOK=1, NSAlertSecondButtonReturn=1001, NSTerminateCancel=0, NSTerminateNow=1, NSBackingStoreBuffered=2 };
@class NSString, NSArray, NSNotification, NSAppearance, NSMenu;
@class NSError;
@interface NSArray<__covariant ObjectType> : NSObject
@end
@interface NSObject (AureyxScheduling)
- (void)performSelector:(SEL)selector withObject:(id)object afterDelay:(double)delay;
@end
@interface NSNumber : NSObject
- (int)intValue;
@end
@protocol NSApplicationDelegate @end
@protocol NSWindowDelegate @end
@protocol WKUIDelegate @end
@protocol WKScriptMessageHandlerWithReply @end
@interface NSString : NSObject
+ (id)stringWithUTF8String:(const char *)s;
+ (id)stringWithFormat:(NSString *)fmt,...;
- (BOOL)hasSuffix:(NSString *)s;
- (BOOL)hasPrefix:(NSString *)s;
- (BOOL)isEqualToString:(NSString *)s;
- (NSString *)substringFromIndex:(NSUInteger)i;
- (NSString *)stringByDeletingLastPathComponent;
- (NSString *)lastPathComponent;
- (NSString *)stringByAppendingPathComponent:(NSString *)s;
- (const char *)fileSystemRepresentation;
@end
@interface NSData : NSObject
- (id)initWithBase64EncodedString:(NSString *)s options:(NSUInteger)x;
- (NSUInteger)length;
- (const void *)bytes;
@end
@interface NSURL : NSObject
- (NSString *)path;
@end
@interface NSBundle : NSObject
+ (NSBundle *)mainBundle;
- (NSURL *)URLForResource:(NSString *)file withExtension:(NSString *)extension;
@end
@interface NSAppearance : NSObject
+ (id)appearanceNamed:(NSString *)name;
@end
@interface NSScreen : NSObject
+ (NSScreen *)mainScreen;
- (NSRect)visibleFrame;
@end
@interface NSMenuItem : NSObject
+ (id)separatorItem;
@property(strong) NSMenu *submenu;
@property(assign) id target;
@property NSInteger tag;
@end
@interface NSMenu : NSObject
- (id)initWithTitle:(NSString *)title;
- (void)addItem:(NSMenuItem *)item;
- (NSMenuItem *)addItemWithTitle:(NSString *)title action:(SEL)a keyEquivalent:(NSString *)key;
@end
@interface NSApplication : NSObject
+ (NSApplication *)sharedApplication;
@property(assign) id delegate;
@property(strong) NSMenu *mainMenu;
- (void)activateIgnoringOtherApps:(BOOL)y;
- (BOOL)setActivationPolicy:(NSInteger)p;
- (void)run;
@end
@interface NSWindow : NSObject
- (id)initWithContentRect:(NSRect)r styleMask:(NSUInteger)m backing:(NSUInteger)b defer:(BOOL)d;
@property(assign) id delegate;
@property(strong) id contentView;
@property(strong) NSAppearance *appearance;
@property(copy) NSString *title;
@property BOOL releasedWhenClosed;
@property NSSize contentMinSize;
- (void)center;
- (BOOL)setFrameAutosaveName:(NSString *)n;
- (void)makeKeyAndOrderFront:(id)sender;
- (BOOL)makeFirstResponder:(id)sender;
- (void)setDocumentEdited:(BOOL)y;
@end
@interface NSSavePanel : NSObject
+ (id)savePanel;
@property(copy) NSString *nameFieldStringValue;
@property BOOL canCreateDirectories;
- (NSInteger)runModal;
- (NSURL *)URL;
@end
@interface NSOpenPanel : NSSavePanel
+ (id)openPanel;
@property BOOL allowsMultipleSelection, canChooseFiles, canChooseDirectories;
- (NSArray<NSURL *> *)URLs;
@end
@interface NSAlert : NSObject
@property(copy) NSString *messageText,*informativeText;
- (id)addButtonWithTitle:(NSString *)t;
- (NSInteger)runModal;
@end
@interface WKOpenPanelParameters : NSObject
- (BOOL)allowsMultipleSelection;
- (BOOL)allowsDirectories;
@end
@interface WKFrameInfo : NSObject
- (BOOL)isMainFrame;
@end
@interface WKScriptMessage : NSObject
- (WKFrameInfo *)frameInfo;
- (id)body;
@end
@interface WKContentWorld : NSObject
+ (id)pageWorld;
@end
@interface WKUserContentController : NSObject
- (void)addScriptMessageHandlerWithReply:(id)h contentWorld:(WKContentWorld *)world name:(NSString *)name;
@end
@interface WKWebViewConfiguration : NSObject
- (WKUserContentController *)userContentController;
@property NSUInteger mediaTypesRequiringUserActionForPlayback;
@end
@interface WKWebView : NSObject
@property(assign) id UIDelegate;
- (id)initWithFrame:(NSRect)rect configuration:(WKWebViewConfiguration *)config;
- (id)loadFileURL:(NSURL *)file allowingReadAccessToURL:(NSURL *)r;
- (void)evaluateJavaScript:(NSString *)str completionHandler:(id)handler;
- (id)reload;
@end
