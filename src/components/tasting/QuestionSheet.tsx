'use client';

import { useState, useEffect, useTransition, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { saveAnswerDraft, submitSample, submitNosing, initAnswers } from '@/app/blinds/[blindId]/taste/[sampleId]/actions';
import { Button } from '@/components/ui/Button';
import { FreeTextQuestion } from './FreeTextQuestion';
import { NumericQuestion } from './NumericQuestion';
import { DropdownQuestion } from './DropdownQuestion';
import { YesNoQuestion } from './YesNoQuestion';
import { WHISKEY_TYPES } from '@/lib/constants/whiskeyTypes';

const DRAFT_SAVE_DELAY_MS = 600;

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
  const [answerIds] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    existingAnswers.forEach(a => { init[a.question_id] = a.id; });
    return init;
  });
  const initialized = useRef(false);
  const draftTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Init answer rows exactly once, outside render via useEffect
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const missingIds = questions.map(q => q.id).filter(id => !answerIds[id]);
    if (missingIds.length > 0) {
      initAnswers(missingIds).catch(console.error);
    }
  // answerIds intentionally omitted — snapshot at mount only
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finishedQuestion = questions.find(q => q.attribute.name === 'finished');
  const finishTypeQuestion = questions.find(q => q.attribute.name === 'finish_type');
  const finishedValue = finishedQuestion ? (values[finishedQuestion.id] ?? 'no') : null;

  // Server actions are dispatched one at a time, so typed fields save after a
  // pause rather than per keystroke — otherwise a submit queues behind every
  // pending save. Drafts only matter if the user leaves and comes back; the
  // submit itself sends the final values.
  function handleChange(questionId: string, value: string, { debounce = false } = {}) {
    setValues(prev => ({ ...prev, [questionId]: value }));

    const timers = draftTimers.current;
    clearTimeout(timers.get(questionId));
    timers.delete(questionId);

    if (debounce) {
      timers.set(questionId, setTimeout(() => {
        timers.delete(questionId);
        saveAnswerDraft(questionId, value).catch(console.error);
      }, DRAFT_SAVE_DELAY_MS));
    } else {
      saveAnswerDraft(questionId, value).catch(console.error);
    }
  }

  function handleSubmit() {
    // Drop pending drafts so none land after the answers are locked
    for (const timer of draftTimers.current.values()) clearTimeout(timer);
    draftTimers.current.clear();

    // Includes values never explicitly saved via handleChange (e.g. the
    // boolean default 'no')
    const finalValues = Object.fromEntries(
      questions.filter(q => values[q.id] !== undefined).map(q => [q.id, values[q.id]!])
    );

    startTransition(async () => {
      if (phase === 'nose') {
        const result = await submitNosing(blindId, sampleId, finalValues);
        router.push(result.redirectTo);
      } else {
        await submitSample(blindId, sampleId, finalValues);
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
                onChange={v => handleChange(q.id, v, { debounce: true })}
                placeholder="0"
              />
            ) : attr.input_type === 'textarea' ? (
              <FreeTextQuestion
                value={value}
                onChange={v => handleChange(q.id, v, { debounce: true })}
                placeholder="Your thoughts…"
                multiline
              />
            ) : (
              <FreeTextQuestion
                value={value}
                onChange={v => handleChange(q.id, v, { debounce: true })}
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
