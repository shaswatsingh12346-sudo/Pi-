import { GoogleGenAI, HarmBlockThreshold, HarmCategory, ThinkingLevel, Type } from '@google/genai';
import type { z } from 'zod';
import { config } from '../config.ts';
import type { GroundingSource } from '../types.ts';

export type GeminiThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export interface GeminiJsonRequest {
  systemInstruction: string;
  contents: unknown;
  responseSchema: Record<string, unknown>;
  seed?: number;
  preferFast?: boolean;
}

export interface GeminiTextRequest {
  systemInstruction: string;
  contents: unknown;
  thinkingLevel?: GeminiThinkingLevel;
  useGoogleSearch?: boolean;
}

export interface GeminiTextResult {
  text: string;
  sources: GroundingSource[];
}

export interface GeminiTextStreamChunk {
  delta?: string;
  done?: boolean;
  text?: string;
  sources?: GroundingSource[];
}

export interface GeminiSpeechRequest {
  text: string;
  voiceName?: string;
  stylePrompt?: string;
}

export interface GeminiSpeechResult {
  audioBase64: string;
  mimeType: string;
}

export interface GeminiClient {
  isAvailable(): boolean;
  generateText(req: GeminiTextRequest): Promise<string>;
  generateTextDetailed?(req: GeminiTextRequest): Promise<GeminiTextResult>;
  generateTextStream?(req: GeminiTextRequest): AsyncGenerator<GeminiTextStreamChunk>;
  generateJson<T>(req: GeminiJsonRequest, schema: z.ZodType<T>): Promise<T>;
  generateSpeech?(req: GeminiSpeechRequest): Promise<GeminiSpeechResult>;
}

export class AiServiceError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const FAST_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

const SAFETY_SETTINGS = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
];

const THINKING_MAP: Record<GeminiThinkingLevel, ThinkingLevel> = {
  LOW: ThinkingLevel.LOW,
  MEDIUM: ThinkingLevel.MEDIUM,
  HIGH: ThinkingLevel.HIGH,
  XHIGH: ThinkingLevel.XHIGH,
};

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|timeout|overloaded|high demand/i.test(msg);
}

function isAuthConfigError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|401|403/i.test(msg);
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|RESOURCE_EXHAUSTED|quota/i.test(msg);
}

function mapGeminiError(err: unknown, fallbackCode: string, fallbackMessage: string): AiServiceError {
  if (err instanceof AiServiceError) return err;
  if (isAuthConfigError(err)) {
    return new AiServiceError(
      503,
      'AI_CONFIG_ERROR',
      'AI API key valid nahi hai ya expire ho gayi hai. Admin settings check karein.',
    );
  }
  if (isQuotaError(err)) {
    return new AiServiceError(
      429,
      'AI_QUOTA',
      'Pi AI par abhi bahut zyada requests chal rahi hain. 1 minute ruk kar dubara try karo.',
    );
  }
  if (isRetryableError(err)) {
    return new AiServiceError(
      503,
      'AI_BUSY',
      'Pi AI server abhi thoda busy hai. Kripya dubara try karo.',
    );
  }
  return new AiServiceError(502, fallbackCode, fallbackMessage);
}

export function extractJsonText(raw: string): string {
  const stripped = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  try {
    JSON.parse(stripped);
    return stripped;
  } catch {
    const firstObj = stripped.indexOf('{');
    const lastObj = stripped.lastIndexOf('}');
    const firstArr = stripped.indexOf('[');
    const lastArr = stripped.lastIndexOf(']');

    const objSpan = firstObj !== -1 && lastObj > firstObj ? stripped.slice(firstObj, lastObj + 1) : '';
    const arrSpan = firstArr !== -1 && lastArr > firstArr ? stripped.slice(firstArr, lastArr + 1) : '';

    if (arrSpan && (!objSpan || firstArr < firstObj)) {
      return arrSpan;
    }
    if (objSpan) {
      return objSpan;
    }
    return stripped;
  }
}

function buildThinkingConfig(model: string, level?: GeminiThinkingLevel, forJson = false): Record<string, unknown> | undefined {
  if (forJson) {
    if (model === FAST_FALLBACK_MODEL) {
      return { thinkingLevel: ThinkingLevel.MINIMAL };
    }
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  if (!level || !THINKING_MAP[level]) return undefined;
  if (model === FAST_FALLBACK_MODEL && level === 'XHIGH') {
    return { thinkingLevel: ThinkingLevel.HIGH };
  }
  return { thinkingLevel: THINKING_MAP[level] };
}

function getCandidateModels(preferFastFirst: boolean): string[] {
  const primary = config.geminiModel;
  if (preferFastFirst) {
    return primary === FAST_FALLBACK_MODEL ? [FAST_FALLBACK_MODEL] : [FAST_FALLBACK_MODEL, primary];
  }
  return primary === FAST_FALLBACK_MODEL ? [primary] : [primary, FAST_FALLBACK_MODEL];
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Gemini request timeout')), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1, timeoutMs = 26_000): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await withTimeout(fn(), timeoutMs);
    } catch (err) {
      lastErr = err;
      if (attempt === maxRetries || !isRetryableError(err) || isQuotaError(err)) {
        break;
      }
      const backoffMs = 350 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw lastErr;
}

export function prepareTextForSpeech(raw: string): string {
  let text = raw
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

  if (text.length > 1100) {
    const cut = text.slice(0, 1100);
    const lastStop = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'), cut.lastIndexOf('।'));
    text = lastStop > 200 ? cut.slice(0, lastStop + 1) : cut;
  }
  return text.trim();
}

export function ensurePlayableWavBase64(
  audioBase64: string,
  rawMimeType?: string,
): { audioBase64: string; mimeType: string } {
  const mime = (rawMimeType || 'audio/wav').toLowerCase();
  const audioBuf = Buffer.from(audioBase64, 'base64');

  const isRiffWav = audioBuf.length >= 12 && audioBuf.subarray(0, 4).toString('ascii') === 'RIFF';
  const isEncodedContainer =
    isRiffWav || mime.includes('mpeg') || mime.includes('mp3') || mime.includes('ogg') || mime.includes('webm');

  if (isEncodedContainer) {
    return {
      audioBase64,
      mimeType: isRiffWav ? 'audio/wav' : rawMimeType || 'audio/wav',
    };
  }

  // Raw PCM / audio/l16 fallback: prepend standard 44-byte RIFF PCM WAV header (mono, 16-bit LE)
  const rateMatch = mime.match(/rate=(\d{4,6})/);
  const sampleRate = rateMatch ? Number.parseInt(rateMatch[1], 10) : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + audioBuf.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(audioBuf.length, 40);

  return {
    audioBase64: Buffer.concat([header, audioBuf]).toString('base64'),
    mimeType: 'audio/wav',
  };
}

class RealGeminiClient implements GeminiClient {
  private ai: GoogleGenAI | null = null;
  private ttsAi: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    if (!config.geminiApiKey) {
      throw new AiServiceError(503, 'AI_UNAVAILABLE', 'AI abhi available nahi hai.');
    }
    if (!this.ai) {
      this.ai = new GoogleGenAI({
        apiKey: config.geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return this.ai;
  }

  private getTtsClient(): GoogleGenAI {
    if (!config.geminiApiKey) {
      throw new AiServiceError(503, 'AI_UNAVAILABLE', 'AI Voice abhi available nahi hai.');
    }
    if (!this.ttsAi) {
      this.ttsAi = new GoogleGenAI({
        apiKey: config.geminiApiKey,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return this.ttsAi;
  }

  isAvailable(): boolean {
    return Boolean(config.geminiApiKey);
  }

  async generateTextDetailed(req: GeminiTextRequest): Promise<GeminiTextResult> {
    const ai = this.getClient();
    const models = getCandidateModels(false);
    let lastErr: unknown;

    for (const model of models) {
      const requestConfig: Record<string, unknown> = {
        systemInstruction: req.systemInstruction,
        safetySettings: SAFETY_SETTINGS,
      };
      const thinkingConfig = buildThinkingConfig(model, req.thinkingLevel, false);
      if (thinkingConfig) {
        requestConfig.thinkingConfig = thinkingConfig;
      }
      if (req.useGoogleSearch) {
        requestConfig.tools = [{ googleSearch: {} }];
      }

      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: req.contents as never,
            config: requestConfig as never,
          }),
          24_000,
        );
        const text = response.text?.trim();
        if (!text) {
          throw new AiServiceError(502, 'AI_EMPTY', 'Pi jawab nahi bana paaya, dubara koshish karo.');
        }

        const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const seenUris = new Set<string>();
        const sources: GroundingSource[] = [];
        for (const chunk of chunks) {
          const uri = chunk?.web?.uri;
          const title = chunk?.web?.title;
          if (uri && !seenUris.has(uri)) {
            seenUris.add(uri);
            sources.push({
              title: title || uri,
              uri,
            });
          }
        }

        return { text, sources: sources.slice(0, 8) };
      } catch (err) {
        lastErr = err;
        if (isAuthConfigError(err)) break;
        if (!isRetryableError(err) && !(err instanceof AiServiceError && err.code === 'AI_EMPTY')) {
          break;
        }
      }
    }

    throw mapGeminiError(lastErr, 'AI_ERROR', 'Pi se connect karne me dikkat aayi, thodi der baad try karo.');
  }

  async generateText(req: GeminiTextRequest): Promise<string> {
    const detailed = await this.generateTextDetailed(req);
    return detailed.text;
  }

  async *generateTextStream(req: GeminiTextRequest): AsyncGenerator<GeminiTextStreamChunk> {
    const ai = this.getClient();
    const models = getCandidateModels(false);
    let lastErr: unknown;

    for (let mIdx = 0; mIdx < models.length; mIdx++) {
      const model = models[mIdx];
      const requestConfig: Record<string, unknown> = {
        systemInstruction: req.systemInstruction,
        safetySettings: SAFETY_SETTINGS,
      };
      const thinkingConfig = buildThinkingConfig(model, req.thinkingLevel, false);
      if (thinkingConfig) {
        requestConfig.thinkingConfig = thinkingConfig;
      }
      if (req.useGoogleSearch) {
        requestConfig.tools = [{ googleSearch: {} }];
      }

      let fullText = '';
      let hasYielded = false;
      const seenUris = new Set<string>();
      const sources: GroundingSource[] = [];

      try {
        const stream = await withTimeout(
          ai.models.generateContentStream({
            model,
            contents: req.contents as never,
            config: requestConfig as never,
          }),
          24_000,
        );

        for await (const chunk of stream) {
          const delta = chunk.text ?? '';
          if (delta) {
            hasYielded = true;
            fullText += delta;
            yield { delta };
          }
          const groundChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
          for (const gChunk of groundChunks) {
            const uri = gChunk?.web?.uri;
            const title = gChunk?.web?.title;
            if (uri && !seenUris.has(uri)) {
              seenUris.add(uri);
              sources.push({
                title: title || uri,
                uri,
              });
            }
          }
        }

        const trimmed = fullText.trim();
        if (!trimmed) {
          throw new AiServiceError(502, 'AI_EMPTY', 'Pi jawab nahi bana paaya, dubara koshish karo.');
        }

        yield {
          done: true,
          text: trimmed,
          sources: sources.slice(0, 8),
        };
        return;
      } catch (err) {
        lastErr = err;
        // Only fall back to secondary model if nothing has been streamed to the client yet
        const canFallback = !hasYielded && mIdx < models.length - 1 && !isAuthConfigError(err);
        if (canFallback) {
          continue;
        }
        throw mapGeminiError(err, 'AI_ERROR', 'Pi se connect karne me dikkat aayi, thodi der baad try karo.');
      }
    }

    throw mapGeminiError(lastErr, 'AI_ERROR', 'Pi se connect karne me dikkat aayi, thodi der baad try karo.');
  }

  async generateJson<T>(req: GeminiJsonRequest, schema: z.ZodType<T>): Promise<T> {
    const ai = this.getClient();
    const preferFast = req.preferFast !== false;
    const models = getCandidateModels(preferFast);
    let lastError: unknown;

    for (let mIdx = 0; mIdx < models.length; mIdx++) {
      const model = models[mIdx];
      const thinkingConfig = buildThinkingConfig(model, undefined, true);
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: req.contents as never,
            config: {
              systemInstruction: req.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: req.responseSchema as never,
              ...(thinkingConfig ? { thinkingConfig } : {}),
              seed: req.seed !== undefined ? req.seed + mIdx : undefined,
              safetySettings: SAFETY_SETTINGS,
            } as never,
          }),
          24_000,
        );
        const extracted = extractJsonText(response.text ?? '');
        const parsed = JSON.parse(extracted);
        return schema.parse(parsed);
      } catch (err) {
        lastError = err;
        if (isAuthConfigError(err)) {
          break;
        }
      }
    }

    throw mapGeminiError(lastError, 'AI_JSON_ERROR', 'Pi sahi format me sawal nahi bana paaya, dubara try karo.');
  }

  async generateSpeech(req: GeminiSpeechRequest): Promise<GeminiSpeechResult> {
    const ttsAi = this.getTtsClient();
    const cleaned = prepareTextForSpeech(req.text);
    if (!cleaned) {
      throw new AiServiceError(400, 'EMPTY_SPEECH', 'Bolne ke liye text khali hai.');
    }
    try {
      const response = await withRetry(
        () =>
          ttsAi.models.generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: cleaned,
                    ...(req.stylePrompt
                      ? {
                          speechMetadata: {
                            style: req.stylePrompt,
                          },
                        }
                      : {}),
                  },
                ],
              },
            ] as never,
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: req.voiceName || 'Kore',
                  },
                },
              },
            } as never,
          }),
        1,
        24_000,
      );
      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const audioBase64 = inlineData?.data;
      if (!audioBase64) {
        throw new AiServiceError(502, 'TTS_EMPTY', 'AI voice generate nahi ho paayi.');
      }
      return ensurePlayableWavBase64(audioBase64, inlineData.mimeType);
    } catch (err) {
      throw mapGeminiError(err, 'TTS_ERROR', 'HD AI voice service abhi busy hai.');
    }
  }
}

export { Type as GeminiSchemaType };

let activeClient: GeminiClient = new RealGeminiClient();

export function getGeminiClient(): GeminiClient {
  return activeClient;
}

export function setGeminiClientForTesting(client: GeminiClient): void {
  activeClient = client;
}

export function resetGeminiClient(): void {
  activeClient = new RealGeminiClient();
}
