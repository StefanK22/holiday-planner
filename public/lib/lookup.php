<?php
if (!defined('HOLIDAY_APP')) {
    exit;
}

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const APP_UA = 'CopenhagaFerias/1.0 (caderno de ferias pessoal)';
const BROWSER_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SEARCH_VIEWBOX = '12.15,55.90,12.95,55.45';
const TIMEOUT_MS = 9000;
const GOOGLE_CONSENT_COOKIE = 'CONSENT=YES+cb.20220419-08-p0.en+FX+111';
const IMAGE_EXT_RE = '~\.(?:jpe?g|png|webp|avif)(?:[?#]|$)~i';
const IMAGE_SKIP_RE = '~(?:logo|icon|sprite|favicon|avatar|placeholder|tagline|banner|menu|payment|badge|social|instagram|facebook|twitter|whatsapp|qrcode|qr-code|pixel|spacer)~i';
const SHORT_LINK_RE = '~^https?://(maps\.app\.goo\.gl|goo\.gl/maps|g\.co)/~i';
const GOOGLE_MAPS_RE = '~^https?://((www\.|maps\.)?google\.[a-z.]+/maps|maps\.google\.[a-z.]+/)~i';

const CATEGORY_RULES = [
    'tourism' => [
        'museum' => 'museu', 'gallery' => 'museu', 'attraction' => 'atracao', 'viewpoint' => 'miradouro', 'artwork' => 'atracao',
        'theme_park' => 'atracao', 'zoo' => 'atracao', 'aquarium' => 'atracao', 'picnic_site' => 'parque',
        'hotel' => 'alojamento', 'hostel' => 'alojamento', 'guest_house' => 'alojamento', 'apartment' => 'alojamento', 'motel' => 'alojamento',
    ],
    'amenity' => [
        'restaurant' => 'restaurante', 'fast_food' => 'restaurante', 'food_court' => 'restaurante', 'cafe' => 'cafe', 'ice_cream' => 'cafe',
        'bar' => 'bar', 'pub' => 'bar', 'biergarten' => 'bar', 'nightclub' => 'bar', 'bakery' => 'padaria', 'marketplace' => 'mercado',
        'theatre' => 'atracao', 'cinema' => 'atracao', 'arts_centre' => 'atracao', 'bicycle_rental' => 'atividade',
        'boat_rental' => 'atividade', 'sauna' => 'atividade', 'spa' => 'atividade',
    ],
    'leisure' => [
        'park' => 'parque', 'garden' => 'parque', 'nature_reserve' => 'parque', 'playground' => 'parque', 'marina' => 'atracao',
        'water_park' => 'atracao', 'sports_centre' => 'atividade', 'fitness_centre' => 'atividade', 'bowling_alley' => 'atividade',
        'ice_rink' => 'atividade', 'golf_course' => 'atividade', 'amusement_arcade' => 'atividade',
    ],
    'shop' => ['bakery' => 'padaria'],
    'craft' => ['brewery' => 'bar', 'distillery' => 'bar'],
];

const NATURAL_RULES = [
    'water' => 'atracao', 'beach' => 'atracao', 'bay' => 'atracao', 'strait' => 'atracao',
    'peak' => 'miradouro', 'cape' => 'miradouro', 'ridge' => 'miradouro', 'cliff' => 'miradouro',
];

const CATEGORY_FALLBACK = [
    'tourism' => 'atracao', 'leisure' => 'atracao', 'historic' => 'atracao', 'amenity' => 'outro', 'shop' => 'compras',
    'natural' => 'parque', 'building' => 'atracao', 'craft' => 'outro',
];

function name_stopwords(): array
{
    static $set = null;
    if ($set === null) {
        $words = [
            'la', 'le', 'les', 'el', 'los', 'las', 'de', 'du', 'des', 'del', 'da', 'do', 'dos', 'das',
            'the', 'of', 'and', 'e', 'y', 'a', 'o', 'os', 'as', 'in', 'at', 'on', 'by', 'to', 'for', 'co',
            'company', 'cafe', 'restaurant', 'restaurante', 'bar', 'pub', 'bistro', 'cph', 'copenhagen', 'kobenhavn',
        ];
        $set = array_fill_keys($words, true);
    }
    return $set;
}

function resolve_url(string $ref, string $base): ?string
{
    if (preg_match('~^[a-z][a-z0-9+.-]*:~i', $ref)) {
        return str_replace(' ', '%20', $ref);
    }
    $b = parse_url($base);
    if (!$b || empty($b['scheme']) || empty($b['host'])) {
        return null;
    }
    $origin = $b['scheme'] . '://' . $b['host'];
    if (isset($b['port'])) {
        $origin .= ':' . $b['port'];
    }
    if (str_starts_with($ref, '//')) {
        return $b['scheme'] . ':' . $ref;
    }
    $basePath = $b['path'] ?? '/';
    if ($ref === '') {
        return str_replace(' ', '%20', $base);
    }
    if ($ref[0] === '#') {
        $withoutFragment = preg_replace('~#.*$~s', '', $base);
        return $withoutFragment . $ref;
    }
    if ($ref[0] === '?') {
        return str_replace(' ', '%20', $origin . $basePath . $ref);
    }
    $parts = explode('?', $ref, 2);
    $relPath = $parts[0];
    $query = $parts[1] ?? null;
    if ($relPath !== '' && $relPath[0] === '/') {
        $path = normalize_url_path($relPath);
    } else {
        $dir = preg_replace('~[^/]*$~', '', $basePath);
        $path = normalize_url_path($dir . $relPath);
    }
    $url = $origin . $path . ($query !== null ? '?' . $query : '');
    return str_replace(' ', '%20', $url);
}

function normalize_url_path(string $path): string
{
    $segments = explode('/', $path);
    $out = [];
    $last = count($segments) - 1;
    foreach ($segments as $i => $seg) {
        if ($seg === '.') {
            if ($i === $last) {
                $out[] = '';
            }
            continue;
        }
        if ($seg === '..') {
            if (count($out) > 1) {
                array_pop($out);
            }
            if ($i === $last) {
                $out[] = '';
            }
            continue;
        }
        $out[] = $seg;
    }
    $result = implode('/', $out);
    if ($result === '' || $result[0] !== '/') {
        $result = '/' . ltrim($result, '/');
    }
    return $result;
}

function http_request(string $url, array $options = []): ?array
{
    if (!function_exists('curl_init')) {
        return null;
    }
    $ch = curl_init($url);
    if (!$ch) {
        return null;
    }
    $headers = [];
    $ua = $options['user_agent'] ?? APP_UA;
    $accept = $options['accept'] ?? 'text/html,application/xhtml+xml';
    $acceptLanguage = $options['accept_language'] ?? 'pt-PT,pt;q=0.9,en;q=0.8';
    $follow = $options['follow'] ?? true;
    $timeout = $options['timeout_ms'] ?? TIMEOUT_MS;
    $extraHeaders = is_array($options['headers'] ?? null) ? $options['headers'] : [];
    $headerLines = array_merge([
        'Accept: ' . $accept,
        'Accept-Language: ' . $acceptLanguage,
    ], $extraHeaders);

    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => $follow,
        CURLOPT_MAXREDIRS => 10,
        CURLOPT_TIMEOUT_MS => $timeout,
        CURLOPT_CONNECTTIMEOUT_MS => min($timeout, 5000),
        CURLOPT_USERAGENT => $ua,
        CURLOPT_ENCODING => '',
        CURLOPT_HTTPHEADER => $headerLines,
        CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$headers) {
            if (preg_match('~^HTTP/~i', $line)) {
                $headers = [];
                return strlen($line);
            }
            $pos = strpos($line, ':');
            if ($pos !== false) {
                $name = strtolower(trim(substr($line, 0, $pos)));
                $headers[$name] = trim(substr($line, $pos + 1));
            }
            return strlen($line);
        },
    ]);

    $raw = curl_exec($ch);
    $errno = curl_errno($ch);
    $finalUrl = curl_getinfo($ch, CURLINFO_EFFECTIVE_URL) ?: $url;
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);

    if ($raw === false || $errno !== 0) {
        return null;
    }
    return [
        'status' => $status,
        'headers' => $headers,
        'body' => (string) $raw,
        'url' => $finalUrl,
    ];
}

function fetch_text(string $url, string $userAgent, string $accept = 'text/html'): ?string
{
    $res = http_request($url, [
        'user_agent' => $userAgent,
        'accept' => $accept,
        'follow' => true,
        'timeout_ms' => TIMEOUT_MS,
    ]);
    if ($res === null || $res['status'] < 200 || $res['status'] >= 300) {
        return null;
    }
    return $res['body'];
}

function fetch_json(string $url, string $userAgent): ?array
{
    $text = fetch_text($url, $userAgent, 'application/json');
    if ($text === null) {
        return null;
    }
    $data = json_decode($text, true);
    return is_array($data) ? $data : null;
}

function looks_like_url(string $value): bool
{
    return preg_match('~^https?://~i', $value)
        || preg_match(SHORT_LINK_RE, $value)
        || preg_match('~^(www\.)?(google\.[a-z.]+/maps|maps\.app\.goo\.gl/)~i', $value);
}

function parse_coordinates_input(string $value): ?array
{
    if (!preg_match('~^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$~', $value, $match)) {
        return null;
    }
    $lat = (float) $match[1];
    $lng = (float) $match[2];
    return valid_coordinates($lat, $lng) ? ['lat' => $lat, 'lng' => $lng] : null;
}

function valid_coordinates($lat, $lng): bool
{
    if (!is_numeric($lat) || !is_numeric($lng)) {
        return false;
    }
    $lat = (float) $lat;
    $lng = (float) $lng;
    return is_finite($lat) && is_finite($lng) && abs($lat) <= 90 && abs($lng) <= 180;
}

function resolve_input($rawInput): array
{
    $input = trim((string) ($rawInput ?? ''));
    if ($input === '') {
        return ['kind' => 'none'];
    }
    $coords = parse_coordinates_input($input);
    if ($coords) {
        $place = place_from_coordinates($coords['lat'], $coords['lng'], null);
        return $place ? ['kind' => 'place', 'place' => $place] : ['kind' => 'none'];
    }
    if (looks_like_url($input)) {
        $place = place_from_link($input);
        return $place ? ['kind' => 'place', 'place' => $place] : ['kind' => 'none'];
    }
    $candidates = search_places($input, 6);
    if (!$candidates) {
        return ['kind' => 'none'];
    }
    return ['kind' => 'candidates', 'candidates' => $candidates];
}

function place_from_link(string $rawUrl): ?array
{
    $href = trim($rawUrl);
    if (!preg_match('~^https?://~i', $href)) {
        $href = 'https://' . $href;
    }
    $sourceUrl = $href;

    if (preg_match(SHORT_LINK_RE, $href) || !preg_match(GOOGLE_MAPS_RE, $href)) {
        $expanded = follow_redirects($href);
        if ($expanded) {
            $href = $expanded;
        }
    }

    $parsed = parse_google_maps_url($href);
    $name = $parsed['name'];
    $lat = $parsed['lat'];
    $lng = $parsed['lng'];

    if ($lat === null) {
        $html = fetch_text($href, BROWSER_UA);
        if ($html !== null) {
            $fromHtml = parse_google_maps_html($html);
            if ($fromHtml['lat'] !== null) {
                $lat = $fromHtml['lat'];
                $lng = $fromHtml['lng'];
            }
            if (!$name && $fromHtml['name']) {
                $name = $fromHtml['name'];
            }
        }
    }

    $place = null;
    if ($lat !== null && $lng !== null && valid_coordinates($lat, $lng)) {
        $place = place_from_coordinates((float) $lat, (float) $lng, $name, $sourceUrl);
    } elseif ($name) {
        $results = search_places($name, 1);
        if ($results) {
            $place = $results[0];
            $place['sourceUrl'] = $sourceUrl;
        }
    }
    if (!$place) {
        return null;
    }
    if (preg_match(GOOGLE_MAPS_RE, $href)) {
        $place = apply_google_meta($place, google_place_meta($href));
    }
    return $place;
}

function follow_redirects(string $startUrl): string
{
    $current = $startUrl;
    for ($hop = 0; $hop < 6; $hop += 1) {
        $res = http_request($current, [
            'follow' => false,
            'user_agent' => BROWSER_UA,
            'accept' => 'text/html,application/xhtml+xml',
            'accept_language' => 'pt-PT,pt;q=0.9,en;q=0.8',
            'timeout_ms' => TIMEOUT_MS,
        ]);
        if ($res === null) {
            return $current;
        }
        $status = $res['status'];
        if ($status >= 300 && $status < 400) {
            $location = $res['headers']['location'] ?? '';
            if ($location === '') {
                return $current;
            }
            $resolved = resolve_url($location, $current);
            if ($resolved === null) {
                return $current;
            }
            $current = $resolved;
            if (preg_match(GOOGLE_MAPS_RE, $current) && preg_match('~/maps/(place|search)/~', $current)) {
                return $current;
            }
            continue;
        }
        $contentType = strtolower($res['headers']['content-type'] ?? '');
        if (str_contains($contentType, 'text/html')) {
            $extracted = extract_maps_url_from_html($res['body']);
            if ($extracted) {
                return $extracted;
            }
        }
        return $current;
    }
    return $current;
}

function extract_maps_url_from_html(string $html): ?string
{
    $cleaned = str_replace(['\\u003d', '\\u0026', '\\/', '&amp;'], ['=', '&', '/', '&'], $html);
    $matches = [];
    if (preg_match_all('~https?://(?:www\.|maps\.)?google\.[a-z.]+/maps/[^"\'\s<>\\\\]+~i', $cleaned, $m)) {
        $matches = $m[0];
    }
    if (!$matches) {
        return null;
    }
    foreach ($matches as $url) {
        if (preg_match('~!3d|!4d|/place/|@-?\d~', $url)) {
            return $url;
        }
    }
    return $matches[0];
}

function parse_google_maps_url(string $href): array
{
    $url = parse_url($href);
    if (!$url) {
        return ['name' => null, 'lat' => null, 'lng' => null];
    }
    $path = $url['path'] ?? '';
    $name = null;
    if (preg_match('~/maps/place/([^/]+)~', $path, $match)) {
        $name = clean_name_segment($match[1]);
    }
    if (!$name && preg_match('~/maps/search/([^/]+)~', $path, $match)) {
        $name = clean_name_segment($match[1]);
    }

    $lat = null;
    $lng = null;
    if (preg_match('~!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)~', $href, $match)) {
        $lat = (float) $match[1];
        $lng = (float) $match[2];
    }
    if ($lat === null && preg_match('~@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)~', $href, $match)) {
        $lat = (float) $match[1];
        $lng = (float) $match[2];
    }
    if ($lat === null) {
        $queryParams = [];
        if (!empty($url['query'])) {
            parse_str($url['query'], $queryParams);
        }
        foreach (['q', 'query', 'destination', 'center', 'll', 'daddr'] as $key) {
            if (!array_key_exists($key, $queryParams)) {
                continue;
            }
            $value = $queryParams[$key];
            if (is_array($value)) {
                $value = $value[0] ?? '';
            }
            if (!is_string($value) || $value === '') {
                continue;
            }
            if (preg_match('~^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)~', $value, $coordMatch)) {
                $lat = (float) $coordMatch[1];
                $lng = (float) $coordMatch[2];
                break;
            }
            if (!$name && $key !== 'center' && $key !== 'll') {
                $name = trim($value);
            }
        }
    }
    return ['name' => $name, 'lat' => $lat, 'lng' => $lng];
}

function clean_name_segment(string $segment): ?string
{
    $decoded = rawurldecode(str_replace('+', ' ', $segment));
    $decoded = trim($decoded);
    if ($decoded === '') {
        return null;
    }
    if (preg_match('~^ChIJ[\w-]+$~', $decoded)) {
        return null;
    }
    if (!str_contains($decoded, ' ') && preg_match('~^[A-Za-z0-9_-]{22,}$~', $decoded)) {
        return null;
    }
    return $decoded;
}

function parse_google_maps_html(string $html): array
{
    $cleaned = str_replace(['\\u003d', '\\u0026', '\\/'], ['=', '&', '/'], $html);
    $name = null;
    $ogTitle = null;
    if (preg_match('~<meta[^>]+(?:property|name)="og:title"[^>]+content="([^"]+)"~i', $cleaned, $match)) {
        $ogTitle = $match[1];
    } elseif (preg_match('~<meta[^>]+content="([^"]+)"[^>]+(?:property|name)="og:title"~i', $cleaned, $match)) {
        $ogTitle = $match[1];
    }
    if ($ogTitle !== null) {
        $decoded = html_entity_decode($ogTitle, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $cleanedName = preg_replace('~\s*[-–·]\s*Google\s*Maps.*$~i', '', $decoded);
        $name = trim((string) $cleanedName) ?: null;
    }
    if (!$name && preg_match('~<title>([^<]+)</title>~i', $cleaned, $match)) {
        $decoded = html_entity_decode($match[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $cleanedName = preg_replace('~\s*[-–·]\s*Google\s*Maps.*$~i', '', $decoded);
        $name = trim((string) $cleanedName) ?: null;
    }
    if ($name && preg_match('~^Google\s*Maps$~i', $name)) {
        $name = null;
    }

    $lat = null;
    $lng = null;
    if (preg_match('~!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)~', $cleaned, $match)) {
        $lat = (float) $match[1];
        $lng = (float) $match[2];
    }
    if ($lat === null && preg_match('~@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)~', $cleaned, $match)) {
        $lat = (float) $match[1];
        $lng = (float) $match[2];
    }
    return ['name' => $name, 'lat' => $lat, 'lng' => $lng];
}

function google_place_meta(string $href): ?array
{
    $parts = parse_url($href);
    if (!$parts || empty($parts['scheme']) || empty($parts['host'])) {
        return null;
    }
    $query = [];
    if (!empty($parts['query'])) {
        parse_str($parts['query'], $query);
    }
    if (!isset($query['hl'])) {
        $query['hl'] = 'en';
    }
    if (!isset($query['gl'])) {
        $query['gl'] = 'us';
    }
    $pageUrl = $parts['scheme'] . '://' . $parts['host'];
    if (isset($parts['port'])) {
        $pageUrl .= ':' . $parts['port'];
    }
    $pageUrl .= $parts['path'] ?? '';
    $queryString = http_build_query($query, '', '&', PHP_QUERY_RFC3986);
    if ($queryString !== '') {
        $pageUrl .= '?' . $queryString;
    }
    if (isset($parts['fragment'])) {
        $pageUrl .= '#' . $parts['fragment'];
    }

    $html = fetch_google_text($pageUrl);
    if ($html === null) {
        return null;
    }
    if (!preg_match('~<link[^>]+href="([^"]*/maps/preview/place\?[^"]+)"~i', $html, $match)) {
        return null;
    }
    $link = html_entity_decode($match[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $previewUrl = resolve_url($link, $pageUrl);
    if ($previewUrl === null) {
        return null;
    }
    $raw = fetch_google_text($previewUrl);
    if ($raw === null) {
        return null;
    }
    if (str_starts_with($raw, ")]}'")) {
        $newline = strpos($raw, "\n");
        $raw = $newline !== false ? substr($raw, $newline + 1) : ltrim(substr($raw, 4));
    }
    $data = json_decode($raw, true);
    $place = is_array($data) && isset($data[6]) && is_array($data[6]) ? $data[6] : null;
    if (!$place) {
        return null;
    }

    $website = null;
    $websiteRaw = $place[7][0] ?? null;
    if (is_string($websiteRaw) && preg_match('~^https?://~i', trim($websiteRaw))) {
        $website = trim($websiteRaw);
    }
    $address = null;
    foreach ([$place[39] ?? null, $place[18] ?? null] as $candidate) {
        if (is_string($candidate) && trim($candidate) !== '') {
            $address = trim($candidate);
            break;
        }
    }
    $image = google_place_photo($place);
    if ($website === null && $address === null && $image === null) {
        return null;
    }
    return ['website' => $website, 'address' => $address, 'image' => $image];
}

function fetch_google_text(string $url): ?string
{
    $res = http_request($url, [
        'user_agent' => DESKTOP_UA,
        'accept' => 'text/html,application/xhtml+xml,application/json',
        'accept_language' => 'en-US,en;q=0.9',
        'headers' => ['Cookie: ' . GOOGLE_CONSENT_COOKIE],
        'follow' => true,
        'timeout_ms' => TIMEOUT_MS,
    ]);
    if ($res === null || $res['status'] < 200 || $res['status'] >= 300) {
        return null;
    }
    $length = (int) ($res['headers']['content-length'] ?? 0);
    if ($length > 3000000) {
        return null;
    }
    return $res['body'];
}

function google_place_photo(array $place): ?string
{
    $urls = [];
    foreach ([51, 72, 37, 175] as $index) {
        if (array_key_exists($index, $place)) {
            collect_google_photo_urls($place[$index], $urls);
        }
    }
    foreach ($urls as $url) {
        if (str_contains($url, '/a/') || str_contains($url, 'streetviewpixels')) {
            continue;
        }
        if (preg_match('~=[^=]*$~', $url)) {
            return preg_replace('~=[^=]*$~', '=w1200-h1200-k-no', $url);
        }
        return $url . '=w1200-h1200-k-no';
    }
    return null;
}

function collect_google_photo_urls($value, array &$out): void
{
    if (is_string($value)) {
        if (preg_match('~^https://lh[0-9]+\.googleusercontent\.com/~i', $value)) {
            $out[] = $value;
        }
        return;
    }
    if (is_array($value)) {
        foreach ($value as $item) {
            collect_google_photo_urls($item, $out);
        }
    }
}

function apply_google_meta(array $place, ?array $meta): array
{
    if (!$meta) {
        return $place;
    }
    if (!empty($meta['address'])) {
        $place['address'] = $meta['address'];
    }
    if (!empty($meta['website'])) {
        $place['website'] = $meta['website'];
    }
    if (!empty($meta['image'])) {
        $place['image'] = $meta['image'];
    } elseif (empty($place['image']) && !empty($meta['website'])) {
        $image = website_image($meta['website']);
        if ($image) {
            $place['image'] = $image;
        }
    }
    return $place;
}

function search_places(string $query, int $limit = 6): array
{
    $params = http_build_query([
        'q' => $query,
        'format' => 'jsonv2',
        'addressdetails' => '1',
        'extratags' => '1',
        'limit' => (string) $limit,
        'accept-language' => 'pt',
        'viewbox' => SEARCH_VIEWBOX,
        'bounded' => '0',
    ], '', '&', PHP_QUERY_RFC3986);
    $results = nominatim_get('/search?' . $params);
    if (!is_array($results) || !array_is_list($results)) {
        return [];
    }
    $places = [];
    foreach (array_slice($results, 0, $limit) as $raw) {
        if (is_array($raw)) {
            $places[] = place_from_nominatim($raw);
        }
    }
    return $places;
}

function reverse_geocode(float $lat, float $lng): ?array
{
    $params = http_build_query([
        'lat' => (string) $lat,
        'lon' => (string) $lng,
        'format' => 'jsonv2',
        'zoom' => '18',
        'addressdetails' => '1',
        'extratags' => '1',
        'accept-language' => 'pt',
    ], '', '&', PHP_QUERY_RFC3986);
    $result = nominatim_get('/reverse?' . $params);
    if (!is_array($result) || isset($result['error'])) {
        return null;
    }
    return $result;
}

function nominatim_get(string $pathAndQuery)
{
    for ($attempt = 0; $attempt < 2; $attempt += 1) {
        $res = http_request(NOMINATIM . $pathAndQuery, [
            'user_agent' => APP_UA,
            'accept' => 'application/json',
            'accept_language' => 'pt-PT,pt;q=0.9',
            'follow' => true,
            'timeout_ms' => TIMEOUT_MS,
        ]);
        if ($res === null) {
            throw new RuntimeException('Não foi possível contactar o serviço de mapas. Verifica a ligação à internet e tenta novamente.');
        }
        if ($res['status'] === 429 && $attempt === 0) {
            usleep(1200000);
            continue;
        }
        if ($res['status'] < 200 || $res['status'] >= 300) {
            throw new RuntimeException('O serviço de mapas não respondeu como esperado. Tenta novamente dentro de momentos.');
        }
        $data = json_decode($res['body'], true);
        if ($data === null && json_last_error() !== JSON_ERROR_NONE) {
            throw new RuntimeException('O serviço de mapas não respondeu como esperado. Tenta novamente dentro de momentos.');
        }
        return $data;
    }
    throw new RuntimeException('O serviço de mapas está ocupado. Tenta novamente dentro de momentos.');
}

function place_from_coordinates(float $lat, float $lng, ?string $preferredName, ?string $sourceUrl = null): array
{
    $name = $preferredName ? trim($preferredName) : '';
    $place = null;

    if ($name !== '') {
        try {
            $results = search_places($name, 1);
            $match = $results[0] ?? null;
        } catch (Throwable $e) {
            $match = null;
        }
        if ($match && distance_meters($lat, $lng, (float) $match['lat'], (float) $match['lng']) <= 400) {
            $match['lat'] = $lat;
            $match['lng'] = $lng;
            $place = $match;
        }
    }
    if (!$place) {
        $raw = null;
        try {
            $raw = reverse_geocode($lat, $lng);
        } catch (Throwable $e) {
            $raw = null;
        }
        if ($raw) {
            if ($name !== '') {
                $address = is_array($raw['address'] ?? null) ? $raw['address'] : [];
                $city = first_non_empty(
                    $address['city'] ?? '',
                    $address['town'] ?? '',
                    $address['village'] ?? '',
                    $address['municipality'] ?? ''
                );
                if ($city !== '') {
                    try {
                        $results = search_places($name . ', ' . $city, 1);
                        $match = $results[0] ?? null;
                    } catch (Throwable $e) {
                        $match = null;
                    }
                    if ($match && distance_meters($lat, $lng, (float) $match['lat'], (float) $match['lng']) <= 400) {
                        $match['lat'] = $lat;
                        $match['lng'] = $lng;
                        $place = $match;
                    }
                }
            }
            if (!$place) {
                try {
                    $place = place_from_nominatim($raw, ['lat' => $lat, 'lng' => $lng]);
                    if ($name !== '') {
                        $place['name'] = $name;
                    }
                } catch (Throwable $e) {
                    $place = null;
                }
            }
        }
    }
    if (!$place) {
        $place = [
            'name' => $name !== '' ? $name : sprintf('%.5f, %.5f', $lat, $lng),
            'category' => 'outro',
            'location' => '',
            'city' => '',
            'address' => '',
            'lat' => $lat,
            'lng' => $lng,
            'image' => null,
            'website' => null,
            'sourceUrl' => $sourceUrl,
        ];
    }
    if ($sourceUrl) {
        $place['sourceUrl'] = $sourceUrl;
    }
    return $place;
}

function distance_meters(float $lat1, float $lng1, float $lat2, float $lng2): float
{
    $toRad = static function (float $degrees): float {
        return ($degrees * M_PI) / 180;
    };
    $dLat = $toRad($lat2 - $lat1);
    $dLng = $toRad($lng2 - $lng1);
    $a = sin($dLat / 2) ** 2 + cos($toRad($lat1)) * cos($toRad($lat2)) * sin($dLng / 2) ** 2;
    return 6371000 * 2 * atan2(sqrt($a), sqrt(1 - $a));
}

function first_non_empty(...$values): string
{
    foreach ($values as $value) {
        if (is_string($value) && $value !== '') {
            return $value;
        }
    }
    return '';
}

function place_from_nominatim(array $raw, ?array $coords = null): array
{
    $address = is_array($raw['address'] ?? null) ? $raw['address'] : [];
    $area = first_non_empty(
        $address['neighbourhood'] ?? '',
        $address['suburb'] ?? '',
        $address['quarter'] ?? '',
        $address['city_district'] ?? '',
        $address['borough'] ?? ''
    );
    $city = first_non_empty(
        $address['city'] ?? '',
        $address['town'] ?? '',
        $address['village'] ?? '',
        $address['municipality'] ?? ''
    );
    $displayName = (string) ($raw['display_name'] ?? '');
    $fallbackName = trim(explode(',', $displayName)[0] ?? '');
    $name = first_non_empty((string) ($raw['name'] ?? ''));
    if ($name === '') {
        $name = $fallbackName !== '' ? $fallbackName : 'Lugar sem nome';
    }
    $tags = is_array($raw['extratags'] ?? null) ? $raw['extratags'] : [];
    $lat = (float) ($coords['lat'] ?? $raw['lat'] ?? 0);
    $lng = (float) ($coords['lng'] ?? $raw['lon'] ?? 0);
    $image = find_image($tags, ['name' => $name, 'lat' => $lat, 'lng' => $lng]);
    return [
        'name' => $name,
        'category' => detect_category($raw),
        'location' => $area !== '' ? $area : $city,
        'city' => $city,
        'address' => $displayName,
        'lat' => $lat,
        'lng' => $lng,
        'image' => $image,
        'website' => website_from_tags($tags),
        'sourceUrl' => null,
    ];
}

function detect_category(array $raw): string
{
    $osmClass = first_non_empty((string) ($raw['category'] ?? ''), (string) ($raw['class'] ?? ''));
    $osmType = (string) ($raw['type'] ?? '');
    $tags = is_array($raw['extratags'] ?? null) ? $raw['extratags'] : [];
    if (isset(CATEGORY_RULES[$osmClass][$osmType])) {
        return CATEGORY_RULES[$osmClass][$osmType];
    }
    $tourism = $tags['tourism'] ?? null;
    if (is_string($tourism) && isset(CATEGORY_RULES['tourism'][$tourism])) {
        return CATEGORY_RULES['tourism'][$tourism];
    }
    if ($osmClass === 'natural' && isset(NATURAL_RULES[$osmType])) {
        return NATURAL_RULES[$osmType];
    }
    if ($osmClass === 'shop') {
        return 'compras';
    }
    return CATEGORY_FALLBACK[$osmClass] ?? 'outro';
}

function website_from_tags(array $tags): ?string
{
    $raw = '';
    foreach (['website', 'contact:website', 'url'] as $key) {
        $value = $tags[$key] ?? null;
        if (is_string($value) && trim($value) !== '') {
            $raw = $value;
            break;
        }
    }
    if ($raw === '') {
        return null;
    }
    $value = trim(explode(';', $raw)[0] ?? '');
    if ($value === '') {
        return null;
    }
    if (!preg_match('~^https?://~i', $value)) {
        $value = 'https://' . $value;
    }
    $parts = parse_url($value);
    if (!$parts || empty($parts['scheme']) || empty($parts['host'])) {
        return null;
    }
    $scheme = strtolower($parts['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        return null;
    }
    return $value;
}

function find_image(array $tags, array $options = []): ?string
{
    if (isset($tags['wikipedia']) && is_string($tags['wikipedia']) && trim($tags['wikipedia']) !== '') {
        $image = wikipedia_image($tags['wikipedia']);
        if ($image) {
            return $image;
        }
    }
    if (isset($tags['wikidata']) && is_string($tags['wikidata']) && trim($tags['wikidata']) !== '') {
        $image = wikidata_image($tags['wikidata']);
        if ($image) {
            return $image;
        }
    }
    if (isset($tags['wikimedia_commons']) && is_string($tags['wikimedia_commons']) && trim($tags['wikimedia_commons']) !== '') {
        $image = commons_tag_image($tags['wikimedia_commons']);
        if ($image) {
            return $image;
        }
    }
    if (isset($tags['image']) && is_string($tags['image'])) {
        $value = trim($tags['image']);
        if ($value !== '') {
            if (preg_match('~^https?://~i', $value)) {
                return $value;
            }
            $image = commons_file_url($value);
            if ($image) {
                return $image;
            }
        }
    }
    $name = $options['name'] ?? '';
    if (is_string($name) && $name !== '') {
        $image = commons_search_image($name, $options['lat'] ?? null, $options['lng'] ?? null);
        if ($image) {
            return $image;
        }
    }
    $website = website_from_tags($tags);
    if ($website) {
        $image = website_image($website);
        if ($image) {
            return $image;
        }
    }
    return null;
}

function commons_get_json($params, int $attempt = 0): ?array
{
    static $cooldownUntil = 0.0;
    if (microtime(true) * 1000 < $cooldownUntil) {
        return null;
    }
    $query = is_array($params) ? http_build_query($params, '', '&', PHP_QUERY_RFC3986) : (string) $params;
    $res = http_request(COMMONS_API . '?' . $query, [
        'user_agent' => APP_UA,
        'accept' => 'application/json',
        'follow' => true,
        'timeout_ms' => TIMEOUT_MS,
    ]);
    if ($res === null) {
        return null;
    }
    if ($res['status'] === 429) {
        $cooldownUntil = microtime(true) * 1000 + 30000;
        return null;
    }
    $data = json_decode($res['body'], true);
    $errorCode = is_array($data) ? (string) ($data['error']['code'] ?? '') : '';
    if ($errorCode !== '' && preg_match('~too-busy|ratelimit~i', $errorCode) && $attempt < 1) {
        usleep(900000);
        return commons_get_json($params, $attempt + 1);
    }
    if ($res['status'] < 200 || $res['status'] >= 300 || !is_array($data) || isset($data['error'])) {
        return null;
    }
    return $data;
}

function commons_tag_image(string $tagValue): ?string
{
    $value = trim($tagValue);
    if ($value === '') {
        return null;
    }
    if (preg_match('~^(?:File|Image):~i', $value)) {
        return commons_file_url($value);
    }
    if (preg_match('~^Category:~i', $value)) {
        $data = commons_get_json([
            'action' => 'query',
            'format' => 'json',
            'titles' => $value,
            'prop' => 'pageimages',
            'piprop' => 'thumbnail',
            'pithumbsize' => '640',
        ]);
        $pages = is_array($data['query']['pages'] ?? null) ? array_values($data['query']['pages']) : [];
        $thumb = $pages[0]['thumbnail']['source'] ?? null;
        if (is_string($thumb) && $thumb !== '') {
            return $thumb;
        }
        $list = commons_get_json([
            'action' => 'query',
            'format' => 'json',
            'list' => 'categorymembers',
            'cmtitle' => $value,
            'cmtype' => 'file',
            'cmlimit' => '1',
        ]);
        $file = $list['query']['categorymembers'][0]['title'] ?? null;
        return is_string($file) && $file !== '' ? commons_file_url($file) : null;
    }
    return commons_file_url($value);
}

function normalize_for_match(string $value): string
{
    $value = function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
    static $map = [
        'æ' => 'ae', 'ø' => 'o', 'å' => 'aa', 'ß' => 'ss',
        'á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a', 'ā' => 'a', 'ă' => 'a', 'ą' => 'a',
        'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'ē' => 'e', 'ė' => 'e', 'ę' => 'e', 'ě' => 'e',
        'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i', 'ī' => 'i', 'į' => 'i',
        'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o', 'ō' => 'o', 'ő' => 'o', 'œ' => 'oe',
        'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ū' => 'u', 'ů' => 'u', 'ű' => 'u',
        'ç' => 'c', 'ć' => 'c', 'č' => 'c', 'ñ' => 'n', 'ń' => 'n', 'ň' => 'n',
        'ý' => 'y', 'ÿ' => 'y', 'š' => 's', 'ś' => 's', 'ž' => 'z', 'ź' => 'z', 'ż' => 'z', 'ł' => 'l', 'đ' => 'd',
        'Æ' => 'ae', 'Ø' => 'o', 'Å' => 'aa', 'ẞ' => 'ss',
        'Á' => 'a', 'À' => 'a', 'Â' => 'a', 'Ã' => 'a', 'Ä' => 'a', 'É' => 'e', 'È' => 'e', 'Ê' => 'e', 'Ë' => 'e',
        'Í' => 'i', 'Ì' => 'i', 'Î' => 'i', 'Ï' => 'i', 'Ó' => 'o', 'Ò' => 'o', 'Ô' => 'o', 'Õ' => 'o', 'Ö' => 'o',
        'Ú' => 'u', 'Ù' => 'u', 'Û' => 'u', 'Ü' => 'u', 'Ç' => 'c', 'Ñ' => 'n', 'Ý' => 'y',
    ];
    $value = strtr($value, $map);
    $value = preg_replace('~[^a-z0-9]+~', ' ', $value);
    return trim((string) $value);
}

function significant_tokens(string $name): array
{
    $normalized = normalize_for_match($name);
    if ($normalized === '') {
        return [];
    }
    $stopwords = name_stopwords();
    $tokens = [];
    foreach (explode(' ', $normalized) as $token) {
        if (strlen($token) >= 2 && !isset($stopwords[$token])) {
            $tokens[] = $token;
        }
    }
    return $tokens;
}

function pick_commons_match(array $pages, array $tokens, ?float $lat, ?float $lng): ?string
{
    foreach ($pages as $page) {
        if (!is_array($page)) {
            continue;
        }
        $title = preg_replace('~^File:~i', '', (string) ($page['title'] ?? ''));
        $normalized = normalize_for_match((string) $title);
        $allMatch = true;
        foreach ($tokens as $token) {
            if (!str_contains($normalized, $token)) {
                $allMatch = false;
                break;
            }
        }
        if (!$allMatch) {
            continue;
        }
        $coord = $page['coordinates'][0] ?? null;
        if (is_array($coord) && $lat !== null && $lng !== null) {
            if (distance_meters($lat, $lng, (float) ($coord['lat'] ?? 0), (float) ($coord['lon'] ?? 0)) > 1000) {
                continue;
            }
        } elseif (!is_array($coord) && count($tokens) < 2) {
            continue;
        }
        return (string) $title;
    }
    return null;
}

function commons_search_image(string $name, ?float $lat, ?float $lng): ?string
{
    static $cache = [];
    $key = normalize_for_match($name);
    if ($key === '') {
        return null;
    }
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }
    $result = search_commons_image($name, $lat, $lng);
    if ($result) {
        $cache[$key] = $result;
    }
    return $result;
}

function search_commons_image(string $name, ?float $lat, ?float $lng): ?string
{
    $tokens = significant_tokens($name);
    if (!$tokens || strlen(implode('', $tokens)) < 4) {
        return null;
    }
    if (count($tokens) === 1 && strlen($tokens[0]) < 5) {
        return null;
    }
    $data = commons_get_json([
        'action' => 'query',
        'format' => 'json',
        'generator' => 'search',
        'gsrsearch' => trim($name),
        'gsrnamespace' => '6',
        'gsrlimit' => '8',
        'prop' => 'coordinates',
        'colimit' => 'max',
    ]);
    $pages = is_array($data['query']['pages'] ?? null) ? array_values($data['query']['pages']) : [];
    usort($pages, static function ($a, $b) {
        return ((int) ($a['index'] ?? 999)) <=> ((int) ($b['index'] ?? 999));
    });
    $title = pick_commons_match($pages, $tokens, $lat, $lng);
    if (!$title) {
        $prefix = commons_get_json([
            'action' => 'query',
            'format' => 'json',
            'list' => 'prefixsearch',
            'pssearch' => trim($name),
            'psnamespace' => '6',
            'pslimit' => '8',
        ]);
        $prefixPages = is_array($prefix['query']['prefixsearch'] ?? null) ? $prefix['query']['prefixsearch'] : [];
        $title = pick_commons_match($prefixPages, $tokens, $lat, $lng);
    }
    return $title ? commons_file_url($title) : null;
}

function website_image(string $rawUrl): ?string
{
    $page = fetch_page($rawUrl);
    if (!$page) {
        return null;
    }
    $metaImages = meta_image_candidates($page['text'], $page['url']);
    if ($metaImages) {
        return $metaImages[0];
    }
    $contentImages = content_image_candidates($page['text'], $page['url']);
    return $contentImages[0] ?? null;
}

function fetch_page(string $rawUrl): ?array
{
    $href = trim($rawUrl);
    if ($href === '') {
        return null;
    }
    if (!preg_match('~^https?://~i', $href)) {
        $href = 'https://' . $href;
    }
    $res = http_request($href, [
        'user_agent' => DESKTOP_UA,
        'accept' => 'text/html,application/xhtml+xml',
        'accept_language' => 'pt-PT,pt;q=0.9,en;q=0.8',
        'follow' => true,
        'timeout_ms' => TIMEOUT_MS,
    ]);
    if ($res === null || $res['status'] < 200 || $res['status'] >= 300) {
        return null;
    }
    $type = strtolower($res['headers']['content-type'] ?? '');
    if (!str_contains($type, 'text/html') && !str_contains($type, 'application/xhtml')) {
        return null;
    }
    $length = (float) ($res['headers']['content-length'] ?? 0);
    if ($length > 3000000) {
        return null;
    }
    return [
        'text' => substr($res['body'], 0, 800000),
        'url' => $res['url'] !== '' ? $res['url'] : $href,
    ];
}

function parse_html_attributes(string $tag): array
{
    $attrs = [];
    $pattern = '~([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'>]+))~';
    if (preg_match_all($pattern, $tag, $matches, PREG_SET_ORDER | PREG_UNMATCHED_AS_NULL)) {
        foreach ($matches as $match) {
            $name = strtolower($match[1]);
            $value = $match[2] ?? $match[3] ?? $match[4] ?? '';
            $attrs[$name] = decode_html_entities((string) $value);
        }
    }
    return $attrs;
}

function decode_html_entities(string $text): string
{
    return html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

function resolve_image_candidate(string $raw, string $baseUrl): ?string
{
    $cleaned = decode_html_entities(trim($raw));
    $cleaned = preg_replace('~^[\'"]+|[\'"]+$~', '', $cleaned);
    $cleaned = trim((string) $cleaned);
    if ($cleaned === '' || preg_match('~^data:~i', $cleaned)) {
        return null;
    }
    $href = resolve_url($cleaned, $baseUrl);
    if (!$href) {
        return null;
    }
    $parts = parse_url($href);
    if (!$parts || empty($parts['scheme']) || !in_array(strtolower($parts['scheme']), ['http', 'https'], true)) {
        return null;
    }
    if (preg_match('~\.(?:svg|gif)(?:[?#]|$)~i', $href)) {
        return null;
    }
    if (!preg_match(IMAGE_EXT_RE, $href)) {
        return null;
    }
    $pathname = $parts['path'] ?? '';
    if (preg_match(IMAGE_SKIP_RE, $pathname)) {
        return null;
    }
    if (preg_match('~(?:^|[^\d])(\d{2,5})x(\d{2,5})(?:[^\d]|$)~', $pathname, $dims)) {
        $width = (int) $dims[1];
        $height = (int) $dims[2];
        if ($width < 300 || $height < 200 || $width / $height > 2.4) {
            return null;
        }
    }
    return $href;
}

function meta_image_candidates(string $html, string $baseUrl): array
{
    $metas = [];
    if (preg_match_all('~<meta\b[^>]*>~i', $html, $matches)) {
        foreach ($matches[0] as $tag) {
            $metas[] = parse_html_attributes($tag);
        }
    }
    $dims = ['width' => 0.0, 'height' => 0.0];
    foreach ($metas as $meta) {
        $key = strtolower(first_non_empty((string) ($meta['property'] ?? ''), (string) ($meta['name'] ?? '')));
        if ($key === 'og:image:width') {
            $dims['width'] = (float) ($meta['content'] ?? 0);
        }
        if ($key === 'og:image:height') {
            $dims['height'] = (float) ($meta['content'] ?? 0);
        }
    }
    $candidates = [];
    $allowed = ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'];
    foreach ($metas as $meta) {
        $key = strtolower(first_non_empty((string) ($meta['property'] ?? ''), (string) ($meta['name'] ?? '')));
        if (!in_array($key, $allowed, true)) {
            continue;
        }
        $href = resolve_image_candidate((string) ($meta['content'] ?? ''), $baseUrl);
        if (!$href) {
            continue;
        }
        if ($dims['width'] && $dims['height']) {
            if ($dims['width'] < 300 || $dims['height'] < 200 || $dims['width'] / $dims['height'] > 2.4) {
                continue;
            }
        }
        $parts = parse_url($href);
        if ($parts && preg_match(IMAGE_SKIP_RE, $parts['path'] ?? '')) {
            continue;
        }
        if (!in_array($href, $candidates, true)) {
            $candidates[] = $href;
        }
    }
    return $candidates;
}

function pick_from_srcset(string $srcset): ?string
{
    $entries = [];
    foreach (explode(',', $srcset) as $entry) {
        $parts = preg_split('~\s+~', trim($entry));
        if (!$parts || !($parts[0] ?? '')) {
            continue;
        }
        $weightText = preg_replace('~[^\d.]~', '', $parts[1] ?? '');
        $weight = ($weightText === '' || $weightText === null) ? 0.0 : (float) $weightText;
        $entries[] = ['url' => $parts[0], 'weight' => $weight];
    }
    if (!$entries) {
        return null;
    }
    usort($entries, static function ($a, $b) {
        return $b['weight'] <=> $a['weight'];
    });
    return $entries[0]['url'];
}

function content_image_candidates(string $html, string $baseUrl): array
{
    $found = [];
    $seq = 0;
    if (preg_match_all('~<img\b[^>]*>~i', $html, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE)) {
        foreach ($matches as $match) {
            $tag = $match[0][0];
            $index = $match[0][1];
            $attrs = parse_html_attributes($tag);
            $label = ($attrs['alt'] ?? '') . ' ' . ($attrs['title'] ?? '') . ' ' . ($attrs['class'] ?? '');
            if (preg_match('~logo|icon|avatar|sprite~i', $label)) {
                continue;
            }
            $width = (float) ($attrs['width'] ?? 0);
            $height = (float) ($attrs['height'] ?? 0);
            if ($width && $width < 200) {
                continue;
            }
            if ($height && $height < 120) {
                continue;
            }
            foreach (['data-src', 'data-lazy-src', 'data-original', 'src'] as $attr) {
                $value = $attrs[$attr] ?? '';
                if ($value !== '' && !preg_match('~^data:~i', $value)) {
                    $found[] = ['index' => $index, 'seq' => $seq++, 'raw' => $value];
                    break;
                }
            }
            if (!empty($attrs['srcset'])) {
                $picked = pick_from_srcset($attrs['srcset']);
                if ($picked) {
                    $found[] = ['index' => $index, 'seq' => $seq++, 'raw' => $picked];
                }
            }
        }
    }
    if (preg_match_all('~background(?:-image)?\s*:[^;}]*url\(\s*(["\']?)([^"\')]+)\1\s*\)~i', $html, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE)) {
        foreach ($matches as $match) {
            $found[] = ['index' => $match[0][1], 'seq' => $seq++, 'raw' => $match[2][0]];
        }
    }
    usort($found, static function ($a, $b) {
        if ($a['index'] === $b['index']) {
            return $a['seq'] <=> $b['seq'];
        }
        return $a['index'] <=> $b['index'];
    });
    $candidates = [];
    foreach ($found as $item) {
        $href = resolve_image_candidate((string) $item['raw'], $baseUrl);
        if ($href && !in_array($href, $candidates, true)) {
            $candidates[] = $href;
        }
    }
    return $candidates;
}

function wikipedia_image(string $tagValue): ?string
{
    $value = trim($tagValue);
    $colon = strpos($value, ':');
    $lang = ($colon !== false && $colon > 0 && $colon <= 3) ? substr($value, 0, $colon) : 'en';
    $title = ($colon !== false && $colon > 0 && $colon <= 3) ? substr($value, $colon + 1) : $value;
    if (!preg_match('~^[a-z-]{2,3}$~i', $lang) || $title === '') {
        return null;
    }
    $url = 'https://' . $lang . '.wikipedia.org/api/rest_v1/page/summary/'
        . rawurlencode(str_replace(' ', '_', $title)) . '?redirect=true';
    $data = fetch_json($url, APP_UA);
    $thumb = $data['thumbnail']['source'] ?? null;
    if (is_string($thumb) && $thumb !== '') {
        $clean = explode('?', $thumb)[0];
        $originalWidth = (int) ($data['originalimage']['width'] ?? 0);
        return $originalWidth >= 500 ? preg_replace('~/(\d+)px-~', '/500px-', $clean, 1) : $clean;
    }
    $original = $data['originalimage']['source'] ?? null;
    return is_string($original) && $original !== '' ? explode('?', $original)[0] : null;
}

function wikidata_image(string $qid): ?string
{
    $id = trim($qid);
    if (!preg_match('~^Q\d+$~', $id)) {
        return null;
    }
    $url = 'https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=' . rawurlencode($id) . '&property=P18&format=json';
    $data = fetch_json($url, APP_UA);
    $filename = $data['claims']['P18'][0]['mainsnak']['datavalue']['value'] ?? null;
    return is_string($filename) && $filename !== '' ? commons_file_url($filename) : null;
}

function commons_file_url(string $filename): ?string
{
    $clean = preg_replace('~^(?:File|Image):~i', '', trim($filename));
    $clean = trim((string) $clean);
    if ($clean === '') {
        return null;
    }
    $clean = str_replace(' ', '_', $clean);
    return 'https://commons.wikimedia.org/wiki/Special:FilePath/' . rawurlencode($clean) . '?width=640';
}
