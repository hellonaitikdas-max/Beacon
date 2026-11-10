import type { CampusEvent } from '@workspace/api-client-react';

type CalendarEvent = Pick<CampusEvent, 'title' | 'description' | 'date' | 'startTime' | 'endTime' | 'venue' | 'registrationDeadline'>;

/** Event date + HH:mm interpreted in Asia/Kolkata (+05:30) -> UTC compact YYYYMMDDTHHmmssZ */
export function istToUtcCompact(date: string, time: string): string {
  const calendarDay = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(calendarDay.getTime()) ||
    calendarDay.toISOString().slice(0, 10) !== date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Invalid event date or time');
  }
  const ms = Date.parse(`${date}T${time}:00+05:30`);
  if (Number.isNaN(ms)) throw new Error('Invalid event date or time');
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function getGoogleCalendarUrl(event: CalendarEvent): string {
  const start = istToUtcCompact(event.date, event.startTime);
  const end = istToUtcCompact(event.date, event.endTime);
  if (end <= start) throw new Error('Event must end after it starts');
  const deadline = new Date(event.registrationDeadline);
  if (Number.isNaN(deadline.getTime())) throw new Error('Invalid registration deadline');
  const formattedDeadline = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(deadline);
  const part = (key: string) => formattedDeadline.find((p) => p.type === key)!.value;
  const deadlineText = `${part('year')}.${part('month')}.${part('day')} ${part('hour')}:${part('minute')} IST`;
  const details = `${event.description}\n\nRegistration deadline: ${deadlineText} (Asia/Kolkata, UTC+05:30)`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${start}/${end}`,
    details,
    location: event.venue,
    ctz: 'Asia/Kolkata',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
