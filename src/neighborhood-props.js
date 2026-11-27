import * as THREE from 'three';
import { kolarac, kinoteka } from './neighborhood-sites.js';

function texture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function programme({ cinema, address }) {
  return texture(384, 512, (ctx, width, height) => {
    const ink = cinema ? '#ead9ae' : '#342d2a';
    ctx.fillStyle = cinema ? '#263933' : '#e4d9c2';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = cinema ? '#816c49' : '#90705f';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, width - 28, height - 28);
    ctx.fillStyle = ink;
    ctx.font = 'bold 20px Georgia';
    ctx.fillText(cinema ? 'ЈУГОСЛОВЕНСКА КИНОТЕКА' : 'КОЛАРЧЕВА ЗАДУЖБИНА', 30, 50);
    ctx.font = '17px Arial';
    ctx.fillText(cinema ? 'САЛА МАКАВЕЈЕВ' : 'ВЕЛИКА САЛА', 30, 87);

    if (cinema) {
      ctx.strokeStyle = '#bfaa73';
      ctx.lineWidth = 9;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(width / 2, 214, 31 + i * 19, 26 + i * 12, -.28, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = '#805647';
      ctx.lineWidth = 5;
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.moveTo(30, 130 + i * 17);
        ctx.bezierCurveTo(120, 200 + i * 12, 245, 115 + i * 6, 354, 172 + i * 17);
        ctx.stroke();
      }
    }

    ctx.font = 'bold 41px Georgia';
    ctx.fillText(cinema ? 'Вечерња' : 'Камерно', 30, 338);
    ctx.fillText(cinema ? 'пројекција' : 'вече', 30, 388);
    ctx.fillRect(30, 418, 324, 1);
    ctx.font = '21px Arial';
    ctx.fillText(address, 30, 459);
  });
}

export function dressNeighborhood(scene, ground) {
  let cinemaNotice;
  for (const site of [kolarac, kinoteka]) {
    const [x, z] = site.board;
    const group = new THREE.Group();
    group.name = `${site.name} programme board`;
    group.position.set(x, ground(x, z), z);
    group.rotation.y = Math.atan2(site.toward[0] - x, site.toward[1] - z);
    const frame = new THREE.MeshStandardMaterial({ color: '#393b32', metalness: .5, roughness: .61 });
    const mount = new THREE.Mesh(new THREE.BoxGeometry(.74, .98, .072), frame);
    mount.position.y = 1.22;
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(.688, .916),
      new THREE.MeshStandardMaterial({ map: programme({ cinema: site === kinoteka, address: site.address }), roughness: .87 }));
    poster.position.set(0, 1.22, .037);
    poster.receiveShadow = true;
    group.add(mount, poster);
    if (site === kinoteka) {
      const messages = ['РЕД IV · САЧУВАНО', 'ЈЕДНО СЛОБОДНО МЕСТО'];
      const slips = messages.map(message => new THREE.MeshStandardMaterial({
        map: texture(480, 100, (ctx, width, height) => {
          ctx.fillStyle = '#c4cba9';
          ctx.fillRect(0, 0, width, height);
          ctx.textAlign = 'center';
          ctx.fillStyle = '#29332a';
          ctx.font = 'bold 36px Arial';
          ctx.fillText(message, width / 2, 62);
        }),
      }));
      const slip = new THREE.Mesh(new THREE.PlaneGeometry(.63, .132), slips[0]);
      slip.position.set(0, .88, .040);
      slip.visible = false;
      group.add(slip);
      cinemaNotice = stage => {
        slip.visible = ['choice', 'together', 'kept', 'passed'].includes(stage);
        slip.material = slips[stage === 'passed' ? 1 : 0];
      };
    }
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(.049, 1.38, .07), frame);
      foot.position.set(side * .33, .69, -.015);
      const base = new THREE.Mesh(new THREE.BoxGeometry(.18, .055, .36), frame);
      base.position.set(side * .33, .028, -.024);
      foot.castShadow = base.castShadow = true;
      group.add(foot, base);
    }
    scene.add(group);
  }
  return cinemaNotice;
}

const wardrobe = {
  jelena: {
    body: `
      float cloth = smoothstep(.02, .13, min(diffuseColor.r, diffuseColor.b) - diffuseColor.g);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(value * 1.1, value * .66, value * .7) + vec3(.03,.016,.018), cloth);
    `,
  },
  rade: {
    body: `
      float jersey = smoothstep(.035, .15, diffuseColor.r - max(diffuseColor.g, diffuseColor.b)) *
        (1.0 - smoothstep(.10, .30, diffuseColor.g));
      vec3 wool = vec3(.075, .095, .080) + value * vec3(.42,.55,.36);
      diffuseColor.rgb = mix(diffuseColor.rgb, wool, jersey);
    `,
    head: `
      float top = 1.0 - smoothstep(.15, .42, vMapUv.y);
      float sides = smoothstep(.22, .40, abs(vMapUv.x - .50)) * (1.0 - smoothstep(.43, .58, vMapUv.y));
      float hair = max(top, sides) * (1.0 - smoothstep(.12, .34, value));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09 + value * 1.24), hair * .90);
    `,
    opacity: `
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085 + value * 1.30), .91);
    `,
  },
  luka: {
    body: `
      float center = smoothstep(.26, .32, vMapUv.x) * (1.0 - smoothstep(.66, .73, vMapUv.x));
      float shirt = center * smoothstep(.025, .10, vMapUv.y) * (1.0 - smoothstep(.83,.90,vMapUv.y));
      float trousers = (1.0 - center) * (1.0 - smoothstep(.25, .29, vMapUv.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20,.30,.28) * (.38 + value), shirt);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13,.15,.17) * (.36 + value), trousers);
    `,
  },
};

export function dressResident(body, id) {
  body.traverse(mesh => {
    const zone = mesh.material?.name?.split('_').at(-1);
    const tint = wardrobe[id][zone];
    if (!tint) return;
    const material = mesh.material.clone();
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float value = dot(diffuseColor.rgb, vec3(.26, .65, .09));
        ${tint}
      `);
    };
    material.customProgramCacheKey = () => `neighborhood-${id}-${zone}`;
    mesh.material = material;
  });
}

function paperFace(kind) {
  return texture(256, 192, (ctx, width, height) => {
    const ticket = kind === 'tickets';
    const paper = { tickets: '#c7d3b3', paper: '#bcb6a8', programmes: '#dcccab' }[kind];
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#51473b';
    ctx.strokeRect(6, 6, width - 12, height - 12);
    ctx.fillStyle = '#37342a';
    ctx.font = 'bold 23px Georgia';
    const label = { tickets: 'КИНОТЕКА', paper: 'Београд', programmes: 'ВЕЛИКА САЛА' }[kind];
    ctx.fillText(label, 18, 45);
    ctx.fillRect(17, 57, width - 34, 2);
    if (ticket) {
      ctx.font = 'bold 31px monospace';
      ctx.fillText('РЕД IV', 18, 111);
      ctx.font = '16px monospace';
      ctx.fillText('ДВА МЕСТА', 18, 149);
      return;
    }
    for (let i = 0; i < 7; i++) {
      ctx.globalAlpha = .48;
      ctx.fillRect(18, 73 + i * 13, 96 - (i % 3) * 8, 2);
      ctx.fillRect(133, 73 + i * 13, 95 - (i % 2) * 13, 2);
    }
  });
}

export function paperProp(kind, holder) {
  const [width, height] = { tickets: [.145, .09], paper: [.285, .21], programmes: [.225, .16] }[kind];
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: paperFace(kind), side: THREE.DoubleSide, roughness: .94 }));
  mesh.visible = false;
  mesh.name = `Neighborhood ${kind}`;
  holder.add(mesh);
  return mesh;
}

export function holdPaper(prop, { pedestrian, pose }, point, reading = false) {
  pose.hand.getWorldPosition(point);
  prop.position.copy(pedestrian.worldToLocal(point));
  prop.position.x += .035;
  prop.position.y += .024;
  prop.position.z += .043;
  prop.rotation.set(reading ? -.72 : -.28, -.18, .12);
}
