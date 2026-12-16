/**
 * One-box cigar search for Add Cigar.
 *
 * People think of a cigar as one thing ("Padrón 1964 Anniversary"), not as a
 * brand, then a name, then a size. This groups catalog rows into one entry per
 * brand + name and matches every word the user typed against the whole thing,
 * so "padron 64", "1964 padron" and "fuente opus" all find what they mean.
 */

/** Lowercases and strips accents, so "padron" matches "Padrón". */
export function normalizeText(value) {
  let text = String(value ?? '').toLowerCase();
  try {
    text = text.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch {
    // Engines without String.prototype.normalize still get case-insensitive matching.
  }
  return text.replace(/\s+/g, ' ').trim();
}

function tokenize(query) {
  return normalizeText(query)
    .split(/[\s,./-]+/)
    .filter(Boolean);
}

/**
 * Builds the search index once per catalog load: one entry per brand + name,
 * holding every catalog row (size) for that cigar.
 */
export function buildCigarIndex(rows = []) {
  const groups = new Map();
  for (const row of rows) {
    const brand = (row?.brand || '').trim();
    const name = (row?.name || '').trim();
    if (!brand || !name) continue;
    const key = `${brand}\u0000${name}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, brand, name, line: (row.line || '').trim(), image: row.image || '', rows: [] };
      groups.set(key, group);
    }
    if (!group.line && row.line) group.line = row.line.trim();
    if (!group.image && row.image) group.image = row.image;
    group.rows.push(row);
  }
  return [...groups.values()].map((group) => {
    const sizeWords = group.rows.map((r) => `${r.size_name || ''} ${r.length || ''}`).join(' ');
    return {
      ...group,
      sizeCount: new Set(group.rows.map((r) => `${r.size_name || ''}::${r.length || ''}`)).size,
      brandNorm: normalizeText(group.brand),
      nameNorm: normalizeText(group.name),
      haystack: normalizeText(`${group.brand} ${group.line} ${group.name} ${sizeWords}`),
    };
  });
}

function wordStarts(text, token) {
  return text.startsWith(token) || text.includes(` ${token}`);
}

function scoreEntry(entry, tokens, fullQuery) {
  let score = 0;
  if (entry.brandNorm.startsWith(fullQuery)) score += 40;
  if (entry.nameNorm.startsWith(fullQuery)) score += 30;
  if (`${entry.brandNorm} ${entry.nameNorm}`.startsWith(fullQuery)) score += 50;
  for (const token of tokens) {
    if (wordStarts(entry.brandNorm, token)) score += 10;
    else if (wordStarts(entry.nameNorm, token)) score += 8;
    else if (wordStarts(entry.haystack, token)) score += 3;
  }
  return score;
}

/**
 * Returns the best matches for a query: every typed word must appear somewhere
 * in the cigar's brand, line, name or sizes. Queries under 2 characters return
 * nothing, since one letter matches most of the catalog.
 */
export function searchCigars(index, query, limit = 30) {
  const fullQuery = normalizeText(query);
  if (fullQuery.length < 2) return [];
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const hits = [];
  for (const entry of index) {
    if (!tokens.every((t) => entry.haystack.includes(t))) continue;
    hits.push({ entry, score: scoreEntry(entry, tokens, fullQuery) });
  }
  hits.sort(
    (a, b) =>
      b.score - a.score ||
      a.entry.brand.localeCompare(b.entry.brand) ||
      a.entry.name.localeCompare(b.entry.name)
  );
  return hits.slice(0, limit).map((h) => h.entry);
}

/**
 * Splits what the user typed into a brand and a name for the hand-entry form,
 * when it starts with a brand the catalog knows ("Oliva Serie V Melanio" →
 * brand "Oliva", name "Serie V Melanio"). Otherwise everything becomes the name.
 */
export function splitQueryForCustom(query, brands = []) {
  const raw = String(query ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return { brand: '', name: '' };
  const rawNorm = normalizeText(raw);
  let best = '';
  for (const brand of brands) {
    const b = normalizeText(brand);
    if (!b || b.length <= normalizeText(best).length) continue;
    if (rawNorm === b || rawNorm.startsWith(`${b} `)) best = brand;
  }
  if (!best) return { brand: '', name: raw };
  const brandWordCount = best.trim().split(/\s+/).length;
  return { brand: best, name: raw.split(' ').slice(brandWordCount).join(' ') };
}

/** Common vitolas, offered as one-tap sizes on the hand-entry form. */
export const COMMON_SIZES = [
  { label: 'Corona', value: '5.5x42' },
  { label: 'Robusto', value: '5x50' },
  { label: 'Toro', value: '6x52' },
  { label: 'Torpedo', value: '6.125x52' },
  { label: 'Churchill', value: '7x48' },
  { label: 'Gordo', value: '6x60' },
  { label: 'Lancero', value: '7.5x38' },
  { label: 'Petit Corona', value: '4.5x42' },
];
