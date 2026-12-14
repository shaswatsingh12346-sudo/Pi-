import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type { Chapter, LabLinksMap, VideosMap } from './types.ts';

const ChapterSchema = z.object({
  id: z.string().min(1),
  class: z.union([z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10)]),
  subject: z.enum(['Maths', 'Science']),
  number: z.number().int().positive(),
  title: z.string().min(1),
  emoji: z.string().min(1),
  gradient: z.tuple([z.string().min(1), z.string().min(1)]),
  topics: z.array(z.string().min(1)).min(1),
});

const VideosMapSchema = z.record(
  z.string(),
  z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      youtubeUrl: z.string().url(),
    }),
  ),
);

const LabLinksSchema = z.record(z.string(), z.array(z.string().min(1)));

function readJsonFile(relPath: string): unknown {
  const candidates = [
    path.resolve(process.cwd(), relPath),
    path.resolve(import.meta.dirname, '..', '..', relPath),
  ];
  const fullPath = candidates.find((p) => fs.existsSync(p)) ?? candidates[0];
  const raw = fs.readFileSync(fullPath, 'utf-8');
  return JSON.parse(raw);
}

export interface ContentCatalog {
  chapters: Chapter[];
  chaptersById: Map<string, Chapter>;
  videos: VideosMap;
  labLinks: LabLinksMap;
}

export function loadContentCatalog(): ContentCatalog {
  const chaptersRaw = readJsonFile('backend/data/chapters.json');
  const videosRaw = readJsonFile('backend/data/videos.json');
  const labLinksRaw = readJsonFile('backend/data/lab-links.json');

  const chapters = z.array(ChapterSchema).parse(chaptersRaw);
  const videos = VideosMapSchema.parse(videosRaw);
  const labLinks = LabLinksSchema.parse(labLinksRaw);

  const chaptersById = new Map<string, Chapter>();
  for (const ch of chapters) {
    if (chaptersById.has(ch.id)) {
      throw new Error(`Duplicate chapter id in chapters.json: ${ch.id}`);
    }
    chaptersById.set(ch.id, ch);
  }

  return { chapters, chaptersById, videos, labLinks };
}

export const contentCatalog = loadContentCatalog();
