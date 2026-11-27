export function eventEnded(event, clock) {
  if (event.end !== clock.date) return event.end < clock.date;
  const closing = event.time?.match(/[-–](\d{2}):(\d{2})$/);
  return Boolean(closing && clock.seconds >= Number(closing[1]) * 3600 + Number(closing[2]) * 60);
}
