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

export function asphaltProfile(road, junctions, {edge = !road.curbParking?.length} = {}) {
  if (road.startY !== undefined) return (_,uv) => uv.push(0,0);
  const {a,b,dx,dz,length,width,form = 0} = road;
  const condition = form & 64 ? .23 : width >= 9 ? .49 : width <= 4.5 ? .78 : 1;
  if (!edge) return (_,uv) => uv.push(0,condition);
  const atStart = junctions.has(a), atEnd = junctions.has(b);
  const scale = 2/width, fadeLength = Math.min(6,length*.55);
  return ([x,,z],uv) => {
    const px = x-a[0], pz = z-a[1];
    const lateral = Math.min(1,Math.max(-1,(dx*pz-dz*px)*scale));
    if (!atStart && !atEnd) {
      uv.push(lateral,condition);
      return;
    }
    const along = px*dx+pz*dz;
    const fade = Math.max(0,Math.min(1,atStart ? along/fadeLength : 1,atEnd ? (length-along)/fadeLength : 1));
    uv.push(lateral*fade,condition);
  };
}

export function roadSurface(textures, wetness, repeat = 5) {
  const asphalt = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.94, 0.94),
    vertexColors: true,
    side: THREE.DoubleSide,
    envMapIntensity: 1.05,
    roughness: 0.91,
  });
  return surfaceDetails(asphalt, `asphalt-weathering-${repeat}`, `
    float wear = pavementNoise(groundPosition * 0.28);
    float dampRegion = pavementNoise(groundPosition * 0.34 + vec2(9.2, 17.1));
    float aggregate = pavementNoise(groundPosition * 12.0);
    float grit = pavementNoise(groundPosition * 2.9);
    float patches = smoothstep(0.44, 0.74, dampRegion + (wear - 0.5) * 0.21 + grit * 0.11);
    float damp = cityWetness * mix(0.42, 1.0, patches);
    float puddles = smoothstep(0.34, 0.94, cityWetness) * pow(patches, 2.5);
    diffuseColor.rgb *= mix(0.69, 1.33, wear) * mix(0.81, 1.2, aggregate) * mix(1.0, 0.50, damp);

    vec2 street = mat2(.94, .342, -.342, .94) * groundPosition;
    float footprint = max(length(dFdx(street)), length(dFdy(street)));
    float condition = roadProfile.y;
    // Dry, oxidized aggregate catches much more light than recently sealed asphalt.
    // An absolute reflectance difference survives the dark base scan and its specular lobe.
    float weathered = clamp(condition, 0.0, 1.0) * mix(.55, 1.0, wear);
    diffuseColor.rgb += vec3(.034, .032, .029) * weathered * mix(.70, 1.24, grit) * (1.0 - .70*damp);
    float repair = 0.0, erosion = 0.0;
    vec2 potholeSlope = vec2(0.0);
    float localDetail = 1.0 - smoothstep(.16, .55, footprint);
    if (condition > .01 && localDetail > 0.0) {
      vec2 cell = floor(street / 7.5);
      vec3 seed = roadHash(cell);
      vec2 p = mod(street, 7.5) - mix(vec2(2.15), vec2(5.35), seed.yz);
      float angle = seed.y * 3.14159;
      float sn = sin(angle), cs = cos(angle);
      vec2 q = mat2(cs,sn,-sn,cs) * p;
      float repaired = step(.80 - .27 * condition * (.63 + .37 * wear), seed.x);
      // Trench repairs have saw-cut edges. Older patches fray into the surrounding aggregate.
      vec2 size = vec2(mix(.72, 1.9, seed.z), mix(.21, .77, seed.y));
      float cut = max(abs(q.x) - size.x, abs(q.y + q.x*.07) - size.y);
      cut += (grit - .5) * .12 + (aggregate - .5) * .05;
      float aa = max(.025, footprint * .64);
      float repairFill = 1.0 - smoothstep(-aa, aa, cut);
      float joint = 1.0 - smoothstep(.012, .046 + aa, abs(cut));
      repair = repaired * repairFill * localDetail;
      float darkPatch = mix(.28, .57, seed.z);
      diffuseColor.rgb *= 1.0 - repair * (1.0-darkPatch) - repaired * joint * .16 * localDetail;

      // Keep branched cracks narrow, with coverage fading as they fall below a pixel.
      vec2 crack = q - vec2(.2, -.72);
      float split = abs(crack.y + .13 * crack.x + .08 * sin(crack.x*10.0) + .026*sin(crack.x*35.0));
      float branch = abs(crack.y - .48 * crack.x + .08*sin(crack.x*14.0));
      float seam = min(split, branch + step(crack.x, 0.0));
      float line = (1.0 - smoothstep(.009, .022 + aa, seam)) * min(1.0, .038 / aa);
      line *= 1.0 - smoothstep(.51, 1.46, abs(crack.x));
      diffuseColor.rgb *= 1.0 - line * step(.58, seed.x) * condition * localDetail * .52;

      // A broken lip and darker interior give shallow holes depth on the flat driving surface.
      vec2 h = (q + vec2(.48,1.16)) / vec2(mix(.20,.47,seed.y),mix(.13,.31,seed.z));
      float holeEdge = length(h) + (aggregate-.5)*.28 + (grit-.5)*.19;
      float hole = (1.0 - smoothstep(.71,1.08,holeEdge))*localDetail;
      float rim = smoothstep(.55,.85,holeEdge) * (1.0 - smoothstep(.91,1.27,holeEdge));
      float damaged = step(.996 - .049*condition,seed.z);
      erosion = damaged * hole;
      diffuseColor.rgb *= 1.0 - erosion * mix(.71,.41,aggregate);
      diffuseColor.rgb += damaged * rim * localDetail * vec3(.045,.037,.026) * grit;
      vec2 slope = h/max(length(h),.05) * mat2(cs,sn,-sn,cs) * mat2(.94,.342,-.342,.94);
      potholeSlope = damaged * localDetail * smoothstep(.35,.82,holeEdge) * (1.0-smoothstep(.88,1.07,holeEdge)) * slope * .55;
    }

    float shoulder = smoothstep(.87, 1.0, abs(roadProfile.x) + (grit-.5)*.08);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(.77,.74,.69) * mix(.8,1.27,wear), shoulder);

  `, shader => {
    shader.uniforms.cityWetness = wetness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 roadProfile;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        // The asphalt mesh UV attribute carries lateral fade and surface condition.
        roadProfile = uv;
        vec2 asphaltUv = (modelMatrix * vec4(position, 1.0)).xz / ${repeat.toFixed(2)};
        #ifdef USE_MAP
          vMapUv = (mapTransform * vec3(asphaltUv,1.0)).xy;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = (normalMapTransform * vec3(asphaltUv,1.0)).xy;
        #endif
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float cityWetness;
        varying vec2 roadProfile;
        vec3 roadHash(vec2 p) {
          vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
          v += dot(v,v.yxz + 33.33);
          return fract((v.xxy + v.yxx) * v.zyx);
        }
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor - .12*repair, 0.27 + 0.27 * grit, damp), .10, puddles);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, puddles * .88) - mat3(viewMatrix)*vec3(potholeSlope.x,0.0,potholeSlope.y));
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
  material.alphaTest = 0.35;
  return surfaceDetails(material, 'worn-road-paint', `
    float grit = pavementNoise(groundPosition * 19.0);
    float wear = pavementNoise(groundPosition * 3.4);
    float grazing = max(length(dFdx(groundPosition)),length(dFdy(groundPosition)));
    float chipped = smoothstep(.23, .53, grit * .61 + wear * .30 + .11);
    diffuseColor.a *= mix(chipped, 1.0, smoothstep(.045,.16,grazing));
    diffuseColor.rgb *= mix(.57, .96, wear * .67 + grit * .33);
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
