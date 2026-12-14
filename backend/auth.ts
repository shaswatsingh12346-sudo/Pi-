import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from './config.ts';
import { getStore } from './store/index.ts';
import type { Store } from './store/types.ts';
import type { StudentClass } from './types.ts';

const SAFE_TEXT_RE = /^[A-Za-z0-9 .,'-]+$/;
const SCRIPT_LIKE_RE = /<|>|\{|\}|script|javascript:|onerror|onload/i;

export const SafeRomanNameSchema = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, ' '))
  .refine((s) => s.length >= 2 && s.length <= 60, {
    message: 'Naam ya school 2 se 60 characters ke beech hona chahiye.',
  })
  .refine((s) => SAFE_TEXT_RE.test(s) && !SCRIPT_LIKE_RE.test(s), {
    message: 'Sirf Roman letters, numbers, space aur dot (.) use karo.',
  });

export function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '').replace(/^0+/, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

export const SafeWhatsappSchema = z
  .string()
  .trim()
  .max(22, 'Mobile number bahut lamba hai.')
  .refine((raw) => raw === '' || /^[+\d\s\-().]+$/.test(raw), {
    message: 'Mobile number me sirf digits, +, space ya dash (-) use karo.',
  })
  .transform((raw) => (raw === '' ? '' : normalizeWhatsappNumber(raw)))
  .refine((digits) => digits === '' || /^[1-9]\d{9,14}$/.test(digits), {
    message: 'Sahi 10-digit WhatsApp mobile number daalo (e.g. 9876543210 ya +919876543210).',
  });

export const LoginBodySchema = z
  .object({
    name: SafeRomanNameSchema,
    class: z.union([z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10)]),
    school: SafeRomanNameSchema,
    whatsappNumber: SafeWhatsappSchema.optional(),
  })
  .strict();

export const FirebaseLoginSchema = z
  .object({
    idToken: z.string().trim().min(20).max(8192),
    class: z.union([z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10)]),
    school: SafeRomanNameSchema,
    nameOverride: SafeRomanNameSchema.optional(),
    whatsappNumber: SafeWhatsappSchema.optional(),
  })
  .strict();

export const TeacherLoginSchema = z
  .object({
    pin: z.string().trim().min(4).max(32),
  })
  .strict();

export const TeacherSetupSchema = z
  .object({
    pin: z
      .string()
      .trim()
      .min(4, 'Kam se kam 4 digits/characters ka PIN chuno.')
      .max(32),
  })
  .strict();

export const AdminLoginSchema = z
  .object({
    email: z.string().trim().email('Sahi owner email ID daalo.').max(120),
    passcode: z.string().min(4, 'Kam se kam 4 characters ka passcode daalo.').max(64),
  })
  .strict();

export const AdminSetupSchema = z
  .object({
    email: z.string().trim().email('Sahi owner email ID daalo.').max(120),
    passcode: z.string().min(4, 'Kam se kam 4 characters ka passcode chuno.').max(64),
  })
  .strict();

export function computeStudentId(name: string, studentClass: StudentClass, school: string): string {
  const normalized = `${name.trim().toLowerCase()}|${studentClass}|${school.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 24);
}

export interface StudentJwtPayload {
  role: 'student';
  studentId: string;
  firebaseUid?: string;
}

export interface TeacherJwtPayload {
  role: 'teacher';
}

export interface AdminJwtPayload {
  role: 'admin';
  email: string;
}

export function signStudentToken(studentId: string, firebaseUid?: string): string {
  const payload: StudentJwtPayload = firebaseUid
    ? { role: 'student', studentId, firebaseUid }
    : { role: 'student', studentId };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
}

export function signTeacherToken(): string {
  return jwt.sign({ role: 'teacher' } satisfies TeacherJwtPayload, config.jwtSecret, {
    expiresIn: '4h',
  });
}

export function signAdminToken(email: string): string {
  return jwt.sign(
    { role: 'admin', email: email.toLowerCase() } satisfies AdminJwtPayload,
    config.jwtSecret,
    { expiresIn: '2h' },
  );
}

export function verifyAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const expected = Buffer.from(config.adminEmail, 'utf-8');
  const actual = Buffer.from(normalized, 'utf-8');
  if (expected.length !== actual.length) {
    crypto.timingSafeEqual(expected, expected);
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

export function verifyAdminPasscode(passcode: string): boolean {
  if (!config.adminPasscode) return false;
  const expected = Buffer.from(config.adminPasscode, 'utf-8');
  const actual = Buffer.from(passcode, 'utf-8');
  if (expected.length !== actual.length) {
    crypto.timingSafeEqual(expected, expected);
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

export async function verifyAdminPasscodeWithStore(passcode: string, store: Store): Promise<boolean> {
  if (config.adminPasscode) {
    return verifyAdminPasscode(passcode);
  }
  const storedHash = await store.getAdminPasscodeHash();
  if (!storedHash) return false;
  return verifyTeacherPinHash(passcode, storedHash);
}

export function hashTeacherPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyTeacherPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(pin, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function verifyTeacherPin(pin: string): boolean {
  if (!config.teacherPin) return false;
  const expected = Buffer.from(config.teacherPin, 'utf-8');
  const actual = Buffer.from(pin, 'utf-8');
  if (expected.length !== actual.length) {
    crypto.timingSafeEqual(expected, expected);
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

export async function verifyTeacherPinWithStore(pin: string, store: Store): Promise<boolean> {
  if (config.teacherPin) {
    return verifyTeacherPin(pin);
  }
  const storedHash = await store.getTeacherPinHash();
  if (!storedHash) return false;
  return verifyTeacherPinHash(pin, storedHash);
}

// ---------- Firebase ID Token Verifier (No IAM needed) ----------
export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export type FirebaseTokenVerifier = (idToken: string) => Promise<VerifiedFirebaseUser>;

let cachedFirebaseProjectId: string | null | undefined;

export function getConfiguredFirebaseProjectId(): string | null {
  if (cachedFirebaseProjectId !== undefined) return cachedFirebaseProjectId;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) {
      cachedFirebaseProjectId = null;
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    const pid = parsed.projectId?.trim();
    if (!pid || pid === 'remixed-project-id') {
      cachedFirebaseProjectId = null;
      return null;
    }
    cachedFirebaseProjectId = pid;
    return pid;
  } catch {
    cachedFirebaseProjectId = null;
    return null;
  }
}

const realFirebaseTokenVerifier: FirebaseTokenVerifier = async (idToken: string) => {
  const projectId = getConfiguredFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project configure nahi hai.');
  }
  const appName = `pi-auth-${projectId}`;
  const existing = getApps().find((a) => a.name === appName);
  const app = existing ?? initializeApp({ projectId }, appName);
  const decoded = await getAuth(app).verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email || '',
    emailVerified: Boolean(decoded.email_verified),
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
  };
};

let activeFirebaseVerifier: FirebaseTokenVerifier = realFirebaseTokenVerifier;

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  return activeFirebaseVerifier(idToken);
}

export function setFirebaseTokenVerifierForTesting(verifier: FirebaseTokenVerifier): void {
  activeFirebaseVerifier = verifier;
}

export function resetFirebaseTokenVerifier(): void {
  activeFirebaseVerifier = realFirebaseTokenVerifier;
}

export interface AuthenticatedRequest extends Request {
  studentId?: string;
  firebaseUid?: string;
  adminEmail?: string;
  userRole?: 'student' | 'teacher' | 'admin';
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

export async function requireStudent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Pehle login karo, tab aage badhenge.' },
    });
    return;
  }
  let decoded: Partial<StudentJwtPayload>;
  try {
    decoded = jwt.verify(token, config.jwtSecret) as Partial<StudentJwtPayload>;
  } catch {
    res.status(401).json({
      error: { code: 'INVALID_TOKEN', message: 'Session expire ho gaya hai, dubara login karo.' },
    });
    return;
  }

  if (decoded.role !== 'student' || !decoded.studentId) {
    res.status(401).json({
      error: { code: 'INVALID_TOKEN', message: 'Session expire ho gaya hai, dubara login karo.' },
    });
    return;
  }

  try {
    const student = await getStore().getStudentById(decoded.studentId);
    if (student?.suspended) {
      res.status(403).json({
        error: {
          code: 'ACCOUNT_SUSPENDED',
          message: 'Tumhara account Admin ne suspend kar diya hai. Madad ke liye owner se sampark karo.',
        },
      });
      return;
    }
    req.studentId = decoded.studentId;
    req.firebaseUid = decoded.firebaseUid;
    req.userRole = 'student';
    next();
  } catch (err) {
    next(err);
  }
}

export function requireTeacher(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Teacher PIN verify karna zaroori hai.' },
    });
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as Partial<TeacherJwtPayload>;
    if (decoded.role !== 'teacher') {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Sirf teacher view ke liye allowed hai.' },
      });
      return;
    }
    req.userRole = 'teacher';
    next();
  } catch {
    res.status(401).json({
      error: { code: 'INVALID_TOKEN', message: 'Teacher session expire ho gaya hai.' },
    });
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Owner Admin verification zaroori hai.' },
    });
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as Partial<AdminJwtPayload>;
    if (
      decoded.role !== 'admin' ||
      !decoded.email ||
      decoded.email.toLowerCase() !== config.adminEmail
    ) {
      res.status(403).json({
        error: {
          code: 'ADMIN_FORBIDDEN',
          message: 'Access Denied: Admin Control Centre sirf owner ke liye hai.',
        },
      });
      return;
    }
    req.adminEmail = decoded.email;
    req.userRole = 'admin';
    next();
  } catch {
    res.status(401).json({
      error: { code: 'INVALID_TOKEN', message: 'Admin session expire ho gaya hai.' },
    });
  }
}
