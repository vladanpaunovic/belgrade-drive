const width = 352;
const height = 166;
const speedCenter = [88, 83];
const fuelCenter = [264, 83];
const speedAngle = speed => (-135 + speed * 1.5) * Math.PI / 180;
const fuelAngle = level => (-166 + level * 53) * Math.PI / 180;
const ink = '#e4e0cc';

function point([x, y], radius, angle) {
  return [x + Math.sin(angle) * radius, y - Math.cos(angle) * radius];
}

function stroke(ctx, points, color, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function disk(ctx, [x, y], radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function dial(ctx, [x, y]) {
  const trim = ctx.createLinearGradient(x, y - 76, x, y + 76);
  trim.addColorStop(0, '#41413f');
  trim.addColorStop(0.18, '#1b1b1b');
  trim.addColorStop(0.77, '#141414');
  trim.addColorStop(1, '#51504b');
  disk(ctx, [x, y], 77, '#0f0f0d');
  disk(ctx, [x, y], 75, trim);
  const face = ctx.createRadialGradient(x, y - 25, 10, x, y, 68);
  face.addColorStop(0, '#262826');
  face.addColorStop(1, '#131613');
  disk(ctx, [x, y], 69, face);
}

function text(ctx, value, x, y, font, color = ink) {
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function needle(ctx, center, angle, length) {
  stroke(ctx, [point(center, -10, angle), point(center, length, angle)], '#371d13', 4.2);
  stroke(ctx, [point(center, -9, angle), point(center, length - 1, angle)], '#fa7841', 2.5);
  disk(ctx, center, 5.6, '#8f4529');
  disk(ctx, center, 4.4, '#f28a52');
}

function brakeLamp(ctx, x, y, color) {
  for (const [start, end] of [[0, 2 * Math.PI], [-0.9, 0.9], [2.24, 4.04]]) {
    ctx.beginPath();
    ctx.arc(x, y, end > 6 ? 5.8 : 8.4, start, end);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.05;
    ctx.stroke();
  }
  text(ctx, '!', x, y + 0.2, 'bold 8px Arial', color);
}

function chargeLamp(ctx, x, y, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.3;
  ctx.strokeRect(x - 7, y - 3.7, 14, 8);
  for (const offset of [-4.5, 4.5]) {
    stroke(ctx, [[x + offset - 1, y - 5], [x + offset + 1, y - 5]], color, 1.4);
  }
  text(ctx, '− +', x, y + .7, 'bold 8px Arial', color);
}

function oilLamp(ctx, x, y, color) {
  stroke(ctx, [[x - 8, y - 1], [x - 5, y + 3], [x + 2, y + 3], [x + 8, y - 3],
    [x + 1, y - 1], [x - 5, y - 1], [x - 8, y - 1]], color, 1.35);
  stroke(ctx, [[x - 4, y - 3], [x + 1, y - 3]], color, 1.35);
  disk(ctx, [x + 8, y + 1], 1, color);
}

function headlamp(ctx, x, y, color) {
  ctx.beginPath();
  ctx.moveTo(x - 1, y - 5);
  ctx.quadraticCurveTo(x + 9, y - 5, x + 9, y);
  ctx.quadraticCurveTo(x + 9, y + 5, x - 1, y + 5);
  ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.15;
  ctx.stroke();
  for (const offset of [-4, -1, 2]) {
    stroke(ctx, [[x - 9, y + offset + 2], [x - 3, y + offset]], color, 1.15);
  }
}

function fuelIcon(ctx, x, y) {
  ctx.fillStyle = ink;
  ctx.fillRect(x - 4, y - 6, 7, 11);
  ctx.fillStyle = '#232623';
  ctx.fillRect(x - 2.5, y - 4.5, 4, 3.5);
  stroke(ctx, [[x - 5.5, y + 6], [x + 4.5, y + 6]], ink, 1.25);
  stroke(ctx, [[x + 3, y - 0.5], [x + 5, y - 0.5], [x + 5, y + 4], [x + 7.8, y + 4], [x + 7.8, y - 2.5], [x + 5.8, y - 4.7]], ink);
}

const warningLamps = {
  charge: { x: 241, y: 42, icon: chargeLamp, label: 'Charging system' },
  brake: { x: 264, y: 34, icon: brakeLamp, label: 'Brake warning' },
  oil: { x: 222, y: 68, icon: oilLamp, label: 'Oil pressure' },
};

function illuminate(ctx, { x, y, icon }, strength) {
  if (!strength) return;
  ctx.save();
  ctx.globalAlpha = strength;
  const glow = ctx.createRadialGradient(x, y, 3, x, y, 16);
  glow.addColorStop(0, '#a92a15');
  glow.addColorStop(.55, '#70241ac9');
  glow.addColorStop(1, '#65241500');
  disk(ctx, [x, y], 16, glow);
  icon(ctx, x, y, '#ff8560');
  ctx.restore();
}

function paintFace(ctx) {
  dial(ctx, speedCenter);
  dial(ctx, fuelCenter);
  for (let speed = 0; speed <= 180; speed += 10) {
    const angle = speedAngle(speed);
    const major = speed % 20 === 0;
    stroke(ctx, [point(speedCenter, 64, angle), point(speedCenter, major ? 56 : 60, angle)],
      major ? ink : '#96998b', major ? 1.65 : 0.95);
    if (major) text(ctx, speed, ...point(speedCenter, 47, angle), 'bold 14px Arial');
  }
  text(ctx, 'km/h', 88, 105, '10px Arial', '#b5b4a3');

  const lampPositions = [[241, 42], [264, 34], [287, 42], [222, 68], [306, 68]];
  for (const position of lampPositions) disk(ctx, position, 10.6, '#191a18');
  const off = '#68675c';
  for (const { x, y, icon } of Object.values(warningLamps)) icon(ctx, x, y, off);
  text(ctx, '↔', 287, 42, 'bold 15px Arial', off);
  headlamp(ctx, 306, 68, off);

  for (let tick = 0; tick <= 4; tick++) {
    const angle = fuelAngle(tick / 4);
    stroke(ctx, [point(fuelCenter, 56, angle), point(fuelCenter, tick % 2 ? 52 : 49, angle)],
      tick === 0 ? '#e58350' : ink, 1.5);
  }
  for (const [value, level] of [['0', 0], ['½', 0.5], ['1', 1]]) {
    text(ctx, value, ...point(fuelCenter, 65, fuelAngle(level)), 'bold 11px Arial');
  }
  fuelIcon(ctx, 296, 115);
  needle(ctx, fuelCenter, fuelAngle(0.76), 46);
}

export function createYugoInstruments(canvas, speedOutput, warningOutput) {
  const pixelRatio = 2;
  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;
  const backing = document.createElement('canvas');
  backing.width = canvas.width;
  backing.height = canvas.height;
  const staticFace = backing.getContext('2d');
  const ctx = canvas.getContext('2d');
  staticFace.scale(pixelRatio, pixelRatio);
  ctx.scale(pixelRatio, pixelRatio);
  paintFace(staticFace);

  let lastKey;
  return (speed, tripMeters, handbrake, lights, warning) => {
    const indicatedSpeed = Math.round(Math.abs(speed) * 3.6);
    const trip = String(Math.floor(tripMeters / 100) % 10000).padStart(4, '0');
    const key = `${indicatedSpeed}|${trip}|${handbrake}|${lights}|${warning?.lamp}|${warning?.strength}`;
    if (key === lastKey) return;
    lastKey = key;
    const speedLabel = String(indicatedSpeed).padStart(2, '0');
    if (speedOutput.textContent !== speedLabel) speedOutput.textContent = speedLabel;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(backing, 0, 0, width, height);
    for (let i = 0; i < trip.length; i++) {
      const x = 72 + i * 11;
      ctx.fillStyle = i === 3 ? '#b4b4a5' : '#080a08';
      ctx.fillRect(x - 5, 57, 10, 14);
      text(ctx, trip[i], x, 64, 'bold 10px monospace', i === 3 ? '#1a1c17' : ink);
    }
    needle(ctx, speedCenter, speedAngle(Math.min(indicatedSpeed, 180)), 61);
    const strength = warning?.strength ?? 0;
    const lamp = warning?.lamp;
    const charging = lamp === 'charge' || lamp === 'ignition';
    const oil = lamp === 'oil' || lamp === 'ignition';
    illuminate(ctx, warningLamps.charge, charging ? strength : 0);
    illuminate(ctx, warningLamps.oil, oil ? strength : 0);
    illuminate(ctx, warningLamps.brake, handbrake ? 1 : lamp === 'brake' ? strength : 0);
    const labels = [
      charging && warningLamps.charge.label, oil && warningLamps.oil.label,
      handbrake ? 'Handbrake' : lamp === 'brake' && warningLamps.brake.label,
    ].filter(Boolean).join(', ');
    if (warningOutput.textContent !== labels) warningOutput.textContent = labels;
    if (lights) headlamp(ctx, 306, 68, '#9ccf8d');
  };
}
