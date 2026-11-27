export const latitude = 44.8175;
export const longitude = 20.458;

const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

export function belgradeTime(epoch) {
  const parts = Object.fromEntries(localTime.formatToParts(epoch).map(({ type, value }) => [type, value]));
  const midnight = Date.UTC(+parts.year, +parts.month - 1, +parts.day);
  const date = offset => new Date(midnight + offset * 86400000).toISOString().slice(0, 10).replaceAll('-', '');
  const weekday = (new Date(midnight).getUTCDay() + 6) % 7;
  return {
    date: date(0), yesterday: date(-1), weekday, seconds: +parts.hour * 3600 + +parts.minute * 60 + +parts.second,
    text: parts.hour + ':' + parts.minute,
  };
}

// NOAA's fractional-year approximation. X is east and Z is south in the city grid.
export function solarDirection(epoch) {
  const day = new Date(epoch);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const days = (Date.UTC(day.getUTCFullYear() + 1, 0, 1) - yearStart) / 86400000;
  const gamma = 2 * Math.PI * ((epoch - yearStart) / 86400000 - 0.5) / days;
  const [c, s, c2, s2, c3, s3] = [Math.cos(gamma), Math.sin(gamma), Math.cos(2 * gamma),
    Math.sin(2 * gamma), Math.cos(3 * gamma), Math.sin(3 * gamma)];
  const equation = 229.18 * (0.000075 + 0.001868 * c - 0.032077 * s - 0.014615 * c2 - 0.040849 * s2);
  const declination = 0.006918 - 0.399912 * c + 0.070257 * s - 0.006758 * c2 +
    0.000907 * s2 - 0.002697 * c3 + 0.00148 * s3;
  const radians = Math.PI / 180;
  const hourAngle = ((epoch / 60000 % 1440 + equation + 4 * longitude) / 4 - 180) * radians;
  const lat = latitude * radians;
  const cd = Math.cos(declination);
  const sd = Math.sin(declination);
  return [
    -cd * Math.sin(hourAngle),
    Math.sin(lat) * sd + Math.cos(lat) * cd * Math.cos(hourAngle),
    Math.sin(lat) * cd * Math.cos(hourAngle) - Math.cos(lat) * sd,
  ];
}
