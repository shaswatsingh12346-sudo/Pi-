import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export interface AppConfig {
  isProd: boolean;
  port: number;
  geminiApiKey: string | undefined;
  geminiModel: string;
  firebaseServiceAccount: string | undefined;
  jwtSecret: string;
  teacherPin: string | undefined;
  adminEmail: string;
  adminPasscode: string | undefined;
  passPercent: number;
  allowedOrigins: string[];
  testDurationSeconds: number;
  testCalculatorAllowed: boolean;
  defaultStudentTokens: number;
  dataFilePath: string;
  whatsappAccessToken: string | undefined;
  whatsappPhoneNumberId: string | undefined;
}

function resolveRuntimeJwtSecret(dataFilePath: string): string {
  const secretFile = path.resolve(path.dirname(dataFilePath), '.jwt-secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf-8').trim();
      if (existing.length >= 32) {
        return existing;
      }
    }
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(48).toString('hex');
  }
}

function parseIntEnv(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (!raw || raw.trim() === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min) {
    throw new Error(`Invalid environment variable ${name}: expected integer >= ${min}`);
  }
  return parsed;
}

function parseBoolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw || raw.trim() === '') return fallback;
  return raw.trim().toLowerCase() === 'true';
}

export function loadConfig(): AppConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const isVercel = process.env.VERCEL === '1';
  const dataFilePath =
    process.env.PI_DATA_FILE?.trim() ||
    (isVercel ? '/tmp/pi-data/db.json' : './backend/data/db.json');

  const jwtSecret = process.env.JWT_SECRET?.trim() || resolveRuntimeJwtSecret(dataFilePath);

  const teacherPin = process.env.TEACHER_PIN?.trim() || undefined;
  const adminEmail = (process.env.ADMIN_EMAIL?.trim() || 'shaswatsingh20126@gmail.com').toLowerCase();
  const adminPasscode = process.env.ADMIN_PASSCODE?.trim() || undefined;

  const rawModel = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
  const geminiModel = DEPRECATED_MODELS.has(rawModel) ? 'gemini-4-hydrogen' : rawModel;

  const geminiApiKeyRaw = process.env.GEMINI_API_KEY?.trim();
  const geminiApiKey =
    geminiApiKeyRaw && geminiApiKeyRaw !== 'MY_GEMINI_API_KEY' ? geminiApiKeyRaw : undefined;

  const vercelOrigin = process.env.VERCEL_URL?.trim()
    ? `https://${process.env.VERCEL_URL.trim()}`
    : undefined;
  const vercelProdOrigin = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
    : undefined;

  const rawOrigins = [
    process.env.ALLOWED_ORIGIN,
    process.env.APP_URL,
    vercelOrigin,
    vercelProdOrigin,
  ]
    .filter((v): v is string => Boolean(v && v.trim() && v.trim() !== 'MY_APP_URL'))
    .flatMap((v) => v.split(',').map((s) => s.trim().replace(/\/$/, '')))
    .filter((v) => v && v !== '*');

  if (!isProd) {
    rawOrigins.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }

  return {
    isProd,
    port: parseIntEnv('PORT', 3000, 1),
    geminiApiKey,
    geminiModel,
    firebaseServiceAccount: process.env.FIREBASE_SERVICE_ACCOUNT?.trim() || undefined,
    jwtSecret,
    teacherPin,
    adminEmail,
    adminPasscode,
    passPercent: parseIntEnv('PASS_PERCENT', 40, 1),
    allowedOrigins: Array.from(new Set(rawOrigins)),
    testDurationSeconds: parseIntEnv('TEST_DURATION_SECONDS', 1200, 30),
    testCalculatorAllowed: parseBoolEnv('TEST_CALCULATOR_ALLOWED', false),
    defaultStudentTokens: parseIntEnv('DEFAULT_STUDENT_TOKENS', 500, 0),
    dataFilePath,
    whatsappAccessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim() || undefined,
    whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || undefined,
  };
}

export const config = loadConfig();
