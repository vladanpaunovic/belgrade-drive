import * as THREE from 'three';
import { distressAttributeScale } from './road-distress.js';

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

export function asphaltProfile(road, junctions, options = {}) {
  const {edge = !road.curbParking?.length, site} = options;
  if (road.startY !== undefined) return (_,uv) => uv.push(0,0);
  const {a,b,dx,dz,length,width,form = 0} = road;
  const condition = form & 64 ? .23 : width >= 9 ? .49 : width <= 4.5 ? .78 : 1;
  // Junction fans overlap differently oriented arms. Only world-space patina crosses that join.
  if (options.edge === false && !site) return (_,uv) => uv.push(0,condition);
  const atStart = junctions.has(a), atEnd = junctions.has(b);
  const scale = 2/width, fadeLength = Math.min(6,length*.55);
  const angle = Math.atan2(dz,dx);
  return ([x,,z],uv,detail) => {
    const px = x-a[0], pz = z-a[1];
    const across = dx*pz-dz*px;
    const lateral = Math.min(1,Math.max(-1,across*scale));
    const along = px*dx+pz*dz;
    if (detail) {
      if (site) detail.push(along-site.meter,across-site.side,angle,1+site.seed);
      else {
        const clearance = Math.min(atStart ? along : Infinity, atEnd ? length-along : Infinity);
        const stamp = Math.max(0,Math.min(1,(clearance-width/2-2.8)/4));
        detail.push(0,0,angle,-stamp);
      }
    }
    if (!edge) {
      uv.push(0,condition);
      return;
    }
    if (!atStart && !atEnd) {
      uv.push(lateral,condition);
      return;
    }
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
  return surfaceDetails(asphalt, `asphalt-distress-${repeat}`, `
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
    float repair = 0.0, cavity = 0.0;
    vec2 potholeSlope = vec2(0.0);
    float localDetail = 1.0 - smoothstep(.16, .55, footprint);
    // Wheel paths polish the aggregate on narrow two-way streets. Junction UVs fade to zero.
    float side = abs(roadProfile.x);
    vec2 wheels = vec2(side-.25,side-.74);
    vec2 polish = exp(-90.0*wheels*wheels);
    float tracks = polish.x + polish.y;
    float olderBed = pavementNoise(groundPosition*.053 + vec2(7.1,13.6));
    float lane = smoothstep(.025,.085,roadProfile.x + (grit-.5)*.025);
    float resurfaced = lane * smoothstep(.52,.75,olderBed) * condition;
    diffuseColor.rgb *= 1.0 - tracks * smoothstep(.70,.99,condition)*.19 - resurfaced*.34;
    float patina = smoothstep(.29,.72,olderBed) * weathered;
    diffuseColor.rgb += vec3(.053,.047,.039)*patina*(1.0-damp)*(.65+.35*grit);

    // A continuous scan carries larger areas of ravelled aggregate through bends and junctions.
    // Local offsets and the gradual condition mask keep individual repairs from repeating in rows.
    vec2 wornUv = groundPosition/6.1 + vec2(olderBed,wear*.18);
    float exposed = texture2D(roadWear,wornUv).a - .5;
    float ravel = smoothstep(.26,.65,olderBed) * condition;
    diffuseColor.rgb *= 1.0 + exposed*ravel*1.35;
    diffuseColor.rgb += vec3(.053,.050,.045)*ravel*max(0.0,exposed)*(1.0-damp);

    // Each photo has a neutral midpoint. Preserve the photographed tar and exposed stone
    // at street scale, and fade to the underlying material at the perimeter of each sample.
    vec2 streetDx = dFdx(street), streetDy = dFdy(street);
    float stamp = distress.w > .5 ? 1.0 : clamp(-distress.w,0.0,1.0);
    if (condition > .01 && localDetail*stamp > 0.0) {
      vec2 cell = floor(street / 8.5);
      vec3 seed = roadHash(cell);
      vec2 p = mod(street, 8.5) - mix(vec2(2.75), vec2(5.75), seed.yz);
      float angle = distress.z + .349 + (seed.z-.5)*.58;
      vec2 axis = vec2(cos(angle),sin(angle));
      mat2 align = mat2(axis.x,-axis.y,axis.y,axis.x);
      vec2 scale = vec2(mix(3.0,5.3,seed.z),mix(2.3,3.9,seed.y));
      vec2 local = (align*p)/scale;
      float border = max(abs(local.x),abs(local.y));
      float coverage = (1.0-smoothstep(.36,.50,border)) * localDetail * condition * stamp;
      if (coverage > 0.0) {
        vec3 sampleWear = textureGrad(roadWear, local+.5, (align*streetDx)/scale, (align*streetDy)/scale).rgb;
        float tone = seed.x < .28 ? sampleWear.r : seed.x < .55 ? sampleWear.g : sampleWear.b;
        repair = coverage * (1.0-smoothstep(.30,.57,tone));
        diffuseColor.rgb *= 1.0 + (tone-.50)*coverage*1.65;
      }
    }

    vec2 damage = distress.xy;
    float detail = (1.0-smoothstep(.19,.56,footprint))
      * (1.0-smoothstep(2.88,3.1,abs(damage.x))) * (1.0-smoothstep(.96,1.12,abs(damage.y)));
    if (distress.w > .5 && abs(damage.x) < 3.1 && abs(damage.y) < 1.12 && detail > 0.0) {
      float seed = distress.w-1.0;
      float direction = seed < .5 ? -1.0 : 1.0;
      vec2 patchAt = vec2(damage.x*direction - 1.08, damage.y + damage.x*(seed-.5)*.13);
      vec2 cut = abs(patchAt) - vec2(mix(1.38,1.70,seed),mix(.48,.71,seed));
      float joint = max(cut.x + (patchAt.y+.18)*.36, cut.y + (patchAt.x+.18)*.082);
      joint += (grit-.5)*.15 + (aggregate-.5)*.072;
      float aa = max(.018,footprint*.7);
      float fill = (1.0-smoothstep(-aa,aa,joint))*detail;
      float seam = (1.0-smoothstep(.014,.073+aa,abs(joint)))*detail;
      diffuseColor.rgb *= (1.0-fill*mix(.23,.44,seed))*(1.0-seam*.25);
      repair = max(repair,fill);

      vec2 radius = vec2(mix(.57,.95,seed),mix(.44,.61,seed));
      float entrance = cavityEdge(damage,radius,seed);
      float edgeAA = clamp(aa/radius.y,.03,.23);
      float rim = smoothstep(.85,1.0,entrance)*(1.0-smoothstep(1.01,1.18,entrance));
      diffuseColor.rgb += rim*detail*vec3(.063,.057,.046)*mix(.13,1.0,aggregate)*(1.0-damp*.55);
      cavity = (1.0-smoothstep(.96-edgeAA,1.0+edgeAA,entrance))*detail;
      if (cavity > 0.0) {
        // Trace a short view ray against the concave wall. The road stays at its original grade.
        float s = sin(distress.z), c = cos(distress.z);
        mat2 roadToWorld = mat2(c,s,-s,c);
        vec3 towardEye = (vec4(normalize(vViewPosition),0.0)*viewMatrix).xyz;
        float depth = mix(.063,.115,seed);
        vec2 ray = -towardEye.xz*roadToWorld * min(.54,depth/max(.14,towardEye.y));
        float lower = 0.0, upper = 1.0;
        for (int i=0; i<4; i++) {
          float t = .5*(lower+upper);
          float edge = cavityEdge(damage+ray*t,radius,seed);
          if (t < 1.0-smoothstep(.63,1.01,edge)) lower = t;
          else upper = t;
        }
        vec2 hit = damage+ray*(.5*(lower+upper));
        float wall = smoothstep(.62,.98,cavityEdge(hit,radius,seed));
        float grain = pavementNoise((groundPosition+roadToWorld*(hit-damage))*21.0);
        vec2 outward = normalize(hit/radius + vec2(.001,0.0));
        float facing = dot(outward,-normalize(ray+vec2(.001,0.0)));
        float rubble = mix(.21,.49,grain);
        float exposed = mix(.50,1.24,smoothstep(-.56,.52,-facing))*mix(.59,1.12,aggregate);
        vec3 floorColor = diffuseColor.rgb*rubble + vec3(.016,.014,.011)*smoothstep(.55,.92,grain);
        vec3 wallColor = diffuseColor.rgb*exposed + vec3(.045,.037,.027)*exposed;
        diffuseColor.rgb = mix(diffuseColor.rgb,mix(floorColor,wallColor,wall),cavity);
        potholeSlope = roadToWorld*outward * wall*cavity*1.36;
      }
    }

    float shoulder = smoothstep(.87, 1.0, abs(roadProfile.x) + (grit-.5)*.08);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(.77,.74,.69) * mix(.8,1.27,wear), shoulder);

  `, shader => {
    shader.uniforms.cityWetness = wetness;
    shader.uniforms.roadWear = {value:textures.roadWear};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 surfaceDetail;
        varying vec2 roadProfile;
        varying vec4 distress;
      `)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        // The asphalt mesh UV attribute carries lateral fade and surface condition.
        roadProfile = uv;
        distress = surfaceDetail / ${distressAttributeScale.toFixed(1)};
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
        uniform sampler2D roadWear;
        varying vec2 roadProfile;
        varying vec4 distress;
        float cavityEdge(vec2 point, vec2 radius, float seed) {
          vec2 q = point/radius;
          q.y += q.x*(seed-.5)*.38;
          float mainBasin = length(q);
          float looseLip = length((q-vec2(.51+seed*.18,.27-seed*.62))*vec2(1.59,1.64));
          float overlap = max(.25-abs(mainBasin-looseLip),0.0);
          return min(mainBasin,looseLip)-overlap*overlap + .095*sin(q.x*8.5-q.y*5.0+seed*16.0)
            + .054*sin(q.x*13.0+q.y*15.0-seed*12.0);
        }
        vec3 roadHash(vec2 p) {
          vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
          v += dot(v,v.yxz + 33.33);
          return fract((v.xxy + v.yxx) * v.zyx);
        }
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(mix(roughnessFactor - .12*repair, 0.27 + 0.27 * grit, damp), .10, puddles), .96, cavity);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(cavity*.82,puddles*.88)) - mat3(viewMatrix)*vec3(potholeSlope.x,0.0,potholeSlope.y));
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
