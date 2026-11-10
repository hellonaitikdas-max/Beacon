import type { EventParticipant } from '@workspace/api-client-react';

export function csvCell(value: string) {
  // Leading whitespace/control characters must not disguise a spreadsheet formula.
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function participantsCsv(rows: EventParticipant[]) {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const result = [['Name', 'Email', 'Team', 'Registered at (IST)'].map(csvCell).join(',')];
  for (const row of rows) result.push([
    row.name, row.email, row.teamName ?? '', `${time.format(new Date(row.registeredAt))} IST`,
  ].map(csvCell).join(','));
  return '\uFEFF' + result.join('\r\n') + '\r\n';
}
