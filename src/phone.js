import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const cracks = [
  [[.995, .83], [.929, .806], [.893, .761], [.831, .746], [.773, .67], [.7, .641], [.63, .566]],
  [[.995, .83], [.942, .846], [.868, .839], [.81, .878], [.769, .886], [.731, .955], [.642, 1]],
  [[.995, .83], [.935, .896], [.932, .941], [.889, .972], [.879, 1]],
  [[.995, .83], [.985, .759], [.941, .686], [.939, .623], [.903, .559]],
  [[.995, .83], [.978, .909], [.999, .947]],
  [[.931, .807], [.948, .771], [.922, .734], [.941, .686]],
  [[.931, .807], [.896, .823], [.868, .839], [.893, .873], [.935, .896]],
  [[.893, .761], [.86, .783], [.828, .788], [.795, .828]],
  [[.81, .878], [.824, .927], [.791, .975], [.8, 1]],
  [[.773, .67], [.784, .633], [.744, .6], [.732, .535]],
  [[.003, .133], [.037, .10], [.069, .099], [.09, .056], [.134, .012]],
  [[.003, .133], [.053, .158], [.078, .204], [.121, .221], [.162, .282]],
  [[.037, .10], [.028, .049], [.049, 0]],
  [[.053, .158], [.097, .135], [.15, .142]],
];

function drawGlass(canvas) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const leak = ctx.createRadialGradient(width * .992, height * .875, 0, width * .992, height * .875, width * .13);
  leak.addColorStop(0, '#050308ea');
  leak.addColorStop(.32, '#100b16c0');
  leak.addColorStop(.62, '#46365142');
  leak.addColorStop(1, '#46365100');
  ctx.fillStyle = leak;
  ctx.fillRect(width * .86, height * .78, width * .14, height * .2);
  for (const [x, top, opacity, color] of [
    [.978, .12, .63, '#d89ad6'], [.984, .45, .58, '#629b8e'], [.989, .03, .41, '#c9d0f0'], [.994, .42, .72, '#402d4a'],
  ]) {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.fillRect(width * x, height * top, Math.max(1, width * .003), height * (1 - top));
  }
  ctx.globalAlpha = 1;
  for (const path of cracks) {
    ctx.beginPath();
    path.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x * width, y * height);
      else ctx.lineTo(x * width, y * height);
    });
    ctx.lineWidth = Math.max(1.2, width * .005);
    ctx.strokeStyle = '#0709087d';
    ctx.stroke();
    ctx.lineWidth = Math.max(.65, width * .0028);
    ctx.strokeStyle = '#e0eded9b';
    ctx.stroke();
  }
}

function handset(pedestrian) {
  const group = new THREE.Group();
  group.name = 'Cracked phone';
  const plastic = new THREE.MeshStandardMaterial({ color: '#484a41', roughness: .83 });
  const trim = new THREE.MeshStandardMaterial({ color: '#171b18', roughness: .51 });
  const lens = new THREE.MeshStandardMaterial({ color: '#354446', roughness: .21, metalness: .26 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(.076, .149, .013, 2, .008), plastic);
  const bump = new THREE.Mesh(new RoundedBoxGeometry(.019, .022, .008, 1, .003), trim);
  bump.position.set(.021, .054, -.007);
  const camera = new THREE.Mesh(new THREE.CircleGeometry(.005, 12), lens);
  camera.rotation.y = Math.PI;
  camera.position.set(.021, .056, -.0112);
  group.add(body, bump, camera);

  const screen = document.createElement('canvas');
  screen.width = 128;
  screen.height = 248;
  const ctx = screen.getContext('2d');
  ctx.fillStyle = '#203d39';
  ctx.fillRect(0, 0, screen.width, screen.height);
  ctx.fillStyle = '#9bbcb0';
  ctx.fillRect(10, 14, 33, 6);
  ctx.fillRect(10, 56, 62, 11);
  for (const [i, color] of ['#a4c3b1', '#dfba82', '#bdc1dd'].entries()) {
    ctx.fillStyle = color;
    ctx.fillRect(10 + i * 37, 106, 26, 26);
  }
  ctx.fillStyle = '#406158';
  ctx.fillRect(10, 166, 108, 48);
  drawGlass(screen);
  const texture = new THREE.CanvasTexture(screen);
  texture.colorSpace = THREE.SRGBColorSpace;
  const display = new THREE.Mesh(new THREE.PlaneGeometry(.066, .130), new THREE.MeshBasicMaterial({ map: texture }));
  display.position.z = .0068;
  group.add(display);
  group.visible = false;
  pedestrian.add(group);
  return group;
}

export function createPhone({ ui, pedestrian, pose, animate, onOpen }) {
  const dialog = ui.phone;
  const prop = handset(pedestrian);
  const wrist = pedestrian.getObjectByName('Bip01_L_Hand');
  const point = new THREE.Vector3();
  let lifted = 0;
  drawGlass(ui['phone-glass']);

  function show() {
    if (document.querySelector('dialog[open]')) return;
    dialog.querySelector('.phone-screen').scrollTop = 0;
    dialog.showModal();
    onOpen();
  }

  ui['open-phone'].addEventListener('click', show);
  ui['close-phone'].addEventListener('click', () => dialog.close());
  for (const id of ['open-satire', 'open-events', 'open-player-setup']) {
    ui[id].addEventListener('click', () => dialog.close(), { capture: true });
  }
  ui['phone-map'].addEventListener('click', () => {
    dialog.close();
    ui['open-city-map'].click();
  });
  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyP' || event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLInputElement || document.getElementById('game').inert) return;
    if (dialog.open) dialog.close();
    else show();
  });

  return {
    get open() { return dialog.open; },
    update(dt, driving) {
      prop.visible = dialog.open && !driving;
      if (!prop.visible) {
        lifted = 0;
        return;
      }
      lifted = THREE.MathUtils.damp(lifted, 1, 18, dt);
      animate('idle', dt);
      pose.reach('left', .42, 1.29, .34, lifted);
      pose.nod(.23 * lifted);
      wrist.getWorldPosition(point);
      prop.position.copy(pedestrian.worldToLocal(point));
      prop.position.y += .054;
      prop.position.z += .02;
      prop.rotation.set(-.42, Math.PI - .14, .12, 'YXZ');
    },
  };
}
