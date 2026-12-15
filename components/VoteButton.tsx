'use client';

import { useEffect, useId, useState } from 'react';
import { restoreVote, saveVote, type Vote } from '@/lib/browserVote';

const compactVotes = new Intl.NumberFormat('en-US', {
  notation: 'compact', minimumFractionDigits: 1, maximumFractionDigits: 1,
});

type VoteRequest = { status: 'pending' | 'failed'; pressed: boolean };

export default function VoteButton({ id, name, votes, updatedAt }: {
  id: string; name: string; votes: number; updatedAt: string;
}) {
  const [confirmed, setConfirmed] = useState<Vote>({ pressed: false, count: votes });
  const [request, setRequest] = useState<VoteRequest | null>(null);
  const errorId = useId();

  useEffect(() => {
    setConfirmed(restoreVote(id, votes, updatedAt));
  }, [id, votes, updatedAt]);

  // Derive the preview from the last confirmation. A failed undo at zero
  // must restore zero, even though the preview can't go below zero.
  const pending = request?.status === 'pending';
  const failed = request?.status === 'failed';
  const pressed = pending ? request.pressed : confirmed.pressed;
  const count = pressed === confirmed.pressed
    ? confirmed.count
    : Math.max(0, confirmed.count + (pressed ? 1 : -1));
  const exactTotal = `${count} ${count === 1 ? 'vote' : 'votes'}`;
  const action = failed
    ? (request.pressed ? `Retry upvote for ${name}` : `Retry removing upvote for ${name}`)
    : `Upvote ${name}`;

  async function toggle(e: React.MouseEvent) {
    e.stopPropagation();
    if (pending) return;
    // Retry the same operation even if fresh totals arrived after the failure.
    const next = failed ? request.pressed : !confirmed.pressed;
    setRequest({ status: 'pending', pressed: next });
    try {
      setConfirmed(await saveVote(id, next, updatedAt));
      setRequest(null);
    } catch {
      setRequest({ status: 'failed', pressed: next });
    }
  }

  return (
    <div>
      <button type="button" aria-pressed={pressed} aria-label={`${action}, ${exactTotal}`}
        aria-describedby={failed ? errorId : undefined}
        title={exactTotal}
        aria-busy={pending} aria-disabled={pending} onClick={toggle}
        className={`flex flex-wrap items-center gap-1 py-1 text-xs hover:text-lime
                   focus-visible:outline-lime aria-disabled:cursor-wait ${pressed ? 'text-lime font-semibold' : 'text-white/70'}`}>
        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 4l8 16H4L12 4z" />
        </svg>
        {count < 1_000 ? count : compactVotes.format(count)}
        {failed && <span className="font-semibold text-lime underline">Retry</span>}
      </button>
      {failed && (
        <p id={errorId} role="alert" className="text-xs text-red-300">
          {request.pressed ? 'Upvote not confirmed.' : 'Vote removal not confirmed.'}
        </p>
      )}
    </div>
  );
}
