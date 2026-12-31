export type NotificationSoundType = 'incoming' | 'received';

const STORAGE_KEY_ENABLED = 'gm_notif_sound_enabled';
const STORAGE_KEY_INCOMING = 'gm_notif_audio_incoming';
const STORAGE_KEY_RECEIVED = 'gm_notif_audio_received';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockNotificationAudio(): void {
  try {
    getAudioContext();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  } catch (e) {}
}

export function isNotificationSoundEnabled(): boolean {
  try {
    const val = localStorage.getItem(STORAGE_KEY_ENABLED);
    return val === null ? true : val === 'true';
  } catch (e) {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY_ENABLED, String(enabled));
  } catch (e) {}
}

export function getCustomNotificationAudio(type: NotificationSoundType): string | null {
  try {
    const key = type === 'incoming' ? STORAGE_KEY_INCOMING : STORAGE_KEY_RECEIVED;
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

export function setCustomNotificationAudio(type: NotificationSoundType, dataUrl: string | null): void {
  try {
    const key = type === 'incoming' ? STORAGE_KEY_INCOMING : STORAGE_KEY_RECEIVED;
    if (dataUrl) {
      localStorage.setItem(key, dataUrl);
    } else {
      localStorage.removeItem(key);
    }
  } catch (e) {}
}

function playBellChime(type: NotificationSoundType): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes =
    type === 'incoming'
      ? [
          { freq: 1046.5, start: 0, dur: 0.16 }, // C6
          { freq: 1318.51, start: 0.13, dur: 0.24 }, // E6
          { freq: 1567.98, start: 0.26, dur: 0.35 } // G6
        ]
      : [
          { freq: 783.99, start: 0, dur: 0.14 }, // G5
          { freq: 1046.5, start: 0.12, dur: 0.2 }, // C6
          { freq: 1318.51, start: 0.24, dur: 0.36 } // E6
        ];

  notes.forEach((n) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.freq, now + n.start);

    gain.gain.setValueAtTime(0.001, now + n.start);
    gain.gain.exponentialRampToValueAtTime(0.22, now + n.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + n.start);
    osc.stop(now + n.start + n.dur + 0.02);
  });
}

function speakIndonesian(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'id-ID';
    utterance.rate = 1.02;
    utterance.pitch = 1.08;
    utterance.volume = 1;

    const voices = window.speechSynthesis.getVoices();
    const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
    if (idVoice) {
      utterance.voice = idVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch (e) {}
}

export function playNotificationSound(type: NotificationSoundType, forcePlay = false): void {
  if (!forcePlay && !isNotificationSoundEnabled()) return;

  const customUrl = getCustomNotificationAudio(type);
  if (customUrl) {
    try {
      const audio = new Audio(customUrl);
      audio.volume = 1;
      audio.play().catch(() => {
        playBellChime(type);
        setTimeout(() => {
          speakIndonesian(type === 'incoming' ? 'Ada barang masuk' : 'Sudah diterima');
        }, 380);
      });
      return;
    } catch (e) {}
  }

  playBellChime(type);
  setTimeout(() => {
    speakIndonesian(type === 'incoming' ? 'Ada barang masuk' : 'Sudah diterima');
  }, 380);
}
