import * as THREE from 'three';

function surfaceDetails(material, key, fragment, configure) {
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 groundPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ngroundPosition = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 groundPosition;
        float pavementNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f *= f * (3.0 - 2.0 * f);
          vec4 seeds = dot(i, vec2(127.1, 311.7)) + vec4(0.0, 127.1, 311.7, 438.8);
          vec4 values = fract(sin(seeds) * 43758.5453);
          return mix(mix(values.x, values.y, f.x), mix(values.z, values.w, f.x), f.y);
        }
      `)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + fragment);
    configure?.(shader);
  };
  return material;
}

export function roadSurface(textures, wetness) {
  const asphalt = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.94, 0.94),
    vertexColors: true,
    side: THREE.DoubleSide,
    envMapIntensity: 1.05,
    roughness: 0.91,
  });
  return surfaceDetails(asphalt, 'asphalt-weathering', `
    float wear = pavementNoise(groundPosition * 0.28);
    float dampRegion = pavementNoise(groundPosition * 0.34 + vec2(9.2, 17.1));
    float aggregate = pavementNoise(groundPosition * 12.0);
    float grit = pavementNoise(groundPosition * 2.9);
    float patches = smoothstep(0.44, 0.74, dampRegion + (wear - 0.5) * 0.21 + grit * 0.11);
    float damp = cityWetness * mix(0.42, 1.0, patches);
    float puddles = smoothstep(0.34, 0.94, cityWetness) * pow(patches, 2.5);
    diffuseColor.rgb *= mix(0.69, 1.33, wear) * mix(0.81, 1.2, aggregate) * mix(1.0, 0.50, damp);
  `, shader => {
    shader.uniforms.cityWetness = wetness;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float cityWetness;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor, 0.27 + 0.27 * grit, damp), .10, puddles);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, puddles * .88));
      `)
      // Opaque asphalt carries the wetness mask in the city's offscreen alpha channel.
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.a = 1.0 - clamp(cityWetness * .10 + puddles * .34, 0.0, .44);
      `);
  });
}

export function pavementSurface(material, wetness) {
  return surfaceDetails(material, 'pavement-weathering', `
    float mottling = pavementNoise(groundPosition * 0.5);
    float stains = pavementNoise(groundPosition * 2.6 + vec2(3.3, 4.1));
    float grit = pavementNoise(groundPosition * 9.3 + vec2(13.3, 2.1));
    float splash = cityWetness * smoothstep(.21, .85, mottling * .65 + stains * .35);
    diffuseColor.rgb *= mix(.76, 1.18, mottling) * mix(.79, 1.12, stains) * mix(.88, 1.12, grit);
    diffuseColor.rgb *= mix(1., .58, splash);
  `, shader => {
    shader.uniforms.cityWetness = wetness;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float cityWetness;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .44 + grit * .24, splash);
      `);
  });
}

export function lawnSurface(material) {
  return surfaceDetails(material, 'lawn-weathering', `
    float growth = pavementNoise(groundPosition * .33);
    float dry = smoothstep(.24, .75, growth * .73 + pavementNoise(groundPosition * 1.35) * .27);
    float grain = pavementNoise(groundPosition * 13.);
    diffuseColor.rgb *= mix(vec3(.76,.91,.73), vec3(1.20,1.02,.82), dry) * mix(.84,1.12,grain);
  `);
}

export function roadPaint(material) {
  material.alphaTest = 0.5;
  return surfaceDetails(material, 'worn-road-paint', `
    float grit = pavementNoise(groundPosition * 19.0);
    float wear = pavementNoise(groundPosition * 3.4);
    diffuseColor.a *= smoothstep(0.15, 0.53, grit * 0.61 + wear * 0.27 + 0.12);
    diffuseColor.rgb *= mix(0.69, 1.0, grit);
  `);
}

let contactMaterial;
let contactGeometry;

export function addVehicleContact(car, width, length) {
  if (!contactMaterial) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(22, 24, 24, 0.79)');
    fade.addColorStop(0.51, 'rgba(22, 24, 24, 0.58)');
    fade.addColorStop(1, 'rgba(22, 24, 24, 0)');
    context.fillStyle = fade;
    context.fillRect(0, 0, 128, 128);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    contactMaterial = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, depthWrite: false, polygonOffset: true,
      polygonOffsetFactor: -2, toneMapped: false,
    });
    contactGeometry = new THREE.PlaneGeometry(1, 1);
    contactGeometry.rotateX(-Math.PI / 2);
  }
  const contact = new THREE.Mesh(contactGeometry, contactMaterial);
  contact.position.y = 0.13;
  contact.scale.set(width * 1.52, 1, length * 1.22);
  car.add(contact);
}
