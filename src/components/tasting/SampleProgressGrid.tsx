import Link from 'next/link';

interface Sample {
  id: string;
  label: string;
  display_order: number;
}

type CellState = 'done' | 'current' | 'locked';

/**
 * The sample the participant should work on next: the first one not yet
 * revealed, or in all-nose-first blinds the first one not yet nosed.
 * Samples must already be sorted by display_order.
 */
export function findCurrentSampleId(
  samples: Sample[],
  revealedSampleIds: Set<string>,
  nosedSampleIds: Set<string>,
  allNoseFirst: boolean,
): string | null {
  if (allNoseFirst) {
    const firstUnnosed = samples.find(s => !nosedSampleIds.has(s.id) && !revealedSampleIds.has(s.id));
    if (firstUnnosed) return firstUnnosed.id;
  }
  return samples.find(s => !revealedSampleIds.has(s.id))?.id ?? null;
}

const TONES = {
  dark: {
    done: 'bg-amber border-amber text-black',
    current: 'bg-[#0D0D0D] border-amber',
    locked: 'bg-[#1A1A1A] border-[#3A3A3A] text-[#777]',
    dot: 'bg-amber',
    label: 'text-parchment',
    labelCurrent: 'text-amber font-semibold',
    labelLocked: 'text-[#8A8A8A]',
    viewing: 'ring-2 ring-parchment/70 ring-offset-2 ring-offset-[#0D0D0D]',
    focus: 'focus-visible:ring-2 focus-visible:ring-amber',
    caption: 'text-muted',
  },
  light: {
    done: 'bg-amber border-amber text-black',
    current: 'bg-cream border-amber',
    locked: 'bg-[#EDE7D5] border-[#DDD3BF] text-[#999]',
    dot: 'bg-amber',
    label: 'text-[#0D0D0D]',
    labelCurrent: 'text-[#9A6F22] font-semibold',
    labelLocked: 'text-[#8A8A8A]',
    viewing: 'ring-2 ring-[#0D0D0D]/60 ring-offset-2 ring-offset-cream',
    focus: 'focus-visible:ring-2 focus-visible:ring-amber',
    caption: 'text-[#999]',
  },
} as const;

const NOSED_STYLE = { background: 'linear-gradient(to bottom, #C9973F 50%, #0D0D0D 50%)' };

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true">
      <path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V7H4a1.5 1.5 0 0 0-1.5 1.5v5A1.5 1.5 0 0 0 4 15h8a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 12 7h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 6H6V4.5a2 2 0 1 1 4 0V7Z" />
    </svg>
  );
}

interface SampleProgressGridProps {
  blindId: string;
  samples: Sample[];
  revealedSampleIds: Set<string>;
  nosedSampleIds?: Set<string>;
  nosingEnabled?: boolean;
  allNoseFirst?: boolean;
  /** The sample whose page is open, if any; outlined so you can tell where you are. */
  viewingSampleId?: string | null;
  tone?: 'dark' | 'light';
  /** Samples per row. Defaults to 6, which lays out an advent calendar as 4 rows. */
  columns?: number;
  /** Whether the current sample is a link. Off before the blind is active. */
  linkCurrent?: boolean;
}

/**
 * Progress through a blind's samples, one cell per sample with its label
 * underneath. Done samples and the current one are links; later ones are locked.
 */
export function SampleProgressGrid({
  blindId,
  samples,
  revealedSampleIds,
  nosedSampleIds = new Set(),
  nosingEnabled = false,
  allNoseFirst = false,
  viewingSampleId = null,
  tone = 'dark',
  columns = 6,
  linkCurrent = true,
}: SampleProgressGridProps) {
  const t = TONES[tone];
  const currentId = findCurrentSampleId(samples, revealedSampleIds, nosingEnabled ? nosedSampleIds : new Set(), nosingEnabled && allNoseFirst);
  const cols = Math.max(1, Math.min(columns, samples.length));

  return (
    <ol className="grid gap-x-1 gap-y-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {samples.map(sample => {
        const state: CellState = revealedSampleIds.has(sample.id)
          ? 'done'
          : sample.id === currentId
          ? 'current'
          : 'locked';
        const isNosed = nosingEnabled && state !== 'done' && nosedSampleIds.has(sample.id);
        const isViewing = sample.id === viewingSampleId;

        const statusText = state === 'done' ? 'done' : state === 'current' ? (isNosed ? 'current, nosed' : 'current') : (isNosed ? 'nosed, locked' : 'locked');
        const name = /^[A-Za-z]$/.test(sample.label) ? `Sample ${sample.label}` : sample.label;
        const accessibleName = `${name}, ${statusText}${isViewing ? ', viewing' : ''}`;

        const circle = (
          <span
            className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-sm font-semibold overflow-hidden transition-colors ${t[state]} ${isViewing ? t.viewing : ''}`}
            style={isNosed ? NOSED_STYLE : undefined}
          >
            {state === 'done' && <span aria-hidden="true">✓</span>}
            {state === 'current' && !isNosed && (
              <span className={`w-2.5 h-2.5 rounded-full motion-safe:animate-pulse ${t.dot}`} aria-hidden="true" />
            )}
            {state === 'locked' && !isNosed && <LockIcon />}
          </span>
        );

        const label = (
          <span
            className={`mt-1 text-[11px] leading-tight text-center truncate max-w-full ${
              state === 'current' ? t.labelCurrent : state === 'locked' ? t.labelLocked : t.label
            } ${isViewing ? 'underline underline-offset-2' : ''}`}
          >
            {sample.label}
          </span>
        );

        const cellClass = 'flex flex-col items-center min-w-0 rounded-md py-1';
        const navigable = (state === 'done' || (state === 'current' && linkCurrent)) && !isViewing;

        return (
          <li key={sample.id} className="min-w-0">
            {navigable ? (
              <Link
                href={`/blinds/${blindId}/taste/${sample.id}`}
                aria-label={accessibleName}
                title={accessibleName}
                className={`${cellClass} outline-none hover:opacity-80 ${t.focus}`}
              >
                {circle}
                {label}
              </Link>
            ) : (
              <div
                className={cellClass}
                aria-label={accessibleName}
                title={accessibleName}
                aria-current={isViewing ? 'page' : undefined}
                role="img"
              >
                {circle}
                {label}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
