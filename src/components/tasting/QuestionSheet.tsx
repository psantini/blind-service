'use client';

import { useState, useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { submitSample, submitNosing } from '@/app/blinds/[blindId]/taste/[sampleId]/actions';
import { Button } from '@/components/ui/Button';
import { FreeTextQuestion } from './FreeTextQuestion';
import { NumericQuestion } from './NumericQuestion';
import { DropdownQuestion } from './DropdownQuestion';
import { YesNoQuestion } from './YesNoQuestion';
import { WHISKEY_TYPES } from '@/lib/constants/whiskeyTypes';

// Drafts live in the browser until submit, so typing makes no server calls.
// Keyed by user so a shared device never shows one person's draft to another.
function draftKey(userId: string, sampleId: string, phase: string) {
  return `draft:${userId}:${sampleId}:${phase}`;
}

function readDraft(key: string): Record<string, string> | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, values: Record<string, string>) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Storage unavailable (private mode, quota) — the sheet still works
  }
}

function clearDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore — see writeDraft
  }
}

interface Question {
  id: string;
  round: string;
  attribute: {
    id: string;
    name: string;
    input_type: string;
    scoring_type: string;
    brackets: Array<{ max_delta: number; points: number }> | null;
  };
}

interface ExistingAnswer {
  id: string;
  question_id: string;
  value: string | null;
  submitted_at: string | null;
}

interface QuestionSheetProps {
  userId: string;
  blindId: string;
  sampleId: string;
  sampleLabel: string;
  questions: Question[];
  existingAnswers: ExistingAnswer[];
  phase: 'nose' | 'taste';
  nextSampleLabel?: string;
  participants?: string[];
}

export function QuestionSheet({
  userId,
  blindId,
  sampleId,
  sampleLabel,
  questions,
  existingAnswers,
  phase,
  nextSampleLabel,
  participants = [],
}: QuestionSheetProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    existingAnswers.forEach(a => {
      if (a.value !== null) init[a.question_id] = a.value;
    });
    // Pre-populate boolean questions with 'no' so the visual default is persisted on submit
    for (const q of questions) {
      if (q.attribute.input_type === 'boolean' && init[q.id] === undefined) {
        init[q.id] = 'no';
      }
    }
    return init;
  });
  const storageKey = draftKey(userId, sampleId, phase);

  // Restore after mount: localStorage isn't available during the server render
  useEffect(() => {
    const draft = readDraft(storageKey);
    if (!draft) return;
    const questionIds = new Set(questions.map(q => q.id));
    const restored = Object.fromEntries(
      Object.entries(draft).filter(([qId, v]) => questionIds.has(qId) && typeof v === 'string')
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValues(prev => ({ ...prev, ...restored }));
  // questions are fixed for the life of the sheet
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const finishedQuestion = questions.find(q => q.attribute.name === 'finished');
  const finishTypeQuestion = questions.find(q => q.attribute.name === 'finish_type');
  const finishedValue = finishedQuestion ? (values[finishedQuestion.id] ?? 'no') : null;

  function handleChange(questionId: string, value: string) {
    setValues(prev => {
      const next = { ...prev, [questionId]: value };
      writeDraft(storageKey, next);
      return next;
    });
  }

  function handleSubmit() {
    // Every question is sent — unanswered ones as null — so each gets a
    // submitted answer row. Includes defaults never touched (boolean 'no').
    const finalValues = Object.fromEntries(
      questions.map(q => [q.id, values[q.id] ?? null])
    );

    startTransition(async () => {
      if (phase === 'nose') {
        const result = await submitNosing(blindId, sampleId, finalValues);
        clearDraft(storageKey);
        router.push(result.redirectTo);
      } else {
        await submitSample(blindId, sampleId, finalValues);
        clearDraft(storageKey);
      }
    });
  }

  // Sort questions: standard order, then custom
  const ORDER = ['type', 'proof', 'age', 'finished', 'finish_type', 'distillery', 'bottle guess', 'who submitted this', 'rating', 'thoughts'];
  const sortedQuestions = [...questions].sort((a, b) => {
    const ai = ORDER.indexOf(a.attribute.name);
    const bi = ORDER.indexOf(b.attribute.name);
    if (ai === -1 && bi === -1) return 0;
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });

  return (
    <div className="space-y-4">
      {sortedQuestions.map(q => {
        const attr = q.attribute;
        const value = values[q.id] ?? '';
        const isFinishType = attr.name === 'finish_type';
        const isScored = attr.scoring_type !== 'none';
        const maxPts = isScored
          ? attr.scoring_type === 'bracket'
            ? Math.max(0, ...((attr.brackets ?? []).map(b => b.points)))
            : (attr.brackets?.[0]?.points ?? 3)
          : 0;

        // Finish type: always show, but conditionally hint
        if (isFinishType && !finishTypeQuestion) return null;

        return (
          <div
            key={q.id}
            className={`bg-cream rounded-xl p-4 ${isFinishType ? 'ml-4 bg-[#EDE7D5]' : ''}`}
            style={{ border: '0.5px solid #E5DDD0' }}
          >
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-semibold text-[#0D0D0D] capitalize">
                {attr.name === 'finish_type' ? 'Finish type' : attr.name}
              </label>
              {isScored && <span className="text-xs text-[#999]">up to {maxPts} pts</span>}
            </div>
            {attr.scoring_type === 'bracket' && (
              <p className="text-xs text-[#999] mb-2">Scored by proximity — closer = more points</p>
            )}

            {isFinishType && finishedValue === 'no' && (
              <p className="text-xs text-[#999] italic mb-2">
                Optional — your finish type guess will still be scored even if you said No above.
              </p>
            )}

            {attr.name === 'finished' ? (
              <YesNoQuestion
                value={value || 'no'}
                onChange={v => handleChange(q.id, v)}
              />
            ) : attr.input_type === 'dropdown' ? (
              <DropdownQuestion
                value={value}
                options={
                  attr.name === 'who submitted this' && participants.length > 0
                    ? participants.map(p => ({ value: p, label: p }))
                    : WHISKEY_TYPES.map(t => ({ value: t, label: t }))
                }
                onChange={v => handleChange(q.id, v)}
              />
            ) : attr.input_type === 'numeric' ? (
              <NumericQuestion
                value={value}
                onChange={v => handleChange(q.id, v)}
                placeholder="Your guess"
              />
            ) : attr.input_type === 'textarea' ? (
              <FreeTextQuestion
                value={value}
                onChange={v => handleChange(q.id, v)}
                placeholder="Your thoughts…"
                multiline
              />
            ) : (
              <FreeTextQuestion
                value={value}
                onChange={v => handleChange(q.id, v)}
                placeholder={attr.name === 'distillery' ? 'e.g. Buffalo Trace' : 'e.g. oloroso sherry'}
              />
            )}
          </div>
        );
      })}

      <div className="flex items-center justify-between pt-2 border-t border-[#222] mt-6">
        <p className="text-xs text-[#999]">
          {phase === 'nose'
            ? 'Submitting locks in your nose notes'
            : nextSampleLabel
            ? `Submitting reveals the answer and unlocks Sample ${nextSampleLabel}`
            : 'Submitting reveals the answer'}
        </p>
        <Button onClick={handleSubmit} disabled={isPending}>
          {isPending
            ? 'Submitting...'
            : phase === 'nose'
            ? `Submit nosing — Sample ${sampleLabel}`
            : `Submit Sample ${sampleLabel}`}
        </Button>
      </div>
    </div>
  );
}
