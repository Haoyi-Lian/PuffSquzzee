# Home AI voice studio

The Home page records up to 30 seconds through `MediaRecorder`. The authenticated
`/api/voice/transcribe` endpoint validates the browser audio and sends it inline
to a private Whisper worker in the PHP container. After recognition succeeds, the recording and
transcript are saved in TiDB under the authenticated account. The user can
correct the returned transcript, choose a voice, and then request
`/api/voice/synthesize` to get a downloadable MP3.

## Whisper transcription on Render

The Docker image includes `faster-whisper` and the multilingual tiny model. No
external transcription key is required. These defaults are baked into the image:

```dotenv
TRANSCRIPTION_PROVIDER=whisper
VOICE_PYTHON=/usr/bin/python3
VOICE_WHISPER_MODEL=/opt/whisper/tiny
VOICE_WORKER_TIMEOUT_SECONDS=70
```

The default `TRANSCRIPTION_FALLBACK=none` keeps recognition inside the backend
container. Setting it to `gemini` enables the existing Gemini recognizer as an
optional fallback when `GEMINI_API_KEY` is configured. Chat, report and
suggestion endpoints still use Gemini independently.

Supported browser containers are WebM/Opus, OGG, M4A/MP4 audio and WAV. The
server determines the MIME type from the file signature instead of trusting the
browser-provided filename or content type.

## Neural speech synthesis and personal cloning

Speech synthesis is separate from recognition. It uses Microsoft Edge online
neural TTS through `edge-tts`: `en-US-AnaNeural` and
`zh-CN-XiaoxiaoNeural`. Install the optional worker locally with:

```powershell
python -m venv .voice-venv
.voice-venv/Scripts/python.exe -m pip install -r backend/requirements-voice.txt
```

Then set the absolute Python path in `backend/.env`:

```dotenv
VOICE_PYTHON=E:/path/to/project/.voice-venv/Scripts/python.exe
```

The Render Docker image installs this worker and sets `VOICE_PYTHON`. Speech
recognition and neural synthesis both run through isolated Python workers.

Personal voice cloning is optional and uses ElevenLabs Instant Voice Cloning.
Keep `ELEVENLABS_API_KEY` only in Render and optionally set
`ELEVENLABS_TTS_MODEL=eleven_flash_v2_5`. An authenticated user must first record
a sample, confirm that it is their own voice, and explicitly consent. The backend
loads only that user's sample from TiDB and stores the resulting provider voice
ID and the separate AI/interaction voice choices in
`puffsqueeze_voice_profiles`. Users can delete their provider clone from the UI.

## Data and limits

- Authentication determines the user; the endpoint ignores caller-supplied IDs.
- Recordings are limited to 2 MB and 30 seconds in the UI.
- PHP removes its temporary upload after the request. The authenticated copy is
  stored in `puffsqueeze_voice_recordings` together with its transcript, format,
  size and SHA-256 checksum.
- Duplicate retries from the same user and audio bytes update the existing row
  instead of storing another binary copy.
- The recording is processed by Whisper inside the backend container and retained in TiDB.
- When the optional Gemini fallback is enabled, audio is sent to Gemini only if Whisper fails.
- Returned text is limited to 600 characters and can be edited before synthesis.
- Saved generated clips are account documents, limited to three clips and about
  1.8 MB of JSON.
- Microphone access requires HTTPS or localhost.
- Voice cloning should use a clear 10–30 second sample and must never be used on
  another person's voice without their permission.

Faster Whisper project:
https://github.com/SYSTRAN/faster-whisper
