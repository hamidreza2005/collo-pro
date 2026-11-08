import { z } from 'zod';
import { hasCloze } from './cloze.ts';
import { isValidDate } from './dates.ts';
import type { SrsState } from './sm2.ts';
import { IELTS_TOPICS } from './topics.ts';

export const DateSchema = z.string().refine(isValidDate, { message: 'Expected a date in YYYY-MM-DD format' });

export const TopicSchema = z.enum(IELTS_TOPICS);

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === '' ? undefined : v))
  .optional();

/**
 * Card content fields. Shared by the API body, the web form and the MCP tools.
 *
 * One card = one phrase with ONE meaning and ONE example sentence. Saving the same phrase again
 * (any letter case) replaces that card's content and keeps its review progress.
 * The descriptions below are what chatbots read, so they spell out the rules.
 */
export const cardContentShape = {
  phrase: z
    .string()
    .trim()
    .min(1, 'Required')
    .max(200)
    .describe(
      'The target word, idiom or collocation in its base form, lower case unless it is a proper noun, ' +
        'e.g. "take the plunge", "a steep learning curve". This is the card\'s unique key: saving the same ' +
        'phrase again replaces the card.',
    ),
  definition: z
    .string()
    .trim()
    .min(1, 'Required')
    .max(1000)
    .describe(
      'One clear, precise definition of the single meaning this card teaches, in one or two sentences. ' +
        'If the phrase has several meanings, pick the one most useful for IELTS.',
    ),
  clozeSentence: z
    .string()
    .trim()
    .min(1, 'Required')
    .max(1000)
    .refine((s) => hasCloze(s, 1), {
      message: 'Must contain the target wrapped as {{c1::phrase}}',
    })
    .describe(
      'Exactly ONE natural Band 8+ example sentence (roughly 12-30 words) that uses the phrase with the meaning ' +
        'above. Wrap the phrase, as it appears in the sentence (inflected if needed), in {{c1::...}}, e.g. ' +
        '"She finally decided to {{c1::take the plunge}} and study abroad." or "He {{c1::took the plunge}}." ' +
        'A dependent preposition may be a second blank: "a man {{c2::of}} {{c1::medium build}}". ' +
        'The user types the wrapped words from memory, so wrap only the phrase.',
    ),
  ieltsTopic: TopicSchema.describe('The IELTS topic this phrase fits best. Use "Miscellaneous" when none fits.'),
  speakingPrompt: z
    .string()
    .trim()
    .min(1, 'Required')
    .max(500)
    .describe(
      'One IELTS Speaking Part 2 or 3 style question that invites the user to use the phrase naturally, ' +
        'e.g. "Describe a time you made a risky decision." Do not include the phrase itself.',
    ),
  partOfSpeech: optionalText.describe('Optional. e.g. "idiom", "phrasal verb", "compound noun", "adjective + noun".'),
  skeleton: optionalText.describe(
    'Optional usage pattern with placeholders, e.g. "to take the plunge (and do sth)" or "a [adj] learning curve".',
  ),
  collocations: z
    .array(z.string().trim().min(1, 'Required'))
    .max(20)
    .optional()
    .describe(
      'Optional list of 2-6 short, common word partnerships with the phrase, e.g. ["finally take the plunge", ' +
        '"take the plunge into business"]. Each item is a short phrase, not a sentence.',
    ),
  clozeHint: optionalText.describe(
    'Optional hint of at most 4 words shown inside the first blank, e.g. "make a bold move". Must not give away the answer.',
  ),
};

/** A complete example card, shown to chatbots in the tool description and in the README. */
export const EXAMPLE_CARD = {
  phrase: 'take the plunge',
  definition: 'To finally do something important or risky after thinking about it for a long time.',
  clozeSentence: 'After years of hesitation, she decided to {{c1::take the plunge}} and launch her own business.',
  ieltsTopic: 'Work, Business & Leadership',
  speakingPrompt: 'Describe a time when you made a big decision after hesitating for a long time.',
  partOfSpeech: 'idiom',
  skeleton: 'to take the plunge (and do sth)',
  collocations: ['finally take the plunge', 'take the plunge into business', 'decide to take the plunge'],
  clozeHint: 'commit to a risk',
} as const satisfies z.input<z.ZodObject<typeof cardContentShape>>;

/** Most cards one bulk call may save. Keeps a Cloudflare free-plan request well under its query limit. */
export const MAX_BULK_CARDS = 50;

/**
 * The key the database uses to compare phrases. SQLite's NOCASE collation only folds ASCII letters,
 * so this does the same (and nothing more).
 */
export function phraseKey(phrase: string): string {
  return phrase.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
}

export const CardInputSchema = z.object({
  ...cardContentShape,
  today: DateSchema.optional(),
});

/** Body of PUT /api/cards/:id. */
export const CardUpdateSchema = z.object(cardContentShape);
export type CardInput = z.input<typeof CardInputSchema>;
export type NewCard = Omit<z.output<typeof CardInputSchema>, 'today'>;

export const ReviewInputSchema = z.object({
  grade: z.union([z.literal(0), z.literal(3), z.literal(4), z.literal(5)]),
  today: DateSchema,
});
export type ReviewInput = z.infer<typeof ReviewInputSchema>;

export interface Card extends SrsState {
  id: string;
  phrase: string;
  partOfSpeech: string | null;
  skeleton: string | null;
  definition: string;
  collocations: string[];
  clozeSentence: string;
  clozeHint: string | null;
  ieltsTopic: (typeof IELTS_TOPICS)[number];
  speakingPrompt: string;
  nextReviewDate: string;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiError {
  success: false;
  error: 'validation_error' | 'unauthorized' | 'not_found' | 'conflict' | 'rate_limited' | 'internal_error';
  /** Set on a 409 conflict: the card that already has this phrase. */
  existingId?: string;
  message: string;
}

/** GET /api/connector: the chat-app connector URL, for the web app's Connect page. */
export type ConnectorInfo =
  | { success: true; enabled: true; url: string }
  | { success: true; enabled: false; reason: 'missing' | 'too_short'; minLength: number };

export interface SaveCardResponse {
  success: true;
  cardId: string;
  status: 'created' | 'updated';
}

/** Body of POST /api/cards/bulk. Items are validated one by one, so one bad item doesn't block the rest. */
export const BulkInputSchema = z.object({
  cards: z
    .array(z.unknown())
    .min(1, 'Send at least one card')
    .max(MAX_BULK_CARDS, `At most ${MAX_BULK_CARDS} cards per call`),
  today: DateSchema.optional(),
});

export type BulkItemResult =
  | { index: number; phrase: string; status: 'created' | 'updated'; cardId: string }
  | { index: number; phrase?: string; status: 'invalid'; error: string }
  | { index: number; phrase: string; status: 'duplicate'; error: string };

export interface BulkSaveResponse {
  success: true;
  summary: { created: number; updated: number; failed: number };
  results: BulkItemResult[];
}
