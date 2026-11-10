import { Link } from 'wouter';
import { teamSizeIssue } from '@/lib/teams';

/** Requirements are for registration, not restrictions on a member's right to leave. */
export function TeamSizeNotice({ memberCount, minimum, maximum, isRegistered = false, teamId }: {
  memberCount: number; minimum: number | null; maximum: number | null; isRegistered?: boolean; teamId?: number;
}) {
  const issue = teamSizeIssue(memberCount, minimum, maximum);
  if (!issue) return null;
  return (
    <div className="border-l-4 border-[#ff3b00] bg-[#f6f5f0] px-4 py-3 text-[14px] space-y-2" role="status" data-testid="notice-team-size">
      <p className="font-semibold">{issue}</p>
      <p>{isRegistered ? 'Your existing receipt is preserved. Review the roster before the event; members may still leave.' : 'Only the leader plus accepted teammates count. Pending requests and open role spots do not count.'}</p>
      {teamId != null && <Link href={`/workspace/teams/${teamId}`} className="btn btn-line btn-sm" data-testid="link-recruit-team">Manage team recruitment</Link>}
    </div>
  );
}
