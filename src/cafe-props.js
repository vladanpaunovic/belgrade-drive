import * as THREE from 'three';

// Anchors measured on the outdoor table set after normalization to 0.90 m.
export const cafeSeats = [
  { x: -.025, y: .415, z: -.52, yaw: .14 },
  { x: .075, y: .415, z: .505, yaw: Math.PI + .24 },
];
export const cafeTabletop = .772;

export function cafePoint(table, x, y, z) {
  const sin = Math.sin(table.yaw), cos = Math.cos(table.yaw);
  return new THREE.Vector3(
    table.x + (x * cos + z * sin) * table.scale,
    table.y + y * table.scale,
    table.z + (z * cos - x * sin) * table.scale,
  );
}

const ceramic = new THREE.MeshStandardMaterial({ color: '#f1e5cb', roughness: .3 });
const coffee = new THREE.MeshStandardMaterial({ color: '#382115', roughness: .48 });
const cupProfile = [[0, .001], [.021, .001], [.031, .035], [.032, .051], [.029, .051], [.027, .014], [0, .012]]
  .map(([r, y]) => new THREE.Vector2(r, y));
const shellGeometry = new THREE.LatheGeometry(cupProfile, 24);
const handleGeometry = new THREE.TorusGeometry(.015, .0037, 8, 16);
const coffeeGeometry = new THREE.CircleGeometry(.028, 24);
const saucerGeometry = new THREE.LatheGeometry(
  [[0, .001], [.041, .001], [.064, .008], [.066, .012], [.051, .009], [0, .007]]
    .map(([r, y]) => new THREE.Vector2(r, y)), 24);
const ashtrayGeometry = new THREE.LatheGeometry(
  [[0, 0], [.059, 0], [.064, .018], [.061, .022], [.049, .022], [.042, .009], [0, .009]]
    .map(([r, y]) => new THREE.Vector2(r, y)), 18);
const ashtrayMaterial = new THREE.MeshStandardMaterial({ color: '#464143', roughness: .63, metalness: .25 });
const paper = new THREE.MeshStandardMaterial({ color: '#e8ddc9', roughness: .9 });
const filter = new THREE.MeshStandardMaterial({ color: '#ad8557', roughness: .88 });
const ember = new THREE.MeshStandardMaterial({ color: '#443333', emissive: '#d4512b', emissiveIntensity: .68 });
const paperGeometry = new THREE.CylinderGeometry(.0037, .0037, .058, 7).rotateX(Math.PI / 2);
const filterGeometry = new THREE.CylinderGeometry(.0038, .0038, .022, 7).rotateX(Math.PI / 2);
const emberGeometry = new THREE.CylinderGeometry(.0039, .0039, .003, 7).rotateX(Math.PI / 2);

export function makeCoffeeCup() {
  const cup = new THREE.Group();
  const handle = new THREE.Mesh(handleGeometry, ceramic);
  handle.position.set(.036, .028, 0);
  const drink = new THREE.Mesh(coffeeGeometry, coffee);
  drink.rotateX(-Math.PI / 2);
  drink.position.y = .045;
  cup.add(new THREE.Mesh(shellGeometry, ceramic), handle, drink);
  return cup;
}

export function makeSaucer() { return new THREE.Mesh(saucerGeometry, ceramic); }
export function makeAshtray() { return new THREE.Mesh(ashtrayGeometry, ashtrayMaterial); }

export function makeCigarette() {
  const cigarette = new THREE.Group();
  const wrapper = new THREE.Mesh(paperGeometry, paper);
  wrapper.position.z = .039;
  const tip = new THREE.Mesh(emberGeometry, ember);
  tip.position.z = .069;
  cigarette.add(new THREE.Mesh(filterGeometry, filter), wrapper, tip);
  return cigarette;
}
