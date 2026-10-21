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

/** Card content fields. Shared by the API body and the MCP tool input. */
export const cardContentShape = {
  phrase: z.string().trim().min(1).max(200).describe('Target phrase or collocation'),
  definition: z.string().trim().min(1).max(1000).describe('Precise, academic definition'),
  clozeSentence: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .refine((s) => hasCloze(s, 1), {
      message: 'Must contain the target wrapped as {{c1::phrase}}',
    })
    .describe(
      'Band 8+ example sentence with the target wrapped as {{c1::phrase}}. A dependent preposition can be its own blank: {{c2::of}}.',
    ),
  ieltsTopic: TopicSchema.describe('IELTS topic this phrase fits best'),
  speakingPrompt: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe('One-sentence IELTS Speaking Part 2/3 style prompt that invites using the phrase'),
  partOfSpeech: optionalText.describe('e.g. compound noun, phrasal verb'),
  skeleton: optionalText.describe('Usage frame, e.g. "to harbor/reveal a [adj] mean streak"'),
  collocations: z.array(z.string().trim().min(1)).max(20).optional().describe('Common pairings with the phrase'),
  clozeHint: optionalText.describe('Short hint shown inside the blank'),
};

export const CardInputSchema = z.object({
  ...cardContentShape,
  today: DateSchema.optional(),
});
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
  error: 'validation_error' | 'unauthorized' | 'not_found' | 'rate_limited' | 'internal_error';
  message: string;
}

export interface SaveCardResponse {
  success: true;
  cardId: string;
  status: 'created' | 'updated';
}
