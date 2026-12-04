/**
 * Bundled brand logos for catalog brands, keyed by a folded brand name so
 * "Padrón" and "Padron" both resolve. Sources live in apps/web/public/news;
 * these copies are trimmed, sized for a 64x32pt tile at 3x and, for logos
 * that are too dark for the app's surfaces (My Father, Plasencia), tinted.
 *
 * Brands without an entry fall back to initials.
 */

const LOGOS = {
  'aj fernandez': require('../assets/brand-logos/aj-fernandez.png'),
  'arturo fuente': require('../assets/brand-logos/arturo-fuente.png'),
  davidoff: require('../assets/brand-logos/davidoff.png'),
  'la flor dominicana': require('../assets/brand-logos/la-flor-dominicana.png'),
  'my father': require('../assets/brand-logos/my-father.png'),
  oliva: require('../assets/brand-logos/oliva.png'),
  padron: require('../assets/brand-logos/padron.png'),
  perdomo: require('../assets/brand-logos/perdomo.png'),
  plasencia: require('../assets/brand-logos/plasencia.png'),
  'rocky patel': require('../assets/brand-logos/rocky-patel.png'),
};

function brandKey(brand) {
  return String(brand ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Image source for a brand's logo, or null when none is bundled. */
export function getBrandLogo(brand) {
  return LOGOS[brandKey(brand)] ?? null;
}
