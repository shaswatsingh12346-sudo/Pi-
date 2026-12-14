export interface SupportedLanguage {
  code: string;
  label: string;
  nativeLabel: string;
  speechLocale: string;
  promptDirective: string;
}

export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  {
    code: 'hinglish',
    label: 'Hinglish',
    nativeLabel: 'Hinglish',
    speechLocale: 'hi-IN',
    promptDirective: 'Respond in natural, friendly Hinglish (Hindi written in clean Roman script mixed with simple English terms).',
  },
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    speechLocale: 'en-IN',
    promptDirective: 'Respond in clear, encouraging, simple Indian-student-friendly English.',
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    speechLocale: 'hi-IN',
    promptDirective: 'Respond in clear, warm Devanagari Hindi (हिन्दी) with standard mathematical notation.',
  },
  {
    code: 'bn',
    label: 'Bengali',
    nativeLabel: 'বাংলা',
    speechLocale: 'bn-IN',
    promptDirective: 'Respond in clear, warm Bengali (বাংলা) while keeping formulas readable.',
  },
  {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    speechLocale: 'ta-IN',
    promptDirective: 'Respond in clear, warm Tamil (தமிழ்) while keeping formulas readable.',
  },
  {
    code: 'te',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    speechLocale: 'te-IN',
    promptDirective: 'Respond in clear, warm Telugu (తెలుగు) while keeping formulas readable.',
  },
  {
    code: 'mr',
    label: 'Marathi',
    nativeLabel: 'मराठी',
    speechLocale: 'mr-IN',
    promptDirective: 'Respond in clear, warm Marathi (मराठी) while keeping formulas readable.',
  },
  {
    code: 'gu',
    label: 'Gujarati',
    nativeLabel: 'ગુજરાતી',
    speechLocale: 'gu-IN',
    promptDirective: 'Respond in clear, warm Gujarati (ગુજરાતી) while keeping formulas readable.',
  },
  {
    code: 'kn',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    speechLocale: 'kn-IN',
    promptDirective: 'Respond in clear, warm Kannada (ಕನ್ನಡ) while keeping formulas readable.',
  },
  {
    code: 'ml',
    label: 'Malayalam',
    nativeLabel: 'മലയാളം',
    speechLocale: 'ml-IN',
    promptDirective: 'Respond in clear, warm Malayalam (മലയാളം) while keeping formulas readable.',
  },
  {
    code: 'pa',
    label: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ',
    speechLocale: 'pa-IN',
    promptDirective: 'Respond in clear, warm Punjabi (ਪੰਜਾਬੀ) while keeping formulas readable.',
  },
  {
    code: 'ur',
    label: 'Urdu',
    nativeLabel: 'اردو',
    speechLocale: 'ur-IN',
    promptDirective: 'Respond in clear, warm Urdu (اردو) while keeping mathematical formulas clear.',
  },
  {
    code: 'es',
    label: 'Spanish',
    nativeLabel: 'Español',
    speechLocale: 'es-ES',
    promptDirective: 'Respond in clear, encouraging Spanish (Español).',
  },
  {
    code: 'fr',
    label: 'French',
    nativeLabel: 'Français',
    speechLocale: 'fr-FR',
    promptDirective: 'Respond in clear, encouraging French (Français).',
  },
  {
    code: 'ja',
    label: 'Japanese',
    nativeLabel: '日本語',
    speechLocale: 'ja-JP',
    promptDirective: 'Respond in clear, encouraging Japanese (日本語).',
  },
] as const;

export const SUPPORTED_LANGUAGE_CODES = SUPPORTED_LANGUAGES.map((l) => l.code);

export function getLanguageConfig(code?: string | null): SupportedLanguage {
  if (!code) return SUPPORTED_LANGUAGES[0];
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code.toLowerCase());
  return found ?? SUPPORTED_LANGUAGES[0];
}
