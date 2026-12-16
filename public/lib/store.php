<?php
if (!defined('HOLIDAY_APP')) {
    exit;
}

function state_prefix(): string
{
    return "<?php exit; ?>\n";
}

function state_file_path(): string
{
    $env = getenv('HOLIDAY_STATE_FILE');
    if (is_string($env) && $env !== '') {
        return $env;
    }
    return __DIR__ . '/../data/holiday.php';
}

function seed_file_path(): string
{
    return dirname(__DIR__, 2) . '/data/holiday.json';
}

function empty_data(): array
{
    return ['places' => [], 'itinerary' => []];
}

function parse_state_raw(string $raw): array
{
    if (str_starts_with($raw, '<?php')) {
        $newline = strpos($raw, "\n");
        $raw = $newline === false ? '' : substr($raw, $newline + 1);
    }
    if (trim($raw) === '') {
        return empty_data();
    }
    $parsed = json_decode($raw, true);
    if (!is_array($parsed)) {
        throw new RuntimeException('Invalid state data');
    }
    return [
        'places' => array_values(is_array($parsed['places'] ?? null) ? $parsed['places'] : []),
        'itinerary' => array_values(is_array($parsed['itinerary'] ?? null) ? $parsed['itinerary'] : []),
    ];
}

function read_data(): array
{
    $file = state_file_path();
    if (!is_file($file)) {
        $seed = seed_file_path();
        if (!is_file($seed)) {
            return empty_data();
        }
        $raw = @file_get_contents($seed);
        if ($raw === false) {
            return empty_data();
        }
        return parse_state_raw($raw);
    }
    $raw = @file_get_contents($file);
    if ($raw === false) {
        throw new RuntimeException('Failed to read state data');
    }
    return parse_state_raw($raw);
}

function write_data(array $data): void
{
    $file = state_file_path();
    $dir = dirname($file);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('Failed to create data directory');
    }
    $normalized = [
        'places' => array_values(is_array($data['places'] ?? null) ? $data['places'] : []),
        'itinerary' => array_values(is_array($data['itinerary'] ?? null) ? $data['itinerary'] : []),
    ];
    $json = json_encode($normalized, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        throw new RuntimeException('Failed to encode state data');
    }
    $tmp = $file . '.tmp';
    $content = state_prefix() . $json . "\n";
    if (@file_put_contents($tmp, $content, LOCK_EX) === false) {
        throw new RuntimeException('Failed to write state data');
    }
    if (!@rename($tmp, $file)) {
        @unlink($tmp);
        throw new RuntimeException('Failed to replace state data');
    }
}

function mutate_data(callable $change)
{
    $data = read_data();
    $result = $change($data);
    write_data($data);
    return $result;
}
