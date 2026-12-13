import { z } from 'zod';

export const STATUSES = ['applied', 'interview', 'offer', 'rejected', 'hired'] as const;

export const STATUS_LABELS: Record<(typeof STATUSES)[number], string> = {
  applied: 'Applied',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  hired: 'Hired',
};

export const applicationSchema = z.object({
  id: z.string().min(1),
  company: z.string(),
  role: z.string(),
  url: z.string(),
  // Cards saved before the Favourites column was removed move to the first column, so none disappear.
  status: z.preprocess((status) => (status === 'favourites' ? 'applied' : status), z.enum(STATUSES)),
  notes: z.string(),
  /** Empty without a CV. Cards from before this field have none, and the CV can be deleted later. */
  cvId: z.string().default(''),
  /** YYYY-MM-DD, or empty while the user has not applied. */
  appliedOn: z.union([z.literal(''), z.iso.date()]),
  /** Order in the column. Can be a fraction, so a card can move between two others without changing them. */
  position: z.number(),
  updatedAt: z.iso.datetime(),
});

export type Application = z.infer<typeof applicationSchema>;
