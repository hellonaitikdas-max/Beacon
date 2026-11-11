import { Link } from 'wouter';
import { useHealthCheck, getHealthCheckQueryKey } from '@workspace/api-client-react';
import type { Role } from '@workspace/api-client-react';
import { ROLE_COLOR, ROLE_LABEL } from '@/lib/beacon';

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true" focusable="false" shapeRendering="geometricPrecision" style={{ flexShrink: 0, display: 'block' }}>
      <rect width="80" height="80" fill="#FF3B00" />
      <g fill="#fff">
        <path d="m33.42 21.24-22.91-6.77v16.54l22.91-6.77v-3z" />
        <path d="m46.55 21.24v3l22.94 6.77v-16.54l-22.94 6.77z" />
        <path fillRule="evenodd" d="m45.35 31.74h-10.67l-4.27 30.09h-2.62v3.970h24.39v-3.97h-2.58l-4.25-30.09zm-3.91 11.970h-2.86v-7.25h2.86v7.25z" />
        <path d="m47.26 27.59h-14.5v2.97h14.5v-2.97z" />
        <path d="m36.47 20.27h-1.79v6.05h1.79v-6.05z" />
        <path d="m42.23 20.27h-4.36v6.05h4.36v-6.05z" />
        <path d="m45.37 20.27h-1.76v6.05h1.76v-6.05z" />
        <path d="m40.01 13.68-6.59 4.79v0.33h13.14v-0.33l-6.550-4.79z" />
      </g>
    </svg>
  );
}

export function Wordmark({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3" data-testid="link-home" aria-label="Beacon home">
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
