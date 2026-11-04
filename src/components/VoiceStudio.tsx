import { useEffect, useRef, useState } from 'react';
import {
  AudioLines, BookmarkPlus, Check, Download, ExternalLink, LoaderCircle,
  Mic, Play, Sparkles, Square, Trash2, Upload,
} from 'lucide-react';
import { tr, type AppLanguage } from '../i18n';
import { useVoiceRecording } from '../hooks/useVoiceRecording';
import {
  cloneOwnVoice, confirmXiaoZhiVoiceSetup, createXiaoZhiVoiceSample,
  deleteVoiceClone, deleteXiaoZhiVoiceSample, downloadXiaoZhiVoiceSample,
  loadVoiceProfile, loadXiaoZhiVoiceSamples, saveVoicePreferences, synthesizeVoice,
  VoiceServiceError, type VoiceChoice, type VoiceClip, type VoiceId, type VoiceProfile,
  type XiaoZhiVoiceSample,
} from '../services/voiceStudio';
import { getCurrentUserId } from '../services/session';
import { accountRecordId, saveAccountItem } from '../services/accountSync';

const LIMIT = 600;
const voices: { id: VoiceId; en: string; zh: string }[] = [
  { id: 'ana', en: 'Doll voice · English', zh: '玩偶同款 · 英文' },
  { id: 'xiaoxiao', en: 'Gentle voice · Chinese', zh: '温柔女声 · 中文' },
  { id: 'clone', en: 'My cloned voice', zh: '我的克隆声音' },
];

function readClips(key: string): VoiceClip[] {
  try {
    const clips: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(clips)) return [];
    return clips.filter((clip): clip is VoiceClip => clip && typeof clip.id === 'string'
      && typeof clip.text === 'string' && clip.text.length <= LIMIT && typeof clip.createdAt === 'string'
      && ['ana', 'xiaoxiao', 'clone'].includes(clip.voice) && typeof clip.audio === 'string'
      && /^data:audio\/mpeg;base64,[A-Za-z0-9+/=]+$/.test(clip.audio) && clip.audio.length < 1400000).slice(0, 3);
  } catch { return []; }
}

export default function VoiceStudio({ language }: { language: AppLanguage }) {
  const userId = getCurrentUserId();
  const storageKey = `puffsqueeze_voice_studio_${userId}`;
  const recording = useVoiceRecording();
  const t = (en: string, zh: string) => tr(language, en, zh);
  const [mode, setMode] = useState<'xiaozhi' | 'tts'>('xiaozhi');
  const [voice, setVoice] = useState<VoiceId>(language === 'zh' ? 'xiaoxiao' : 'ana');
  const [recordLanguage, setRecordLanguage] = useState(language === 'zh' ? 'zh-CN' : 'en-US');
  const [generated, setGenerated] = useState<VoiceClip | null>(null);
  const [clips, setClips] = useState(() => readClips(storageKey));
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<VoiceProfile | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [cloneName, setCloneName] = useState(language === 'zh' ? '我的声音' : 'My voice');
  const [cloneConsent, setCloneConsent] = useState(false);
  const [aiVoice, setAiVoice] = useState<VoiceChoice>('clone');
  const [interactionVoice, setInteractionVoice] = useState<VoiceChoice>('off');
  const [samples, setSamples] = useState<XiaoZhiVoiceSample[]>([]);
  const [samplesBusy, setSamplesBusy] = useState(false);
  const [sampleName, setSampleName] = useState(language === 'zh' ? '我的声音' : 'My voice');
  const [sampleConsent, setSampleConsent] = useState(false);
  const [officialNames, setOfficialNames] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const requestRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const originalPlayer = useRef<HTMLAudioElement | null>(null);
  const resultPlayer = useRef<HTMLAudioElement | null>(null);
  const active = recording.phase !== 'idle';
  const saved = generated && clips.some(clip => clip.id === generated.id);
  const text = recording.transcript.trim();
  const currentResult = generated?.text === text && generated.voice === voice;
  const sampleScript = recordLanguage === 'zh-CN'
    ? '你好，很高兴认识你。这是一段记录我自己声音的录音。我会用自然、放松的语气说话，像平时和朋友聊天一样。今天天气不错，希望你也有一个轻松愉快的一天。'
    : 'Hello, it is lovely to meet you. This recording captures my natural voice. I am speaking calmly and comfortably, just as I would when talking with a friend. I hope you have a gentle and happy day.';
  const button = 'inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary';

  const refreshSamples = async (signal?: AbortSignal) => {
    const next = await loadXiaoZhiVoiceSamples(signal);
    setSamples(next);
    setOfficialNames(Object.fromEntries(next.map(item => [item.id, item.official_voice_name || item.name])));
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadVoiceProfile(controller.signal).then(next => {
      setProfile(next);
      if (next) {
        setCloneName(next.display_name); setAiVoice(next.ai_voice); setInteractionVoice(next.interaction_voice);
      }
    }).catch(() => undefined);
    void refreshSamples(controller.signal).catch(() => undefined);
    return () => { controller.abort(); requestRef.current?.abort(); };
  }, []);

  const notice = ({
    secure_context: t('Open this page on HTTPS or localhost to use the microphone.', '请用 HTTPS 或 localhost 打开网页，才能使用麦克风。'),
    recorder_unsupported: t('This browser cannot record audio. Try Chrome or Edge.', '此浏览器不支持录音，请使用 Chrome 或 Edge。'),
    mic_denied: t('Microphone access was denied. Allow it in the address bar, then try again.', '麦克风权限未开启，请在地址栏允许使用后重试。'),
    transcription_unavailable: t('Whisper could not recognize this recording. You can retry or type the words.', 'Whisper 暂时无法识别，可以重试或手动填写文字。'),
    transcription_timeout: t('Recognition timed out. The recording is preserved; try again.', '识别请求超时，录音已保留，请重新识别。'),
    network_unavailable: t('The recording could not reach the server. Check the connection and retry.', '录音没有成功发送到服务器，请检查网络后重试。'),
    login_required: t('Your login expired. Sign in again.', '登录状态已失效，请重新登录。'),
    transcription_not_configured: t('The server Whisper model is not configured.', '服务器尚未配置 Whisper 语音识别模型。'),
    recording_storage_unavailable: t('Recognition may have succeeded, but cloud storage failed.', '语音可能已识别，但录音无法保存到云数据库。'),
    no_transcript: t('No words were recognized. The original recording is still available.', '没有识别到文字，原始录音仍然保留。'),
    recording_failed: t('Recording failed. Check the file or microphone and try again.', '录音未成功，请检查文件或麦克风后重试。'),
  } as Record<string, string>)[recording.notice];

  const pauseOtherAudio = (playing: HTMLAudioElement) => {
    if (recording.phase === 'recording') { playing.pause(); return; }
    document.querySelectorAll<HTMLAudioElement>('[data-voice-studio-audio]').forEach(audio => { if (audio !== playing) audio.pause(); });
  };

  const startRecording = () => {
    document.querySelectorAll<HTMLAudioElement>('[data-voice-studio-audio]').forEach(audio => audio.pause());
    setGenerated(null); setError(''); void recording.start(recordLanguage);
  };

  const importRecording = async (file?: File) => {
    if (!file) return;
    setError('');
    if (!file.type.startsWith('audio/') || file.size > 8 * 1024 * 1024) {
      setError(t('Choose an audio file smaller than 8 MB.', '请选择小于 8 MB 的音频文件。'));
      return;
    }
    await recording.importAudio(file, recordLanguage, file.size <= 2 * 1024 * 1024);
  };

  const createSample = async () => {
    if (!recording.audioBlob || !sampleConsent || samplesBusy || samples.length >= 3) return;
    const controller = new AbortController(); requestRef.current = controller;
    setSamplesBusy(true); setError('');
    try {
      await createXiaoZhiVoiceSample({
        audio: recording.audioBlob, name: sampleName.trim() || t('My voice', '我的声音'),
        referenceText: recording.transcript.trim(), language: recordLanguage === 'zh-CN' ? 'zh' : 'en',
        consent: true, signal: controller.signal,
      });
      await refreshSamples(controller.signal);
      setSampleConsent(false);
    } catch (problem) {
      const code = problem instanceof VoiceServiceError ? problem.code : 'profile_unavailable';
      const messages: Record<string, string> = {
        sample_too_short: t('The sample must be at least 6 seconds.', '声音样本至少需要 6 秒。'),
        sample_too_long: t('The sample must be no longer than 32 seconds.', '声音样本不能超过 32 秒。'),
        sample_too_quiet: t('The recording is too quiet. Move closer to the microphone.', '录音声音太小，请靠近麦克风后重试。'),
        profile_limit: t('You can keep up to three samples. Delete one first.', '最多保存 3 个样本，请先删除一个。'),
        audio_decode_failed: t('This audio format could not be decoded.', '无法读取这个音频格式，请换一个文件。'),
      };
      setError(messages[code] || t('The voice sample could not be prepared. Please retry.', '暂时无法准备声音样本，请重试。'));
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setSamplesBusy(false);
    }
  };

  const downloadSample = async (sample: XiaoZhiVoiceSample, play = false) => {
    setSamplesBusy(true); setError('');
    try {
      const blob = await downloadXiaoZhiVoiceSample(sample.id);
      const url = URL.createObjectURL(blob);
      if (play) {
        const player = new Audio(url);
        player.addEventListener('ended', () => URL.revokeObjectURL(url), { once: true });
        await player.play();
      } else {
        const anchor = document.createElement('a');
        anchor.href = url; anchor.download = `PuffSqueeze-${sample.name}.wav`; anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch { setError(t('The private sample could not be loaded.', '暂时无法读取声音样本，请重试。')); }
    finally { setSamplesBusy(false); }
  };

  const removeSample = async (sample: XiaoZhiVoiceSample) => {
    if (!window.confirm(t(`Delete “${sample.name}”?`, `确定删除“${sample.name}”吗？`))) return;
    setSamplesBusy(true); setError('');
    try { await deleteXiaoZhiVoiceSample(sample.id); await refreshSamples(); }
    catch { setError(t('Could not delete the sample.', '暂时无法删除声音样本。')); }
    finally { setSamplesBusy(false); }
  };

  const confirmOfficial = async (sample: XiaoZhiVoiceSample) => {
    const label = (officialNames[sample.id] || '').trim();
    if (!label) { setError(t('Enter the voice name used in XiaoZhi.', '请填写在小智控制台使用的音色名称。')); return; }
    setSamplesBusy(true); setError('');
    try { await confirmXiaoZhiVoiceSetup(sample.id, label); await refreshSamples(); }
    catch { setError(t('Could not save the XiaoZhi setup status.', '暂时无法保存小智设置状态。')); }
    finally { setSamplesBusy(false); }
  };

  const createClone = async () => {
    if (!recording.recordingId || !cloneConsent || profileBusy) return;
    const controller = new AbortController(); requestRef.current = controller;
    setProfileBusy(true); setError('');
    try {
      const next = await cloneOwnVoice(recording.recordingId, cloneName.trim() || 'My voice', true, controller.signal);
      setProfile(next); setVoice('clone'); setAiVoice(next.ai_voice); setInteractionVoice(next.interaction_voice); setCloneConsent(false);
    } catch (problem) {
      if (problem instanceof VoiceServiceError && problem.code === 'clone_not_configured') setError(t('Application voice cloning needs an ElevenLabs key on the server.', '应用内声音克隆需要在服务器配置 ElevenLabs 密钥。'));
      else setError(t('Application voice cloning failed. Try a clear 10–30 second recording.', '应用内声音克隆失败，请使用清晰的 10–30 秒录音重试。'));
    } finally { if (requestRef.current === controller) requestRef.current = null; setProfileBusy(false); }
  };

  const savePreferences = async () => {
    if (!profile || profileBusy) return;
    setProfileBusy(true); setError('');
    try { setProfile(await saveVoicePreferences(aiVoice, interactionVoice)); }
    catch { setError(t('Could not save voice preferences.', '暂时无法保存声音设置。')); }
    finally { setProfileBusy(false); }
  };

  const removeClone = async () => {
    if (!profile || profileBusy || !window.confirm(t('Delete your application voice clone?', '确定删除应用内的克隆声音吗？'))) return;
    setProfileBusy(true); setError('');
    try { await deleteVoiceClone(); setProfile(null); setVoice(language === 'zh' ? 'xiaoxiao' : 'ana'); }
    catch { setError(t('Could not delete the cloned voice.', '暂时无法删除克隆声音。')); }
    finally { setProfileBusy(false); }
  };

  const generate = async () => {
    if (!text || active || busy) return;
    originalPlayer.current?.pause(); resultPlayer.current?.pause();
    const controller = new AbortController(); requestRef.current = controller;
    const deadline = setTimeout(() => controller.abort(), 45000);
    setBusy(true); setError('');
    try {
      const audio = await synthesizeVoice(text, voice, controller.signal);
      if (!controller.signal.aborted) setGenerated({ id: accountRecordId(), text, voice, audio, createdAt: new Date().toISOString() });
    } catch (problem) {
      if (controller.signal.aborted) setError(t('Generation stopped. You can try again.', '转换已停止，可以重试。'));
      else if (problem instanceof VoiceServiceError && problem.code === 'voice_not_configured') setError(t('The voice service is not configured.', '当前服务器还未配置语音合成服务。'));
      else if (problem instanceof VoiceServiceError && problem.code === 'voice_busy') setError(t('Wait a few seconds and try again.', '请等几秒后再转换。'));
      else setError(t('AI voice generation failed.', 'AI 语音生成失败，请检查网络后重试。'));
    } finally {
      clearTimeout(deadline);
      if (requestRef.current === controller) { requestRef.current = null; setBusy(false); }
    }
  };

  const persist = (next: VoiceClip[]) => {
    if (JSON.stringify(next).length > 1800000) { setError(t('Your voice collection is full.', '语音收藏已满，请先删除一段。')); return; }
    try { saveAccountItem(storageKey, JSON.stringify(next), userId); setClips(next); setError(''); }
    catch { setError(t('Could not save. Download the audio instead.', '暂时无法保存，可以先下载音频。')); }
  };

  const recordingControls = <>
    <div className="flex flex-wrap items-center gap-3">
      {recording.phase === 'recording' ? <button type="button" onClick={recording.finish} className={`${button} bg-rose-600 text-white hover:bg-rose-700`}><Square size={15} fill="currentColor" />{t('Stop recording', '结束录音')}</button>
        : active ? <button type="button" onClick={recording.finish} className={`${button} bg-primary/10 text-primary`}><LoaderCircle size={15} className="animate-spin" />{recording.phase === 'finishing' ? t('Transcribing… · Cancel', '正在识别… · 取消') : t('Cancel', '取消')}</button>
        : <button type="button" disabled={busy || samplesBusy} onClick={startRecording} className={`${button} bg-primary text-on-primary hover:opacity-90`}><Mic size={16} />{recording.originalUrl ? t('Record again', '重新录音') : t('Start recording', '开始录音')}</button>}
      <button type="button" disabled={active || busy || samplesBusy} onClick={() => fileInputRef.current?.click()} className={`${button} border border-primary/15 bg-white/75 text-primary hover:bg-white`}><Upload size={15} />{t('Upload audio', '上传录音')}</button>
      <input ref={fileInputRef} type="file" accept="audio/*" className="sr-only" onChange={event => { void importRecording(event.target.files?.[0]); event.currentTarget.value = ''; }} />
      <span className="text-xs text-on-surface-variant tabular-nums">00:{String(recording.seconds).padStart(2, '0')} / 00:30</span>
    </div>
    {recording.originalUrl && <div className="mt-4"><audio ref={originalPlayer} data-voice-studio-audio controls src={recording.originalUrl} onPlay={event => pauseOtherAudio(event.currentTarget)} className="w-full h-10" aria-label={t('Original recording', '原声录音')} /></div>}
    {notice && <p className="mt-3 text-xs leading-relaxed text-amber-800" role="status">{notice}</p>}
    {recording.originalUrl && !recording.transcript.trim() && recording.phase === 'idle' && recording.audioBlob && recording.audioBlob.size <= 2 * 1024 * 1024 && <button type="button" onClick={() => void recording.retry()} className={`${button} mt-3 border border-primary/20 bg-white/80 text-primary`}><Sparkles size={14} />{t('Retry recognition', '重新识别')}</button>}
  </>;

  return <section aria-labelledby="voice-studio-title" className="space-y-4">
    <div className="grid grid-cols-2 rounded-full border border-white/80 bg-white/55 p-1.5 editorial-shadow">
      <button type="button" aria-pressed={mode === 'xiaozhi'} onClick={() => { setMode('xiaozhi'); setError(''); }} className={`rounded-full px-3 py-3 text-xs sm:text-sm font-semibold transition-all ${mode === 'xiaozhi' ? 'bg-primary text-on-primary shadow-md' : 'text-on-surface-variant hover:bg-white/60'}`}>{t('Clone my voice · XiaoZhi', '克隆我的声音 · 用于小智')}</button>
      <button type="button" aria-pressed={mode === 'tts'} onClick={() => { setMode('tts'); setError(''); }} className={`rounded-full px-3 py-3 text-xs sm:text-sm font-semibold transition-all ${mode === 'tts' ? 'bg-primary text-on-primary shadow-md' : 'text-on-surface-variant hover:bg-white/60'}`}>{t('Ready-made AI voices', '现成 AI 音色朗读')}</button>
    </div>

    {mode === 'xiaozhi' ? <div className="glass-card rounded-[2rem] p-5 sm:p-7 editorial-shadow border border-white/80 space-y-6">
      <div className="flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-container/70 text-primary"><Mic size={25} /></span>
        <div><h3 id="voice-studio-title" className="font-serif text-2xl sm:text-3xl text-on-surface">{t('Let XiaoZhi speak with my voice', '让小智用我的声音说话')}</h3><p className="mt-2 text-xs sm:text-sm leading-relaxed text-on-surface-variant">{t('Record and save your own sample here, then finish cloning in the official XiaoZhi console.', '在这里录制并保存自己的声音样本，再到小智官方控制台完成声音复刻并选择音色。')}</p></div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-[10px] sm:text-xs text-on-surface-variant">
        {[t('1 · Record sample', '1 · 录制样本'), t('2 · Clone in XiaoZhi', '2 · 在小智复刻'), t('3 · Assign voice', '3 · 设置角色音色')].map(step => <span key={step} className="rounded-full border border-primary/10 bg-white/55 px-2 py-3">{step}</span>)}
      </div>
      <div className="rounded-3xl border border-primary/10 bg-white/65 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-semibold text-on-surface">{t('Record your own voice', '录下自己的声音')}</h4><select aria-label={t('Spoken language', '录音语言')} value={recordLanguage} disabled={active || samplesBusy} onChange={event => setRecordLanguage(event.target.value)} className="rounded-full border border-primary/15 bg-white px-4 py-2 text-xs text-on-surface"><option value="zh-CN">中文</option><option value="en-US">English</option></select></div>
        <p className="text-xs text-on-surface-variant">{t('Speak naturally in a quiet place for about 15–25 seconds, or read the text below.', '在安静环境中自然说话约 15～25 秒，可按下面的内容朗读。')}</p>
        <div className="rounded-2xl bg-primary-container/20 px-4 py-4 text-sm leading-7 text-on-surface">{sampleScript}</div>
        {recordingControls}
        <label className="block text-xs font-semibold text-on-surface"><span className="mb-2 block">{t('Sample name', '样本名称')}</span><input value={sampleName} maxLength={80} disabled={samplesBusy} onChange={event => setSampleName(event.target.value)} className="w-full rounded-2xl border border-primary/15 bg-white/80 px-4 py-3 text-sm font-normal text-on-surface" /></label>
        <label className="block text-xs text-on-surface-variant"><span className="mb-2 block">{t('Recognized text (optional and editable)', '识别文字（可修改，选填）')}</span><textarea value={recording.transcript} maxLength={LIMIT} disabled={active || samplesBusy} onChange={event => recording.setTranscript(event.target.value)} rows={3} placeholder={t('Text is only for checking; the original sample can be saved without it.', '识别文字仅供核对；没有文字也可以保存原声样本。')} className="w-full resize-y rounded-2xl border border-primary/15 bg-white/80 p-4 text-sm text-on-surface placeholder:text-on-surface-variant/55" /></label>
        <label className="flex items-start gap-2 text-[11px] leading-relaxed text-on-surface-variant"><input type="checkbox" checked={sampleConsent} onChange={event => setSampleConsent(event.target.checked)} className="mt-0.5" /><span>{t('I confirm this is my own voice and consent to storing this private sample in my account.', '我确认这是我本人的声音，并同意将该私密样本保存到我的账号。')}</span></label>
        <button type="button" disabled={!recording.audioBlob || !sampleConsent || active || samplesBusy || samples.length >= 3} onClick={() => void createSample()} className={`${button} bg-primary text-on-primary`}><AudioLines size={16} />{samplesBusy ? t('Preparing…', '正在准备…') : t('Prepare XiaoZhi clone sample', '准备小智复刻样本')}</button>
        <p className="text-[10px] leading-relaxed text-on-surface-variant">{t('The WAV sample is stored privately in your account. Download it and upload it manually in the official XiaoZhi console.', '声音样本将私密保存到当前账号。准备完成后，请下载 WAV 并在小智官方控制台手动上传复刻。')}</p>
      </div>
      {error && <p className="text-xs leading-relaxed text-red-700" role="alert">{error}</p>}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3"><h4 className="text-sm font-semibold text-on-surface">{t('My voice samples', '我的声音样本')} · {samples.length}/3</h4><a href="https://xiaozhi.me/console/" target="_blank" rel="noreferrer" className={`${button} bg-white/70 text-primary`}><ExternalLink size={14} />{t('Open XiaoZhi console', '打开小智控制台')}</a></div>
        {samples.length === 0 ? <p className="text-xs text-on-surface-variant">{t('No samples yet. Record or upload one above.', '还没有声音样本，请先录制或上传。')}</p> : samples.map(sample => <div key={sample.id} className="rounded-2xl border border-primary/10 bg-white/65 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-on-surface">{sample.name}</p><p className="mt-1 text-[10px] text-on-surface-variant">{Number(sample.duration_seconds).toFixed(1)}s · {sample.language === 'zh' ? '中文' : 'English'} · {sample.state === 'user_confirmed' ? t('Assigned in XiaoZhi', '已在小智设置') : t('Sample ready', '样本已就绪')}</p></div><button type="button" disabled={samplesBusy} onClick={() => void removeSample(sample)} aria-label={t('Delete sample', '删除样本')} className="p-2 text-on-surface-variant hover:text-red-700"><Trash2 size={16} /></button></div>
          {sample.reference_text && <p className="text-xs leading-relaxed text-on-surface-variant">{sample.reference_text}</p>}
          <div className="flex flex-wrap gap-2"><button type="button" disabled={samplesBusy} onClick={() => void downloadSample(sample, true)} className={`${button} bg-white/80 text-primary`}><Play size={14} />{t('Listen', '试听')}</button><button type="button" disabled={samplesBusy} onClick={() => void downloadSample(sample)} className={`${button} bg-white/80 text-primary`}><Download size={14} />{t('Download WAV', '下载 WAV')}</button></div>
          <div className="flex flex-col sm:flex-row gap-2"><input value={officialNames[sample.id] || ''} onChange={event => setOfficialNames(previous => ({ ...previous, [sample.id]: event.target.value }))} maxLength={80} placeholder={t('Voice name in XiaoZhi', '小智控制台中的音色名称')} className="min-w-0 flex-1 rounded-full border border-primary/15 bg-white px-4 py-2 text-xs text-on-surface" /><button type="button" disabled={samplesBusy} onClick={() => void confirmOfficial(sample)} className={`${button} bg-primary/10 text-primary`}><Check size={14} />{t('Mark as assigned', '标记为已设置')}</button></div>
        </div>)}
      </div>
      <details className="rounded-2xl border border-primary/10 bg-white/40 p-4">
        <summary className="cursor-pointer text-xs font-semibold text-on-surface">{t('Optional: use my voice inside this app (ElevenLabs)', '可选：在本应用中使用我的声音（ElevenLabs）')}</summary>
        <div className="mt-4 space-y-3">{!profile ? <><label className="block text-xs text-on-surface-variant"><span className="mb-1.5 block">{t('Voice name', '声音名称')}</span><input value={cloneName} maxLength={80} onChange={event => setCloneName(event.target.value)} className="w-full rounded-xl border border-primary/15 bg-white px-3 py-2 text-on-surface" /></label><label className="flex items-start gap-2 text-[11px] text-on-surface-variant"><input type="checkbox" checked={cloneConsent} onChange={event => setCloneConsent(event.target.checked)} /><span>{t('I consent to creating a private application voice from my own recording.', '我同意使用本人的录音创建应用内私有声音。')}</span></label><button type="button" disabled={!recording.recordingId || !cloneConsent || profileBusy} onClick={() => void createClone()} className={`${button} bg-primary text-on-primary`}><Sparkles size={15} />{t('Create application voice', '创建应用内声音')}</button></> : <><p className="text-xs font-semibold text-primary"><Check size={14} className="mr-1 inline" />{t(`Voice ready: ${profile.display_name}`, `声音已就绪：${profile.display_name}`)}</p><div className="grid sm:grid-cols-2 gap-3"><label className="text-xs text-on-surface-variant">{t('AI replies', 'AI 回复声音')}<select value={aiVoice} onChange={event => setAiVoice(event.target.value as VoiceChoice)} className="mt-1.5 w-full rounded-xl border border-primary/15 bg-white px-3 py-2"><option value="clone">{t('My voice', '我的声音')}</option><option value="ana">Ana</option><option value="xiaoxiao">晓晓</option><option value="off">{t('Off', '关闭')}</option></select></label><label className="text-xs text-on-surface-variant">{t('Interactions', '互动声音')}<select value={interactionVoice} onChange={event => setInteractionVoice(event.target.value as VoiceChoice)} className="mt-1.5 w-full rounded-xl border border-primary/15 bg-white px-3 py-2"><option value="clone">{t('My voice', '我的声音')}</option><option value="ana">Ana</option><option value="xiaoxiao">晓晓</option><option value="off">{t('Off', '关闭')}</option></select></label></div><div className="flex flex-wrap gap-2"><button type="button" disabled={profileBusy} onClick={() => void savePreferences()} className={`${button} bg-primary text-on-primary`}><Check size={14} />{t('Save settings', '保存设置')}</button><button type="button" disabled={profileBusy} onClick={() => void removeClone()} className={`${button} text-red-700`}><Trash2 size={14} />{t('Delete application voice', '删除应用内声音')}</button></div></>}</div>
      </details>
    </div> : <div className="glass-card rounded-[2rem] p-5 sm:p-7 editorial-shadow border border-white/80 space-y-5">
      <div className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-container/70 text-primary"><AudioLines size={23} /></span><div><p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-secondary">{t('A softer way to hear your words', '让你的话，多一点温柔')}</p><h3 className="mt-1 font-serif text-2xl text-on-surface">{t('AI voice reading', '现成 AI 音色朗读')}</h3><p className="mt-2 text-xs sm:text-sm text-on-surface-variant">{t('Record or type your words, then hear them in a gentle AI voice.', '录下或输入想说的话，再用温柔的 AI 音色听一遍。')}</p></div></div>
      <div className="rounded-3xl border border-primary/10 bg-white/65 p-4 sm:p-5 space-y-4"><div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold text-on-surface">{t('01 · Record or upload', '01 · 录音或上传')}</span><select aria-label={t('Spoken language', '录音语言')} value={recordLanguage} disabled={active || busy} onChange={event => { setRecordLanguage(event.target.value); setVoice(event.target.value === 'zh-CN' ? 'xiaoxiao' : 'ana'); }} className="rounded-full border border-primary/15 bg-white px-4 py-2 text-xs"><option value="zh-CN">中文</option><option value="en-US">English</option></select></div><div className="flex h-12 items-center justify-center gap-[5px] text-primary/50" aria-hidden="true">{[10,18,13,26,20,32,16,38,25,44,28,36,18,30,22,34,14,24,12,18,10].map((height,index) => <span key={index} className={`w-[4px] rounded-full bg-current ${recording.phase === 'recording' ? 'animate-pulse text-rose-400' : ''}`} style={{ height }} />)}</div>{recordingControls}</div>
      <div className="space-y-3"><label htmlFor="voice-transcript" className="block text-xs font-semibold text-on-surface">{t('02 · Confirm text and choose a voice', '02 · 确认文字，选择音色')}</label><textarea id="voice-transcript" value={recording.transcript} maxLength={LIMIT} disabled={active || busy} onChange={event => recording.setTranscript(event.target.value)} rows={4} placeholder={t('Recognized words appear here. You can also type or edit them.', '录音识别的文字会显示在这里，也可以直接输入或修改。')} className="w-full resize-y rounded-2xl border border-primary/15 bg-white/75 p-4 text-sm text-on-surface placeholder:text-on-surface-variant/55" /><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap gap-2">{voices.filter(choice => choice.id !== 'clone' || profile).map(choice => <button key={choice.id} type="button" aria-pressed={voice === choice.id} disabled={active || busy} onClick={() => setVoice(choice.id)} className={`rounded-full border px-3 py-2 text-xs ${voice === choice.id ? 'border-primary/40 bg-primary/10 font-semibold text-primary' : 'border-primary/10 bg-white/60 text-on-surface-variant'}`}>{tr(language, choice.en, choice.zh)}</button>)}</div><span className="text-[10px] text-on-surface-variant">{recording.transcript.length}/{LIMIT}</span></div><div className="flex flex-wrap gap-2"><button type="button" disabled={!text || active || busy} onClick={() => void generate()} className={`${button} bg-primary text-on-primary`}>{busy ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />}{busy ? t('Creating…', '正在生成…') : t('Convert to AI voice', '转换为 AI 声音')}</button>{(text || recording.originalUrl || generated) && <button type="button" disabled={active || busy} onClick={() => { recording.clear(); setGenerated(null); setError(''); }} className={`${button} text-on-surface-variant`}><Trash2 size={14} />{t('Clear', '清空')}</button>}</div></div>
      {error && <p className="text-xs leading-relaxed text-red-700" role="alert">{error}</p>}
      {generated && <div className="rounded-3xl border border-primary/15 bg-primary-container/35 p-4 space-y-3"><p className="text-xs font-semibold text-primary">{t('Your AI voice is ready', 'AI 语音已生成')}{!currentResult && <span className="ml-2 font-normal text-on-surface-variant">{t('Previous version', '上一版内容')}</span>}</p><p className="text-xs leading-relaxed text-on-surface-variant">{generated.text}</p><audio key={generated.id} ref={resultPlayer} data-voice-studio-audio controls src={generated.audio} onPlay={event => pauseOtherAudio(event.currentTarget)} className="h-10 w-full" /><div className="flex flex-wrap gap-2"><a className={`${button} bg-white/70 text-primary`} href={generated.audio} download={`PuffSqueeze-voice-${generated.id.slice(0,8)}.mp3`}><Download size={14} />{t('Download MP3', '下载 MP3')}</a><button type="button" disabled={!!saved} onClick={() => persist([generated, ...clips].slice(0,3))} className={`${button} text-primary`}>{saved ? <Check size={14} /> : <BookmarkPlus size={14} />}{saved ? t('Saved', '已保存') : t('Save', '保存')}</button></div></div>}
      {clips.length > 0 && <details><summary className="cursor-pointer text-xs font-semibold text-on-surface">{t('My generated voices', '我的生成语音')} · {clips.length}/3</summary><div className="mt-3 space-y-3">{clips.map(clip => <div key={clip.id} className="rounded-2xl border border-primary/10 bg-white/70 p-3"><div className="flex items-start justify-between gap-3"><p className="text-xs leading-relaxed text-on-surface">{clip.text}</p><button type="button" onClick={() => persist(clips.filter(item => item.id !== clip.id))} className="p-2 text-on-surface-variant hover:text-red-700"><Trash2 size={15} /></button></div><audio data-voice-studio-audio controls preload="none" src={clip.audio} onPlay={event => pauseOtherAudio(event.currentTarget)} className="mt-2 h-10 w-full" /></div>)}</div></details>}
    </div>}
  </section>;
}
