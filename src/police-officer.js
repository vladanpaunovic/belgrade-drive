import * as THREE from 'three';
import { makePedestrian } from './actors.js';

let uniform;
let uniformBody;

function makeUniformBody(material) {
  const canvas = document.createElement('canvas');
  const { width, height } = material.map.image;
  canvas.width = width;
  canvas.height = height;
  const ink = canvas.getContext('2d');
  ink.drawImage(material.map.image, 0, 0);
  ink.globalCompositeOperation = 'color';
  ink.fillStyle = '#192d47';
  // The hand UVs are in the lower corners of the bundled jacket model's texture.
  ink.fillRect(0, 0, width, height * .83);
  ink.fillRect(width * .25, height * .83, width * .5, height * .17);
  ink.globalCompositeOperation = 'source-over';
  ink.fillStyle = 'rgba(16, 29, 47, .56)';
  ink.fillRect(0, 0, width * .29, height * .44);
  ink.fillRect(width * .71, 0, width * .29, height * .44);
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = material.map.flipY;
  map.colorSpace = material.map.colorSpace;
  const body = material.clone();
  body.map = map;
  return body;
}

function patchMaterial(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map, roughness: .9, alphaTest: .5 });
}

function patch(material, width, height, x, y, z, yaw = 0) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  return mesh;
}

function makeUniform() {
  const navy = new THREE.MeshStandardMaterial({ color: '#182940', roughness: .94 });
  const lettering = patchMaterial(256, 72, ink => {
    ink.fillStyle = '#111e30';
    ink.fillRect(0, 0, 256, 72);
    ink.fillStyle = '#f0f1f3';
    ink.font = 'bold 48px Arial, sans-serif';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.fillText('ПОЛИЦИЈА', 128, 38, 233);
  });
  const flag = patchMaterial(108, 72, ink => {
    ['#c73539', '#244c91', '#f2f0e8'].forEach((color, index) => {
      ink.fillStyle = color;
      ink.fillRect(0, index * 24, 108, 24);
    });
    ink.lineWidth = 6;
    ink.strokeStyle = '#252a34';
    ink.strokeRect(0, 0, 108, 72);
  });
  const badge = patchMaterial(96, 112, ink => {
    ink.beginPath();
    ink.moveTo(8, 9);
    ink.quadraticCurveTo(48, 1, 88, 9);
    ink.lineTo(88, 55);
    ink.quadraticCurveTo(87, 87, 48, 106);
    ink.quadraticCurveTo(9, 87, 8, 55);
    ink.closePath();
    ink.fillStyle = '#162944';
    ink.fill();
    ink.strokeStyle = '#c8b887';
    ink.lineWidth = 4;
    ink.stroke();
    ink.fillStyle = '#ece4ce';
    ink.font = 'bold 13px Arial, sans-serif';
    ink.textAlign = 'center';
    ink.fillText('ПОЛИЦИЈА', 48, 26);
    ink.fillText('СРБИЈА', 48, 86);
    ink.beginPath();
    ink.moveTo(18, 36);
    ink.lineTo(48, 53);
    ink.lineTo(78, 36);
    ink.lineTo(71, 59);
    ink.lineTo(48, 73);
    ink.lineTo(25, 59);
    ink.fill();
    ink.fillStyle = '#b42c37';
    ink.fillRect(40, 44, 16, 21);
    ink.fillStyle = '#ece4ce';
    ink.fillRect(46, 46, 4, 17);
    ink.fillRect(42, 52, 12, 4);
  });

  const hat = new THREE.Group();
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), navy);
  crown.scale.set(.10, .083, .106);
  crown.position.set(0, 1.766, .013);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(.093, .093, .011, 24), navy);
  visor.scale.z = 1.24;
  visor.position.set(0, 1.767, .050);
  visor.rotation.x = .12;
  const capBadge = patch(badge, .042, .049, 0, 1.808, .115);
  capBadge.rotation.x = -.35;
  hat.add(crown, visor, capBadge);
  hat.position.y = -.010;

  return [
    [hat, 'Head'],
    [patch(lettering, .325, .091, 0, 1.373, -.152, Math.PI), 'Spine1'],
    [patch(lettering, .139, .039, .075, 1.341, .15), 'Spine1'],
    [patch(flag, .076, .051, .252, 1.387, .008, Math.PI / 2), 'L_UpperArm'],
    [patch(badge, .079, .092, -.263, 1.349, .021, -Math.PI / 2), 'R_UpperArm'],
  ];
}

export function makePoliceOfficer(scene, asset) {
  const actor = makePedestrian(scene, asset);
  const { pedestrian } = actor;
  pedestrian.name = 'Police officer';
  pedestrian.traverse(mesh => {
    if (mesh.material?.name !== 'm013_body') return;
    uniformBody ??= makeUniformBody(mesh.material);
    mesh.material = uniformBody;
  });
  uniform ??= makeUniform();
  for (const [piece, bone] of uniform) {
    const garment = piece.clone();
    pedestrian.add(garment);
    pedestrian.getObjectByName(`Bip01_${bone}`).attach(garment);
  }
  return actor;
}

export function posePolice({ pedestrian, animate, pose }, x, y, z, heading, speed, warned, dt) {
  pedestrian.position.set(x, y, z);
  pedestrian.rotation.y = heading;
  animate(speed > .15 ? 'run' : 'idle', dt, speed);
  if (warned) {
    pose.reach('left', .33, 1.48, .40, .95);
    pose.nod(-.05);
  }
}
