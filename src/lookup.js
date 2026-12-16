const NOMINATIM = 'https://nominatim.openstreetmap.org';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const APP_UA = 'CopenhagaFerias/1.0 (caderno de ferias pessoal)';
const BROWSER_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SEARCH_VIEWBOX = '12.15,55.90,12.95,55.45';
const TIMEOUT_MS = 9000;
const GOOGLE_CONSENT_COOKIE = 'CONSENT=YES+cb.20220419-08-p0.en+FX+111';
const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|avif)(?:[?#]|$)/i;
const IMAGE_SKIP_RE = /(?:logo|icon|sprite|favicon|avatar|placeholder|tagline|banner|menu|payment|badge|social|instagram|facebook|twitter|whatsapp|qrcode|qr-code|pixel|spacer)/i;
const NAME_STOPWORDS = new Set([
  'la', 'le', 'les', 'el', 'los', 'las', 'de', 'du', 'des', 'del', 'da', 'do', 'dos', 'das',
  'the', 'of', 'and', 'e', 'y', 'a', 'o', 'os', 'as', 'in', 'at', 'on', 'by', 'to', 'for', 'co',
  'company', 'cafe', 'restaurant', 'restaurante', 'bar', 'pub', 'bistro', 'cph', 'copenhagen', 'kobenhavn',
]);

const SHORT_LINK_RE = /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co)\//i;
const GOOGLE_MAPS_RE = /^https?:\/\/((www\.|maps\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+\/)/i;

const CATEGORY_RULES = {
  tourism: {
    museum: 'museu', gallery: 'museu', attraction: 'atracao', viewpoint: 'miradouro', artwork: 'atracao',
    theme_park: 'atracao', zoo: 'atracao', aquarium: 'atracao', picnic_site: 'parque',
    hotel: 'alojamento', hostel: 'alojamento', guest_house: 'alojamento', apartment: 'alojamento', motel: 'alojamento',
  },
  amenity: {
    restaurant: 'restaurante', fast_food: 'restaurante', food_court: 'restaurante', cafe: 'cafe', ice_cream: 'cafe',
    bar: 'bar', pub: 'bar', biergarten: 'bar', nightclub: 'bar', bakery: 'padaria', marketplace: 'mercado',
    theatre: 'atracao', cinema: 'atracao', arts_centre: 'atracao', bicycle_rental: 'atividade',
    boat_rental: 'atividade', sauna: 'atividade', spa: 'atividade',
  },
  leisure: {
    park: 'parque', garden: 'parque', nature_reserve: 'parque', playground: 'parque', marina: 'atracao',
    water_park: 'atracao', sports_centre: 'atividade', fitness_centre: 'atividade', bowling_alley: 'atividade',
    ice_rink: 'atividade', golf_course: 'atividade', amusement_arcade: 'atividade',
  },
  shop: { bakery: 'padaria' },
  craft: { brewery: 'bar', distillery: 'bar' },
};
const NATURAL_RULES = {
  water: 'atracao', beach: 'atracao', bay: 'atracao', strait: 'atracao',
  peak: 'miradouro', cape: 'miradouro', ridge: 'miradouro', cliff: 'miradouro',
};
const CATEGORY_FALLBACK = {
  tourism: 'atracao', leisure: 'atracao', historic: 'atracao', amenity: 'outro', shop: 'compras',
  natural: 'parque', building: 'atracao', craft: 'outro',
};

export function looksLikeUrl(value) {
  return /^https?:\/\//i.test(value) || SHORT_LINK_RE.test(value) || /^(www\.)?(google\.[a-z.]+\/maps|maps\.app\.goo\.gl\/)/i.test(value);
}

export function parseCoordinates(value) {
  const match = value.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return validCoordinates(lat, lng) ? { lat, lng } : null;
}

export function validCoordinates(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export async function resolveInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return { kind: 'none' };

  const coords = parseCoordinates(input);
  if (coords) {
    const place = await placeFromCoordinates(coords.lat, coords.lng, null);
    return place ? { kind: 'place', place } : { kind: 'none' };
  }

  if (looksLikeUrl(input)) {
    const place = await placeFromLink(input);
    return place ? { kind: 'place', place } : { kind: 'none' };
  }

  const candidates = await searchPlaces(input, 6);
  if (!candidates.length) return { kind: 'none' };
  return { kind: 'candidates', candidates };
}

export async function placeFromLink(rawUrl) {
  let href = rawUrl.trim();
  if (!/^https?:\/\//i.test(href)) href = `https://${href}`;
  const sourceUrl = href;

  if (SHORT_LINK_RE.test(href) || !GOOGLE_MAPS_RE.test(href)) {
    const expanded = await followRedirects(href);
    if (expanded) href = expanded;
  }

  const parsed = parseGoogleMapsUrl(href);
  let { name, lat, lng } = parsed;
  const metaPromise = GOOGLE_MAPS_RE.test(href) ? googlePlaceMeta(href) : Promise.resolve(null);

  if (lat == null) {
    const html = await fetchText(href, BROWSER_UA);
    if (html) {
      const fromHtml = parseGoogleMapsHtml(html);
      if (fromHtml.lat != null) ({ lat, lng } = fromHtml);
      if (!name && fromHtml.name) name = fromHtml.name;
    }
  }

  let place = null;
  if (lat != null && lng != null && validCoordinates(lat, lng)) {
    place = await placeFromCoordinates(lat, lng, name, sourceUrl);
  } else if (name) {
    const results = await searchPlaces(name, 1);
    if (results.length) place = { ...results[0], sourceUrl };
  }
  if (!place) return null;

  const meta = await metaPromise;
  return applyGoogleMeta(place, meta);
}

async function googlePlaceMeta(href) {
  try {
    const pageUrl = new URL(href);
    if (!pageUrl.searchParams.has('hl')) pageUrl.searchParams.set('hl', 'en');
    if (!pageUrl.searchParams.has('gl')) pageUrl.searchParams.set('gl', 'us');
    const html = await fetchGoogleText(pageUrl.href);
    if (!html) return null;
    const linkMatch = html.match(/<link[^>]+href="([^"]*\/maps\/preview\/place\?[^"]+)"/i);
    if (!linkMatch) return null;
    let previewUrl;
    try {
      previewUrl = new URL(decodeHtmlEntities(linkMatch[1]), pageUrl.href).href;
    } catch {
      return null;
    }
    const raw = await fetchGoogleText(previewUrl);
    if (!raw) return null;
    const jsonText = raw.replace(/^\)\]\}'[^\n]*\n?/, '').trim();
    const data = JSON.parse(jsonText);
    const place = Array.isArray(data?.[6]) ? data[6] : null;
    if (!place) return null;

    const websiteRaw = place[7]?.[0];
    const website = typeof websiteRaw === 'string' && /^https?:\/\//i.test(websiteRaw.trim()) ? websiteRaw.trim() : null;
    const addressRaw = [place[39], place[18]].find((value) => typeof value === 'string' && value.trim());
    const address = addressRaw ? addressRaw.trim() : null;
    const image = googlePlacePhoto(place);
    if (!website && !address && !image) return null;
    return { website, address, image };
  } catch {
    return null;
  }
}

async function fetchGoogleText(url) {
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept: 'text/html,application/xhtml+xml,application/json',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: GOOGLE_CONSENT_COOKIE,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const length = Number(response.headers.get('content-length')) || 0;
    if (length > 3000000) return null;
    return await response.text();
  } catch {
    return null;
  }
}

function googlePlacePhoto(place) {
  const urls = [];
  for (const index of [51, 72, 37, 175]) {
    collectGooglePhotoUrls(place[index], urls);
  }
  const url = urls.find((value) => !value.includes('/a/') && !value.includes('streetviewpixels'));
  if (!url) return null;
  return /=[^=]*$/.test(url) ? url.replace(/=[^=]*$/, '=w1200-h1200-k-no') : `${url}=w1200-h1200-k-no`;
}

function collectGooglePhotoUrls(value, out) {
  if (typeof value === 'string') {
    if (/^https:\/\/lh\d+\.googleusercontent\.com\//i.test(value)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectGooglePhotoUrls(item, out);
  }
}

async function applyGoogleMeta(place, meta) {
  if (!meta) return place;
  if (meta.address) place.address = meta.address;
  if (meta.website) place.website = meta.website;
  if (meta.image) place.image = meta.image;
  else if (!place.image && meta.website) {
    const image = await websiteImage(meta.website).catch(() => null);
    if (image) place.image = image;
  }
  return place;
}

async function followRedirects(startUrl) {
  let current = startUrl;
  for (let hop = 0; hop < 6; hop += 1) {
    let response;
    try {
      response = await fetch(current, {
        redirect: 'manual',
        headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return current;
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return current;
      current = new URL(location, current).href;
      if (GOOGLE_MAPS_RE.test(current) && /\/maps\/(place|search)\//.test(current)) return current;
      continue;
    }
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      const html = await response.text().catch(() => '');
      const extracted = extractMapsUrlFromHtml(html);
      if (extracted) return extracted;
    }
    return current;
  }
  return current;
}

function extractMapsUrlFromHtml(html) {
  const cleaned = html.replace(/\\u003d/g, '=').replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&');
  const matches = cleaned.match(/https?:\/\/(?:www\.|maps\.)?google\.[a-z.]+\/maps\/[^"'\s<>\\]+/gi) || [];
  const withDetails = matches.find((url) => /!3d|!4d|\/place\/|@-?\d/.test(url));
  return withDetails || matches[0] || null;
}

function parseGoogleMapsUrl(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return { name: null, lat: null, lng: null };
  }

  let name = null;
  const placeMatch = url.pathname.match(/\/maps\/place\/([^/]+)/);
  if (placeMatch) name = cleanNameSegment(placeMatch[1]);
  if (!name) {
    const searchMatch = url.pathname.match(/\/maps\/search\/([^/]+)/);
    if (searchMatch) name = cleanNameSegment(searchMatch[1]);
  }

  let lat = null;
  let lng = null;
  const pinMatch = href.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pinMatch) {
    lat = Number(pinMatch[1]);
    lng = Number(pinMatch[2]);
  }
  if (lat == null) {
    const atMatch = href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
      lat = Number(atMatch[1]);
      lng = Number(atMatch[2]);
    }
  }
  if (lat == null) {
    for (const key of ['q', 'query', 'destination', 'center', 'll', 'daddr']) {
      const value = url.searchParams.get(key);
      if (!value) continue;
      const coordMatch = value.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
      if (coordMatch) {
        lat = Number(coordMatch[1]);
        lng = Number(coordMatch[2]);
        break;
      }
      if (!name && key !== 'center' && key !== 'll') name = value.trim();
    }
  }
  return { name, lat, lng };
}

function cleanNameSegment(segment) {
  let decoded;
  try {
    decoded = decodeURIComponent(segment.replace(/\+/g, ' '));
  } catch {
    decoded = segment.replace(/\+/g, ' ');
  }
  decoded = decoded.trim();
  if (!decoded) return null;
  if (/^ChIJ[\w-]+$/.test(decoded)) return null;
  if (!decoded.includes(' ') && /^[A-Za-z0-9_-]{22,}$/.test(decoded)) return null;
  return decoded;
}

function parseGoogleMapsHtml(html) {
  const cleaned = html.replace(/\\u003d/g, '=').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
  let name = null;
  const ogTitle = cleaned.match(/<meta[^>]+(?:property|name)="og:title"[^>]+content="([^"]+)"/i)
    || cleaned.match(/<meta[^>]+content="([^"]+)"[^>]+(?:property|name)="og:title"/i);
  if (ogTitle) {
    name = decodeHtmlEntities(ogTitle[1]).replace(/\s*[-–·]\s*Google\s*Maps.*$/i, '').trim() || null;
  }
  if (!name) {
    const titleTag = cleaned.match(/<title>([^<]+)<\/title>/i);
    if (titleTag) name = decodeHtmlEntities(titleTag[1]).replace(/\s*[-–·]\s*Google\s*Maps.*$/i, '').trim() || null;
  }
  if (name && /^Google\s*Maps$/i.test(name)) name = null;

  let lat = null;
  let lng = null;
  const pinMatch = cleaned.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pinMatch) {
    lat = Number(pinMatch[1]);
    lng = Number(pinMatch[2]);
  }
  if (lat == null) {
    const atMatch = cleaned.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
      lat = Number(atMatch[1]);
      lng = Number(atMatch[2]);
    }
  }
  return { name, lat, lng };
}

export async function searchPlaces(query, limit = 6) {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    addressdetails: '1',
    extratags: '1',
    limit: String(limit),
    'accept-language': 'pt',
    viewbox: SEARCH_VIEWBOX,
    bounded: '0',
  });
  const results = await nominatimGet(`/search?${params}`);
  if (!Array.isArray(results)) return [];
  return Promise.all(results.slice(0, limit).map((raw) => placeFromNominatim(raw)));
}

async function reverseGeocode(lat, lng) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
    zoom: '18',
    addressdetails: '1',
    extratags: '1',
    'accept-language': 'pt',
  });
  const result = await nominatimGet(`/reverse?${params}`);
  if (!result || result.error) return null;
  return result;
}

async function nominatimGet(pathAndQuery) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response;
    try {
      response = await fetch(`${NOMINATIM}${pathAndQuery}`, {
        headers: { 'User-Agent': APP_UA, 'Accept-Language': 'pt-PT,pt;q=0.9' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new Error('Não foi possível contactar o serviço de mapas. Verifica a ligação à internet e tenta novamente.');
    }
    if (response.status === 429 && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      continue;
    }
    if (!response.ok) {
      throw new Error('O serviço de mapas não respondeu como esperado. Tenta novamente dentro de momentos.');
    }
    return response.json();
  }
  throw new Error('O serviço de mapas está ocupado. Tenta novamente dentro de momentos.');
}

async function placeFromCoordinates(lat, lng, preferredName, sourceUrl = null) {
  const name = preferredName ? preferredName.trim() : '';
  let place = null;

  if (name) {
    const match = await searchPlaces(name, 1).then((results) => results[0]).catch(() => null);
    if (match && distanceMeters(lat, lng, match.lat, match.lng) <= 400) {
      place = { ...match, lat, lng };
    }
  }
  if (!place) {
    const raw = await reverseGeocode(lat, lng).catch(() => null);
    if (raw) {
      if (name) {
        const address = raw.address || {};
        const city = address.city || address.town || address.village || address.municipality || '';
        if (city) {
          const match = await searchPlaces(`${name}, ${city}`, 1).then((results) => results[0]).catch(() => null);
          if (match && distanceMeters(lat, lng, match.lat, match.lng) <= 400) {
            place = { ...match, lat, lng };
          }
        }
      }
      if (!place) {
        place = await placeFromNominatim(raw, { lat, lng });
        if (name) place.name = name;
      }
    }
  }
  if (!place) {
    place = {
      name: name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      category: 'outro', location: '', city: '', address: '', lat, lng, image: null, website: null, sourceUrl,
    };
  }
  if (sourceUrl) place.sourceUrl = sourceUrl;
  return place;
}

function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function placeFromNominatim(raw, coords = null) {
  const address = raw.address || {};
  const area = address.neighbourhood || address.suburb || address.quarter || address.city_district || address.borough || '';
  const city = address.city || address.town || address.village || address.municipality || '';
  const fallbackName = String(raw.display_name || '').split(',')[0].trim();
  const name = raw.name || fallbackName || 'Lugar sem nome';
  const tags = raw.extratags || {};
  const lat = Number(coords?.lat ?? raw.lat);
  const lng = Number(coords?.lng ?? raw.lon);
  const image = await findImage(tags, { name, lat, lng });
  return {
    name,
    category: detectCategory(raw),
    location: area || city || '',
    city,
    address: raw.display_name || '',
    lat,
    lng,
    image,
    website: websiteFromTags(tags),
    sourceUrl: null,
  };
}

function detectCategory(raw) {
  const osmClass = raw.category || raw.class || '';
  const osmType = raw.type || '';
  const tags = raw.extratags || {};
  const rules = CATEGORY_RULES[osmClass];
  if (rules && rules[osmType]) return rules[osmType];
  if (tags.tourism && CATEGORY_RULES.tourism[tags.tourism]) return CATEGORY_RULES.tourism[tags.tourism];
  if (osmClass === 'natural' && NATURAL_RULES[osmType]) return NATURAL_RULES[osmType];
  if (osmClass === 'shop') return 'compras';
  return CATEGORY_FALLBACK[osmClass] || 'outro';
}

function websiteFromTags(tags) {
  const raw = tags.website || tags['contact:website'] || tags.url;
  if (!raw) return null;
  let value = String(raw).split(';')[0].trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

async function findImage(tags, { name = '', lat = null, lng = null } = {}) {
  if (tags.wikipedia) {
    const image = await wikipediaImage(tags.wikipedia);
    if (image) return image;
  }
  if (tags.wikidata) {
    const image = await wikidataImage(tags.wikidata);
    if (image) return image;
  }
  if (tags.wikimedia_commons) {
    const image = await commonsTagImage(tags.wikimedia_commons);
    if (image) return image;
  }
  if (tags.image) {
    const value = String(tags.image).trim();
    if (/^https?:\/\//i.test(value)) return value;
    const image = commonsFileUrl(value);
    if (image) return image;
  }
  if (name) {
    const image = await commonsSearchImage(name, lat, lng);
    if (image) return image;
  }
  const website = websiteFromTags(tags);
  if (website) {
    const image = await websiteImage(website);
    if (image) return image;
  }
  return null;
}

const commonsSearchCache = new Map();
let commonsCooldownUntil = 0;

async function commonsGetJson(params, attempt = 0) {
  if (Date.now() < commonsCooldownUntil) return null;
  let response;
  try {
    response = await fetch(`${COMMONS_API}?${params}`, {
      headers: { 'User-Agent': APP_UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return null;
  }
  if (response.status === 429) {
    commonsCooldownUntil = Date.now() + 30000;
    return null;
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (/too-busy|ratelimit/i.test(data?.error?.code || '') && attempt < 1) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    return commonsGetJson(params, attempt + 1);
  }
  if (!response.ok || data?.error) return null;
  return data;
}

async function commonsTagImage(tagValue) {
  const value = String(tagValue).trim();
  if (!value) return null;
  if (/^(?:File|Image):/i.test(value)) return commonsFileUrl(value);
  if (/^Category:/i.test(value)) {
    const params = new URLSearchParams({
      action: 'query', format: 'json', titles: value,
      prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '640',
    });
    const data = await commonsGetJson(params);
    const pages = Object.values(data?.query?.pages || {});
    const thumb = pages[0]?.thumbnail?.source;
    if (thumb) return thumb;
    const members = new URLSearchParams({
      action: 'query', format: 'json', list: 'categorymembers',
      cmtitle: value, cmtype: 'file', cmlimit: '1',
    });
    const list = await commonsGetJson(members);
    const file = list?.query?.categorymembers?.[0]?.title;
    return file ? commonsFileUrl(file) : null;
  }
  return commonsFileUrl(value);
}

function normalizeForMatch(value) {
  return String(value)
    .toLowerCase()
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'aa').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function significantTokens(name) {
  return normalizeForMatch(name)
    .split(' ')
    .filter((token) => token.length >= 2 && !NAME_STOPWORDS.has(token));
}

function pickCommonsMatch(pages, tokens, lat, lng) {
  for (const page of pages) {
    const title = String(page.title || '').replace(/^File:/i, '');
    const normalized = normalizeForMatch(title);
    if (!tokens.every((token) => normalized.includes(token))) continue;
    const coord = page.coordinates?.[0];
    if (coord && lat != null && lng != null) {
      if (distanceMeters(lat, lng, Number(coord.lat), Number(coord.lon)) > 1000) continue;
    } else if (!coord && tokens.length < 2) {
      continue;
    }
    return title;
  }
  return null;
}

async function commonsSearchImage(name, lat, lng) {
  const key = normalizeForMatch(name);
  if (!key) return null;
  if (commonsSearchCache.has(key)) return commonsSearchCache.get(key);
  const pending = searchCommonsImage(name, lat, lng).catch(() => null);
  commonsSearchCache.set(key, pending);
  const result = await pending;
  if (!result) commonsSearchCache.delete(key);
  return result;
}

async function searchCommonsImage(name, lat, lng) {
  const tokens = significantTokens(name);
  if (!tokens.length || tokens.join('').length < 4) return null;
  if (tokens.length === 1 && tokens[0].length < 5) return null;
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search',
    gsrsearch: String(name).trim(), gsrnamespace: '6', gsrlimit: '8',
    prop: 'coordinates', colimit: 'max',
  });
  const data = await commonsGetJson(params);
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 999) - (b.index || 999));
  let title = pickCommonsMatch(pages, tokens, lat, lng);
  if (!title) {
    const prefixParams = new URLSearchParams({
      action: 'query', format: 'json', list: 'prefixsearch',
      pssearch: String(name).trim(), psnamespace: '6', pslimit: '8',
    });
    const prefix = await commonsGetJson(prefixParams);
    const prefixPages = prefix?.query?.prefixsearch || [];
    title = pickCommonsMatch(prefixPages, tokens, lat, lng);
  }
  return title ? commonsFileUrl(title) : null;
}

export async function websiteImage(rawUrl) {
  const page = await fetchPage(rawUrl);
  if (!page) return null;
  const metaImages = await metaImageCandidates(page.text, page.url);
  if (metaImages.length) return metaImages[0];
  const contentImages = contentImageCandidates(page.text, page.url);
  return contentImages[0] || null;
}

async function fetchPage(rawUrl) {
  let href = String(rawUrl || '').trim();
  if (!href) return null;
  if (!/^https?:\/\//i.test(href)) href = `https://${href}`;
  try {
    const response = await fetch(href, {
      redirect: 'follow',
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const type = response.headers.get('content-type') || '';
    if (!type.includes('text/html') && !type.includes('application/xhtml')) return null;
    const length = Number(response.headers.get('content-length')) || 0;
    if (length > 3000000) return null;
    const text = await response.text();
    return { text: text.slice(0, 800000), url: response.url || href };
  } catch {
    return null;
  }
}

function parseHtmlAttributes(tag) {
  const attrs = {};
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match;
  while ((match = attrRe.exec(tag)) !== null) {
    attrs[match[1].toLowerCase()] = decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attrs;
}

function decodeHtmlEntities(text) {
  return String(text)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function resolveImageCandidate(raw, baseUrl) {
  const cleaned = decodeHtmlEntities(String(raw || '').trim()).replace(/^['"]|['"]$/g, '');
  if (!cleaned || /^data:/i.test(cleaned)) return null;
  let url;
  try {
    url = new URL(cleaned, baseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const href = url.href;
  if (/\.(?:svg|gif)(?:[?#]|$)/i.test(href)) return null;
  if (!IMAGE_EXT_RE.test(href)) return null;
  if (IMAGE_SKIP_RE.test(url.pathname)) return null;
  const dims = url.pathname.match(/(?:^|[^\d])(\d{2,5})x(\d{2,5})(?:[^\d]|$)/);
  if (dims) {
    const width = Number(dims[1]);
    const height = Number(dims[2]);
    if (width < 300 || height < 200 || width / height > 2.4) return null;
  }
  return href;
}

async function metaImageCandidates(html, baseUrl) {
  const metas = [];
  const metaRe = /<meta\b[^>]*>/gi;
  let match;
  while ((match = metaRe.exec(html)) !== null) {
    metas.push(parseHtmlAttributes(match[0]));
  }
  const dims = {};
  for (const meta of metas) {
    const key = (meta.property || meta.name || '').toLowerCase();
    if (key === 'og:image:width') dims.width = Number(meta.content);
    if (key === 'og:image:height') dims.height = Number(meta.content);
  }
  const candidates = [];
  for (const meta of metas) {
    const key = (meta.property || meta.name || '').toLowerCase();
    if (!['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'].includes(key)) continue;
    const href = resolveImageCandidate(meta.content, baseUrl);
    if (!href) continue;
    if (dims.width && dims.height) {
      if (dims.width < 300 || dims.height < 200 || dims.width / dims.height > 2.4) continue;
    }
    if (IMAGE_SKIP_RE.test(new URL(href).pathname)) continue;
    if (!candidates.includes(href)) candidates.push(href);
  }
  return candidates;
}

function pickFromSrcset(srcset) {
  const entries = String(srcset || '')
    .split(',')
    .map((entry) => {
      const parts = entry.trim().split(/\s+/);
      const weight = Number((parts[1] || '').replace(/[^\d.]/g, '')) || 0;
      return { url: parts[0], weight };
    })
    .filter((entry) => entry.url);
  if (!entries.length) return null;
  entries.sort((a, b) => b.weight - a.weight);
  return entries[0].url;
}

function contentImageCandidates(html, baseUrl) {
  const found = [];
  const imgRe = /<img\b[^>]*>/gi;
  let match;
  while ((match = imgRe.exec(html)) !== null) {
    const attrs = parseHtmlAttributes(match[0]);
    const label = `${attrs.alt || ''} ${attrs.title || ''} ${attrs.class || ''}`;
    if (/logo|icon|avatar|sprite/i.test(label)) continue;
    const width = Number(attrs.width) || 0;
    const height = Number(attrs.height) || 0;
    if (width && width < 200) continue;
    if (height && height < 120) continue;
    const values = [attrs['data-src'], attrs['data-lazy-src'], attrs['data-original'], attrs.src];
    for (const value of values) {
      if (value && !/^data:/i.test(value)) {
        found.push({ index: match.index, raw: value });
        break;
      }
    }
    if (attrs.srcset) found.push({ index: match.index, raw: pickFromSrcset(attrs.srcset) });
  }

  const bgRe = /background(?:-image)?\s*:[^;}]*url\(\s*(["']?)([^"')]+)\1\s*\)/gi;
  while ((match = bgRe.exec(html)) !== null) {
    found.push({ index: match.index, raw: match[2] });
  }

  found.sort((a, b) => a.index - b.index);
  const candidates = [];
  for (const item of found) {
    const href = resolveImageCandidate(item.raw, baseUrl);
    if (href && !candidates.includes(href)) candidates.push(href);
  }
  return candidates;
}

async function wikipediaImage(tagValue) {
  const value = String(tagValue).trim();
  const colon = value.indexOf(':');
  const lang = colon > 0 && colon <= 3 ? value.slice(0, colon) : 'en';
  const title = colon > 0 && colon <= 3 ? value.slice(colon + 1) : value;
  if (!/^[a-z-]{2,3}$/i.test(lang) || !title) return null;
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`;
  const data = await fetchJson(url, APP_UA);
  const thumb = data?.thumbnail?.source;
  if (thumb) {
    const clean = String(thumb).split('?')[0];
    const originalWidth = Number(data?.originalimage?.width) || 0;
    return originalWidth >= 500 ? clean.replace(/\/(\d+)px-/, '/500px-') : clean;
  }
  return data?.originalimage?.source ? String(data.originalimage.source).split('?')[0] : null;
}

async function wikidataImage(qid) {
  const id = String(qid).trim();
  if (!/^Q\d+$/.test(id)) return null;
  const url = `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${id}&property=P18&format=json`;
  const data = await fetchJson(url, APP_UA);
  const filename = data?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  return typeof filename === 'string' && filename ? commonsFileUrl(filename) : null;
}

function commonsFileUrl(filename) {
  const clean = String(filename).trim().replace(/^(?:File|Image):/i, '');
  if (!clean) return null;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(clean.replace(/ /g, '_'))}?width=640`;
}

async function fetchJson(url, userAgent) {
  const text = await fetchText(url, userAgent, 'application/json');
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function fetchText(url, userAgent, accept = 'text/html') {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: accept },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}
