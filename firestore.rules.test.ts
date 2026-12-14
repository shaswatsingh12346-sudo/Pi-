import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8'),
) as {
  entities: Record<string, { properties: Record<string, { maxLength?: number; pattern?: string }> }>;
  firestore: Record<string, unknown>;
};

describe('Firestore Rules & Blueprint Integrity (Dirty Dozen Guards)', () => {
  it('enforces rules_version 2 and default-deny safety net', () => {
    expect(rulesText).toContain("rules_version = '2';");
    expect(rulesText).toContain('match /{document=**}');
    expect(rulesText).toContain('allow read, write: if false;');
  });

  it('covers all blueprint collections and enforces Eight Pillars guards', () => {
    expect(Object.keys(blueprint.firestore)).toEqual([
      '/students/{uid}',
      '/students/{uid}/private/{docId}',
      '/students/{uid}/attempts/{attemptId}',
      '/students/{uid}/activity/{activityId}',
      '/students/{uid}/notebooks/{noteId}',
      '/certificates/{certId}',
      '/admins/{uid}',
    ]);

    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('isValidId(');
    expect(rulesText).toContain('hasAll(');
    expect(rulesText).toContain('hasOnly(');
    expect(rulesText).toContain('affectedKeys().hasOnly(');
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
    expect(rulesText).toContain('wrongTopics.size() <= 15');
    expect(rulesText).toContain('exists(/databases/$(database)/documents/students/$(uid))');
    expect(rulesText).not.toMatch(/allow\s+list:\s*if\s+isSignedIn\(\)\s*;/);
  });

  it('synchronizes pattern and maxLength constraints with firebase-blueprint.json', () => {
    const profile = blueprint.entities.StudentProfile;
    expect(profile.properties.name.maxLength).toBe(60);
    expect(profile.properties.school.maxLength).toBe(60);
    expect(rulesText).toContain('val.size() <= 60');
    expect(rulesText).toContain("val.matches('^[A-Za-z0-9 .,\\'-]+$')");
  });
});
