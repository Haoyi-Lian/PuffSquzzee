import { API_BASE } from './apiBase';
import { apiFetch } from './apiFetch';

export type VoiceId = 'ana' | 'xiaoxiao' | 'clone';
export type VoiceChoice = VoiceId | 'off';
export type VoiceClip = { id: string; text: string; voice: VoiceId; audio: string; createdAt: string };
export type VoiceProfile = {
  display_name: string;
  ai_voice: VoiceChoice;
  interaction_voice: VoiceChoice;
  created_at: string;
  updated_at: string;
};
export type XiaoZhiVoiceSample = {
  id: string;
  name: string;
  reference_text: string;
  language: 'en' | 'zh';
  duration_seconds: string | number;
  state: 'sample_ready' | 'user_confirmed';
  official_voice_name: string;
  created_at: string;
};
export class VoiceServiceError extends Error {
  constructor(public code: string, public status = 0) { super(code); }
}

let configuredPlayer: HTMLAudioElement | null = null;

export async function synthesizeVoice(text: string, voice: VoiceId | 'auto', signal: AbortSignal, purpose: 'studio' | 'ai' | 'interaction' = 'studio'): Promise<string> {
  const response = await apiFetch(`${API_BASE}/api/voice/synthesize`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, purpose }), signal,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) throw new VoiceServiceError(json?.code ?? 'voice_unavailable');
  if (typeof json.data?.audio_base64 !== 'string' || json.data.audio_base64.length > 1400000 || json.data.mime_type !== 'audio/mpeg') {
    throw new VoiceServiceError('voice_unavailable');
  }
  return `data:audio/mpeg;base64,${json.data.audio_base64}`;
}

export async function transcribeRecording(audio: Blob, language: string, signal: AbortSignal): Promise<{ text: string; recordingId: number }> {
  const form = new FormData();
  const extension = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : audio.type.includes('wav') ? 'wav' : 'webm';
  form.append('audio', audio, `recording.${extension}`);
  form.append('language', language.startsWith('zh') ? 'zh' : 'en');
  let response: Response;
  try {
    response = await apiFetch(`${API_BASE}/api/voice/transcribe`, {
      method: 'POST', headers: { Accept: 'application/json' }, body: form, signal, cache: 'no-store',
    });
  } catch (error) {
    if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new VoiceServiceError('transcription_timeout');
    }
    throw new VoiceServiceError('network_unavailable');
  }
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success || typeof json.data?.text !== 'string') {
    const code = response.status === 401 ? 'login_required'
      : response.status === 502 ? 'transcription_unavailable'
      : response.status === 503 ? 'recording_storage_unavailable'
      : json?.code ?? 'voice_unavailable';
    throw new VoiceServiceError(code, response.status);
  }
  return { text: json.data.text.slice(0, 600), recordingId: Number(json.data.recording_id) || 0 };
}

export async function loadVoiceProfile(signal?: AbortSignal): Promise<VoiceProfile | null> {
  const response = await apiFetch(`${API_BASE}/api/voice/profile`, { signal });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) throw new VoiceServiceError(json?.code ?? 'voice_unavailable');
  return json.data?.profile ?? null;
}

export async function cloneOwnVoice(recordingId: number, name: string, consent: boolean, signal: AbortSignal): Promise<VoiceProfile> {
  const response = await apiFetch(`${API_BASE}/api/voice/clone`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ recording_id: recordingId, name, consent }),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success || !json.data?.profile) throw new VoiceServiceError(json?.code ?? 'clone_unavailable');
  return json.data.profile as VoiceProfile;
}

export async function saveVoicePreferences(aiVoice: VoiceChoice, interactionVoice: VoiceChoice): Promise<VoiceProfile> {
  const response = await apiFetch(`${API_BASE}/api/voice/profile`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ai_voice: aiVoice, interaction_voice: interactionVoice }),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success || !json.data?.profile) throw new VoiceServiceError(json?.code ?? 'voice_unavailable');
  return json.data.profile as VoiceProfile;
}

export async function deleteVoiceClone(): Promise<void> {
  const response = await apiFetch(`${API_BASE}/api/voice/profile`, { method: 'DELETE' });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) throw new VoiceServiceError(json?.code ?? 'voice_unavailable');
}

export async function loadXiaoZhiVoiceSamples(signal?: AbortSignal): Promise<XiaoZhiVoiceSample[]> {
  const response = await apiFetch(`${API_BASE}/api/voice/profiles`, { signal, cache: 'no-store' });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success || !Array.isArray(json.data?.profiles)) {
    throw new VoiceServiceError(json?.code ?? 'profile_unavailable', response.status);
  }
  return json.data.profiles as XiaoZhiVoiceSample[];
}

export async function createXiaoZhiVoiceSample(input: {
  audio: Blob;
  name: string;
  referenceText: string;
  language: 'en' | 'zh';
  consent: boolean;
  signal?: AbortSignal;
}): Promise<void> {
  const form = new FormData();
  const extension = input.audio.type.includes('mp4') ? 'm4a' : input.audio.type.includes('ogg') ? 'ogg'
    : input.audio.type.includes('wav') ? 'wav' : 'webm';
  form.append('action', 'create');
  form.append('audio', input.audio, `xiaozhi-sample.${extension}`);
  form.append('name', input.name);
  form.append('reference_text', input.referenceText);
  form.append('language', input.language);
  form.append('consent', input.consent ? '1' : '0');
  const response = await apiFetch(`${API_BASE}/api/voice/profiles`, {
    method: 'POST', body: form, signal: input.signal, cache: 'no-store',
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) throw new VoiceServiceError(json?.code ?? 'profile_unavailable', response.status);
}

export async function downloadXiaoZhiVoiceSample(id: string): Promise<Blob> {
  const response = await apiFetch(`${API_BASE}/api/voice/profiles?audio=1&id=${encodeURIComponent(id)}`, { cache: 'no-store' });
  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new VoiceServiceError(json?.code ?? 'profile_unavailable', response.status);
  }
  const audio = await response.blob();
  if (audio.type !== 'audio/wav' || audio.size < 100) throw new VoiceServiceError('profile_unavailable');
  return audio;
}

async function updateXiaoZhiVoiceSample(body: Record<string, string>): Promise<void> {
  const response = await apiFetch(`${API_BASE}/api/voice/profiles`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) throw new VoiceServiceError(json?.code ?? 'profile_unavailable', response.status);
}

export async function deleteXiaoZhiVoiceSample(id: string): Promise<void> {
  await updateXiaoZhiVoiceSample({ action: 'delete', id });
}

export async function confirmXiaoZhiVoiceSetup(id: string, officialVoiceName: string): Promise<void> {
  await updateXiaoZhiVoiceSample({ action: 'confirm_official_setup', id, official_voice_name: officialVoiceName });
}

export async function playConfiguredVoice(text: string, purpose: 'ai' | 'interaction', signal?: AbortSignal): Promise<HTMLAudioElement | null> {
  const controller = signal ? null : new AbortController();
  const audioData = await synthesizeVoice(text.slice(0, 600), 'auto', signal ?? controller!.signal, purpose);
  configuredPlayer?.pause();
  const player = new Audio(audioData);
  configuredPlayer = player;
  player.addEventListener('ended', () => { if (configuredPlayer === player) configuredPlayer = null; }, { once: true });
  await player.play();
  return player;
}
