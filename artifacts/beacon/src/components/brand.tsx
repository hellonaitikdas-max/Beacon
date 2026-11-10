import { Link } from 'wouter';
import { useHealthCheck, getHealthCheckQueryKey } from '@workspace/api-client-react';
import type { Role } from '@workspace/api-client-react';
import { ROLE_COLOR, ROLE_LABEL } from '@/lib/beacon';

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true">
      <rect width="96" height="96" fill="#FF3B00" />
      <rect x="20" y="20" width="12" height="56" fill="#fff" />
      <rect x="40" y="38" width="36" height="12" fill="#fff" />
      <rect x="40" y="58" width="24" height="12" fill="#fff" />
      <rect x="40" y="20" width="12" height="12" fill="#111" />
    </svg>
  );
}

export function Wordmark({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3" data-testid="link-home">
      <Mark />
      <span className="text-[19px] font-bold tracking-[-0.03em] leading-none">Beacon</span>
    </Link>
  );
}

export function SystemStatus({ compact = false }: { compact?: boolean }) {
  const { data, isLoading, isError } = useHealthCheck({
    query: { queryKey: getHealthCheckQueryKey(), refetchInterval: 30000 },
  });
  const ok = !isError && data?.status === 'ok';
  const label = isLoading ? 'CHECKING' : ok ? 'OPERATIONAL' : isError ? 'DEGRADED' : (data?.status ?? 'UNKNOWN').toUpperCase();
  const color = isLoading ? '#E5A000' : ok ? '#008A4B' : '#D9232E';
  return (
    <span className="mono text-[11px] tracking-[0.08em] flex items-center gap-2" data-testid="status-system">
      <span className="inline-block w-2 h-2 blink" style={{ background: color }} />
      {compact ? label : <>SYSTEM: {label}</>}
    </span>
  );
}

export function RoleTag({ role }: { role: Role }) {
  return (
    <span className={`mono inline-flex items-center h-6 px-2 text-[10.5px] font-semibold tracking-[0.1em] uppercase ${ROLE_COLOR[role]}`} data-testid={`tag-role-${role}`}>
      {ROLE_LABEL[role]}
    </span>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="border-t border-[#d8d6d0]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="grid grid-cols-12 gap-4 py-5 border-b border-[#d8d6d0]">
          <div className="col-span-4 h-4 skeleton-bar" />
          <div className="col-span-3 h-4 skeleton-bar opacity-70" />
          <div className="col-span-2 h-4 skeleton-bar opacity-50" />
        </div>
      ))}
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="border border-[#d9232e] bg-white" data-testid="panel-error">
      <div className="bg-[#d9232e] text-white mono text-[11px] tracking-[0.1em] px-4 py-2">FAULT / SIGNAL LOST</div>
      <div className="p-5 flex flex-col md:flex-row md:items-center gap-4 justify-between">
        <p className="text-[15px]">{message}</p>
        {onRetry && (
          <button className="btn btn-line btn-sm" onClick={onRetry} data-testid="button-retry">
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
