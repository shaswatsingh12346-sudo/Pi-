import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { OperationType, type User, auth, db, handleFirestoreError } from '../firebase';
import type { Certificate, StudentClass } from '../types';

const ROMAN_TEXT_RE = /^[A-Za-z0-9 .,'-]+$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

function sanitizeRoman(input: string, fallback: string): string {
  const cleaned = input.replace(/[^A-Za-z0-9 .,'-]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (cleaned.length >= 2 && ROMAN_TEXT_RE.test(cleaned)) return cleaned;
  return fallback;
}

function sanitizeId(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned && SAFE_ID_RE.test(cleaned) ? cleaned : 'item';
}

export async function syncStudentToFirestore(
  user: User,
  studentClass: StudentClass,
  school: string,
  nameOverride?: string,
  extra?: { preferredLanguage?: string; dailyGoalMinutes?: number; whatsappNumber?: string },
): Promise<void> {
  if (!db || !auth?.currentUser || !user.emailVerified) return;

  const uid = user.uid;
  const safeName = sanitizeRoman(nameOverride || user.displayName || 'Pi Student', 'Pi Student');
  const safeSchool = sanitizeRoman(school, 'NCERT School');
  const profilePath = `students/${uid}`;
  const privatePath = `students/${uid}/private/info`;
  const lang = extra?.preferredLanguage ? extra.preferredLanguage.slice(0, 20) : undefined;
  const goal =
    extra?.dailyGoalMinutes !== undefined
      ? Math.min(360, Math.max(10, Math.round(extra.dailyGoalMinutes)))
      : undefined;
  const cleanPhone = extra?.whatsappNumber
    ? extra.whatsappNumber.replace(/[^\d]/g, '').replace(/^0+/, '')
    : undefined;
  const validPhone =
    cleanPhone && /^[1-9][0-9]{9,14}$/.test(cleanPhone) ? cleanPhone : undefined;

  try {
    const profileRef = doc(db, 'students', uid);
    const existing = await getDoc(profileRef);
    const payload: Record<string, unknown> = {
      uid,
      name: safeName,
      studentClass,
      school: safeSchool,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (lang && lang.length >= 2) payload.preferredLanguage = lang;
    else if (existing.exists() && existing.data().preferredLanguage) {
      payload.preferredLanguage = existing.data().preferredLanguage;
    }
    if (goal !== undefined) payload.dailyGoalMinutes = goal;
    else if (existing.exists() && existing.data().dailyGoalMinutes) {
      payload.dailyGoalMinutes = existing.data().dailyGoalMinutes;
    }
    await setDoc(profileRef, payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }

  if (user.email) {
    try {
      const privRef = doc(db, 'students', uid, 'private', 'info');
      const existingPriv = await getDoc(privRef).catch(() => null);
      const privPayload: Record<string, unknown> = {
        uid,
        email: user.email.slice(0, 120),
        updatedAt: serverTimestamp(),
      };
      if (validPhone) {
        privPayload.whatsappNumber = validPhone;
      } else if (existingPriv?.exists() && existingPriv.data().whatsappNumber) {
        privPayload.whatsappNumber = existingPriv.data().whatsappNumber;
      }
      await setDoc(privRef, privPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, privatePath);
    }
  }
}

export async function syncAttemptToFirestore(attempt: {
  id: string;
  chapterId: string;
  subject: 'Maths' | 'Science';
  studentClass: StudentClass;
  score: number;
  maxScore: number;
  percentage: number;
  timeSpentSec: number;
  wrongTopics: string[];
}): Promise<void> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified) return;
  const uid = user.uid;
  const attemptId = sanitizeId(attempt.id);
  const path = `students/${uid}/attempts/${attemptId}`;

  try {
    await setDoc(doc(db, 'students', uid, 'attempts', attemptId), {
      uid,
      chapterId: sanitizeId(attempt.chapterId).slice(0, 40),
      subject: attempt.subject,
      studentClass: attempt.studentClass,
      score: Math.min(100, Math.max(0, attempt.score)),
      maxScore: Math.min(100, Math.max(1, attempt.maxScore)),
      percentage: Math.min(100, Math.max(0, attempt.percentage)),
      timeSpentSec: Math.min(7200, Math.max(0, Math.round(attempt.timeSpentSec))),
      wrongTopics: attempt.wrongTopics.slice(0, 15).map((t) => String(t).slice(0, 80)),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncActivityToFirestore(
  kind: 'video' | 'lab' | 'calculator',
  targetId: string,
  minutes: number,
  count: number,
): Promise<void> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified) return;
  const uid = user.uid;
  const safeTarget = sanitizeId(targetId);
  const docId = sanitizeId(`${kind}_${safeTarget}`);
  const path = `students/${uid}/activity/${docId}`;

  try {
    const ref = doc(db, 'students', uid, 'activity', docId);
    const snap = await getDoc(ref);
    const prevMin = snap.exists() ? Number(snap.data().minutes || 0) : 0;
    const prevCount = snap.exists() ? Number(snap.data().count || 0) : 0;
    await setDoc(ref, {
      uid,
      kind,
      targetId: safeTarget,
      minutes: Math.min(6000, Math.max(0, Number((prevMin + minutes).toFixed(2)))),
      count: Math.min(100000, Math.max(0, Math.round(prevCount + count))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCertificateToFirestore(cert: Certificate): Promise<void> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified) return;
  const uid = user.uid;
  const certId = cert.id.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const path = `certificates/${certId}`;

  try {
    const ref = doc(db, 'certificates', certId);
    const existing = await getDoc(ref);
    if (existing.exists()) return;
    await setDoc(ref, {
      id: certId,
      uid,
      studentName: sanitizeRoman(cert.studentName, 'Pi Student'),
      class10Completed: true,
      issuedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadStudentFirestoreSnapshot(uid: string): Promise<{
  profile: { name: string; studentClass: StudentClass; school: string } | null;
  attemptsCount: number;
}> {
  if (!db || !auth?.currentUser) return { profile: null, attemptsCount: 0 };
  try {
    const profileSnap = await getDoc(doc(db, 'students', uid));
    const attemptsSnap = await getDocs(
      query(
        collection(db, 'students', uid, 'attempts'),
        where('uid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(50),
      ),
    );
    return {
      profile: profileSnap.exists()
        ? (profileSnap.data() as { name: string; studentClass: StudentClass; school: string })
        : null,
      attemptsCount: attemptsSnap.size,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `students/${uid}`);
  }
}

export async function deleteStudentFromFirestore(uid: string): Promise<void> {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== uid) return;
  try {
    await deleteDoc(doc(db, 'students', uid, 'private', 'info')).catch(() => {});
    await deleteDoc(doc(db, 'students', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `students/${uid}`);
  }
}

export async function syncNoteToFirestore(note: {
  id: string;
  title: string;
  paperStyle: 'ruled' | 'grid' | 'blank';
  inkDataUrl: string;
  textNotes: string;
}): Promise<void> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified) return;
  const uid = user.uid;
  const noteId = sanitizeId(note.id).slice(0, 64);
  const path = `students/${uid}/notebooks/${noteId}`;

  try {
    const ref = doc(db, 'students', uid, 'notebooks', noteId);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      uid,
      id: noteId,
      title: String(note.title || 'Untitled Page').slice(0, 80),
      paperStyle: note.paperStyle,
      inkDataUrl: note.inkDataUrl.length <= 900000 ? note.inkDataUrl : '',
      textNotes: String(note.textNotes || '').slice(0, 10000),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteNoteFromFirestore(noteId: string): Promise<void> {
  const user = auth?.currentUser;
  if (!db || !user || !user.emailVerified) return;
  const uid = user.uid;
  const safeId = sanitizeId(noteId).slice(0, 64);
  const path = `students/${uid}/notebooks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'students', uid, 'notebooks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

