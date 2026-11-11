import type { CampusEvent, EventContactStatus } from '@workspace/api-client-react';

const STYLE: Record<EventContactStatus, string> = {
  accepted: 'bg-[#008a4b] text-white',
  pending: 'bg-[#e5a000] text-[#111]',
  declined: 'bg-[#d9232e] text-white',
};

/** Accepted POCs are public; pending/declined are only returned to the organiser and reviewers. */
export function EventContacts({ e }: { e: CampusEvent }) {
  const contacts = e.contacts ?? [];
  if (!contacts.length) return null;
  const privileged = contacts.some((c) => c.status !== 'accepted');
  return (
    <div className="px-5 py-4 border-t border-[#d8d6d0] font-sans" data-testid="panel-event-contacts">
      <div className="eyebrow">Points of contact</div>
      <ul className="mt-3 flex flex-wrap gap-2">
        {contacts.map((c) => (
          <li key={c.id} className="inline-flex items-center border border-[#d8d6d0]" data-testid={`row-contact-${c.memberId}`}>
            <span className="h-8 w-8 inline-flex items-center justify-center bg-[#111] text-[#f6f5f0] mono text-[11px] font-bold">{c.name.split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase()}</span>
            <span className="px-3 text-[14px] font-semibold">{c.name}</span>
            {c.status !== 'accepted' && <span className={`mono text-[10px] tracking-[0.08em] px-2 h-8 inline-flex items-center uppercase ${STYLE[c.status]}`} data-testid={`status-contact-${c.memberId}`}>{c.status}</span>}
          </li>
        ))}
      </ul>
      {privileged && <p className="mono text-[10.5px] text-[#52524e] mt-2">PENDING AND DECLINED INVITATIONS ARE VISIBLE ONLY TO THE ORGANISER AND REVIEWERS.</p>}
    </div>
  );
}
