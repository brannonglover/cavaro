/**
 * Meta (Facebook) SDK for ad attribution: tells Meta which ad clicks turned
 * into installs and signups, so "Get more app installs" campaigns optimise
 * for real installs instead of cheap clicks.
 *
 * Auto-init is off in the native config (Info.plist / AndroidManifest), so
 * nothing reaches Meta until initMetaAds() runs. On iOS that happens after
 * the App Tracking Transparency prompt, and the answer is passed to the SDK.
 * Declining still lets Meta attribute installs in aggregate (AEM/SKAdNetwork).
 *
 * The App ID and Client Token also live in ios/Cavaro/Info.plist and
 * android/app/src/main/res/values/strings.xml; keep all three in step.
 * When you fill them in, also add NSUserTrackingUsageDescription back to
 * Info.plist (iOS crashes if the ATT prompt is requested without it) and
 * mark the data as "used for tracking" in App Store Connect's App Privacy.
 * Neither is a secret: Meta ships both inside every app that uses the SDK.
 */

import { Platform } from 'react-native';

export const META_APP_ID = '__META_APP_ID__';
export const META_CLIENT_TOKEN = '__META_CLIENT_TOKEN__';

const configured = /^\d+$/.test(META_APP_ID) && !META_CLIENT_TOKEN.startsWith('__');

let sdk = null;
let initPromise = null;

function loadSdk() {
  if (sdk) return sdk;
  try {
    sdk = require('react-native-fbsdk-next');
  } catch {
    sdk = null; // e.g. Expo Go, which has no native module
  }
  return sdk;
}

async function requestTracking() {
  if (Platform.OS !== 'ios') return true;
  try {
    const { requestTrackingPermissionsAsync } = require('expo-tracking-transparency');
    const { granted } = await requestTrackingPermissionsAsync();
    return granted;
  } catch {
    return false;
  }
}

/** Ask for tracking permission (iOS) and start the SDK. Safe to call more than once. */
export function initMetaAds() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (!configured) return false;
    const fb = loadSdk();
    if (!fb) return false;
    try {
      // ATT can only be shown while the app is active; give launch a moment to settle.
      await new Promise((r) => setTimeout(r, 1000));
      const tracking = await requestTracking();
      const { Settings } = fb;
      Settings.setAppID(META_APP_ID);
      Settings.setClientToken(META_CLIENT_TOKEN);
      if (Platform.OS === 'ios') await Settings.setAdvertiserTrackingEnabled(tracking);
      Settings.initializeSDK();
      return true;
    } catch {
      return false;
    }
  })();
  return initPromise;
}

/** Report a completed signup, the conversion the ads should optimise toward. */
export async function logMetaSignup(method) {
  if (!(await initMetaAds())) return;
  try {
    const { AppEventsLogger } = sdk;
    AppEventsLogger.logEvent(AppEventsLogger.AppEvents.CompletedRegistration, {
      [AppEventsLogger.AppEventParams.RegistrationMethod]: method || 'unknown',
    });
  } catch {}
}
