import { z } from 'zod';

const COUNTED = ['cv_started', 'interview_started', 'interview_completed', 'cv_exported', 'letter_exported'] as const;

/** Holds no text from the user, so an event can never carry personal data. */
export const eventSchema = z.discriminatedUnion('name', [
  z.object({ name: z.enum(COUNTED) }),
  z.object({ name: z.literal('rating_submitted'), rating: z.int().min(1).max(5) }),
]);

/** Never blocks or fails the action it counts. Events are lost while the browser is offline. */
export function track(event: z.infer<typeof eventSchema>) {
  void fetch('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
    keepalive: true,
  }).catch(() => {});
}
