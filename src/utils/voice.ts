import { type PiVoiceName, api } from '../api/client';
import { getLanguageConfig } from '../constants/languages';

export const PI_VOICE_PERSONAS: Array<{ id: PiVoiceName; label: string; tone: string }> = [
  { id: 'Kore', label: 'Kore (Calm)', tone: 'Warm Indian Mentor' },
  { id: 'Zephyr', label: 'Zephyr (Bright)', tone: 'Energetic Teacher' },
  { id: 'Puck', label: 'Puck (Friendly)', tone: 'Lively Companion' },
  { id: 'Charon', label: 'Charon (Deep)', tone: 'Clear Executive' },
  { id: 'Fenrir', label: 'Fenrir (Bold)', tone: 'Crisp Narrator' },
];

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

let activeAudioElement: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let cachedVoicesPromise: Promise<SpeechSynthesisVoice[]> | null = null;
const ttsCache = new Map<string, { audioBase64: string; mimeType: string }>();
const MAX_TTS_CACHE = 25;

export function prepareSpeechText(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ')
    .replace(/\$([^$]+)\$/g, ' $1 ')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 by $2')
    .replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1')
    .replace(/\\times/g, ' times ')
    .replace(/\\div/g, ' divided by ')
    .replace(/\\pm/g, ' plus or minus ')
    .replace(/\\cdot/g, ' dot ')
    .replace(/\\leq/g, ' less than or equal to ')
    .replace(/\\geq/g, ' greater than or equal to ')
    .replace(/\\neq/g, ' not equal to ')
    .replace(/\\approx/g, ' approximately ')
    .replace(/[*_`#>~|]/g, ' ')
    .replace(/π/g, ' pi ')
    .replace(/√/g, ' square root of ')
    .replace(/²|\^2\b/g, ' square ')
    .replace(/³|\^3\b/g, ' cube ')
    .replace(/\^(\d+)/g, ' power $1 ')
    .replace(/±/g, ' plus or minus ')
    .replace(/∞/g, ' infinity ')
    .replace(/[∆Δ]/g, ' delta ')
    .replace(/θ/g, ' theta ')
    .replace(/α/g, ' alpha ')
    .replace(/β/g, ' beta ')
    .replace(/∠/g, ' angle ')
    .replace(/△/g, ' triangle ')
    .replace(/∥/g, ' parallel to ')
    .replace(/⊥/g, ' perpendicular to ')
    .replace(/→/g, ' yields ')
    .replace(/⇌/g, ' reversible reaction ')
    .replace(/×/g, ' times ')
    .replace(/÷/g, ' divided by ')
    .replace(/≠/g, ' not equal to ')
    .replace(/≤/g, ' less than or equal to ')
    .replace(/≥/g, ' greater than or equal to ')
    .replace(/≈/g, ' approximately ')
    .replace(/°/g, ' degrees ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getVoicesAsync(): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSynthesisSupported()) return Promise.resolve([]);
  const immediate = window.speechSynthesis.getVoices();
  if (immediate.length > 0) return Promise.resolve(immediate);
  if (cachedVoicesPromise) return cachedVoicesPromise;

  cachedVoicesPromise = new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(window.speechSynthesis.getVoices());
    };
    const prev = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = (ev) => {
      if (typeof prev === 'function') prev.call(window.speechSynthesis, ev);
      finish();
    };
    setTimeout(finish, 300);
  });
  return cachedVoicesPromise;
}

function pickBestVoice(voices: SpeechSynthesisVoice[], locale: string): SpeechSynthesisVoice | undefined {
  const lowerLocale = locale.toLowerCase();
  const prefix = lowerLocale.split('-')[0];
  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const vl = v.lang.toLowerCase();
    const vn = v.name.toLowerCase();
    let score = 0;
    if (vl === lowerLocale) score += 50;
    else if (vl.startsWith(prefix)) score += 30;
    else if (vl.startsWith('en-in')) score += 15;
    else return -1;

    if (/natural|neural|online/i.test(vn)) score += 25;
    if (/google/i.test(vn)) score += 20;
    if (/microsoft/i.test(vn)) score += 12;
    if (/female|heera|kalpana|swara|neerja|aditi|kavya/i.test(vn)) score += 6;
    return score;
  };

  let best: SpeechSynthesisVoice | undefined;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoice(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

export function getSpeechRecognitionCtor(): SpeechCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (activeAudioElement) {
    try {
      activeAudioElement.pause();
      activeAudioElement.src = '';
    } catch {
      // ignore
    }
    activeAudioElement = null;
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore
    }
    activeObjectUrl = null;
  }
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakBrowser(text: string, languageCode = 'hinglish', onEnded?: () => void): void {
  if (!isSpeechSynthesisSupported()) {
    onEnded?.();
    return;
  }
  const cleaned = prepareSpeechText(text).slice(0, 1200);
  if (!cleaned) {
    onEnded?.();
    return;
  }
  stopSpeaking();

  const langCfg = getLanguageConfig(languageCode);
  void getVoicesAsync().then((voices) => {
    try {
      const utter = new SpeechSynthesisUtterance(cleaned);
      const bestVoice = pickBestVoice(voices, langCfg.speechLocale);
      if (bestVoice) {
        utter.voice = bestVoice;
        utter.lang = bestVoice.lang;
      } else {
        utter.lang = langCfg.speechLocale;
      }
      utter.rate = 0.94;
      utter.pitch = 1.02;
      utter.volume = 1.0;
      if (onEnded) {
        utter.onend = () => onEnded();
        utter.onerror = () => onEnded();
      }
      window.speechSynthesis.speak(utter);
    } catch {
      onEnded?.();
    }
  });
}

export function speakHinglish(text: string): void {
  speakBrowser(text, 'hinglish');
}

function base64ToAudioBlob(base64: string, mimeType: string): Blob {
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

/**
 * Plays realistic Gemini HD TTS (gemini-3.8-flash-lite-tts) when available,
 * and seamlessly falls back to crystal-clear Web Speech Synthesis in the target language.
 */
export async function speakNatural(
  text: string,
  languageCode = 'hinglish',
  preferHd = true,
  voiceName: PiVoiceName = 'Kore',
  onEnded?: () => void,
): Promise<'hd' | 'browser'> {
  stopSpeaking();
  const cleaned = prepareSpeechText(text).slice(0, 1100);
  if (!cleaned) {
    onEnded?.();
    return 'browser';
  }

  if (preferHd) {
    try {
      const cacheKey = `${languageCode}|${voiceName}|${cleaned}`;
      let audioResult = ttsCache.get(cacheKey);
      if (audioResult) {
        // Refresh LRU order
        ttsCache.delete(cacheKey);
        ttsCache.set(cacheKey, audioResult);
      } else {
        audioResult = await api.speakText(cleaned, languageCode, voiceName);
        if (ttsCache.size >= MAX_TTS_CACHE) {
          const oldestKey = ttsCache.keys().next().value;
          if (oldestKey !== undefined) ttsCache.delete(oldestKey);
        }
        ttsCache.set(cacheKey, audioResult);
      }

      const blob = base64ToAudioBlob(audioResult.audioBase64, audioResult.mimeType);
      const objectUrl = URL.createObjectURL(blob);
      activeObjectUrl = objectUrl;

      const audio = new Audio(objectUrl);
      activeAudioElement = audio;
      audio.onended = () => {
        if (activeObjectUrl === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          activeObjectUrl = null;
        }
        if (activeAudioElement === audio) {
          activeAudioElement = null;
        }
        onEnded?.();
      };
      await audio.play();
      return 'hd';
    } catch {
      // gracefully fall back to browser neural voice
    }
  }

  speakBrowser(cleaned, languageCode, onEnded);
  return 'browser';
}

export function playWakeChime(): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
    setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch {
    // ignore audio block
  }
}

export function containsWakeWord(transcript: string): boolean {
  const lower = transcript.toLowerCase();
  return /\bhey\s*(pi|pie|pai|bye)\b/.test(lower) || transcript.includes('हे पाई') || transcript.includes('हे पी');
}

export function stripWakeWord(transcript: string): string {
  return transcript
    .replace(/\bhey\s*(pi|pie|pai|bye)\b[,:\s]*/gi, '')
    .replace(/हे\s*पाई[,:\s]*/g, '')
    .trim();
}

export type VoiceCommandAction =
  | { type: 'open_lab'; figureId: string }
  | { type: 'open_calc'; expression: string }
  | { type: 'ask_pi'; question: string };

const FIGURE_KEYWORDS: Array<{ match: RegExp; figureId: string }> = [
  { match: /\bcylinder\b|\bbelan\b/i, figureId: 'solid-cylinder' },
  { match: /\bcone\b|\bshanku\b/i, figureId: 'solid-cone' },
  { match: /\bcube\b|\bghan\b/i, figureId: 'solid-cube' },
  { match: /\bcuboid\b|\bghanabh\b/i, figureId: 'solid-cuboid' },
  { match: /\bsphere\b|\bgola\b/i, figureId: 'solid-sphere' },
  { match: /\bhemisphere\b/i, figureId: 'solid-hemisphere' },
  { match: /\bfrustum\b/i, figureId: 'solid-frustum' },
  { match: /\btriangle\b|\btribhuj\b/i, figureId: 'tri-properties' },
  { match: /\bcircle\b|\bvritt\b/i, figureId: 'circle-basic' },
  { match: /\bpyramid\b/i, figureId: 'solid-pyramid-square' },
  { match: /\bprism\b/i, figureId: 'solid-prism-triangular' },
  { match: /\btrigonometry\b|\bsin\b|\bcos\b/i, figureId: 'trig-right-triangle' },
];

export function parseVoiceCalcExpression(spoken: string): string | null {
  let s = spoken.toLowerCase().trim();
  const sqrtMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:ka|ki|of)?\s*(?:square\s*root|vargmul|sqrt)/i);
  if (sqrtMatch) {
    return `sqrt(${sqrtMatch[1]})`;
  }
  const sqrtPrefix = s.match(/(?:square\s*root|sqrt)\s*(?:of)?\s*(\d+(?:\.\d+)?)/i);
  if (sqrtPrefix) {
    return `sqrt(${sqrtPrefix[1]})`;
  }
  const cbrtMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:ka|ki|of)?\s*(?:cube\s*root|cbrt)/i);
  if (cbrtMatch) {
    return `cbrt(${cbrtMatch[1]})`;
  }
  const sqMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:ka|of)?\s*square/i);
  if (sqMatch) {
    return `${sqMatch[1]}^2`;
  }

  const hasMathWord =
    /\b(plus|minus|guna|bhag|divide|multiply|into|barabar|sin|cos|tan|log)\b|[+\-*/]/.test(s);
  if (!hasMathWord) return null;

  s = s
    .replace(/\bplus\b|\bjod\b/g, '+')
    .replace(/\bminus\b|\bghata\b/g, '-')
    .replace(/\bguna\b|\bmultiply(?:\s*by)?\b|\binto\b|\btimes\b/g, '*')
    .replace(/\bbhag\b|\bdivided?\s*by\b/g, '/')
    .replace(/\bbarabar\b|\bequals?\b/g, '')
    .replace(/\bdegree(s)?\b/g, '')
    .replace(/\b(sin|cos|tan)\s+(\d+(?:\.\d+)?)\b/g, '$1($2)')
    .replace(/\bpi\b/g, 'π')
    .replace(/[^0-9+\-*/^().πesincotaqlgrb\s]/g, '')
    .replace(/\s+/g, '');

  return s.length > 0 ? s : null;
}

export function interpretVoiceCommand(rawTranscript: string): VoiceCommandAction {
  const cleaned = stripWakeWord(rawTranscript);
  const lower = cleaned.toLowerCase();

  if (/\b(dikhao|show|open|lab|3d)\b/.test(lower)) {
    for (const item of FIGURE_KEYWORDS) {
      if (item.match.test(lower)) {
        return { type: 'open_lab', figureId: item.figureId };
      }
    }
  }

  const calcExpr = parseVoiceCalcExpression(cleaned);
  if (calcExpr) {
    return { type: 'open_calc', expression: calcExpr };
  }

  return { type: 'ask_pi', question: cleaned };
}
