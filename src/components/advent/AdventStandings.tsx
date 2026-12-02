import type { AdventStanding } from '@/lib/adventStandings';

const RANK_COLORS = ['text-yellow-400', 'text-muted', 'text-amber'];

export function AdventStandings({
  standings,
  totalDays,
  currentUserId,
}: {
  standings: AdventStanding[];
  totalDays: number;
  currentUserId: string;
}) {
  return (
    <div className="bg-cream rounded-xl overflow-hidden mb-4" style={{ border: '0.5px solid #E5DDD0' }}>
      <p className="text-xs font-semibold text-[#666] uppercase tracking-wider px-5 pt-5 pb-3">
        Standings ({standings.length})
      </p>
      <div className="grid grid-cols-[2.5rem_1fr_4.5rem_4rem] px-5 py-2.5 text-xs text-[#999] font-medium" style={{ borderTop: '0.5px solid #E5DDD0', borderBottom: '0.5px solid #E5DDD0' }}>
        <span>#</span>
        <span>Participant</span>
        <span className="text-right">Days</span>
        <span className="text-right">Total</span>
      </div>
      <div className="divide-y divide-[#E5DDD0]">
        {standings.map((s, idx) => {
          const isCurrentUser = s.userId === currentUserId;
          const rankColor = RANK_COLORS[idx] ?? 'text-[#666]';

          return (
            <div
              key={s.userId}
              className={`grid grid-cols-[2.5rem_1fr_4.5rem_4rem] px-5 py-3 items-center ${
                isCurrentUser ? 'bg-[#EDE7D5]' : ''
              }`}
            >
              <span className={`text-sm font-bold ${rankColor}`}>{idx + 1}</span>
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-[#E5DDD0] flex items-center justify-center text-xs font-bold text-[#0D0D0D] shrink-0">
                  {s.discordUsername[0]?.toUpperCase()}
                </div>
                <span className="text-sm text-[#0D0D0D] truncate">
                  {s.discordUsername}
                  {isCurrentUser && <span className="text-[#999] ml-1 text-xs">(you)</span>}
                </span>
              </div>
              <span className="text-right text-sm text-[#666]">{s.daysCompleted} / {totalDays}</span>
              <span className="text-right text-sm font-semibold text-[#0D0D0D]">
                {s.total}
                {s.pending > 0 && <span className="text-amber ml-0.5 text-xs">+?</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
