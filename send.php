<?php
// Receives the site request form and forwards it to Telegram.
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

const MAX_PHOTOS = 10;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_TYPES = ['image/png' => 'png', 'image/jpeg' => 'jpg'];
const FIELD_LIMITS = ['tech' => 200, 'problem' => 3000, 'place' => 200, 'phone' => 200];
const RATE_LIMIT = 5;          // requests from one address...
const RATE_WINDOW = 10 * 60;   // ...per this many seconds

function reply(int $status, array $body): never
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

function field(string $name, bool $required): string
{
    $value = $_POST[$name] ?? '';
    if (!is_string($value) || !mb_check_encoding($value, 'UTF-8')) {
        reply(422, ['ok' => false, 'error' => "invalid_$name"]);
    }
    $value = mb_substr(trim($value), 0, FIELD_LIMITS[$name], 'UTF-8');
    if ($required && $value === '') {
        reply(422, ['ok' => false, 'error' => "missing_$name"]);
    }
    return $value;
}

function telegram(string $token, string $method, array $params): array
{
    $curl = curl_init("https://api.telegram.org/bot$token/$method");
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $params,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 35,
    ]);
    $raw = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    $data = is_string($raw) ? json_decode($raw, true) : null;
    return [
        'ok' => $status >= 200 && $status < 300 && ($data['ok'] ?? false) === true,
        'rejected' => $status === 400 && ($data['ok'] ?? null) === false,
        'message_id' => $data['result']['message_id'] ?? null,
    ];
}

// Retry as files only after Telegram explicitly rejects the photo submission.
// A timeout can mean Telegram received it but the response was lost.
function sendPhotos(string $token, array $chatParams, array $photos): bool
{
    foreach (['photo', 'document'] as $kind) {
        if (count($photos) === 1) {
            $method = $kind === 'photo' ? 'sendPhoto' : 'sendDocument';
            $photo = $photos[0];
            $result = telegram($token, $method, $chatParams + [
                $kind => new CURLFile($photo['path'], $photo['mime'], $photo['name']),
            ]);
        } else {
            $params = $chatParams;
            $media = [];
            foreach ($photos as $i => $photo) {
                $media[] = ['type' => $kind, 'media' => "attach://file$i"];
                $params["file$i"] = new CURLFile($photo['path'], $photo['mime'], $photo['name']);
            }
            $params['media'] = json_encode($media);
            $result = telegram($token, 'sendMediaGroup', $params);
        }
        if ($result['ok']) {
            return true;
        }
        if (!$result['rejected']) {
            return false;
        }
    }
    return false;
}

function rateLimited(): bool
{
    $address = $_SERVER['REMOTE_ADDR'] ?? '';
    // The public reverse proxy sets this header before forwarding to the private service.
    $publicAddress = $_SERVER['HTTP_X_FINTEC_CLIENT_IP'] ?? '';
    if (filter_var($publicAddress, FILTER_VALIDATE_IP) !== false) {
        $address = $publicAddress;
    }
    $file = sys_get_temp_dir() . '/fintec-zayavka-' . hash('sha256', __DIR__ . ':' . $address) . '.json';
    $handle = @fopen($file, 'c+');
    if ($handle === false) {
        return false;
    }
    if (!flock($handle, LOCK_EX)) {
        fclose($handle);
        return false;
    }
    $now = time();
    $times = json_decode((string) stream_get_contents($handle), true);
    $times = is_array($times) ? $times : [];
    $times = array_values(array_filter($times, fn ($t) => $t > $now - RATE_WINDOW));
    $limited = count($times) >= RATE_LIMIT;
    if (!$limited) {
        $times[] = $now;
        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, json_encode($times));
    }
    fclose($handle);
    return $limited;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    reply(405, ['ok' => false, 'error' => 'method']);
}

// PHP drops the whole body if it exceeds the configured post_max_size.
$postLimit = trim((string) ini_get('post_max_size'));
$postLimitBytes = (int) $postLimit * match (strtolower(substr($postLimit, -1))) {
    'g' => 1024 ** 3,
    'm' => 1024 ** 2,
    'k' => 1024,
    default => 1,
};
if ($postLimitBytes > 0 && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $postLimitBytes) {
    reply(413, ['ok' => false, 'error' => 'too_large']);
}

// Bots fill the hidden "website" field; pretend all went well.
if (($_POST['website'] ?? '') !== '') {
    reply(200, ['ok' => true]);
}

$tech = field('tech', true);
$problem = field('problem', true);
$place = field('place', false);
$phone = field('phone', true);

$photos = [];
$files = $_FILES['photos'] ?? null;
if ($files !== null) {
    if (!is_array($files['name']) || !array_is_list($files['name'])) {
        reply(422, ['ok' => false, 'error' => 'invalid_photos']);
    }
    if (count($files['name']) > MAX_PHOTOS) {
        reply(422, ['ok' => false, 'error' => 'too_many_photos']);
    }
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    foreach (array_keys($files['name']) as $i) {
        $error = $files['error'][$i];
        if ($error === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE || $files['size'][$i] > MAX_PHOTO_BYTES) {
            reply(422, ['ok' => false, 'error' => 'photo_size']);
        }
        if ($error !== UPLOAD_ERR_OK || !is_uploaded_file($files['tmp_name'][$i])) {
            reply(422, ['ok' => false, 'error' => 'invalid_photos']);
        }
        $mime = $finfo->file($files['tmp_name'][$i]);
        if (!isset(PHOTO_TYPES[$mime])) {
            reply(422, ['ok' => false, 'error' => 'photo_type']);
        }
        $photos[] = [
            'path' => $files['tmp_name'][$i],
            'mime' => $mime,
            'name' => 'foto-' . ($i + 1) . '.' . PHOTO_TYPES[$mime],
        ];
    }
}

$token = trim((string) getenv('FINTEC_TELEGRAM_BOT_TOKEN'));
$chatId = trim((string) getenv('FINTEC_TELEGRAM_CHAT_ID'));
if ($token === '' || $chatId === '') {
    $configFile = __DIR__ . '/config.php';
    if (is_file($configFile)) {
        $config = require $configFile;
        $token = $token ?: trim((string) ($config['bot_token'] ?? ''));
        $chatId = $chatId ?: trim((string) ($config['chat_id'] ?? ''));
    }
}
if ($token === '' || $chatId === '' || !function_exists('curl_init')) {
    reply(500, ['ok' => false, 'error' => 'not_configured']);
}

if (rateLimited()) {
    header('Retry-After: ' . RATE_WINDOW);
    reply(429, ['ok' => false, 'error' => 'rate_limit']);
}

$escape = fn (string $text) => htmlspecialchars($text, ENT_NOQUOTES, 'UTF-8');
$lines = [
    '<b>Заявка с сайта</b>',
    '',
    '<b>Техника:</b> ' . $escape($tech),
    '<b>Что случилось:</b> ' . $escape($problem),
];
if ($place !== '') {
    $lines[] = '<b>Где находится:</b> ' . $escape($place);
}
$lines[] = '<b>Контакты:</b> ' . $escape($phone);
if ($photos) {
    $lines[] = '<b>Фото:</b> ' . count($photos) . ' шт.';
}

$chatParams = ['chat_id' => $chatId];
$sent = telegram($token, 'sendMessage', $chatParams + [
    'text' => implode("\n", $lines),
    'parse_mode' => 'HTML',
]);
if (!$sent['ok']) {
    reply(502, ['ok' => false, 'error' => 'telegram']);
}
if (!$photos) {
    reply(200, ['ok' => true]);
}

if (is_int($sent['message_id'])) {
    $chatParams['reply_parameters'] = json_encode(['message_id' => $sent['message_id']]);
}
$photosDelivered = sendPhotos($token, $chatParams, $photos);
if (!$photosDelivered) {
    telegram($token, 'sendMessage', $chatParams + [
        'text' => 'Не удалось подтвердить доставку фото к заявке (' . count($photos) . ' шт.). Если фото нет в чате, попросите клиента прислать их.',
    ]);
}

reply(200, ['ok' => true, 'photos_delivered' => $photosDelivered]);
