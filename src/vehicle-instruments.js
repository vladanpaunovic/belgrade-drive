const width = 352;
const height = 166;
const speedCenter = [88, 83];
const fuelCenter = [264, 83];
const speedAngle = speed => (-135 + speed * 1.5) * Math.PI / 180;
const fuelAngle = level => (-166 + level * 53) * Math.PI / 180;
const sweep = (max, extent = 135) => value => (2 * extent * Math.min(value, max) / max - extent) * Math.PI / 180;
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

function dial(ctx, [x, y], metal = false) {
  const trim = ctx.createLinearGradient(x, y - 76, x, y + 76);
  trim.addColorStop(0, metal ? '#ded5bd' : '#41413f');
  trim.addColorStop(0.18, metal ? '#817f73' : '#1b1b1b');
  trim.addColorStop(0.77, '#141414');
  trim.addColorStop(1, metal ? '#d2cabe' : '#51504b');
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

function needle(ctx, center, angle, length, color = '#fa7841') {
  stroke(ctx, [point(center, -10, angle), point(center, length, angle)], '#371d13', 4.2);
  stroke(ctx, [point(center, -9, angle), point(center, length - 1, angle)], color, 2.5);
  disk(ctx, center, 5.6, '#8f4529');
  disk(ctx, center, 4.4, color);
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

function marks(ctx, center, angleFor, max, step, radius, labelRadius = radius - 16) {
  for (let value = 0; value <= max; value += step / 2) {
    const angle = angleFor(value);
    const major = value % step === 0;
    const color = max === 7 && value >= 5.5 ? '#ca674a' : major ? ink : '#96998b';
    stroke(ctx, [point(center, radius, angle), point(center, radius - (major ? 8 : 4), angle)], color, major ? 1.65 : .95);
    if (major) text(ctx, value, ...point(center, labelRadius, angle), 'bold 13px Arial');
  }
}

function paintYugo(ctx) {
  dial(ctx, speedCenter);
  dial(ctx, fuelCenter);
  marks(ctx, speedCenter, speedAngle, 180, 20, 64);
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

function faceRect(ctx, x, y, w, h, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

const ficaSpeed = [176, 84];
const ficaAngle = sweep(120, 105);
function paintFica(ctx) {
  const chrome = ctx.createLinearGradient(0, 9, 0, 155);
  for (const [stop, color] of [[0,'#e7dfc1'],[.36,'#99886c'],[.58,'#ece0b8'],[1,'#a0927b']]) chrome.addColorStop(stop, color);
  faceRect(ctx, 24, 6, 304, 153, 69, chrome);
  faceRect(ctx, 31, 11, 290, 143, 66, '#b2a187');
  disk(ctx, ficaSpeed, 69, '#d5c8a8');
  disk(ctx, ficaSpeed, 65, '#282621');
  marks(ctx, ficaSpeed, ficaAngle, 120, 20, 60);
  text(ctx, 'km/h', 176, 111, '11px Arial');
  for (const [x, label, readings] of [[82, 'VODA', ['V','0','D','R']], [270, 'GORIVO', ['G','½','0']]]) {
    faceRect(ctx, x - 20, 48, 40, 66, 9, '#29271f');
    readings.forEach((mark, i) => text(ctx, mark, x + (x < 100 ? -4 : 6), 58 + i * (readings.length === 4 ? 13 : 19), 'bold 11px Arial'));
    text(ctx, label, x, 123, 'bold 10px Arial', '#30271b');
  }
  stroke(ctx, [[254, 65], [268, 67]], '#ea9b47', 2.5);
  disk(ctx, [112, 44], 5, '#64291c');
  disk(ctx, [240, 44], 5, '#64291c');
}

const stojadinAngle = sweep(160, 121);
function paintStojadin(ctx) {
  dial(ctx, speedCenter, true);
  dial(ctx, fuelCenter, true);
  marks(ctx, speedCenter, stojadinAngle, 160, 20, 63);
  text(ctx, 'km/h', 88, 104, '11px Arial');
  for (const [i, label] of ['TEMP', 'PRESS', 'GEN'].entries()) {
    const y = 48 + i * 27;
    faceRect(ctx, 240, y - 8, 47, 16, 2, '#381f18');
    text(ctx, label, 264, y, 'bold 10px Arial', '#bc9780');
  }
  for (const [label, level] of [['0',0],['½',.5],['1',1]]) {
    const angle = (.95 + level * 1.25) * Math.PI / 2;
    text(ctx, label, ...point([264, 112], 34, -angle), 'bold 11px Arial');
  }
  needle(ctx, [264, 114], -.97 * Math.PI / 2, 29);
  fuelIcon(ctx, 296, 109);
}

const floridaTach = [101, 90];
const floridaSpeed = [239, 90];
const floridaAngle = sweep(180, 126);
const tachAngle = sweep(7, 126);
function paintFlorida(ctx) {
  faceRect(ctx, 2, 7, 348, 151, 13, '#111518');
  faceRect(ctx, 10, 14, 332, 135, 10, '#242827');
  marks(ctx, floridaTach, tachAngle, 7, 1, 54, 63);
  marks(ctx, floridaSpeed, floridaAngle, 180, 20, 55, 66);
  text(ctx, '×1000', 101, 70, 'bold 10px Arial', '#93b6ac');
  text(ctx, 'km/h', 239, 110, '10px Arial');
  text(ctx, 'econ', 90, 109, '11px Arial', '#92b7ad');
  for (const [y, label] of [[42,'OLJE'],[88,'VODA']]) {
    for (let i = 0; i < 3; i++) stroke(ctx, [[17, y + i * 8],[25 + i, y + i * 8]], '#abaea0', 1.5);
    stroke(ctx, [[29,y+18],[20,y+11]], '#e2c698', 1.5);
    text(ctx, label, 29, y + 27, '8px Arial', '#afb6a8');
  }
  faceRect(ctx, 312, 46, 23, 62, 5, '#111618');
  ctx.strokeStyle = '#9aaba6';
  ctx.beginPath();
  ctx.roundRect(316, 50, 15, 54, 4);
  ctx.stroke();
  stroke(ctx, [[316, 63],[331,63]], '#9aaba6');
  stroke(ctx, [[316, 89],[331,89]], '#9aaba6');
  fuelIcon(ctx, 168, 122);
  stroke(ctx, [[175, 125], [180, 109]], '#e2c698', 1.8);
  faceRect(ctx, 61, 132, 234, 15, 2, '#121514');
  for (const [i, icon] of [brakeLamp, chargeLamp, oilLamp, headlamp].entries()) icon(ctx, 80 + i * 48, 139, '#727a73');
}

const faces = {
  yugo: { paint: paintYugo, center: speedCenter, max: 180, angle: speedAngle, radius: 61, trip: [88, 64, 4], brake: [264, 34], light: [306, 68] },
  fica: { paint: paintFica, center: ficaSpeed, max: 120, angle: ficaAngle, radius: 55, trip: [176, 67, 5], color: '#e9c99b', light: [61, 126] },
  stojadin: { paint: paintStojadin, center: speedCenter, max: 160, angle: stojadinAngle, radius: 58, trip: [88, 64, 5], brake: [176, 82], light: [176, 104] },
  florida: { paint: paintFlorida, center: floridaSpeed, max: 180, angle: floridaAngle, radius: 48, trip: [239, 71, 6], color: '#edcea0', brake: [80, 139], light: [224, 139] },
};

export function createVehicleInstruments(canvas, speedOutput, warningOutput) {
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
  let lastKey, lastModel;
  return (model, speed, revs, tripMeters, handbrake, lights, warning) => {
    const face = faces[model] ?? faces.yugo;
    const [tripX, tripY, digits] = face.trip;
    const rpm = model === 'florida' ? Math.round((revs || 0) / 40) / 25 : 0;
    const indicatedSpeed = Math.round(Math.abs(speed) * 3.6);
    const trip = String(Math.floor(tripMeters / 100) % 10 ** digits).padStart(digits, '0');
    const key = `${model}|${indicatedSpeed}|${rpm}|${trip}|${handbrake}|${lights}|${warning?.lamp}|${warning?.strength}`;
    if (key === lastKey) return;
    lastKey = key;
    const speedLabel = String(indicatedSpeed).padStart(2, '0');
    if (speedOutput.textContent !== speedLabel) speedOutput.textContent = speedLabel;
    if (model !== lastModel) {
      lastModel = model;
      staticFace.clearRect(0, 0, width, height);
      face.paint(staticFace);
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(backing, 0, 0, width, height);
    for (let i = 0; i < trip.length; i++) {
      const x = tripX + (i - (digits - 1) / 2) * 10;
      ctx.fillStyle = i === digits - 1 ? '#b4b4a5' : '#080a08';
      ctx.fillRect(x - 4.5, tripY - 7, 9, 14);
      text(ctx, trip[i], x, tripY, 'bold 10px monospace', i === digits - 1 ? '#1a1c17' : ink);
    }
    needle(ctx, face.center, face.angle(Math.min(indicatedSpeed, face.max)), face.radius, face.color);
    if (model === 'florida') needle(ctx, floridaTach, tachAngle(rpm), 49, face.color);
    const strength = warning?.strength ?? 0;
    const lamp = warning?.lamp;
    const charging = lamp === 'charge' || lamp === 'ignition';
    const oil = lamp === 'oil' || lamp === 'ignition';
    if (model === 'yugo') {
      illuminate(ctx, warningLamps.charge, charging ? strength : 0);
      illuminate(ctx, warningLamps.oil, oil ? strength : 0);
    }
    if (face.brake) illuminate(ctx, { x: face.brake[0], y: face.brake[1], icon: brakeLamp },
      handbrake ? 1 : lamp === 'brake' ? strength : 0);
    const labels = [
      charging && warningLamps.charge.label, oil && warningLamps.oil.label,
      handbrake ? 'Handbrake' : lamp === 'brake' && warningLamps.brake.label,
    ].filter(Boolean).join(', ');
    if (warningOutput.textContent !== labels) warningOutput.textContent = labels;
    if (lights) headlamp(ctx, ...face.light, '#9ccf8d');
  };
}
