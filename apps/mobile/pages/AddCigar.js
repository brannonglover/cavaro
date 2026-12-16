import React, { useState, useEffect, useRef, useCallback, useMemo, useDeferredValue } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  Image,
  Alert,
  ActionSheetIOS,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { db, COLLECTIONS } from '../db';
import { addCigarToCatalog } from '../api/catalog';
import { uploadCigarImage } from '../api/upload';
import { productImageUrl } from '../lib/cigarImage';
import { useAuth } from '../context/AuthContext';
import { scheduleFullPush } from '../lib/userCigarsSync';
import { getCachedCatalogRows, syncCatalogCache } from '../lib/catalogSync';
import { maybeFailSave } from '../lib/devFailpoints';
import colors from '../theme/colors';
import { pickCigarImage, takeCigarPhoto } from '../utils/imagePicker';
import DatePickerField, { getTodayDateString } from '../components/DatePickerField';
import CreatableSelectField from '../components/CreatableSelectField';
import UpgradeToPremiumModal from '../components/UpgradeToPremiumModal';
import SignupPromptModal from '../components/SignupPromptModal';
import { trackCigarAdded, trackEvent } from '../lib/analytics';
import { FREE_CIGAR_LIMIT } from '../constants/limits';
import { collectBlendValues, loadKnownBlendOptions } from '../utils/blendOptions';
import { useTabBarHeight } from '../navigation/useTabBarHeight';
import {
  isValidSizeFormat,
  missingCatalogFields,
  missingCustomFields,
  missingFieldsMessage,
  validationReason,
  categorizeError,
  catalogState,
  progressStage,
} from '../lib/addCigarValidation';
import { buildCigarIndex, searchCigars, splitQueryForCustom, COMMON_SIZES } from '../lib/cigarSearch';

const SUGGESTION_SCROLL_PADDING = 220;

export default function AddCigar() {
  const navigation = useNavigation();
  const route = useRoute();
  const targetHumidorId = route.params?.humidorId ?? 1;
  // Low-cardinality label for where the user came from.
  const entryPoint = route.params?.prefillBrand
    ? 'search_prefill'
    : route.params?.entryPoint || 'direct';
  const { tier, user, supabase, refreshTier, isGuest, requestSignup } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const [showCustom, setShowCustom] = useState(false);
  const [cigarCount, setCigarCount] = useState(0);
  const [upgradeModal, setUpgradeModal] = useState({ visible: false, message: '', accessToken: null, userId: null });
  const [showSignupPrompt, setShowSignupPrompt] = useState(false);
  const enforceLimit = tier === 'free' && !!user;

  // Catalog selection state
  const [cigarBrand, setCigarBrand] = useState('');
  const [cigarName, setCigarName] = useState('');
  const [cigarLine, setCigarLine] = useState('');
  const [cigarSize, setCigarSize] = useState('');
  const [cigarDescription, setCigarDescription] = useState('');
  const [cigarWrapper, setCigarWrapper] = useState('');
  const [cigarBinder, setCigarBinder] = useState('');
  const [cigarFiller, setCigarFiller] = useState('');
  const [cigarImage, setCigarImage] = useState('');
  const [cigarQuantity, setCigarQuantity] = useState('1');
  const [dateAdded, setDateAdded] = useState(() => getTodayDateString());

  // Custom form state
  const [customBrand, setCustomBrand] = useState('');
  const [customName, setCustomName] = useState('');
  const [customLine, setCustomLine] = useState('');
  const [customSize, setCustomSize] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customWrapper, setCustomWrapper] = useState('');
  const [customBinder, setCustomBinder] = useState('');
  const [customFiller, setCustomFiller] = useState('');
  const [customImage, setCustomImage] = useState('');
  const [customQuantity, setCustomQuantity] = useState('1');

  // One-box search: what the user typed, and whether the optional fields are open.
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [showCustomMore, setShowCustomMore] = useState(false);
  const searchInputRef = useRef(null);
  const searchQueryRef = useRef('');
  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  // Catalog data
  const [data, setData] = useState([]);
  const [brandArr, setBrandArr] = useState([]);
  const [cigarNameArr, setCigarNameArr] = useState([]);
  const [cigarSizeArr, setCigarSizeArr] = useState([]);
  const [blendOptions, setBlendOptions] = useState({ wrapper: [], binder: [], filler: [] });

  // Catalog load lifecycle + save guard. These exist so the screen can always
  // explain itself: loading, empty, failed, or "here is what is still missing".
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationHint, setValidationHint] = useState('');
  const [invalidFields, setInvalidFields] = useState([]);

  const isCatalogValid = !!(cigarBrand?.trim() && cigarName?.trim() && cigarSize?.trim());
  const isCustomValid = !!(customBrand?.trim() && customName?.trim() && customSize?.trim() && isValidSizeFormat(customSize));
  const catalogStatus = catalogState({
    loading: catalogLoading,
    failed: catalogFailed,
    itemCount: brandArr.length,
  });

  // Analytics bookkeeping: keeps each funnel event to one emission per real
  // interaction instead of one per render.
  const completedAddRef = useRef(false);
  const attemptedAddRef = useRef(false);
  const trackedSelectionRef = useRef({ brand: '', name: '', size: '' });
  const trackedCatalogOutcomeRef = useRef(null);
  const savingRef = useRef(false);
  const scrollViewRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const wrapperFieldRef = useRef(null);
  const binderFieldRef = useRef(null);
  const fillerFieldRef = useRef(null);
  const pickerFieldRef = useRef(null);
  const sizeFieldRef = useRef(null);

  const scrollFieldIntoView = useCallback((fieldRef) => {
    const field = fieldRef.current;
    const scroll = scrollViewRef.current;
    if (!field || !scroll) return;
    field.measureInWindow((_x, y) => {
      const delta = y - 140;
      if (delta > 12) {
        scroll.scrollTo({
          y: Math.max(0, scrollOffsetRef.current + delta),
          animated: true,
        });
      }
    });
  }, []);

  const handleBlendFieldOpen = useCallback((fieldRef) => {
    setTimeout(() => scrollFieldIntoView(fieldRef), 250);
  }, [scrollFieldIntoView]);

  /**
   * Scrolls the first unfilled required field into view after a failed attempt.
   *
   * Deliberately not scrollFieldIntoView: that one only scrolls downward (it
   * exists to lift a field above an opening sheet), so it cannot reveal a
   * required field that is above the fold — which is the common case, since the
   * Add button sits below every field it validates.
   */
  const focusFirstMissingField = useCallback((missing = []) => {
    // Brand and name are both chosen through the one search box.
    const refs = { brand: pickerFieldRef, name: pickerFieldRef, size: sizeFieldRef };
    const field = refs[missing[0]]?.current;
    const scroll = scrollViewRef.current;
    if (!field || !scroll) return;
    field.measureInWindow((_x, y) => {
      const delta = y - 180;
      if (Math.abs(delta) > 12) {
        scroll.scrollTo({ y: Math.max(0, scrollOffsetRef.current + delta), animated: true });
      }
    });
  }, []);

  // Set to false on unmount so an in-flight catalog load cannot update state or
  // report an outcome for a screen the user has already left.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyCatalogRows = useCallback((rows) => {
    if (!mountedRef.current) return;
    const safe = Array.isArray(rows) ? rows : [];
    setData(safe);
    const brands = [...new Set(safe.map((r) => r.brand))].filter(Boolean).sort();
    setBrandArr(brands.map((b) => ({ label: b, value: b })));
  }, []);

  const reportCatalogOutcome = useCallback(
    (outcome, { itemCount = 0, source = null, error = null } = {}) => {
      // One emission per distinct outcome per visit, not per render.
      if (!mountedRef.current) return;
      const key = `${outcome}:${source || ''}`;
      if (trackedCatalogOutcomeRef.current === key) return;
      trackedCatalogOutcomeRef.current = key;
      if (outcome === 'loaded') {
        trackEvent('add_cigar_catalog_loaded', {
          is_guest: !!isGuest,
          entry_point: entryPoint,
          catalog_item_count: itemCount,
          source,
        });
      } else {
        trackEvent('add_cigar_catalog_failed', {
          is_guest: !!isGuest,
          entry_point: entryPoint,
          error_category: categorizeError(error),
        });
      }
    },
    [isGuest, entryPoint]
  );

  /**
   * Cache-first load.
   *
   * Renders whatever is cached immediately, then asks the shared
   * `syncCatalogCache()` for a refresh. That call is deduplicated app-wide, so
   * arriving here while Home's background refresh is still running joins it
   * instead of starting a second ~1MB download, and the two can no longer race
   * each other's writes.
   */
  const loadCatalog = useCallback(
    async ({ force = false } = {}) => {
      if (!mountedRef.current) return;
      setCatalogFailed(false);

      const cached = await getCachedCatalogRows();
      if (!mountedRef.current) return;
      if (cached.length) {
        applyCatalogRows(cached);
        setCatalogLoading(false);
      } else {
        setCatalogLoading(true);
      }

      const result = await syncCatalogCache({ force });
      if (!mountedRef.current) return;
      setCatalogLoading(false);

      if (result.status === 'synced') {
        const fresh = await getCachedCatalogRows();
        if (!mountedRef.current) return;
        applyCatalogRows(fresh);
        reportCatalogOutcome('loaded', {
          itemCount: fresh.length,
          source: cached.length ? 'api_refresh' : 'api',
        });
        return;
      }

      if (cached.length) {
        // Stale or unrefreshed data still beats a dead form.
        reportCatalogOutcome('loaded', {
          itemCount: cached.length,
          source: result.status === 'failed' ? 'cache_after_error' : 'cache',
        });
        return;
      }

      setCatalogFailed(true);
      reportCatalogOutcome('failed', { error: result.error });
    },
    [applyCatalogRows, reportCatalogOutcome]
  );

  // Any edit to a required field retires the "what's missing" hint, so the
  // message never outlives the problem it describes.
  useEffect(() => {
    setValidationHint('');
    setInvalidFields([]);
  }, [cigarBrand, cigarName, cigarSize, customBrand, customName, customSize]);

  // Mirror the live selection into a ref so the blur handler can read it without
  // putting form state in the focus effect's dependency list.
  const selectionRef = useRef({ brand: '', name: '', size: '', custom: false });
  // Catalog-only mirror, used to seed the selection tracker on focus.
  const catalogSelectionRef = useRef({ brand: '', name: '', size: '' });
  useEffect(() => {
    catalogSelectionRef.current = { brand: cigarBrand, name: cigarName, size: cigarSize };
  }, [cigarBrand, cigarName, cigarSize]);
  useEffect(() => {
    selectionRef.current = {
      brand: showCustom ? customBrand : cigarBrand,
      name: showCustom ? customName : cigarName,
      size: showCustom ? customSize : cigarSize,
      custom: showCustom,
    };
  }, [showCustom, cigarBrand, cigarName, cigarSize, customBrand, customName, customSize]);

  useFocusEffect(
    React.useCallback(() => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
      completedAddRef.current = false;
      attemptedAddRef.current = false;
      trackedCatalogOutcomeRef.current = null;
      // Seed from whatever is already selected rather than clearing. Navigating
      // back to this screen does not unmount it, so the previous brand/name/size
      // are still in state; clearing here meant re-picking the same value fired
      // a second add_cigar_*_selected and inflated that funnel step.
      trackedSelectionRef.current = {
        brand: (catalogSelectionRef.current.brand || '').trim(),
        name: (catalogSelectionRef.current.name || '').trim(),
        size: (catalogSelectionRef.current.size || '').trim(),
      };
      loadCatalog();
      if (enforceLimit) {
        db.getFirstAsync("SELECT COUNT(*) as n FROM cigars WHERE collection = 'cavaro'")
          .then((r) => setCigarCount(r?.n ?? 0));
      }
      return () => {
        // A successful save navigates away too — that is not abandonment.
        if (completedAddRef.current) return;
        const { brand, name, size, custom } = selectionRef.current;
        const stage = progressStage({ brand, name, size, attempted: attemptedAddRef.current });
        const hadSearch = !custom && !!searchQueryRef.current.trim();
        // Passing through without typing or picking anything (tab-hopping) is not
        // abandoning the form; counting it buried the real drop-offs.
        if (stage === 'nothing_selected' && !hadSearch) return;
        trackEvent('add_cigar_abandoned', {
          is_guest: !!isGuest,
          entry_point: entryPoint,
          add_method: custom ? 'custom' : 'catalog',
          progress_stage: stage === 'nothing_selected' ? 'searched' : stage,
        });
      };
    }, [enforceLimit, loadCatalog, isGuest, entryPoint])
  );

  useEffect(() => {
    async function refreshBlendOptions() {
      try {
        const cigarRows = await db.getAllAsync('SELECT wrapper, binder, filler FROM cigars');
        const rows = [...data, ...cigarRows];
        setBlendOptions({
          wrapper: collectBlendValues(rows, 'wrapper'),
          binder: collectBlendValues(rows, 'binder'),
          filler: collectBlendValues(rows, 'filler'),
        });
      } catch (err) {
        console.warn('Failed to load blend options:', err.message);
        try {
          setBlendOptions(await loadKnownBlendOptions(db));
        } catch (fallbackErr) {
          console.warn('Blend options fallback failed:', fallbackErr.message);
        }
      }
    }
    refreshBlendOptions();
  }, [data]);

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    }, 50);
    return () => clearTimeout(timer);
  }, [showCustom]);

  // Prefill from Search (when navigating from catalog result)
  const prefill = route.params?.prefillBrand && route.params?.prefillName && route.params?.prefillLength;
  useEffect(() => {
    if (!prefill || data.length === 0) return;
    const { prefillBrand, prefillName, prefillLength } = route.params;
    const match = data.find(
      (c) =>
        (c.brand || '').trim() === (prefillBrand || '').trim() &&
        (c.name || '').trim() === (prefillName || '').trim() &&
        (c.length || '').trim() === (prefillLength || '').trim()
    );
    if (match) {
      setCigarBrand(match.brand || '');
      setCigarName(match.name || '');
      setCigarLine(match.line || '');
      setCigarSize(match.length || '');
      setCigarDescription(match.description || '');
      setCigarWrapper(match.wrapper || '');
      setCigarBinder(match.binder || '');
      setCigarFiller(match.filler || '');
      setCigarImage(productImageUrl(match.image) || '');
    }
  }, [prefill, data, route.params]);

  // Keep name options in sync with the selected brand.
  useEffect(() => {
    if (!cigarBrand) {
      setCigarNameArr([]);
      return;
    }
    const byBrand = data.filter((c) => c.brand === cigarBrand);
    const uniqueNames = [...new Set(byBrand.map((c) => c.name).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
    setCigarNameArr(uniqueNames.map((n) => ({ label: n, value: n })));
  }, [cigarBrand, data]);

  // Keep size options + blend details in sync with brand + name.
  useEffect(() => {
    if (!cigarBrand || !cigarName) {
      setCigarSizeArr([]);
      return;
    }
    const byBrandAndName = data.filter((c) => c.brand === cigarBrand && c.name === cigarName);
    const sizeOptions = byBrandAndName
      .map((c) => {
        const sizeName = (c.size_name || '').trim();
        const length = (c.length || '').trim();
        return {
          label: sizeName ? `${sizeName} - ${length}` : length,
          // Encode size_name so duplicate lengths (Toro vs Torpedo) stay selectable.
          value: sizeName ? `${sizeName}::${length}` : length,
          sortKey: sizeName || length,
        };
      })
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    // Dedupe by value while preserving order
    const seen = new Set();
    setCigarSizeArr(
      sizeOptions
        .filter((opt) => {
          if (!opt.value || seen.has(opt.value)) return false;
          seen.add(opt.value);
          return true;
        })
        .map(({ label, value }) => ({ label, value }))
    );
    if (byBrandAndName.length > 0) {
      const first = byBrandAndName[0];
      setCigarLine(first.line || '');
      setCigarDescription(first.description || '');
      setCigarWrapper(first.wrapper || '');
      setCigarBinder(first.binder || '');
      setCigarFiller(first.filler || '');
    }
  }, [cigarBrand, cigarName, data]);

  // One-box search over the catalog, grouped into one entry per brand + name.
  const cigarIndex = useMemo(() => buildCigarIndex(data), [data]);
  const searchResults = useMemo(
    () => searchCigars(cigarIndex, deferredQuery),
    [cigarIndex, deferredQuery]
  );
  const hasPickedCigar = !!(cigarBrand && cigarName);
  const pickedEntry = useMemo(
    () => (hasPickedCigar ? cigarIndex.find((e) => e.brand === cigarBrand && e.name === cigarName) : null),
    [cigarIndex, cigarBrand, cigarName, hasPickedCigar]
  );
  const pickedImage = cigarImage || productImageUrl(pickedEntry?.image) || '';

  // Most cigars come in one size; pick it so the user goes straight to Add.
  useEffect(() => {
    if (!cigarSize && cigarSizeArr.length === 1) handleSizeChange(cigarSizeArr[0].value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cigarSizeArr, cigarSize]);

  // Record searches that find nothing once the user stops typing, so catalog
  // gaps show up in PostHog. One event per settled query.
  const trackedNoResultsRef = useRef('');
  useEffect(() => {
    const q = deferredQuery.trim();
    if (q.length < 2 || searchResults.length > 0 || catalogStatus !== 'ready') return undefined;
    const timer = setTimeout(() => {
      if (trackedNoResultsRef.current === q) return;
      trackedNoResultsRef.current = q;
      trackEvent('add_cigar_search_no_results', {
        is_guest: !!isGuest,
        entry_point: entryPoint,
        query_length: q.length,
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [deferredQuery, searchResults.length, catalogStatus, isGuest, entryPoint]);

  function selectSearchResult(entry, rank) {
    Keyboard.dismiss();
    handleBrandChange(entry.brand);
    handleNameChange(entry.name);
    trackEvent('add_cigar_search_result_selected', {
      is_guest: !!isGuest,
      entry_point: entryPoint,
      result_rank: rank,
      query_length: searchQuery.trim().length,
      size_count: entry.sizeCount,
    });
  }

  function clearPickedCigar() {
    handleBrandChange('');
    setTimeout(() => searchInputRef.current?.focus(), 50);
  }

  /** Opens hand entry, carrying over whatever the user had typed in search. */
  function openCustomFromSearch(source) {
    const { brand, name } = splitQueryForCustom(
      searchQuery,
      brandArr.map((b) => b.value)
    );
    if (brand && !customBrand) setCustomBrand(brand);
    if (name && !customName) setCustomName(name);
    openCustom(source);
  }

  /** Splits an encoded size option ("Toro::6x52") into its two parts. */
  function sizeParts(value) {
    return value.includes('::')
      ? { sizeName: value.split('::')[0], length: value.split('::').slice(1).join('::') }
      : { sizeName: '', length: value };
  }

  function isSizeSelected(value) {
    if (!cigarSize) return false;
    if (cigarSize === value) return true;
    // Prefill from Search stores a bare length; treat the matching chip as chosen.
    return !cigarSize.includes('::') && sizeParts(value).length === cigarSize;
  }

  function resolveCatalogSelection() {
    const sizeName = cigarSize.includes('::') ? cigarSize.split('::')[0] : '';
    const length = cigarSize.includes('::') ? cigarSize.split('::').slice(1).join('::') : cigarSize;
    const match = data.find(
      (c) =>
        c.brand === cigarBrand &&
        c.name === cigarName &&
        c.length === length &&
        (sizeName ? (c.size_name || '') === sizeName : true)
    );
    return {
      length,
      sizeName: sizeName || match?.size_name || '',
      match,
    };
  }

  /**
   * Fires a selection event at most once per distinct value, so re-picking the
   * same brand or a re-render never double-counts a funnel step.
   */
  function trackSelection(field, value) {
    const normalized = (value ?? '').trim();
    if (!normalized || trackedSelectionRef.current[field] === normalized) return;
    trackedSelectionRef.current[field] = normalized;
    trackEvent(`add_cigar_${field}_selected`, {
      is_guest: !!isGuest,
      entry_point: entryPoint,
      add_method: 'catalog',
    });
  }

  /** Drop the "what's missing" hint as soon as the user supplies something. */
  function clearValidationHint() {
    setValidationHint('');
    setInvalidFields([]);
  }

  /** Switches to the manual form and records where the user came from. */
  function openCustom(source) {
    setShowCustom(true);
    clearValidationHint();
    trackEvent('custom_cigar_opened', {
      is_guest: !!isGuest,
      entry_point: entryPoint,
      source,
    });
  }

  function handleBrandChange(next) {
    const normalized = next ?? '';
    if (normalized !== cigarBrand) {
      setCigarName('');
      setCigarSize('');
      setCigarSizeArr([]);
      setCigarLine('');
      setCigarDescription('');
      setCigarWrapper('');
      setCigarBinder('');
      setCigarFiller('');
      setCigarImage('');
      // Brand changed, so the old name/size selections no longer count as done.
      trackedSelectionRef.current.name = '';
      trackedSelectionRef.current.size = '';
    }
    setCigarBrand(normalized);
    trackSelection('brand', normalized);
  }

  function handleNameChange(next) {
    const normalized = next ?? '';
    if (normalized !== cigarName) {
      setCigarSize('');
      trackedSelectionRef.current.size = '';
    }
    setCigarName(normalized);
    trackSelection('name', normalized);
  }

  function handleSizeChange(next) {
    const normalized = next ?? '';
    setCigarSize(normalized);
    trackSelection('size', normalized);
  }

  async function handleAddImage(setImage) {
    if (tier === 'free' && supabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session?.access_token) {
          Alert.alert('Sign in required', 'Please sign in to subscribe to Premium.');
          return;
        }
        setUpgradeModal({
          visible: true,
          message: 'Photos are a Premium feature. Subscribe for $2.99/mo to add photos to your cigars.',
          accessToken: session.access_token,
          userId: session.user?.id,
        });
      });
      return;
    }
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['Cancel', 'Take Photo', 'Choose from Library'],
          cancelButtonIndex: 0,
        },
        async (buttonIndex) => {
          if (buttonIndex === 1) {
            const { uri, error } = await takeCigarPhoto();
            if (error) Alert.alert('Error', error);
            else if (uri) setImage(uri);
          } else if (buttonIndex === 2) {
            const { uri, error } = await pickCigarImage();
            if (error) Alert.alert('Error', error);
            else if (uri) setImage(uri);
          }
        }
      );
    } else {
      Alert.alert(
        'Add Photo',
        'Choose an option',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Take Photo',
            onPress: async () => {
              const { uri, error } = await takeCigarPhoto();
              if (error) Alert.alert('Error', error);
              else if (uri) setImage(uri);
            },
          },
          {
            text: 'Choose from Library',
            onPress: async () => {
              const { uri, error } = await pickCigarImage();
              if (error) Alert.alert('Error', error);
              else if (uri) setImage(uri);
            },
          },
        ]
      );
    }
  }

  async function addFromCatalog() {
    // Guard against double taps landing two inserts while the first is in flight.
    if (savingRef.current) return;

    attemptedAddRef.current = true;
    trackEvent('add_cigar_attempted', {
      is_guest: !!isGuest,
      entry_point: entryPoint,
      add_method: 'catalog',
      catalog_item_count: data.length,
    });

    // Never return silently: name what is missing, point at it, and record why.
    const missing = missingCatalogFields({ brand: cigarBrand, name: cigarName, size: cigarSize });
    const reason = validationReason({ missing });
    if (reason) {
      setInvalidFields(missing);
      setValidationHint(
        missing.includes('brand') || missing.includes('name')
          ? 'Search for your cigar and pick it from the list to continue.'
          : 'Pick a size to continue.'
      );
      focusFirstMissingField(missing);
      trackEvent('add_cigar_validation_failed', {
        is_guest: !!isGuest,
        entry_point: entryPoint,
        add_method: 'catalog',
        validation_reason: reason,
        missing_fields: missing.join(','),
      });
      return;
    }
    clearValidationHint();

    if (enforceLimit && cigarCount >= FREE_CIGAR_LIMIT) {
      Alert.alert(
        'Limit reached',
        `Free tier allows up to ${FREE_CIGAR_LIMIT} cigars. Subscribe to Premium for unlimited.`,
        [{ text: 'OK' }]
      );
      trackEvent('add_cigar_validation_failed', {
        is_guest: !!isGuest,
        entry_point: entryPoint,
        add_method: 'catalog',
        validation_reason: 'free_tier_limit',
        missing_fields: '',
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const qty = Math.max(1, parseInt(cigarQuantity, 10) || 1);
    const dateToUse = dateAdded?.trim() || new Date().toISOString().slice(0, 10);
    const { length: resolvedLength, match } = resolveCatalogSelection();
    try {
      let imageUrl = '';
      if (cigarImage) {
        try {
          const { data: { session } } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
          imageUrl = await uploadCigarImage(cigarImage, session?.access_token) || '';
        } catch (e) {
          console.warn('Image upload failed, saving without image:', e.message);
        }
      }
      if (!imageUrl && match?.image) {
        imageUrl = productImageUrl(match.image) || '';
      }
      maybeFailSave('catalog');
      await db.runAsync(
        'INSERT INTO cigars (brand, name, line, description, wrapper, binder, filler, length, image, quantity, collection, date_added, humidor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        cigarBrand.trim(),
        cigarName.trim(),
        cigarLine.trim() || null,
        cigarDescription,
        cigarWrapper,
        cigarBinder,
        cigarFiller,
        resolvedLength.trim(),
        imageUrl,
        qty,
        COLLECTIONS.CAVARO,
        dateToUse,
        targetHumidorId
      );
      scheduleFullPush(supabase);
      trackCigarAdded({
        source: 'catalog',
        brand: cigarBrand,
        name: cigarName,
        line: cigarLine,
        length: resolvedLength,
        quantity: qty,
      });
      completedAddRef.current = true;
      if (isGuest) {
        trackEvent('guest_first_cigar_added', { cigar_count: cigarCount + 1 });
        setShowSignupPrompt(true);
      } else {
        navigation.goBack();
      }
    } catch (error) {
      console.log('Add failed:', error);
      trackEvent('add_cigar_save_failed', {
        is_guest: !!isGuest,
        entry_point: entryPoint,
        add_method: 'catalog',
        error_category: categorizeError(error),
      });
      // The raw message here is a local database error (SQLITE_FULL, constraint
      // violations); it means nothing to a reader and leaks internals, so keep
      // it in the log and tell the user what they can actually do.
      Alert.alert(
        "Couldn't save that cigar",
        'Your selection is still here — tap Add to Cavaro to try again. If it keeps failing, restarting the app usually clears it.'
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function addCustom() {
    if (savingRef.current) return;

    attemptedAddRef.current = true;
    trackEvent('add_cigar_attempted', {
      is_guest: !!isGuest,
      entry_point: entryPoint,
      add_method: 'custom',
      catalog_item_count: data.length,
    });

    const missing = missingCustomFields({ brand: customBrand, name: customName, size: customSize });
    const reason = validationReason({ missing, size: customSize, requireSizeFormat: true });
    if (reason) {
      setInvalidFields(reason === 'invalid_size_format' ? ['size'] : missing);
      setValidationHint(
        reason === 'invalid_size_format'
          ? 'Size must look like 6x52 or 7.5x50.'
          : missingFieldsMessage(missing)
      );
      trackEvent('add_cigar_validation_failed', {
        is_guest: !!isGuest,
        entry_point: entryPoint,
        add_method: 'custom',
        validation_reason: reason,
        missing_fields: missing.join(','),
      });
      return;
    }
    clearValidationHint();

    if (enforceLimit && cigarCount >= FREE_CIGAR_LIMIT) {
      Alert.alert(
        'Limit reached',
        `Free tier allows up to ${FREE_CIGAR_LIMIT} cigars. Subscribe to Premium for unlimited.`,
        [{ text: 'OK' }]
      );
      trackEvent('add_cigar_validation_failed', {
        is_guest: !!isGuest,
        entry_point: entryPoint,
        add_method: 'custom',
        validation_reason: 'free_tier_limit',
        missing_fields: '',
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      let imageUrl = '';
      if (customImage) {
        try {
          const { data: { session } } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
          imageUrl = await uploadCigarImage(customImage, session?.access_token) || '';
        } catch (e) {
          console.warn('Image upload failed, saving without image:', e.message);
        }
      }
      const qty = Math.max(1, parseInt(customQuantity, 10) || 1);
      const dateToUse = dateAdded?.trim() || new Date().toISOString().slice(0, 10);

      maybeFailSave('custom');
      await db.runAsync(
        'INSERT INTO cigars (brand, name, line, description, wrapper, binder, filler, length, image, quantity, collection, date_added, humidor_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        customBrand.trim(),
        customName.trim(),
        customLine.trim() || null,
        customDesc || '',
        customWrapper || '',
        customBinder || '',
        customFiller || '',
        customSize.trim(),
        imageUrl,
        qty,
        COLLECTIONS.CAVARO,
        dateToUse,
        targetHumidorId
      );
      scheduleFullPush(supabase);
      trackCigarAdded({
        source: 'custom',
        brand: customBrand,
        name: customName,
        line: customLine,
        length: customSize,
        quantity: qty,
      });
      // The local save is what the user cares about; the shared-catalog push
      // below is best-effort, so the add already counts as completed here.
      completedAddRef.current = true;

      try {
        await addCigarToCatalog({
          brand: customBrand.trim(),
          name: customName.trim(),
          line: customLine.trim() || '',
          description: customDesc || '',
          wrapper: customWrapper || '',
          binder: customBinder || '',
          filler: customFiller || '',
          length: customSize.trim(),
          image: imageUrl,
        });
        if (isGuest) {
          trackEvent('guest_first_cigar_added', { cigar_count: cigarCount + 1 });
          setShowSignupPrompt(true);
        } else {
          navigation.goBack();
        }
      } catch (catalogErr) {
        console.warn('Catalog sync failed:', catalogErr.message);
        if (isGuest) {
          trackEvent('guest_first_cigar_added', { cigar_count: cigarCount + 1 });
          setShowSignupPrompt(true);
        } else {
          Alert.alert(
            'Added to Cavaro',
            'Your cigar was saved to your collection, but it could not be added to the shared catalog right now. You can still use it in Cavaro.',
            [{ text: 'OK', onPress: () => navigation.goBack() }]
          );
        }
      }
    } catch (error) {
      console.log('Add custom failed:', error);
      trackEvent('add_cigar_save_failed', {
        is_guest: !!isGuest,
        entry_point: entryPoint,
        add_method: 'custom',
        error_category: categorizeError(error),
      });
      // The raw message here is a local database error (SQLITE_FULL, constraint
      // violations); it means nothing to a reader and leaks internals, so keep
      // it in the log and tell the user what they can actually do.
      Alert.alert(
        "Couldn't save that cigar",
        'Your selection is still here — tap Add to Cavaro to try again. If it keeps failing, restarting the app usually clears it.'
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']} collapsable={false}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
        collapsable={false}
      >
        <View style={styles.header}>
          <Pressable onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={12}>
            <Text style={styles.backText}>← Cancel</Text>
          </Pressable>
          <Text style={styles.title}>
            Add Cigar{enforceLimit ? ` (${cigarCount}/${FREE_CIGAR_LIMIT})` : ''}
          </Text>
          {!showCustom ? (
            <Pressable onPress={() => openCustomFromSearch('header')} style={styles.headerActionBtn} hitSlop={12}>
              <Text style={styles.switchLinkText}>+ Add new</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => setShowCustom(false)} style={styles.headerActionBtn} hitSlop={12}>
              <Text style={styles.switchLinkText}>Back to catalog</Text>
            </Pressable>
          )}
        </View>

        <ScrollView
          ref={scrollViewRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: 24 + (tabBarHeight || 0) + (showCustom ? SUGGESTION_SCROLL_PADDING : 0) },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          onScroll={(e) => {
            scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          collapsable={false}
        >
          {!showCustom ? (
            <>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>What are you adding?</Text>
              </View>

              {catalogStatus === 'loading' ? (
                <View style={styles.notice}>
                  <ActivityIndicator size="small" color={colors.accent} />
                  <Text style={styles.noticeText}>Loading the cigar catalog…</Text>
                </View>
              ) : null}

              {catalogStatus === 'error' || catalogStatus === 'empty' ? (
                <View style={[styles.notice, styles.noticeError]}>
                  <Text style={styles.noticeText}>
                    {catalogStatus === 'error'
                      ? "Couldn't load the cigar catalog. Check your connection and try again, or enter your cigar by hand."
                      : 'The cigar catalog is empty right now. You can still enter your cigar by hand.'}
                  </Text>
                  <View style={styles.noticeActions}>
                    <Pressable
                      onPress={() => loadCatalog({ force: true })}
                      style={styles.noticeBtn}
                      hitSlop={8}
                    >
                      <Text style={styles.noticeBtnText}>Retry</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => openCustom('catalog_unavailable')}
                      style={styles.noticeBtn}
                      hitSlop={8}
                    >
                      <Text style={styles.noticeBtnText}>Enter it by hand</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {catalogStatus === 'ready' || hasPickedCigar ? (
                <View ref={pickerFieldRef} collapsable={false}>
                  {hasPickedCigar ? (
                    <View style={styles.pickedCard}>
                      {pickedImage ? (
                        <Image source={{ uri: pickedImage }} style={styles.pickedImage} />
                      ) : null}
                      <View style={styles.pickedText}>
                        <Text style={styles.pickedBrand} numberOfLines={1}>{cigarBrand}</Text>
                        <Text style={styles.pickedName} numberOfLines={2}>{cigarName}</Text>
                        {cigarLine && cigarLine !== cigarName ? (
                          <Text style={styles.pickedLine} numberOfLines={1}>{cigarLine}</Text>
                        ) : null}
                      </View>
                      <Pressable
                        onPress={clearPickedCigar}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel="Choose a different cigar"
                      >
                        <Text style={styles.changeText}>Change</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <>
                      <TextInput
                        ref={searchInputRef}
                        style={[styles.input, styles.searchInput, invalidFields.includes('brand') && styles.inputError]}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Search, e.g. Padrón 1964 or Opus X"
                        placeholderTextColor={colors.placeholderText}
                        autoCorrect={false}
                        autoCapitalize="none"
                        returnKeyType="search"
                        clearButtonMode="while-editing"
                        accessibilityLabel="Search for a cigar"
                      />
                      {searchQuery.trim().length < 2 ? (
                        <Text style={styles.searchHint}>
                          Type a brand, a name, or both. You&apos;ll pick the size next.
                        </Text>
                      ) : searchResults.length ? (
                        <View style={styles.resultsList}>
                          {searchResults.map((entry, i) => {
                            const thumb = productImageUrl(entry.image);
                            return (
                              <Pressable
                                key={entry.key}
                                onPress={() => selectSearchResult(entry, i + 1)}
                                style={({ pressed }) => [
                                  styles.resultRow,
                                  i === searchResults.length - 1 && styles.resultRowLast,
                                  pressed && styles.resultRowPressed,
                                ]}
                                accessibilityRole="button"
                              >
                                {thumb ? (
                                  <Image source={{ uri: thumb }} style={styles.resultThumb} />
                                ) : (
                                  <View style={[styles.resultThumb, styles.resultThumbEmpty]} />
                                )}
                                <View style={styles.resultText}>
                                  <Text style={styles.resultName} numberOfLines={1}>{entry.name}</Text>
                                  <Text style={styles.resultMeta} numberOfLines={1}>
                                    {entry.brand}
                                    {entry.sizeCount > 1 ? ` · ${entry.sizeCount} sizes` : ''}
                                  </Text>
                                </View>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : (
                        <View style={styles.noResults}>
                          <Text style={styles.noResultsText}>
                            No match for “{searchQuery.trim()}” in the catalog.
                          </Text>
                          <Pressable onPress={() => openCustomFromSearch('search_no_results')} hitSlop={8}>
                            <Text style={styles.noticeBtnText}>Add it by hand</Text>
                          </Pressable>
                        </View>
                      )}
                    </>
                  )}
                  {invalidFields.includes('brand') || invalidFields.includes('name') ? (
                    <Text style={styles.fieldErrorInline}>Pick your cigar from the search results</Text>
                  ) : null}
                </View>
              ) : null}

              {hasPickedCigar ? (
                <>
                  <View ref={sizeFieldRef} collapsable={false} style={styles.field}>
                    <Text style={styles.label}>Size</Text>
                    {cigarSizeArr.length ? (
                      <View style={styles.chipWrap}>
                        {cigarSizeArr.map((opt) => {
                          const { sizeName, length } = sizeParts(opt.value);
                          const selected = isSizeSelected(opt.value);
                          return (
                            <Pressable
                              key={opt.value}
                              onPress={() => handleSizeChange(opt.value)}
                              style={[styles.chip, selected && styles.chipSelected]}
                              accessibilityRole="button"
                              accessibilityState={{ selected }}
                            >
                              {sizeName ? (
                                <Text style={[styles.chipTitle, selected && styles.chipTextSelected]}>{sizeName}</Text>
                              ) : null}
                              <Text
                                style={[
                                  sizeName ? styles.chipSub : styles.chipTitle,
                                  selected && styles.chipTextSelected,
                                ]}
                              >
                                {length}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : (
                      <Text style={styles.searchHint}>No sizes listed for this cigar.</Text>
                    )}
                    {invalidFields.includes('size') ? (
                      <Text style={styles.fieldErrorInline}>Pick a size</Text>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={() => setShowMoreDetails((v) => !v)}
                    style={styles.moreToggle}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showMoreDetails }}
                  >
                    <Text style={styles.moreToggleText}>
                      {showMoreDetails ? 'Hide details' : 'More details'}
                    </Text>
                    {!showMoreDetails ? (
                      <Text style={styles.moreSummary}>
                        Qty {Math.max(1, parseInt(cigarQuantity, 10) || 1)}
                        {dateAdded === getTodayDateString() ? ' · added today' : ` · added ${dateAdded}`}
                        {cigarImage ? ' · photo' : ''}
                      </Text>
                    ) : null}
                  </Pressable>

                  {showMoreDetails ? (
                    <>
                      <View style={styles.field}>
                        <Text style={styles.label}>Quantity</Text>
                        <TextInput
                          style={styles.input}
                          value={cigarQuantity}
                          onChangeText={setCigarQuantity}
                          placeholder="1"
                          placeholderTextColor={colors.placeholderText}
                          keyboardType="number-pad"
                        />
                      </View>

                      <DatePickerField
                        label="Date added to Cavaro"
                        value={dateAdded}
                        onChange={setDateAdded}
                        placeholder="Today"
                        optional={false}
                      />

                      <View style={styles.field}>
                        <Text style={styles.label}>Line / Series (optional)</Text>
                        <TextInput
                          style={styles.input}
                          value={cigarLine}
                          onChangeText={setCigarLine}
                          placeholder="e.g. Blue Label, Series JJ"
                          placeholderTextColor={colors.placeholderText}
                          autoCapitalize="words"
                        />
                      </View>

                      {(cigarDescription || cigarWrapper || cigarBinder || cigarFiller) && (
                        <View style={styles.detailsCard}>
                          <Text style={styles.detailsTitle}>Blend details</Text>
                          {cigarDescription ? (
                            <Text style={styles.detailsText}>{cigarDescription}</Text>
                          ) : null}
                          <View style={styles.detailsRow}>
                            {cigarWrapper ? (
                              <Text style={styles.detailItem}><Text style={styles.detailLabel}>Wrapper:</Text> {cigarWrapper}</Text>
                            ) : null}
                            {cigarBinder ? (
                              <Text style={styles.detailItem}><Text style={styles.detailLabel}>Binder:</Text> {cigarBinder}</Text>
                            ) : null}
                            {cigarFiller ? (
                              <Text style={styles.detailItem}><Text style={styles.detailLabel}>Filler:</Text> {cigarFiller}</Text>
                            ) : null}
                          </View>
                        </View>
                      )}

                      <View style={styles.field}>
                        <Text style={styles.label}>Photo (optional)</Text>
                        <Pressable style={styles.imagePickerBtn} onPress={() => handleAddImage(setCigarImage)}>
                          {cigarImage ? (
                            <Image source={{ uri: cigarImage }} style={styles.previewImage} />
                          ) : (
                            <Text style={styles.imagePickerText}>📷 Take photo or choose from library</Text>
                          )}
                        </Pressable>
                        {cigarImage ? (
                          <Pressable onPress={() => setCigarImage('')} style={styles.removeImageBtn}>
                            <Text style={styles.removeImageText}>Remove photo</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    </>
                  ) : null}
                </>
              ) : null}

              {validationHint ? <Text style={styles.validationHint}>{validationHint}</Text> : null}

              {hasPickedCigar ? (
                <Pressable
                  style={[styles.primaryBtn, (!isCatalogValid || saving) && styles.primaryBtnDisabled]}
                  onPress={addFromCatalog}
                  disabled={saving}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: saving, busy: saving }}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color={colors.textPrimary} />
                  ) : (
                    <Text style={[styles.primaryBtnText, !isCatalogValid && styles.primaryBtnTextDisabled]}>Add to Cavaro</Text>
                  )}
                </Pressable>
              ) : null}

              <Pressable onPress={() => openCustomFromSearch('catalog_footer')} style={styles.customHintBtn} hitSlop={8}>
                <Text style={styles.customHintText}>Can&apos;t find your cigar? Enter it by hand</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Add it by hand</Text>
                <Text style={styles.sectionSubtitle}>Only brand, name and size are needed. It goes into the catalog and your Cavaro.</Text>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Brand *</Text>
                <TextInput
                  style={styles.input}
                  value={customBrand}
                  onChangeText={setCustomBrand}
                  placeholder="e.g. Alec Bradley"
                  placeholderTextColor={colors.placeholderText}
                  autoCapitalize="words"
                  returnKeyType="done"
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Name *</Text>
                <TextInput
                  style={styles.input}
                  value={customName}
                  onChangeText={setCustomName}
                  placeholder="e.g. Prensado"
                  placeholderTextColor={colors.placeholderText}
                  autoCapitalize="words"
                  returnKeyType="done"
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Size *</Text>
                <TextInput
                  style={[styles.input, customSize && !isValidSizeFormat(customSize) && styles.inputError]}
                  value={customSize}
                  onChangeText={setCustomSize}
                  placeholder="e.g. 6x52 or 7.5x50"
                  placeholderTextColor={colors.placeholderText}
                  returnKeyType="done"
                />
                {customSize && !isValidSizeFormat(customSize) && (
                  <Text style={styles.errorText}>Size must be #x## or #.#x## (e.g. 6x52, 7.5x50)</Text>
                )}
                <View style={[styles.chipWrap, styles.commonSizes]}>
                  {COMMON_SIZES.map((s) => {
                    const selected = customSize.trim() === s.value;
                    return (
                      <Pressable
                        key={s.value}
                        onPress={() => setCustomSize(s.value)}
                        style={[styles.chip, selected && styles.chipSelected]}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[styles.chipTitle, selected && styles.chipTextSelected]}>{s.label}</Text>
                        <Text style={[styles.chipSub, selected && styles.chipTextSelected]}>{s.value}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.searchHint}>Tap a common size, or type the exact length x ring gauge.</Text>
              </View>

              <Pressable
                onPress={() => setShowCustomMore((v) => !v)}
                style={styles.moreToggle}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityState={{ expanded: showCustomMore }}
              >
                <Text style={styles.moreToggleText}>
                  {showCustomMore ? 'Hide details' : 'More details'}
                </Text>
                {!showCustomMore ? (
                  <Text style={styles.moreSummary}>Quantity, date, line, blend, description, photo</Text>
                ) : null}
              </Pressable>

              {showCustomMore ? (
                <>
                <View style={styles.field}>
                  <Text style={styles.label}>Quantity</Text>
                  <TextInput
                    style={styles.input}
                    value={customQuantity}
                    onChangeText={setCustomQuantity}
                    placeholder="1"
                    placeholderTextColor={colors.placeholderText}
                    keyboardType="number-pad"
                  />
                </View>

                <DatePickerField
                  label="Date added to Cavaro"
                  value={dateAdded}
                  onChange={setDateAdded}
                  placeholder="Today"
                  optional={false}
                />

                <View style={styles.field}>
                  <Text style={styles.label}>Line / Series (optional)</Text>
                  <TextInput
                    style={styles.input}
                    value={customLine}
                    onChangeText={setCustomLine}
                    placeholder="e.g. Blue Label, Series JJ"
                    placeholderTextColor={colors.placeholderText}
                    autoCapitalize="words"
                  />
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>Description (optional)</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={customDesc}
                    onChangeText={setCustomDesc}
                    placeholder="Cigar description"
                    placeholderTextColor={colors.placeholderText}
                    multiline
                    numberOfLines={3}
                    returnKeyType="done"
                    blurOnSubmit={true}
                  />
                </View>

                <View ref={wrapperFieldRef} collapsable={false}>
                  <CreatableSelectField
                    label="Wrapper (optional)"
                    value={customWrapper}
                    onChangeText={setCustomWrapper}
                    options={blendOptions.wrapper}
                    placeholder="e.g. Honduras"
                    zIndex={3000}
                    onOpen={() => handleBlendFieldOpen(wrapperFieldRef)}
                  />
                </View>

                <View ref={binderFieldRef} collapsable={false}>
                  <CreatableSelectField
                    label="Binder (optional)"
                    value={customBinder}
                    onChangeText={setCustomBinder}
                    options={blendOptions.binder}
                    placeholder="e.g. Nicaragua"
                    zIndex={2000}
                    onOpen={() => handleBlendFieldOpen(binderFieldRef)}
                  />
                </View>

                <View ref={fillerFieldRef} collapsable={false}>
                  <CreatableSelectField
                    label="Filler (optional)"
                    value={customFiller}
                    onChangeText={setCustomFiller}
                    options={blendOptions.filler}
                    placeholder="e.g. Honduras, Nicaragua"
                    zIndex={1000}
                    onOpen={() => handleBlendFieldOpen(fillerFieldRef)}
                  />
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>Photo (optional)</Text>
                  <Pressable style={styles.imagePickerBtn} onPress={() => handleAddImage(setCustomImage)}>
                    {customImage ? (
                      <Image source={{ uri: customImage }} style={styles.previewImage} />
                    ) : (
                      <Text style={styles.imagePickerText}>📷 Take photo or choose from library</Text>
                    )}
                  </Pressable>
                  {customImage ? (
                    <Pressable onPress={() => setCustomImage('')} style={styles.removeImageBtn}>
                      <Text style={styles.removeImageText}>Remove photo</Text>
                    </Pressable>
                  ) : null}
                </View>
                </>
              ) : null}

              {validationHint ? <Text style={styles.validationHint}>{validationHint}</Text> : null}

              <Pressable
                style={[styles.primaryBtn, (!isCustomValid || saving) && styles.primaryBtnDisabled]}
                onPress={addCustom}
                disabled={saving}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving, busy: saving }}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.textPrimary} />
                ) : (
                  <Text style={[styles.primaryBtnText, !isCustomValid && styles.primaryBtnTextDisabled]}>Add to Catalog & Cavaro</Text>
                )}
              </Pressable>
            </>
          )}

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>
      <UpgradeToPremiumModal
        visible={upgradeModal.visible}
        message={upgradeModal.message}
        onClose={() => setUpgradeModal((p) => ({ ...p, visible: false }))}
        accessToken={upgradeModal.accessToken}
        userId={upgradeModal.userId}
        tier={tier}
        refreshTier={refreshTier}
      />
      <SignupPromptModal
        visible={showSignupPrompt}
        cigarCount={cigarCount + 1}
        onSignUp={(method) => {
          setShowSignupPrompt(false);
          // Apple and Google sign in inline — the auth state change swaps the
          // navigator, so there is nothing left to route. Email needs the signup screen.
          if (method === 'email') requestSignup();
          navigation.goBack();
        }}
        onDismiss={() => {
          setShowSignupPrompt(false);
          navigation.goBack();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.screenBg,
  },
  keyboardView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: colors.cardBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  backBtn: {
    minWidth: 70,
  },
  headerActionBtn: {
    minWidth: 110,
    alignItems: 'flex-end',
  },
  backText: {
    fontSize: 17,
    color: colors.accent,
    fontWeight: '600',
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 24,
    paddingBottom: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 22,
  },
  field: {
    marginBottom: 20,
  },
  label: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 17,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 100,
    textAlignVertical: 'top',
    paddingVertical: 16,
  },
  detailsCard: {
    backgroundColor: colors.cardBg,
    borderRadius: 12,
    padding: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  detailsTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 12,
  },
  detailsText: {
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 22,
    marginBottom: 12,
  },
  detailsRow: {
    marginTop: 4,
  },
  detailItem: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: 6,
  },
  detailLabel: {
    fontWeight: '600',
    color: colors.textPrimary,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnDisabled: {
    backgroundColor: colors.border,
    opacity: 0.7,
  },
  primaryBtnText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fff',
  },
  primaryBtnTextDisabled: {
    color: colors.textMuted,
  },
  switchLinkText: {
    fontSize: 16,
    color: colors.accent,
    fontWeight: '600',
  },
  bottomSpacer: {
    height: 40,
  },
  imagePickerBtn: {
    backgroundColor: colors.cardBg,
    borderWidth: 2,
    borderColor: colors.cardBorder,
    borderRadius: 12,
    borderStyle: 'dashed',
    minHeight: 120,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    height: 160,
    resizeMode: 'cover',
  },
  imagePickerText: {
    fontSize: 15,
    color: colors.textSecondary,
  },
  removeImageBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  removeImageText: {
    fontSize: 14,
    color: colors.dislike,
    fontWeight: '500',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    flexWrap: 'wrap',
  },
  noticeError: {
    borderColor: colors.dislike,
  },
  noticeText: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  noticeActions: {
    flexDirection: 'row',
    gap: 18,
    marginTop: 10,
    width: '100%',
  },
  noticeBtn: {
    paddingVertical: 4,
  },
  noticeBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.accent,
  },
  fieldError: {
    fontSize: 13,
    color: colors.dislike,
    marginTop: -15,
    marginBottom: 15,
  },
  validationHint: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.warning,
    marginTop: 12,
    marginBottom: -2,
  },
  customHintBtn: {
    alignSelf: 'center',
    paddingVertical: 14,
  },
  customHintText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.accent,
  },
  inputError: {
    borderColor: colors.dislike,
  },
  commonSizes: {
    marginTop: 12,
    marginBottom: 8,
  },
  searchInput: {
    marginBottom: 10,
  },
  searchHint: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    marginBottom: 16,
  },
  resultsList: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  resultRowLast: {
    borderBottomWidth: 0,
  },
  resultRowPressed: {
    backgroundColor: colors.borderLight,
  },
  resultThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    resizeMode: 'contain',
    backgroundColor: colors.screenBg,
  },
  resultThumbEmpty: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultText: {
    flex: 1,
  },
  resultName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  resultMeta: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  noResults: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 12,
    padding: 14,
    gap: 8,
    marginBottom: 16,
  },
  noResultsText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  fieldErrorInline: {
    fontSize: 13,
    color: colors.dislike,
    marginTop: 6,
    marginBottom: 12,
  },
  pickedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
  },
  pickedImage: {
    width: 56,
    height: 56,
    borderRadius: 8,
    resizeMode: 'contain',
    backgroundColor: colors.screenBg,
  },
  pickedText: {
    flex: 1,
  },
  pickedBrand: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pickedName: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.textPrimary,
    marginTop: 2,
  },
  pickedLine: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  changeText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.accent,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 88,
    alignItems: 'center',
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  chipSub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  chipTextSelected: {
    color: colors.screenBg,
  },
  moreToggle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 6,
    marginBottom: 16,
  },
  moreToggleText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.accent,
  },
  moreSummary: {
    fontSize: 14,
    color: colors.textMuted,
  },
  errorText: {
    fontSize: 13,
    color: colors.dislike,
    marginTop: 6,
  },
});
