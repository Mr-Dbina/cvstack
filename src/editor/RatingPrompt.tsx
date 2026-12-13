import { Star, X } from 'lucide-react';
import { useState } from 'react';
import { track } from '../events';

const KEY = 'cvstack.rating';

// Storage can be blocked. The prompt then shows again after a reload.
const wasAsked = () => {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
};
const storeAsked = () => {
  try {
    localStorage.setItem(KEY, 'done');
  } catch {}
};

/** Asks once on each device. A rating and a dismissal both count as an answer. */
export function RatingPrompt() {
  const [state, setState] = useState<'ask' | 'thanks' | 'closed'>(() => (wasAsked() ? 'closed' : 'ask'));
  if (state === 'closed') return null;

  const rate = (rating: number) => {
    track({ name: 'rating_submitted', rating });
    storeAsked();
    setState('thanks');
  };

  return (
    <section className="notice rating" aria-label="Rating">
      <p role="status">{state === 'ask' ? 'Your PDF is ready. How was CV Stack?' : 'Thanks for your rating.'}</p>
      {state === 'ask' && (
        <div className="rating-stars" role="group" aria-label="Rate from 1 to 5 stars">
          {[1, 2, 3, 4, 5].map((rating) => (
            <button
              key={rating}
              type="button"
              className="icon-button"
              aria-label={rating === 1 ? '1 star' : `${rating} stars`}
              onClick={() => rate(rating)}
            >
              <Star aria-hidden />
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label="Close rating"
        onClick={() => {
          storeAsked();
          setState('closed');
        }}
      >
        <X aria-hidden />
      </button>
    </section>
  );
}
