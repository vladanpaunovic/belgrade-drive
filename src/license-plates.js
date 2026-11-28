import * as THREE from 'three';

// Single-line passenger plate, Article 27, drawings 1a and 1b.
const width = 520.5;
const height = 112.9;
const geometry = new THREE.PlaneGeometry(width / 1000, height / 1000);
const regions = [
  ['BG', 'БГ'], ['PA', 'ПА'], ['NS', 'НС'], ['SM', 'СМ'], ['KG', 'КГ'], ['NI', 'НИ'],
];
const suffixLetters = 'ABCDEFGHIJKLMNOPRSTUVXZ';

export function trafficRegistration(index) {
  const region = index % 5 === 4 ? regions[1 + Math.floor(index / 5) % (regions.length - 1)] : regions[0];
  const serial = index % 3 === 0 ? 1000 + ((index * 173 + 187) % 3000) : 100 + ((index * 173 + 487) % 900);
  const a = suffixLetters[(index * 13 + 7) % suffixLetters.length];
  const b = suffixLetters[(index * 17 + 11) % suffixLetters.length];
  return { region, serial: String(serial), suffix: a + b };
}

function shield(context, left, top) {
  context.save();
  context.translate(left, top);
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(32, 0);
  context.lineTo(32, 22);
  context.quadraticCurveTo(31, 36, 16, 41);
  context.quadraticCurveTo(1, 36, 0, 22);
  context.closePath();
  context.fillStyle = '#b32632';
  context.fill();
  context.strokeStyle = '#711923';
  context.lineWidth = 0.85;
  context.stroke();
  context.clip();
  context.fillStyle = '#f4efeb';
  context.fillRect(12.8, 0, 6.4, 41);
  context.fillRect(0, 16, 32, 6);
  context.strokeStyle = '#f4efeb';
  context.lineWidth = 1.4;
  context.beginPath();
  for (const y of [8, 28]) {
    for (const side of [-1, 1]) {
      const x = 16 + side * 8.7;
      context.moveTo(x - side * 1.5, y - 3.4);
      context.quadraticCurveTo(x + side * 4, y, x - side * 1.5, y + 3.4);
    }
  }
  context.stroke();
  context.restore();
}

function stampedText(context, text, left, right, spacing) {
  context.font = 'bold 100px Arial, sans-serif';
  const glyphs = Array.from(text, letter => ({ letter, metrics: context.measureText(letter) }));
  const capHeight = context.measureText('H').actualBoundingBoxAscent;
  const inkWidth = glyphs.reduce((sum, { metrics }) => sum + metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight, 0);
  const scaleX = (right - left - spacing * (glyphs.length - 1)) / inkWidth;
  let x = left;
  for (const { letter, metrics } of glyphs) {
    context.save();
    context.translate(x + metrics.actualBoundingBoxLeft * scaleX, 93);
    context.scale(scaleX, 74 / capHeight);
    context.fillStyle = '#93918c';
    context.fillText(letter, 0, 1.5);
    context.fillStyle = '#1c1d20';
    context.fillText(letter, 0, 0);
    context.restore();
    x += (metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) * scaleX + spacing;
  }
}

function fastener(context, x, y) {
  context.beginPath();
  context.arc(x, y, 3.05, 0, Math.PI * 2);
  context.fillStyle = '#acaeaa';
  context.fill();
  context.strokeStyle = '#757c7d';
  context.lineWidth = .65;
  context.stroke();
  context.beginPath();
  context.moveTo(x - 1.2, y + 1);
  context.lineTo(x + 1.2, y - 1);
  context.strokeStyle = '#555c5e';
  context.stroke();
}

function plateTexture({ region, serial, suffix }, detailed) {
  const canvas = document.createElement('canvas');
  const scale = detailed ? 2 : .5;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  context.scale(canvas.width / width, canvas.height / height);
  const long = serial.length === 4;

  context.beginPath();
  context.roundRect(0, 0, width, height, 10);
  context.clip();
  const enamel = context.createLinearGradient(0, 0, 0, height);
  enamel.addColorStop(0, '#e6e7e4');
  enamel.addColorStop(.16, '#f1f1eb');
  enamel.addColorStop(.76, '#f1f0eb');
  enamel.addColorStop(1, '#c6c5bc');
  context.fillStyle = enamel;
  context.fillRect(0, 0, width, height);
  const blue = context.createLinearGradient(0, 0, 0, height);
  blue.addColorStop(0, '#2153a2');
  blue.addColorStop(1, '#163d85');
  context.fillStyle = blue;
  context.fillRect(0, 0, 52, height);
  context.textAlign = 'center';
  context.fillStyle = '#f4f2e9';
  context.font = 'bold 19px Arial, sans-serif';
  context.fillText('SRB', 26.5, 94);

  const emblem = long ? 169 : 193;
  shield(context, emblem - 16, 24);
  context.fillStyle = '#1c1d20';
  context.font = 'bold 23px Arial, sans-serif';
  context.fillText(region[1], emblem, 91);
  context.textAlign = 'start';
  stampedText(context, region[0], long ? 63 : 72, long ? 145 : 159, 11);
  stampedText(context, serial, long ? 198 : 230, 372, long ? 9 : 16);
  context.fillStyle = '#1c1d20';
  context.fillRect(383, 52.5, 17, 8);
  stampedText(context, suffix, 416, 499, 12);
  fastener(context, long ? 149 : 168, 56);
  fastener(context, 391.5, 65);

  context.beginPath();
  context.roundRect(2.8, 2.8, width - 5.6, height - 5.6, 8.2);
  context.strokeStyle = '#242626';
  context.lineWidth = 3.3;
  context.stroke();
  context.beginPath();
  context.roundRect(5.3, 5.3, width - 10.6, height - 10.6, 6);
  context.strokeStyle = '#ffffff64';
  context.lineWidth = .9;
  context.stroke();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function addSerbianPlates(car, registration, { detailed = false } = {}) {
  const material = new THREE.MeshStandardMaterial({
    map: plateTexture(registration, detailed),
    alphaTest: .5,
    roughness: .67,
  });
  const { region, serial, suffix } = registration;
  const label = `${region[0]} ${serial}-${suffix}`;
  for (const [y, z, pitch = 0] of car.userData.plateMounts) {
    const plate = new THREE.Mesh(geometry, material);
    plate.name = `Registration plate · ${label}`;
    plate.position.set(0, y, z);
    plate.rotation.set(pitch, z < 0 ? Math.PI : 0, 0, 'YXZ');
    plate.receiveShadow = true;
    car.add(plate);
  }
  return () => {
    material.map.dispose();
    material.dispose();
  };
}
