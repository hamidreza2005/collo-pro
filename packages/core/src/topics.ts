export const IELTS_TOPICS = [
  'People & Personality',
  'Work, Business & Leadership',
  'Education & Learning',
  'Environment & Global Issues',
  'Technology & Media',
  'Society & Culture',
  'Miscellaneous',
] as const;

export type IeltsTopic = (typeof IELTS_TOPICS)[number];

/** URL-safe slug, e.g. "Work, Business & Leadership" -> "work-business-leadership". */
export function topicSlug(topic: IeltsTopic): string {
  return topic
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function topicFromSlug(slug: string): IeltsTopic | undefined {
  return IELTS_TOPICS.find((t) => topicSlug(t) === slug);
}
