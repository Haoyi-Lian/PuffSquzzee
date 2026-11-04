<?php
declare(strict_types=1);

require_once __DIR__ . '/gemini_http.php';
require_once __DIR__ . '/voice_service.php';

/** Transcribe an already validated upload with the server's local Whisper model. */
function whisperTranscribeFile(string $audioPath, string $language, int $userId): string
{
    $model = trim((string)envValue('VOICE_WHISPER_MODEL', ''));
    if ($model === '' || !is_dir($model) || !is_file($model . '/model.bin')) {
        throw new RuntimeException('transcription_not_configured');
    }

    $result = runVoiceWorker('voice_transcribe.py', [
        'audio' => $audioPath,
        'model' => $model,
        'language' => $language,
    ], $userId, 'asr');
    if (isset($result['error'])) {
        throw new RuntimeException($result['error'] === 'voice_not_configured'
            ? 'transcription_not_configured' : 'transcription_unavailable');
    }

    $decoded = json_decode((string)($result['data'] ?? ''), true);
    $text = is_array($decoded) ? ($decoded['text'] ?? null) : null;
    if (!is_string($text)) {
        throw new RuntimeException('transcription_unavailable');
    }
    return mb_substr(trim($text), 0, 600);
}

/**
 * Whisper is the production default. Gemini can remain as an explicit fallback
 * so a missing/corrupt local model does not discard the user's recording.
 */
function transcribeAudio(string $audioPath, string $audio, string $mimeType, string $language, int $userId): string
{
    $provider = strtolower(trim((string)envValue('TRANSCRIPTION_PROVIDER', 'whisper')));
    if ($provider === 'gemini') {
        return geminiTranscribeAudio($audio, $mimeType, $language);
    }
    if ($provider !== 'whisper') {
        throw new RuntimeException('transcription_not_configured');
    }

    try {
        return whisperTranscribeFile($audioPath, $language, $userId);
    } catch (Throwable $error) {
        $fallback = strtolower(trim((string)envValue('TRANSCRIPTION_FALLBACK', 'none')));
        if ($fallback !== 'gemini' || trim((string)envValue('GEMINI_API_KEY', '')) === '') {
            throw $error;
        }
        error_log('Whisper transcription unavailable; using configured Gemini fallback.');
        return geminiTranscribeAudio($audio, $mimeType, $language);
    }
}

/**
 * Transcribe a short browser recording through Gemini without storing it.
 * The caller has already authenticated the user and validated the file signature.
 */
function geminiTranscribeAudio(string $audio, string $mimeType, string $language): string
{
    $apiKey = (string)envValue('GEMINI_API_KEY', '');
    if ($apiKey === '') {
        throw new RuntimeException('transcription_not_configured');
    }

    $languageHint = $language === 'zh'
        ? 'The expected language is Simplified Chinese, but preserve any English words that are actually spoken.'
        : 'The expected language is English, but preserve any Chinese words that are actually spoken.';
    $prompt = implode("\n", [
        'Transcribe the spoken words in this short recording.',
        $languageHint,
        'Return only the transcript as plain text.',
        'Do not add a summary, timestamps, speaker labels, quotation marks, markdown, or commentary.',
        'If there is no intelligible speech, return an empty string.',
    ]);

    $payload = [
        'contents' => [[
            'role' => 'user',
            'parts' => [
                ['text' => $prompt],
                ['inline_data' => [
                    'mime_type' => $mimeType,
                    'data' => base64_encode($audio),
                ]],
            ],
        ]],
        'generation_config' => [
            'temperature' => 0,
            'max_output_tokens' => 1024,
        ],
    ];

    try {
        $json = geminiGenerateContent($payload, [
            geminiModel('GEMINI_TRANSCRIBE_MODEL', 'gemini-3.8-flash'),
            geminiModel('GEMINI_TRANSCRIBE_FALLBACK_MODEL', 'gemini-3.6-flash'),
        ], 'transcription');
    } catch (Throwable $e) {
        throw new RuntimeException($e->getMessage() === 'gemini_not_configured'
            ? 'transcription_not_configured' : 'transcription_unavailable');
    }
    $text = $json['candidates'][0]['content']['parts'][0]['text'] ?? null;
    if (!is_string($text)) {
        throw new RuntimeException('transcription_unavailable');
    }

    $text = trim(str_replace(["```text", "```", "\r\n", "\r"], ['', '', "\n", "\n"], $text));
    if (strlen($text) >= 2 && (($text[0] === '"' && substr($text, -1) === '"')
        || ($text[0] === "'" && substr($text, -1) === "'"))) {
        $text = trim(substr($text, 1, -1));
    }
    return mb_substr($text, 0, 600);
}

