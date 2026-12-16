#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <React/RCTLinkingManager.h>
#import <React/RCTConstants.h>

// The iOS 27 SDK refuses to launch apps that don't adopt the UIScene lifecycle.
// With scenes there is no window yet when didFinishLaunching runs, but
// RCTAppDelegate and Expo's subscribers (expo-dev-launcher in particular)
// expect one. So React Native's whole launch sequence is deferred until
// SceneDelegate connects a window scene, and the window is made in that scene.
@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@interface AppDelegate ()
@property (nonatomic, copy) NSDictionary *cavaroLaunchOptions;
@property (nonatomic, weak) UIWindowScene *cavaroWindowScene;
@property (nonatomic, assign) BOOL cavaroReactStarted;
- (void)startReactNativeInScene:(UIWindowScene *)scene launchOptions:(NSDictionary *)launchOptions;
@end

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  self.moduleName = @"main";

  // You can add your custom initial props in the dictionary below.
  // They will be passed down to the ViewController used by React Native.
  self.initialProps = @{};

  self.cavaroLaunchOptions = launchOptions ?: @{};
  return YES;
}

- (void)startReactNativeInScene:(UIWindowScene *)scene launchOptions:(NSDictionary *)launchOptions
{
  self.cavaroWindowScene = scene;
  if (self.cavaroReactStarted) {
    // The scene was discarded and reconnected: move the existing React Native
    // view controller into a window in the new scene.
    UIViewController *rootViewController = self.window.rootViewController;
    self.window.rootViewController = nil;
    self.window = [[UIWindow alloc] initWithWindowScene:scene];
    self.window.rootViewController = rootViewController;
    [self.window makeKeyAndVisible];
    return;
  }
  self.cavaroReactStarted = YES;
  [super application:UIApplication.sharedApplication didFinishLaunchingWithOptions:launchOptions];
}

// Called by RCTAppDelegate during the deferred launch. Same as its own
// implementation, but the window belongs to the connected scene.
- (void)loadReactNativeWindow:(NSDictionary *)launchOptions
{
  UIView *rootView = [self.rootViewFactory viewWithModuleName:self.moduleName
                                            initialProperties:self.initialProps
                                                launchOptions:launchOptions];
  UIViewController *rootViewController = [self createRootViewController];
  [self setRootView:rootView toRootViewController:rootViewController];

  self.window = [[UIWindow alloc] initWithWindowScene:self.cavaroWindowScene];
  self.window.rootViewController = rootViewController;
  [self.window makeKeyAndVisible];
}

- (UISceneConfiguration *)application:(UIApplication *)application
    configurationForConnectingSceneSession:(UISceneSession *)connectingSceneSession
                                   options:(UISceneConnectionOptions *)options
{
  UISceneConfiguration *config = [[UISceneConfiguration alloc] initWithName:@"Default Configuration"
                                                                sessionRole:connectingSceneSession.role];
  config.delegateClass = [SceneDelegate class];
  return config;
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@".expo/.virtual-metro-entry"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

// Linking API
- (BOOL)application:(UIApplication *)application openURL:(NSURL *)url options:(NSDictionary<UIApplicationOpenURLOptionsKey,id> *)options {
  return [super application:application openURL:url options:options] || [RCTLinkingManager application:application openURL:url options:options];
}

// Universal Links
- (BOOL)application:(UIApplication *)application continueUserActivity:(nonnull NSUserActivity *)userActivity restorationHandler:(nonnull void (^)(NSArray<id<UIUserActivityRestoring>> * _Nullable))restorationHandler {
  BOOL result = [RCTLinkingManager application:application continueUserActivity:userActivity restorationHandler:restorationHandler];
  return [super application:application continueUserActivity:userActivity restorationHandler:restorationHandler] || result;
}

// Explicitly define remote notification delegates to ensure compatibility with some third-party libraries
- (void)application:(UIApplication *)application didRegisterForRemoteNotificationsWithDeviceToken:(NSData *)deviceToken
{
  return [super application:application didRegisterForRemoteNotificationsWithDeviceToken:deviceToken];
}

// Explicitly define remote notification delegates to ensure compatibility with some third-party libraries
- (void)application:(UIApplication *)application didFailToRegisterForRemoteNotificationsWithError:(NSError *)error
{
  return [super application:application didFailToRegisterForRemoteNotificationsWithError:error];
}

// Explicitly define remote notification delegates to ensure compatibility with some third-party libraries
- (void)application:(UIApplication *)application didReceiveRemoteNotification:(NSDictionary *)userInfo fetchCompletionHandler:(void (^)(UIBackgroundFetchResult))completionHandler
{
  return [super application:application didReceiveRemoteNotification:userInfo fetchCompletionHandler:completionHandler];
}

@end

@implementation SceneDelegate

- (AppDelegate *)appDelegate
{
  return (AppDelegate *)UIApplication.sharedApplication.delegate;
}

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }
  AppDelegate *appDelegate = [self appDelegate];

  // With scenes, a cold-start deep link arrives here rather than in the app's
  // launchOptions. Linking.getInitialURL reads launchOptions, so put it there.
  NSMutableDictionary *launchOptions = [appDelegate.cavaroLaunchOptions mutableCopy] ?: [NSMutableDictionary new];
  NSURL *url = connectionOptions.URLContexts.anyObject.URL;
  if (url) {
    launchOptions[UIApplicationLaunchOptionsURLKey] = url;
  }
  for (NSUserActivity *activity in connectionOptions.userActivities) {
    if ([activity.activityType isEqualToString:NSUserActivityTypeBrowsingWeb]) {
      launchOptions[UIApplicationLaunchOptionsUserActivityDictionaryKey] = @{
        UIApplicationLaunchOptionsUserActivityTypeKey : activity.activityType,
        @"UIApplicationLaunchOptionsUserActivityKey" : activity,
      };
      break;
    }
  }

  [appDelegate startReactNativeInScene:(UIWindowScene *)scene launchOptions:launchOptions];
  self.window = appDelegate.window;
}

- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  for (UIOpenURLContext *context in URLContexts) {
    NSMutableDictionary *options = [NSMutableDictionary new];
    if (context.options.sourceApplication) {
      options[UIApplicationOpenURLOptionsSourceApplicationKey] = context.options.sourceApplication;
    }
    if (context.options.annotation) {
      options[UIApplicationOpenURLOptionsAnnotationKey] = context.options.annotation;
    }
    [[self appDelegate] application:UIApplication.sharedApplication openURL:context.URL options:options];
  }
}

- (void)scene:(UIScene *)scene continueUserActivity:(NSUserActivity *)userActivity
{
  [[self appDelegate] application:UIApplication.sharedApplication
             continueUserActivity:userActivity
               restorationHandler:^(NSArray<id<UIUserActivityRestoring>> *_Nullable restorableObjects){
               }];
}

// Under the scene lifecycle UIKit stops calling the app delegate's lifecycle
// methods; forward them so Expo's app delegate subscribers still hear them.
- (void)forwardLifecycle:(SEL)selector
{
  AppDelegate *appDelegate = [self appDelegate];
  if ([appDelegate respondsToSelector:selector]) {
    ((void (*)(id, SEL, UIApplication *))[appDelegate methodForSelector:selector])(
        appDelegate, selector, UIApplication.sharedApplication);
  }
}

- (void)sceneDidBecomeActive:(UIScene *)scene
{
  [self forwardLifecycle:@selector(applicationDidBecomeActive:)];
}

- (void)sceneWillResignActive:(UIScene *)scene
{
  [self forwardLifecycle:@selector(applicationWillResignActive:)];
}

- (void)sceneWillEnterForeground:(UIScene *)scene
{
  [self forwardLifecycle:@selector(applicationWillEnterForeground:)];
}

- (void)sceneDidEnterBackground:(UIScene *)scene
{
  [self forwardLifecycle:@selector(applicationDidEnterBackground:)];
}

- (void)windowScene:(UIWindowScene *)windowScene
    didUpdateCoordinateSpace:(id<UICoordinateSpace>)previousCoordinateSpace
        interfaceOrientation:(UIInterfaceOrientation)previousInterfaceOrientation
             traitCollection:(UITraitCollection *)previousTraitCollection
{
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTWindowFrameDidChangeNotification
                                                      object:[self appDelegate]];
}

@end
