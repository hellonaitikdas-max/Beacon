import { useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, ArrowRight, Download } from 'lucide-react';
import {
  useGetEvent, getGetEventQueryKey, useGetEventParticipants, getGetEventParticipantsQueryKey,
} from '@workspace/api-client-react';
import type { Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, StatusTag } from '@/components/events';
import { errMessage, errStatus, pad } from '@/lib/beacon';
import { fmtTimestampIST, useTitle } from '@/lib/events';
import { participantsCsv } from '@/lib/participant-csv';

export default function Participants({ me, id }: { me: Member; id: number }) {
  const valid = Number.isInteger(id) && id > 0;
  const ev = useGetEvent(id, { query: { queryKey: getGetEventQueryKey(id), enabled: valid, refetchInterval: 15000 } });
  const e = ev.data;
  const owner = !!e && e.organiserId === me.id;
  const pq = useGetEventParticipants(id, {
    query: { queryKey: getGetEventParticipantsQueryKey(id), enabled: valid && owner, refetchInterval: 15000, refetchOnMount: 'always' },
  });
  useTitle(e ? `Participants — ${e.title}` : 'Participants');
  const [exporting, setExporting] = useState(false);
  const [exportErr, setExportErr] = useState<string | null>(null);

  const back = <Link href="/workspace/my-events" className="btn btn-line btn-sm mt-4" data-testid="link-back-my-events">Back to my events</Link>;
  if (!valid || errStatus(ev.error) === 404) return <><PageHead index="03" eyebrow="Participants" title="Not found" /><div className="px-5 md:px-10 py-8"><ErrorPanel message="This event does not exist or is not visible to you." />{back}</div></>;
  if (ev.error && !e) return <><PageHead index="03" eyebrow="Participants" title="Participants" /><div className="px-5 md:px-10 py-8"><ErrorPanel message={errMessage(ev.error, 'Could not load the event.')} onRetry={() => ev.refetch()} /></div></>;
  if (!e) return <div className="px-5 md:px-10 py-14 space-y-4"><div className="h-4 w-32 skeleton-bar" /><div className="h-14 w-2/3 skeleton-bar" /><div className="h-64 skeleton-bar mt-8" /></div>;
  if (!owner) return <><PageHead index="03" eyebrow="Participants" title="Organiser only" /><div className="px-5 md:px-10 py-8"><ErrorPanel message="Only the organiser of this event can view its participants." />{back}</div></>;

  const data = pq.data;
  const blocked = pq.isLoading || pq.isFetching || !!pq.error || !data || exporting;

  const doExport = async () => {
    if (blocked) return;
    setExportErr(null); setExporting(true);
    try {
      const r = await pq.refetch();
      if (r.error || !r.data) { setExportErr(errMessage(r.error, 'Could not refresh participants; export cancelled.')); return; }
      const blob = new Blob([participantsCsv(r.data.participants)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `beacon-event-${e.id}-participants.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setExportErr(errMessage(err, 'Could not download the participant export.'));
    } finally { setExporting(false); }
  };

  return (
    <>
      <PageHead index="03" eyebrow={`Participants / Event #${e.id}`} title={<span className="break-words">{e.title}</span>}>
        <div className="flex flex-wrap items-center gap-2"><StatusTag status={e.status} /></div>
      </PageHead>
      <div className="px-5 md:px-10 pt-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/workspace/my-events" className="mono text-[11px] tracking-[0.08em] inline-flex items-center gap-2 hover:text-[#ff3b00]" data-testid="link-back"><ArrowLeft size={13} /> MY EVENTS</Link>
        <Link href={`/workspace/events/${e.id}`} className="mono text-[11px] tracking-[0.08em] inline-flex items-center gap-2 hover:text-[#ff3b00]" data-testid="link-event-detail">EVENT DETAIL <ArrowRight size={13} /></Link>
      </div>
      <div className="mx-5 md:mx-10 my-6 grid grid-cols-1 md:grid-cols-[260px_1fr] gap-px bg-[#d8d6d0] border border-[#d8d6d0]">
        <div className="bg-[#111] text-[#f6f5f0] p-6">
          <div className="mono text-[11px] tracking-[0.1em] text-[#ff3b00]">TOTAL ENROLLED</div>
          <div className="mono text-[88px] font-bold leading-[0.9] tracking-[-0.06em] mt-3" data-testid="text-participant-total">{data ? pad(data.total) : '--'}</div>
          <div className="mono text-[11px] text-[#b9b7af] mt-3">{e.participationType === 'team' ? 'TEAM LEADERS ONLY' : e.participationType === 'volunteer' ? 'VOLUNTEERS' : 'INDIVIDUALS'} / REFRESH 15S</div>
        </div>
        <div className="bg-white p-6 flex flex-col justify-between gap-4">
          <p className="text-[14.5px] text-[#3a3a37] max-w-[60ch]">Private to you as organiser. {e.participationType === 'team' ? 'Each row is a team leader; teammates are not enrolled.' : e.participationType === 'volunteer' ? 'Each row is a volunteer sign-up; volunteers may withdraw their sign-up later.' : ''} Export refetches the list first, then downloads that fresh copy.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-signal btn-sm" onClick={doExport} disabled={blocked} data-testid="button-export-csv"><Download size={13} /> {exporting ? 'Preparing' : 'Download CSV'}</button>
            {exportErr && <span className="text-[13px] text-[#d9232e]" role="alert" data-testid="text-export-error">{exportErr}</span>}
          </div>
        </div>
      </div>
      <div className="px-5 md:px-10 pb-10">
        {pq.error && <ErrorPanel message={errMessage(pq.error, 'Could not load participants.')} onRetry={() => pq.refetch()} />}
        {pq.isLoading && <div className="space-y-px">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 skeleton-bar" />)}</div>}
        {data && data.participants.length === 0 && !pq.error && (
          <EmptyBlock code="ZERO ENROLLED" title="No one has registered yet." body={e.status === 'approved' ? 'Registrations appear here within 15 seconds of being confirmed.' : 'Registration opens once faculty approve this event.'} />
        )}
        {data && data.participants.length > 0 && (
          <div className="border border-[#d8d6d0] bg-white overflow-x-auto">
            <table className="w-full text-left min-w-[640px]" data-testid="table-participants">
              <thead className="mono text-[10.5px] tracking-[0.1em] text-[#52524e] bg-[#f6f5f0]">
                <tr>{['#', 'NAME', 'EMAIL', 'TEAM', 'REGISTERED (IST)'].map((h) => <th key={h} className="px-4 h-10 border-b border-[#d8d6d0] font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {data.participants.map((p, i) => (
                  <tr key={p.id} className="border-b border-[#d8d6d0] last:border-b-0 hover:bg-[#f6f5f0] snap" data-testid={`row-participant-${p.id}`}>
                    <td className="px-4 py-3 mono text-[11px] text-[#ff3b00]">{pad(i + 1, 3)}</td>
                    <td className="px-4 py-3 font-semibold text-[14px] break-words">{p.name}</td>
                    <td className="px-4 py-3 mono text-[12px] break-all">{p.email}</td>
                    <td className="px-4 py-3 text-[14px] break-words">{p.teamName ?? <span className="text-[#9a9890]">—</span>}</td>
                    <td className="px-4 py-3 mono text-[12px] whitespace-nowrap">{fmtTimestampIST(p.registeredAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
