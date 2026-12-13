import { z } from 'zod';

export const letterSchema = z.object({
  id: z.string().min(1),
  /** Empty while no CV is chosen. Can also name a CV that was deleted later. */
  cvId: z.string(),
  company: z.string(),
  role: z.string(),
  jobDescription: z.string(),
  /** Plain text with the greeting and the sign-off. An empty line starts a new paragraph. */
  body: z.string(),
  updatedAt: z.iso.datetime(),
});

export type CoverLetter = z.infer<typeof letterSchema>;

export const blankLetter = (cvId: string): CoverLetter => ({
  id: crypto.randomUUID(),
  cvId,
  company: '',
  role: '',
  jobDescription: '',
  body: '',
  updatedAt: new Date().toISOString(),
});

export function letterName({ role, company }: CoverLetter) {
  if (role.trim() && company.trim()) return `${role.trim()} at ${company.trim()}`;
  return role.trim() || company.trim() || 'Untitled cover letter';
}

export const toParagraphs = (body: string) => body.trim().split(/\n\s*\n/);
