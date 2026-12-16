/**
 * Analytics service for tracking screen views and feature usage.
 * Uses PostHog's capture API when EXPO_PUBLIC_POSTHOG_KEY is set.
 * No-op when not configured (safe for local dev).
 *
 * Events go into a queue that is saved on the device and sent in batches.
 * A failed send is retried with backoff, so events survive a bad connection
 * or the app being closed before they were sent.
 */

import { AppState, Platform } from 'react-native';
import { logMetaSignup } from './metaAds';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import AsyncStorage from 'expo-sqlite/kv-store';
import { buildCigarKey } from './addCigarValidation';

const POSTHOG_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
const ANON_ID_KEY = 'cavaro_anon_id';
const QUEUE_KEY = 'cavaro_analytics_queue';

const LIB_VERSION = '2';
const MAX_QUEUE = 500;
const BATCH_SIZE = 50;
const FLUSH_DELAY_MS = 2000;
const MIN_BACKOFF_MS = 5000;
const MAX_BACKOFF_MS = 5 * 60 * 1000;

let distinctId = null;
let anonId = null;
let initPromise = null;

let queue = [];
let flushing = false;
let flushTimer = null;
let backoffMs = 0;
let deviceProps = null;
let lastAppState = AppState.currentState;
// The saved queue must be read before it is written, or a write at startup
// would overwrite events left over from the previous run.
let queueRestored = false;

function generateId() {
  const hex = '0123456789abcdef';
  const seg = (n) => Array.from({ length: n }, () => hex[Math.floor(Math.random() * 16)]).join('');
  return `${seg(8)}-${seg(4)}-4${seg(3)}-${hex[8 + Math.floor(Math.random() * 4)]}${seg(3)}-${seg(12)}`;
}

/** Properties attached to every event: app version, build, OS and device. */
function getDeviceProperties() {
  if (deviceProps) return deviceProps;
  let deviceType = 'Mobile';
  if (Device.deviceType === Device.DeviceType?.TABLET) deviceType = 'Tablet';
  else if (Device.deviceType === Device.DeviceType?.DESKTOP) deviceType = 'Desktop';

  deviceProps = {
    $app_version: Application.nativeApplicationVersion ?? undefined,
    $app_build: Application.nativeBuildVersion ?? undefined,
    $app_namespace: Application.applicationId ?? undefined,
    $os: Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS,
    $os_version: String(Platform.Version ?? ''),
    $device_manufacturer: Device.manufacturer ?? undefined,
    $device_model: Device.modelName ?? undefined,
    $device_type: deviceType,
    $lib: 'cavaro-analytics',
    $lib_version: LIB_VERSION,
  };
  return deviceProps;
}

/**
 * Load or create a persistent anonymous device ID, restore unsent events and
 * record the app open. Call once at app startup.
 * Safe to call multiple times — only the first call does I/O.
 */
export function initAnalytics() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    let firstLaunch = false;
    try {
      let stored = await AsyncStorage.getItem(ANON_ID_KEY);
      if (!stored) {
        stored = generateId();
        firstLaunch = true;
        await AsyncStorage.setItem(ANON_ID_KEY, stored);
      }
      anonId = stored;
    } catch {
      anonId = generateId();
    }

    try {
      const saved = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) || '[]');
      if (Array.isArray(saved) && saved.length) {
        // Unsent events from an earlier run go ahead of anything queued since.
        queue = [...saved, ...queue].slice(-MAX_QUEUE);
      }
    } catch {}
    queueRestored = true;
    persistQueue();

    AppState.addEventListener('change', handleAppStateChange);

    if (firstLaunch) capture('app_installed');
    capture('app_opened', { cold_start: true, first_launch: firstLaunch });
  })();
  return initPromise;
}

function handleAppStateChange(nextState) {
  if (nextState === 'active' && lastAppState === 'background') {
    capture('app_opened', { cold_start: false, first_launch: false });
  } else if (nextState === 'background') {
    // Send now: the OS may suspend or kill the app soon.
    flush();
  }
  lastAppState = nextState;
}

/**
 * Set the distinct user ID (e.g. Supabase user id). Call after auth.
 * Sends a PostHog $identify event to merge the anonymous device profile
 * into the authenticated user profile, and sets person properties (email)
 * so the user is filterable in PostHog.
 */
export function setUserId(userId, { email } = {}) {
  const previousId = distinctId;
  distinctId = userId;

  if (userId && anonId && previousId !== userId) {
    capture('$identify', {
      $anon_distinct_id: anonId,
      distinct_id: userId,
      $set: {
        ...(email ? { email } : {}),
      },
    });
  }
}

/**
 * Track a screen view (tab or stack screen).
 */
export function trackScreen(screenName, params = {}) {
  capture('screen_view', { screen: screenName, ...params });
}

/**
 * Track a feature/action event.
 */
export function trackEvent(eventName, properties = {}) {
  capture(eventName, properties);
  // The conversion Meta ads optimise toward. Email signups carry no method.
  if (eventName === 'signup_success') logMetaSignup(properties.method || 'email');
}

/**
 * Track a cigar saved to a humidor. `cigar` is the breakdown key for popularity.
 */
export function trackCigarAdded({ source, brand, name, line, length, quantity }) {
  const trimmedBrand = (brand || '').trim();
  const trimmedName = (name || '').trim();
  const trimmedLine = (line || '').trim();
  const trimmedLength = (length || '').trim();
  const cigar = buildCigarKey({ brand: trimmedBrand, line: trimmedLine, name: trimmedName });

  trackEvent('cigar_added', {
    source,
    brand: trimmedBrand,
    name: trimmedName,
    line: trimmedLine || undefined,
    length: trimmedLength,
    quantity: Number(quantity) || 1,
    cigar,
  });
}

function capture(event, properties = {}) {
  if (!POSTHOG_KEY) {
    if (__DEV__) {
      console.warn('[analytics] EXPO_PUBLIC_POSTHOG_KEY is not set; events are not sent');
    }
    return;
  }

  queue.push({
    event,
    timestamp: new Date().toISOString(),
    properties: {
      ...getDeviceProperties(),
      ...properties,
      // Left empty when the device ID is not loaded yet; filled in at send time.
      distinct_id: properties.distinct_id || distinctId || anonId || undefined,
    },
  });
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);

  persistQueue();
  scheduleFlush(backoffMs || FLUSH_DELAY_MS);
}

function persistQueue() {
  if (!queueRestored) return;
  AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue)).catch(() => {});
}

function scheduleFlush(delayMs) {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flush();
  }, delayMs);
}

async function flush() {
  if (flushing || !POSTHOG_KEY) return;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  flushing = true;
  try {
    await initAnalytics();
    if (!queue.length) return;

    const sending = queue.slice(0, BATCH_SIZE);
    const batch = sending.map((e) => ({
      ...e,
      properties: {
        ...e.properties,
        distinct_id: e.properties.distinct_id || distinctId || anonId,
      },
    }));

    let res;
    try {
      res = await fetch(`${POSTHOG_HOST}/batch/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: POSTHOG_KEY, batch }),
      });
    } catch (err) {
      res = null;
      if (__DEV__) console.warn('[analytics] PostHog send failed; will retry', err);
    }

    const retryable = !res || res.status === 429 || res.status >= 500;
    if (retryable) {
      backoffMs = Math.min(Math.max(backoffMs * 2, MIN_BACKOFF_MS), MAX_BACKOFF_MS);
      return;
    }

    if (!res.ok && __DEV__) {
      // A 4xx will fail the same way again, so drop the batch rather than block the queue.
      console.warn(`[analytics] PostHog rejected ${sending.length} events (HTTP ${res.status})`);
    }
    // New events are only ever appended, so the sent ones are still at the front.
    queue.splice(0, sending.length);
    backoffMs = 0;
    persistQueue();
  } finally {
    flushing = false;
    if (queue.length) scheduleFlush(backoffMs || 0);
  }
}
