'use client';

import { useEffect, useState } from 'react';
import { restoreVote, saveVote, type Vote } from '@/lib/browserVote';

const compactVotes = new Intl.NumberFormat('en-US', {
  notation: 'compact', minimumFractionDigits: 1, maximumFractionDigits: 1,
});

export default function VoteButton({ id, name, votes, updatedAt }: {
  id: string; name: string; votes: number; updatedAt: string;
}) {
  const [confirmed, setConfirmed] = useState<Vote>({ pressed: false, count: votes });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    setConfirmed(restoreVote(id, votes, updatedAt));
  }, [id, votes, updatedAt]);

  // Derive the preview from the last confirmation. A failed undo at zero
  // must restore zero, even though the preview can't go below zero.
  const pressed = pending ? !confirmed.pressed : confirmed.pressed;
  const count = pending ? Math.max(0, confirmed.count + (pressed ? 1 : -1)) : confirmed.count;
  const exactTotal = `${count} ${count === 1 ? 'vote' : 'votes'}`;

  async function toggle(e: React.MouseEvent) {
    e.stopPropagation();
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      setConfirmed(await saveVote(id, !confirmed.pressed, updatedAt));
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button type="button" aria-pressed={pressed} aria-label={`Upvote ${name}, ${exactTotal}`}
        title={exactTotal}
        aria-busy={pending} disabled={pending} onClick={toggle}
        className={`flex items-center gap-1 py-1 text-xs hover:text-lime ${pressed ? 'text-lime font-semibold' : 'text-white/70'}`}>
        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 4l8 16H4L12 4z" />
        </svg>
        {count < 1_000 ? count : compactVotes.format(count)}
      </button>
      {error && <p className="text-xs text-red-300" role="alert">Vote not confirmed. Try again.</p>}
    </div>
  );
}
