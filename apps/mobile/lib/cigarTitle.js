/**
 * Display title for a cigar: "Brand Name", unless the catalog name already
 * leads with the brand ("Padrón" + "Padrón 1964 Anniversary Maduro"), in which
 * case the name alone avoids printing the brand twice.
 */

function fold(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function nameStartsWithBrand(brand, name) {
  if (!brand || !name) return false;
  const b = fold(brand);
  const n = fold(name);
  if (!b || !n.startsWith(b)) return false;
  // Whole-word match only: "Oliva" must not swallow "Olivares".
  return n.length === b.length || !/[a-z0-9]/.test(n[b.length]);
}

export function formatCigarTitle(brand, name, fallback = 'Unknown cigar') {
  if (nameStartsWithBrand(brand, name)) return name.trim();
  return [brand, name].filter(Boolean).join(' ') || fallback;
}
