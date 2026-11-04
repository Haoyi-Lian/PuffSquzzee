"""Transcribe a short private upload with a preinstalled faster-whisper model."""
import json
import os
from pathlib import Path
import sys

from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio


def main() -> None:
    request = json.loads(sys.stdin.buffer.read(16384).decode("utf-8"))
    language = request.get("language")
    audio_path = Path(str(request.get("audio", "")))
    model_path = Path(str(request.get("model", "")))
    if language not in ("en", "zh"):
        raise ValueError("Unsupported language")
    if not audio_path.is_file():
        raise RuntimeError("audio_decode_failed")
    if not model_path.is_dir() or not (model_path / "model.bin").is_file():
        raise RuntimeError("model_load_failed")

    try:
        audio = decode_audio(str(audio_path), sampling_rate=16000)
    except Exception as error:
        raise RuntimeError("audio_decode_failed") from error
    if len(audio) > 32 * 16000:
        raise ValueError("Recording too long")

    try:
        model = WhisperModel(
            str(model_path),
            device="cpu",
            compute_type="int8",
            cpu_threads=max(1, min(4, os.cpu_count() or 1)),
            local_files_only=True,
        )
        segments, _ = model.transcribe(
            audio,
            language=language,
            beam_size=3,
            vad_filter=True,
            condition_on_previous_text=False,
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()[:600]
    except RuntimeError:
        raise
    except Exception as error:
        raise RuntimeError("model_load_failed") from error
    sys.stdout.buffer.write(json.dumps({"text": text}, ensure_ascii=False).encode("utf-8"))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        token = str(error)
        if token not in {"audio_decode_failed", "model_load_failed", "asr_dependency_error"}:
            token = type(error).__name__
        print(token, file=sys.stderr)
        sys.exit(1)
