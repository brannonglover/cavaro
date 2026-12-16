import { db, getHumidors } from '../db';
import { getCellaredItemsWithProgress } from './cellaring';
import { getCigarDisplayAssets, productImageUrl } from './cigarImage';
import { getSmokeRecommendation } from './smokeRecommendation';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const DISCOVER_LIMIT = 10;

/** Small seeded PRNG so the Discover picks hold steady for a day. */
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dailySeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/**
 * Catalog cigars for the empty Home's Discover row: only ones with a real
 * product photo, one per brand, shuffled once per day so the row changes
 * daily but does not jump around between visits. Empty until the catalog
 * cache has synced.
 */
export async function getDiscoverCigars(limit = DISCOVER_LIMIT) {
  let rows;
  try {
    rows = await db.getAllAsync(`
      SELECT * FROM cigar_catalog
      WHERE COALESCE(image, '') != ''
      ORDER BY brand, name, length
    `);
  } catch {
    return [];
  }

  const byBrand = new Map();
  for (const row of rows || []) {
    if (!productImageUrl(row.image)) continue;
    const brand = row.brand?.trim();
    if (!brand) continue;
    if (!byBrand.has(brand)) byBrand.set(brand, []);
    const list = byBrand.get(brand);
    // Keep one size per blend.
    if (!list.some((other) => other.name === row.name)) list.push(row);
  }

  const random = seededRandom(dailySeed());
  const shuffle = (items) => {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  return shuffle([...byBrand.values()].map((blends) => shuffle(blends)[0])).slice(0, limit);
}

/**
 * Builds the dashboard from local data only.
 *
 * This deliberately does NOT refresh the catalog. It used to `await
 * syncCatalogCache()` first, which gated the entire screen on a ~1MB download:
 * with a slow catalog the Home screen sat on "Loading..." for as long as the
 * fetch took, and on a fresh install there are no cigars at all, so the catalog
 * was irrelevant to what it rendered. Home now calls syncCatalogCache() in the
 * background and reloads only if the refresh changed something.
 */
export async function getHomeDashboard() {
  const [inventoryRow, smokedRow, brandsRow, cellaredItems, humidors, smokeRecommendation] = await Promise.all([
    db.getFirstAsync(`
      SELECT COALESCE(SUM(quantity), 0) as n
      FROM cigars
      WHERE collection = 'cavaro' AND quantity > 0
    `),
    db.getFirstAsync('SELECT COUNT(*) as n FROM smoke_journal_entries'),
    db.getFirstAsync(`
      SELECT COUNT(DISTINCT brand) as n
      FROM cigars
      WHERE COALESCE(brand, '') != ''
        AND (
          (collection = 'cavaro' AND quantity > 0)
          OR id IN (SELECT DISTINCT cigar_id FROM smoke_journal_entries)
        )
    `),
    getCellaredItemsWithProgress(),
    getHumidors(),
    getSmokeRecommendation(),
  ]);

  const inventoryCount = inventoryRow?.n ?? 0;
  const smokedCount = smokedRow?.n ?? 0;
  const brandCount = brandsRow?.n ?? 0;
  const cellaredCount = cellaredItems.reduce((sum, item) => sum + (item.quantity ?? 0), 0);

  const readyFromCellar = cellaredItems
    .slice()
    .sort((a, b) => {
      if (a.isReady !== b.isReady) return a.isReady ? -1 : 1;
      return a.monthsRemaining - b.monthsRemaining;
    })
    .slice(0, 5);

  const cellaringInProgress = cellaredItems.filter((item) => !item.isReady);

  let enrichedSmokeRecommendation = smokeRecommendation;
  if (smokeRecommendation?.cigar) {
    const displayAssets = await getCigarDisplayAssets(smokeRecommendation.cigar);
    enrichedSmokeRecommendation = {
      ...smokeRecommendation,
      resolvedImage: displayAssets.imageUrl,
      displayWrapper: displayAssets.wrapper,
    };
  }

  const isEmpty = inventoryCount === 0 && cellaredCount === 0 && smokedCount === 0;

  return {
    greeting: getGreeting(),
    inventoryCount,
    cellaredCount,
    smokedCount,
    brandCount,
    humidors: humidors ?? [],
    readyFromCellar,
    cellaringInProgress,
    smokeRecommendation: enrichedSmokeRecommendation,
    isEmpty,
    discoverCigars: isEmpty ? await getDiscoverCigars() : [],
  };
}
