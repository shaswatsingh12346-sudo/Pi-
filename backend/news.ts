import { getLanguageConfig } from '../src/constants/languages.ts';
import { getGeminiClient } from './ai/gemini.ts';
import type { NewsItem } from './types.ts';

const CURATED_INSPIRATION_NEWS: NewsItem[] = [
  {
    id: 'curated-isro-space',
    title: 'ISRO Student Satellite & Gaganyaan Youth Missions Inspire Indian Classrooms',
    summary:
      'Indian school aur college teams orbital payloads, nanosatellites aur robotics sensors design kar rahi hain — dikhate hue ki basic NCERT physics aur trigonometry space tech ki neev hain.',
    category: 'Space',
    whyInspiring: 'Orbital mechanics ke har formula ki shuruaat Class 9–10 ke gravitation aur motion chapters se hoti hai.',
    publishedLabel: 'Science Dispatch',
  },
  {
    id: 'curated-ai-science',
    title: 'Multimodal AI Tutors Help Rural & Urban Students Solve Visual Maths & Science',
    summary:
      'Naye reasoning AI models handwritten notebook steps aur diagrams ko dekh kar instant guidance dete hain, jisse har student ko personal 1-on-1 mentor mil sake.',
    category: 'AI',
    whyInspiring: 'Aaj tumhara smartphone aur Pi Notebook hi ek smart research studio ban sakta hai.',
    publishedLabel: 'AI Frontier',
  },
  {
    id: 'curated-ramanujan-maths',
    title: 'Number Theory & Modular Symmetry: How Pure Maths Powers Modern Encryption',
    summary:
      'Prime numbers, Euclid division lemma aur modular arithmetic — jo Class 10 ke pehle chapter me aate hain — duniya ke har banking aur space signal ko surakshit rakhte hain.',
    category: 'Maths',
    whyInspiring: 'Jo prime factor tree tum aaj copy me banate ho, wahi cybersecurity ka heart hai.',
    publishedLabel: 'Pure Maths',
  },
  {
    id: 'curated-clean-energy',
    title: 'Next-Gen Solar Perovskites & Hydrogen Catalysts Boost Clean Energy Efficiency',
    summary:
      'Young materials chemists aur physicists electrochemistry aur optics ka istemal karke zyada sasti aur tej solar cells bana rahe hain.',
    category: 'Science',
    whyInspiring: 'Class 10 Light aur Chemical Reactions samajhkar tum kal clean-energy engineer ban sakte ho.',
    publishedLabel: 'Lab Breakthrough',
  },
  {
    id: 'curated-youth-innovators',
    title: 'Teenage Builders Across India Turn Everyday Problems into Science Fair Prototypes',
    summary:
      'Low-cost water purifiers se lekar gesture-controlled prosthetics tak, school students geometry, sensors aur coding jodkar real impact dikha rahe hain.',
    category: 'Youth',
    whyInspiring: 'Chhoti si copy me likha ek idea bhi badi invention ban sakta hai.',
    publishedLabel: 'Young Innovators',
  },
];

interface CachedNews {
  items: NewsItem[];
  fetchedAt: number;
  grounded: boolean;
}

const newsCache = new Map<string, CachedNews>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function extractJsonArray(rawText: string): Array<Record<string, unknown>> | null {
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : null;
  } catch {
    return null;
  }
}

export async function getInspirationalNews(options: {
  language?: string;
  forceRefresh?: boolean;
}): Promise<{ items: NewsItem[]; grounded: boolean; cachedAt: string }> {
  const lang = getLanguageConfig(options.language);
  const cacheKey = lang.code;
  const cached = newsCache.get(cacheKey);
  if (!options.forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return {
      items: cached.items,
      grounded: cached.grounded,
      cachedAt: new Date(cached.fetchedAt).toISOString(),
    };
  }

  const ai = getGeminiClient();
  if (!ai.isAvailable()) {
    return {
      items: CURATED_INSPIRATION_NEWS,
      grounded: false,
      cachedAt: new Date().toISOString(),
    };
  }

  try {
    const prompt = [
      'Find 5 inspiring, positive, factual recent news stories or breakthroughs in:',
      '1) Artificial Intelligence & Robotics (AI)',
      '2) Space Exploration / ISRO / NASA (Space)',
      '3) Physics / Chemistry / Clean Energy Science (Science)',
      '4) Mathematics & Algorithms (Maths)',
      '5) Young Student Innovators & Science Olympiads (Youth)',
      '',
      `${lang.promptDirective}`,
      'Return ONLY a valid JSON array of 5 objects with these exact keys:',
      '[{"title":"...","summary":"2 concise inspiring sentences","category":"AI|Space|Science|Maths|Youth","whyInspiring":"1 short sentence connecting it to a Class 6-10 student dream","publishedLabel":"e.g. Live Wire / Today"}]',
    ].join('\n');

    const result = ai.generateTextDetailed
      ? await ai.generateTextDetailed({
          systemInstruction:
            'You are Pi Inspirational News Desk. Use Google Search to gather positive, real, student-safe STEM & AI breakthroughs. Output strictly valid JSON array only.',
          contents: prompt,
          thinkingLevel: 'LOW',
          useGoogleSearch: true,
        })
      : {
          text: await ai.generateText({
            systemInstruction:
              'You are Pi Inspirational News Desk. Output strictly valid JSON array only.',
            contents: prompt,
            thinkingLevel: 'LOW',
          }),
          sources: [],
        };

    const parsed = extractJsonArray(result.text);
    if (!parsed || parsed.length === 0) {
      throw new Error('Could not parse news JSON');
    }

    const allowedCategories = new Set(['AI', 'Space', 'Science', 'Maths', 'Youth']);
    const items: NewsItem[] = parsed.slice(0, 6).map((row, idx) => {
      const cat = typeof row.category === 'string' && allowedCategories.has(row.category)
        ? (row.category as NewsItem['category'])
        : (['AI', 'Space', 'Science', 'Maths', 'Youth'][idx % 5] as NewsItem['category']);
      const source = result.sources[idx] ?? result.sources[0];
      return {
        id: `live-${lang.code}-${idx}-${Date.now()}`,
        title: String(row.title || 'STEM Innovation Highlight').slice(0, 140),
        summary: String(row.summary || '').slice(0, 420),
        category: cat,
        whyInspiring: String(row.whyInspiring || 'Curiosity se hi naye inventions shuru hote hain!').slice(0, 220),
        sourceUrl: source?.uri,
        sourceTitle: source?.title,
        publishedLabel: String(row.publishedLabel || 'Live Search').slice(0, 40),
      };
    });

    const entry: CachedNews = {
      items,
      fetchedAt: Date.now(),
      grounded: result.sources.length > 0,
    };
    newsCache.set(cacheKey, entry);
    return {
      items: entry.items,
      grounded: entry.grounded,
      cachedAt: new Date(entry.fetchedAt).toISOString(),
    };
  } catch {
    return {
      items: CURATED_INSPIRATION_NEWS,
      grounded: false,
      cachedAt: new Date().toISOString(),
    };
  }
}
