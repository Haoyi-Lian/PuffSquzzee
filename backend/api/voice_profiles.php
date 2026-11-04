<?php
declare(strict_types=1);

require_once __DIR__ . '/../services/auth_service.php';
require_once __DIR__ . '/../services/voice_service.php';

applyCors();
if (!in_array($_SERVER['REQUEST_METHOD'] ?? '', ['GET', 'POST'], true)) requireMethod('POST');
$userId = authenticatedUserId();
$pdo = db();
$table = tableName('puffsqueeze_xiaozhi_voice_samples');

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
        if (($_GET['audio'] ?? '') === '1') {
            $id = (string)($_GET['id'] ?? '');
            if (!preg_match('/^[a-f0-9]{32}$/', $id)) {
                jsonResponse(['success' => false, 'code' => 'invalid_sample'], 422);
            }
            $statement = $pdo->prepare("SELECT audio_wav FROM {$table} WHERE id=? AND user_id=?");
            $statement->execute([$id, $userId]);
            $audio = $statement->fetchColumn();
            if (!is_string($audio)) jsonResponse(['success' => false, 'code' => 'sample_not_found'], 404);
            header('Content-Type: audio/wav');
            header('Content-Disposition: attachment; filename="PuffSqueeze-XiaoZhi-' . $id . '.wav"');
            header('Cache-Control: private, no-store');
            header('X-Content-Type-Options: nosniff');
            header('Content-Length: ' . strlen($audio));
            echo $audio;
            exit;
        }
        $statement = $pdo->prepare("SELECT id,name,reference_text,language,duration_seconds,state,official_voice_name,created_at FROM {$table} WHERE user_id=? ORDER BY created_at DESC,id DESC");
        $statement->execute([$userId]);
        jsonResponse(['success' => true, 'data' => ['profiles' => $statement->fetchAll()]]);
    }

    $body = isset($_POST['action']) ? $_POST : getJsonBody();
    $action = (string)($body['action'] ?? '');
    if ($action === 'create') {
        if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 8 * 1024 * 1024) {
            jsonResponse(['success' => false, 'code' => 'sample_too_large'], 413);
        }
        $name = trim((string)($body['name'] ?? ''));
        $referenceText = trim((string)($body['reference_text'] ?? ''));
        $language = (string)($body['language'] ?? 'zh');
        $consent = (string)($body['consent'] ?? '') === '1';
        $upload = $_FILES['audio'] ?? null;
        if (!$consent) jsonResponse(['success' => false, 'code' => 'consent_required'], 422);
        if ($name === '' || mb_strlen($name) > 80 || mb_strlen($referenceText) > 600
            || !in_array($language, ['zh', 'en'], true) || !is_array($upload)
            || ($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK
            || !is_string($upload['tmp_name'] ?? null) || !is_uploaded_file($upload['tmp_name'])
            || ($upload['size'] ?? 0) < 100 || ($upload['size'] ?? 0) > 8 * 1024 * 1024) {
            jsonResponse(['success' => false, 'code' => 'invalid_audio'], 422);
        }
        $result = runVoiceWorker('voice_prepare_sample.py', ['audio' => $upload['tmp_name']], $userId, 'reference');
        if (isset($result['error'])) {
            $status = $result['error'] === 'voice_busy' ? 429 : 422;
            jsonResponse(['success' => false, 'code' => $result['error']], $status);
        }
        $audio = (string)($result['data'] ?? '');
        if (substr($audio, 0, 4) !== 'RIFF' || substr($audio, 8, 4) !== 'WAVE') {
            jsonResponse(['success' => false, 'code' => 'audio_decode_failed'], 422);
        }
        $duration = round((strlen($audio) - 44) / 32000, 2);
        $pdo->beginTransaction();
        $users = tableName('puffsqueeze_users');
        $owner = $pdo->prepare("SELECT id FROM {$users} WHERE id=? FOR UPDATE");
        $owner->execute([$userId]);
        $count = $pdo->prepare("SELECT COUNT(*) FROM {$table} WHERE user_id=?");
        $count->execute([$userId]);
        if ((int)$count->fetchColumn() >= 3) {
            $pdo->rollBack();
            jsonResponse(['success' => false, 'code' => 'profile_limit'], 409);
        }
        $id = bin2hex(random_bytes(16));
        $statement = $pdo->prepare("INSERT INTO {$table} (id,user_id,name,reference_text,language,audio_wav,duration_seconds,consent_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,NOW(),NOW(),NOW())");
        $statement->execute([$id, $userId, $name, $referenceText, $language, $audio, $duration]);
        $pdo->commit();
        jsonResponse(['success' => true, 'data' => ['id' => $id, 'state' => 'sample_ready']]);
    }

    $id = (string)($body['id'] ?? '');
    if (!preg_match('/^[a-f0-9]{32}$/', $id)) {
        jsonResponse(['success' => false, 'code' => 'invalid_sample'], 422);
    }
    if ($action === 'delete') {
        $statement = $pdo->prepare("DELETE FROM {$table} WHERE id=? AND user_id=?");
        $statement->execute([$id, $userId]);
    } elseif ($action === 'confirm_official_setup') {
        $label = trim((string)($body['official_voice_name'] ?? ''));
        if ($label === '' || mb_strlen($label) > 80) {
            jsonResponse(['success' => false, 'code' => 'invalid_sample'], 422);
        }
        $statement = $pdo->prepare("UPDATE {$table} SET state='user_confirmed',official_voice_name=?,updated_at=NOW() WHERE id=? AND user_id=?");
        $statement->execute([$label, $id, $userId]);
    } else {
        jsonResponse(['success' => false, 'code' => 'invalid_sample'], 422);
    }
    jsonResponse(['success' => true]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('XiaoZhi voice sample operation failed: ' . get_class($error));
    jsonResponse(['success' => false, 'code' => 'profile_unavailable', 'message' => 'Voice sample operation unavailable.'], 500);
}
