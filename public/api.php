<?php
define('HOLIDAY_APP', true);
date_default_timezone_set('UTC');
ini_set('display_errors', '0');

require __DIR__ . '/lib/config.php';
require __DIR__ . '/lib/store.php';
require __DIR__ . '/lib/lookup.php';

class HttpError extends Exception
{
    public int $status;

    public function __construct(int $status, string $message)
    {
        parent::__construct($message);
        $this->status = $status;
    }
}

function respond_json($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function respond_error(int $status, string $message): void
{
    respond_json(['error' => $message], $status);
}

function text_slice(string $value, int $max): string
{
    if (function_exists('mb_substr')) {
        return mb_substr($value, 0, $max, 'UTF-8');
    }
    if (strlen($value) <= $max) {
        return $value;
    }
    if (preg_match_all('/./us', $value, $matches)) {
        return implode('', array_slice($matches[0], 0, $max));
    }
    return substr($value, 0, $max);
}

function clean_text($value, int $max = 300): string
{
    if (!is_string($value)) {
        return '';
    }
    return text_slice(trim($value), $max);
}

function clean_url($value): ?string
{
    if (!is_string($value)) {
        return null;
    }
    $trimmed = trim($value);
    if ($trimmed === '') {
        return null;
    }
    $parts = parse_url($trimmed);
    if (!$parts || empty($parts['scheme']) || empty($parts['host'])) {
        return null;
    }
    $scheme = strtolower($parts['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        return null;
    }
    return $trimmed;
}

function clean_category($value): string
{
    return (is_string($value) && in_array($value, category_ids(), true)) ? $value : 'outro';
}

function parse_coordinates_from_body(array $body): ?array
{
    $hasLat = array_key_exists('lat', $body);
    $hasLng = array_key_exists('lng', $body);
    if (!$hasLat && !$hasLng) {
        return null;
    }
    $latRaw = $body['lat'] ?? null;
    $lngRaw = $body['lng'] ?? null;
    $latEmpty = $latRaw === null || $latRaw === '';
    $lngEmpty = $lngRaw === null || $lngRaw === '';
    if ($latEmpty && $lngEmpty) {
        return ['lat' => null, 'lng' => null];
    }
    if ($latEmpty || $lngEmpty) {
        throw new HttpError(400, 'Indica a latitude e a longitude em conjunto.');
    }
    if (!is_numeric($latRaw) || !is_numeric($lngRaw)) {
        throw new HttpError(400, 'As coordenadas não são válidas.');
    }
    $lat = (float) $latRaw;
    $lng = (float) $lngRaw;
    if (!valid_coordinates($lat, $lng)) {
        throw new HttpError(400, 'As coordenadas não são válidas.');
    }
    return ['lat' => $lat, 'lng' => $lng];
}

function clean_time($value): string
{
    $time = clean_text($value, 5);
    if ($time === '') {
        return '';
    }
    if (!preg_match('~^([01]\d|2[0-3]):[0-5]\d$~', $time)) {
        throw new HttpError(400, 'A hora tem de estar no formato HH:MM.');
    }
    return $time;
}

function clean_day($value): string
{
    if (!is_string($value) || !in_array($value, day_ids(), true)) {
        throw new HttpError(400, 'Escolhe um dia válido das férias.');
    }
    return $value;
}

function clean_place_fields(array $body): array
{
    $place = [];
    if (array_key_exists('name', $body)) {
        $place['name'] = clean_text($body['name'], 120);
    }
    if (array_key_exists('category', $body)) {
        $place['category'] = clean_category($body['category']);
    }
    if (array_key_exists('location', $body)) {
        $place['location'] = clean_text($body['location'], 80);
    }
    if (array_key_exists('city', $body)) {
        $place['city'] = clean_text($body['city'], 80);
    }
    if (array_key_exists('address', $body)) {
        $place['address'] = clean_text($body['address'], 300);
    }
    if (array_key_exists('notes', $body)) {
        $place['notes'] = clean_text($body['notes'], 500);
    }
    if (array_key_exists('image', $body)) {
        $place['image'] = clean_url($body['image']);
    }
    if (array_key_exists('website', $body)) {
        $place['website'] = clean_url($body['website']);
    }
    if (array_key_exists('sourceUrl', $body)) {
        $place['sourceUrl'] = clean_url($body['sourceUrl']);
    }
    $coords = parse_coordinates_from_body($body);
    if ($coords !== null) {
        $place['lat'] = $coords['lat'];
        $place['lng'] = $coords['lng'];
    }
    return $place;
}

function new_id(string $prefix): string
{
    return $prefix . '_' . bin2hex(random_bytes(5));
}

function iso_now(): string
{
    return (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z');
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        throw new HttpError(400, 'Pedido inválido.');
    }
    return is_array($decoded) ? $decoded : [];
}

function route_not_found(): void
{
    respond_error(404, 'Rota não encontrada.');
}

try {
    $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    $override = isset($_GET['_method']) && is_string($_GET['_method']) ? strtoupper($_GET['_method']) : '';
    if ($method === 'POST' && ($override === 'PATCH' || $override === 'DELETE')) {
        $method = $override;
    }
    $route = isset($_GET['route']) && is_string($_GET['route']) ? $_GET['route'] : '';
    $id = isset($_GET['id']) && is_string($_GET['id']) ? $_GET['id'] : '';

    if ($route === 'holiday') {
        if ($method !== 'GET') {
            route_not_found();
        }
        $data = read_data();
        respond_json(array_merge($data, ['config' => public_config()]));
    }

    if ($route === 'resolve') {
        if ($method !== 'POST') {
            route_not_found();
        }
        $body = read_json_body();
        $input = clean_text($body['input'] ?? null, 1000);
        if ($input === '') {
            throw new HttpError(400, 'Escreve ou cola um lugar para procurar.');
        }
        try {
            $result = resolve_input($input);
        } catch (Throwable $error) {
            $message = trim($error->getMessage());
            throw new HttpError(502, $message !== '' ? $message : 'Não foi possível procurar esse lugar. Tenta novamente.');
        }
        respond_json($result);
    }

    if ($route === 'places') {
        if ($method === 'POST') {
            $body = read_json_body();
            $fields = clean_place_fields($body);
            if (empty($fields['name'])) {
                throw new HttpError(400, 'O nome do lugar é obrigatório.');
            }
            $image = $fields['image'] ?? null;
            if (!$image && !empty($fields['website'])) {
                $image = website_image($fields['website']);
            }
            $place = [
                'id' => new_id('p'),
                'name' => $fields['name'],
                'category' => $fields['category'] ?? 'outro',
                'location' => $fields['location'] ?? '',
                'city' => $fields['city'] ?? '',
                'address' => $fields['address'] ?? '',
                'lat' => $fields['lat'] ?? null,
                'lng' => $fields['lng'] ?? null,
                'image' => $image,
                'website' => $fields['website'] ?? null,
                'notes' => $fields['notes'] ?? '',
                'sourceUrl' => $fields['sourceUrl'] ?? null,
                'createdAt' => iso_now(),
            ];
            mutate_data(function (&$data) use ($place) {
                array_unshift($data['places'], $place);
            });
            respond_json($place, 201);
        }

        if (($method === 'PATCH' || $method === 'DELETE') && $id !== '') {
            if ($method === 'PATCH') {
                $body = read_json_body();
                $fields = clean_place_fields($body);
                if (array_key_exists('name', $fields) && $fields['name'] === '') {
                    throw new HttpError(400, 'O nome do lugar é obrigatório.');
                }
                $data = read_data();
                $snapshot = null;
                foreach ($data['places'] as $item) {
                    if (is_array($item) && ($item['id'] ?? null) === $id) {
                        $snapshot = $item;
                        break;
                    }
                }
                if (!$snapshot) {
                    throw new HttpError(404, 'Lugar não encontrado.');
                }
                $fetchedImage = null;
                $nextImage = array_key_exists('image', $fields) ? $fields['image'] : ($snapshot['image'] ?? null);
                $nextWebsite = array_key_exists('website', $fields) ? $fields['website'] : ($snapshot['website'] ?? null);
                if (!$nextImage && $nextWebsite && (array_key_exists('website', $fields) || array_key_exists('image', $fields))) {
                    $fetchedImage = website_image($nextWebsite);
                }
                $updated = mutate_data(function (&$data) use ($id, $fields, $fetchedImage) {
                    foreach ($data['places'] as $index => $place) {
                        if (!is_array($place) || ($place['id'] ?? null) !== $id) {
                            continue;
                        }
                        foreach ($fields as $key => $value) {
                            $place[$key] = $value;
                        }
                        if ($fetchedImage) {
                            $place['image'] = $fetchedImage;
                        }
                        $data['places'][$index] = $place;
                        return $place;
                    }
                    throw new HttpError(404, 'Lugar não encontrado.');
                });
                respond_json($updated);
            }

            mutate_data(function (&$data) use ($id) {
                $index = null;
                foreach ($data['places'] as $i => $item) {
                    if (is_array($item) && ($item['id'] ?? null) === $id) {
                        $index = $i;
                        break;
                    }
                }
                if ($index === null) {
                    throw new HttpError(404, 'Lugar não encontrado.');
                }
                array_splice($data['places'], $index, 1);
                $remaining = [];
                foreach ($data['itinerary'] as $item) {
                    if (!is_array($item) || ($item['placeId'] ?? null) !== $id) {
                        $remaining[] = $item;
                    }
                }
                $data['itinerary'] = $remaining;
            });
            respond_json(['ok' => true]);
        }

        route_not_found();
    }

    if ($route === 'itinerary') {
        if ($method === 'POST') {
            $body = read_json_body();
            $day = clean_day($body['day'] ?? null);
            $time = clean_time($body['time'] ?? null);
            $note = clean_text($body['note'] ?? null, 500);
            $item = mutate_data(function (&$data) use ($day, $time, $note, $body) {
                $entry = [
                    'id' => new_id('i'),
                    'day' => $day,
                    'time' => $time,
                    'note' => $note,
                    'placeId' => null,
                    'title' => '',
                    'createdAt' => iso_now(),
                ];
                if (!empty($body['placeId'])) {
                    $placeFound = null;
                    foreach ($data['places'] as $place) {
                        if (is_array($place) && ($place['id'] ?? null) === $body['placeId']) {
                            $placeFound = $place;
                            break;
                        }
                    }
                    if (!$placeFound) {
                        throw new HttpError(404, 'A sugestão escolhida já não existe.');
                    }
                    $entry['placeId'] = $placeFound['id'];
                } else {
                    $entry['title'] = clean_text($body['title'] ?? null, 120);
                    if ($entry['title'] === '') {
                        throw new HttpError(400, 'Dá um título à atividade ou escolhe uma sugestão.');
                    }
                }
                $data['itinerary'][] = $entry;
                return $entry;
            });
            respond_json($item, 201);
        }

        if (($method === 'PATCH' || $method === 'DELETE') && $id !== '') {
            if ($method === 'PATCH') {
                $body = read_json_body();
                $updated = mutate_data(function (&$data) use ($id, $body) {
                    foreach ($data['itinerary'] as $index => $item) {
                        if (!is_array($item) || ($item['id'] ?? null) !== $id) {
                            continue;
                        }
                        if (array_key_exists('day', $body)) {
                            $item['day'] = clean_day($body['day']);
                        }
                        if (array_key_exists('time', $body)) {
                            $item['time'] = clean_time($body['time']);
                        }
                        if (array_key_exists('note', $body)) {
                            $item['note'] = clean_text($body['note'], 500);
                        }
                        if (empty($item['placeId']) && array_key_exists('title', $body)) {
                            $title = clean_text($body['title'], 120);
                            if ($title === '') {
                                throw new HttpError(400, 'Dá um título à atividade.');
                            }
                            $item['title'] = $title;
                        }
                        $data['itinerary'][$index] = $item;
                        return $item;
                    }
                    throw new HttpError(404, 'Atividade não encontrada.');
                });
                respond_json($updated);
            }

            mutate_data(function (&$data) use ($id) {
                $index = null;
                foreach ($data['itinerary'] as $i => $item) {
                    if (is_array($item) && ($item['id'] ?? null) === $id) {
                        $index = $i;
                        break;
                    }
                }
                if ($index === null) {
                    throw new HttpError(404, 'Atividade não encontrada.');
                }
                array_splice($data['itinerary'], $index, 1);
            });
            respond_json(['ok' => true]);
        }

        route_not_found();
    }

    route_not_found();
} catch (HttpError $error) {
    respond_error($error->status, $error->getMessage());
} catch (Throwable $error) {
    error_log('Holiday app error: ' . $error->getMessage());
    respond_error(500, 'Ocorreu um erro inesperado. Tenta novamente.');
}
