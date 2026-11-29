import * as THREE from 'three';
import { distressAttributeScale } from './road-distress.js';
import { travelEdges } from './curb-lanes.js';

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
  const {edge = !road.curbParking?.length, site, bed = road.bed} = options;
  if (road.startY !== undefined) return (_,uv) => uv.push(0,0);
  const {a,b,dx,dz,length,width,form = 0} = road;
  const concrete = (form >> 7) & 3;
  const condition = concrete ? 1+concrete : form & 64 ? .23 : width >= 9 ? .49 : width <= 4.5 ? .78 : 1;
  // Junction fans overlap differently oriented arms. Only world-space patina crosses that join.
  if (options.edge === false && !site) return (_,uv) => uv.push(0,condition);
  const atStart = junctions.has(a), atEnd = junctions.has(b);
  const fadeLength = Math.min(6,length*.55);
  const angle = Math.atan2(dz,dx);
  const slabPhase = (a[0]*dx+a[1]*dz) % 4.8;
  let seed = 0;
  for (const ch of road.name ?? '') seed = Math.imul(seed ^ ch.charCodeAt(0),16777619);
  const lanes = road.lanes ?? (road.oneWay && width < 6.8 ? 1 : Math.round(width/3.25));
  const run = ((seed >>> 0) % 16)*16 + Math.max(1,Math.min(10,lanes));
  return ([x,,z],uv,detail,paving) => {
    const px = x-a[0], pz = z-a[1];
    const across = dx*pz-dz*px;
    const along = px*dx+pz*dz;
    if (detail) {
      if (site) detail.push(along-site.meter,across-site.side,angle,1+site.seed);
      else {
        const clearance = Math.min(atStart ? along : Infinity, atEnd ? length-along : Infinity);
        const stamp = Math.max(0,Math.min(1,(clearance-width/2-2.8)/4));
        detail.push(concrete === 2 ? (slabPhase+along)/8 : 0,0,angle,-stamp);
      }
    }
    const center = bed ? bed.lateral(along,0) : 0;
    if (paving) {
      let left = -width/2, right = width/2;
      if (road.curbLanes) [left,right] = travelEdges(road,along);
      if (bed) { left = bed.lateral(along,left); right = bed.lateral(along,right); }
      // Reserve space outside the travel lanes for bays. Interpolation keeps wheel paths
      // aligned to the travelled width even where a parking lane takes part of the road.
      const fraction = (across-left)/(right-left);
      paving.push(Math.round(128-4*dz*(across-center)),Math.round(128+4*dx*(across-center)),run,
        Math.max(0,Math.min(255,Math.round(64+128*fraction))));
    }
    if (!edge) {
      uv.push(0,condition);
      return;
    }
    const half = bed ? Math.abs(bed.lateral(along,across < center ? -width/2 : width/2)-center) : width/2;
    const lateral = Math.min(1,Math.max(-1,(across-center)/half));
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
  return surfaceDetails(asphalt, `asphalt-paving-runs-${repeat}`, `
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
    float stamp = distress.w > .5 ? 1.0 : clamp(-distress.w,0.0,1.0);
    float lanes = mod(paving.z,16.0);
    float across = (paving.w-64.0)/128.0;
    float fresh = 0.0, oxidized = 0.0, tracks = 0.0, repair = 0.0, cavity = 0.0;
    vec2 potholeSlope = vec2(0.0);
    if (condition > 1.5) {
      // Concrete, precast plates and twin strips are three separate mapped surface types.
      vec4 scan = texture2D(roadWear,groundPosition/4.3 + vec2(.27,.71));
      vec3 slab = vec3(.195,.185,.164)*mix(.77,1.17,wear)*mix(.86,1.14,aggregate) + diffuseColor.rgb*.30;
      slab *= 1.0 + (scan.a-.5)*.95;
      slab *= 1.0 - .41*(1.0-smoothstep(.19,.41,scan.b))*smoothstep(.38,.71,dampRegion);
      if (condition > 3.5) {
        float edge = abs(across-.5) + (wear-.5)*.050 + (scan.a-.5)*.043;
        float strip = smoothstep(.115,.15,edge)*(1.0-smoothstep(.41,.46,edge));
        vec3 infill = mix(vec3(.059,.046,.031),vec3(.086,.099,.049),smoothstep(.32,.68,dampRegion));
        vec3 gravel = texture2D(gutterGravel,groundPosition/1.7).rgb;
        slab = mix(slab,mix(infill*mix(.66,1.28,grit)+gravel*.70,slab,strip),stamp);
      } else if (condition > 2.5) {
        float station = distress.x*8.0;
        vec2 axis = vec2(cos(distress.z),sin(distress.z));
        vec2 offset = (paving.xy-128.0)*.25;
        vec2 panelCenter = groundPosition - offset + axis*(2.4-mod(station,4.8)) + offset/max(.30,length(offset));
        slab *= mix(1.0,mix(.74,1.20,pavementNoise(panelCenter*.22)),stamp);
        float slabEnd = abs(fract(station/4.8+.5)-.5)*4.8;
        float joint = min(slabEnd,abs(across-.5)*4.8) + (scan.a-.5)*.065;
        float aa = max(.012,footprint*.55);
        slab *= 1.0 - stamp*.66*(1.0-smoothstep(.015,.046+aa,joint)) * (1.0-smoothstep(.10,.53,footprint));
      }
      diffuseColor.rgb = slab*(1.0-.54*damp);
    } else {
      // Sample at the center of the road. Both sides cross a paving joint together,
      // except where adjacent passes end at different stations. Positions persist across tile loads.
      vec2 lateral = (paving.xy-128.0)*.25;
      vec2 passSide = lateral/max(.32,length(lateral));
      vec2 workAt = groundPosition - lateral*stamp + passSide*(5.0*stamp*step(1.5,lanes));
      float contract = .67*pavementNoise(workAt*.016 + vec2(18.3,5.7))
                     + .33*pavementNoise(workAt*.032 + vec2(2.6,29.3));
      contract += (floor(paving.z/16.0)/15.0-.5)*.19*stamp;
      float jointAA = clamp(fwidth(contract)*.65,.002,.045);
      fresh = (1.0-smoothstep(.405-jointAA,.405+jointAA,contract))*step(.01,condition);
      oxidized = smoothstep(.558-jointAA,.558+jointAA,contract)*step(.01,condition);
      float age = (1.0-.88*fresh)*mix(.60,1.0,oxidized);
      float weathered = condition*age*mix(.55,1.0,wear);
      diffuseColor.rgb *= mix(vec3(1.0),vec3(.46,.51,.57),fresh);
      diffuseColor.rgb += (vec3(.033,.032,.030)*weathered + vec3(.091,.078,.065)*oxidized)
        *mix(.77,1.16,grit)*(1.0-.7*damp);
      float localDetail = 1.0 - smoothstep(.16, .55, footprint);
      float side = abs(roadProfile.x);
      float lane = across*lanes;
      float laneAA = fwidth(lane);
      float wheelDistance = abs(abs(fract(lane)-.5)-.235);
      tracks = (1.0-smoothstep(.043,.112+min(.1,laneAA),wheelDistance))
        *(1.0-smoothstep(.07,.22,laneAA))*step(0.0,across)*step(across,1.0)*stamp;
      diffuseColor.rgb *= 1.0 - tracks*mix(.13,.31,oxidized)*(1.0-.58*fresh);
      float olderBed = pavementNoise(groundPosition*.053 + vec2(7.1,13.6));
      float patina = smoothstep(.29,.72,olderBed) * weathered;
      diffuseColor.rgb += vec3(.053,.047,.039)*patina*(1.0-damp)*(.65+.35*grit);

      // A continuous scan carries larger areas of ravelled aggregate through bends and junctions.
      // Local offsets and the gradual condition mask keep individual repairs from repeating in rows.
      vec2 wornUv = groundPosition/6.1 + vec2(olderBed,wear*.18);
      float exposed = texture2D(roadWear,wornUv).a - .5;
      float ravel = smoothstep(.26,.65,olderBed) * condition*age;
      diffuseColor.rgb *= 1.0 + exposed*ravel*1.35;
      diffuseColor.rgb += vec3(.053,.050,.045)*ravel*max(0.0,exposed)*(1.0-damp);

      // Each photo has a neutral midpoint. Preserve the photographed tar and exposed stone
      // at street scale, and fade to the underlying material at the perimeter of each sample.
      vec2 streetDx = dFdx(street), streetDy = dFdy(street);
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
        float coverage = (1.0-smoothstep(.36,.50,border)) * localDetail * condition * stamp * age;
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

      // Dirt collects in uneven runs against the curb. Exposed stones feather into intact tar.
      float deposit = smoothstep(.30,.71,wear*.56+olderBed*.44);
      float edgeStart = mix(.99,.73,deposit*condition) + (grit-.5)*.095;
      float shoulder = smoothstep(edgeStart,edgeStart+.075,side);
      vec3 stones = texture2D(gutterGravel, groundPosition/1.8 + vec2(olderBed*.22,0.0)).rgb;
      float leaves = smoothstep(.008,.055,stones.r-stones.b);
      vec3 sediment = vec3(.079,.068,.052) + stones*1.65;
      sediment += vec3(.08,.045,.012)*leaves;
      diffuseColor.rgb = mix(diffuseColor.rgb,sediment*(1.0-.62*damp),
        min(1.0,shoulder*mix(.37,.98,deposit)*condition +
          smoothstep(.55,.92,side)*deposit*leaves*condition*.75));

      // The old mat breaks into longer fissures near the shoulder and where coarse aggregate is exposed.
      vec2 fractureUv = mat2(.79,.61,-.61,.79)*groundPosition*.21 + vec2(olderBed*.19,wear*.07);
      float fissure = 1.0-smoothstep(.18,.43,texture2D(roadWear,fractureUv).b);
      float fractureField = smoothstep(.43,.73,olderBed+.16*side)*condition*age;
      diffuseColor.rgb *= 1.0 - .77*fissure*fractureField*localDetail;

      // Rough-edged resurfacing follows a utility run for part of a block.
      // Fold the axis into one half-plane so reversing a mapped way preserves the same patch.
      vec2 axis = vec2(cos(distress.z),sin(distress.z));
      float direction = (abs(axis.x)>abs(axis.y) ? axis.x : axis.y)<0.0 ? -1.0 : 1.0;
      axis *= direction;
      float along = dot(groundPosition,axis);
      vec3 trenchSeed = roadHash(vec2(floor(along/44.0),floor(dot(groundPosition,vec2(-axis.y,axis.x))/60.0)));
      float station = mod(along,44.0);
      float bank = trenchSeed.z < .5 ? -1.0 : 1.0;
      float offset = mix(.27,.61,trenchSeed.y);
      float cut = abs(roadProfile.x*direction*bank-offset) - mix(.10,.18,trenchSeed.z) + (grit-.5)*.052;
      float feather = max(.012,fwidth(cut));
      float span = smoothstep(3.0,3.25,station)*(1.0-smoothstep(17.0+13.0*trenchSeed.y,17.35+13.0*trenchSeed.y,station));
      float extent = span*step(.40,trenchSeed.x)*stamp*condition*localDetail*age;
      float fill = (1.0-smoothstep(-feather,feather,cut))*extent;
      float seal = (1.0-smoothstep(.003,.014+feather,abs(cut)))*extent;
      diffuseColor.rgb *= 1.0-fill*.45-seal*.24;
      repair = max(repair,fill);
    }

  `, shader => {
    shader.uniforms.cityWetness = wetness;
    shader.uniforms.roadWear = {value:textures.roadWear};
    shader.uniforms.gutterGravel = {value:textures.roadsideLeaves};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 surfaceDetail;
        attribute vec4 pavingRun;
        varying vec4 paving;
        varying vec2 roadProfile;
        varying vec4 distress;
      `)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        // The asphalt mesh UV attribute carries lateral fade and surface condition.
        roadProfile = uv;
        paving = pavingRun;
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
        uniform sampler2D gutterGravel;
        varying vec4 paving;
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
        roughnessFactor = mix(mix(mix(roughnessFactor - .16*fresh - .08*tracks + .045*oxidized - .12*repair, 0.27 + 0.27 * grit, damp), .10, puddles), .96, cavity);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(.45*fresh,max(cavity*.82,puddles*.88))) - mat3(viewMatrix)*vec3(potholeSlope.x,0.0,potholeSlope.y));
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

// Keep the photographed stripe oriented with each marking, including terrain-clipped pieces.
export function stripeUV(corners) {
  let dx = 1, dz = 0, longest = 0;
  for (let i=0; i<corners.length; i++) {
    const a=corners[i], b=corners[(i+1)%corners.length];
    const x=b[0]-a[0], z=b[2]-a[2], length=Math.hypot(x,z);
    if (length>longest) { longest=length; dx=x/length; dz=z/length; }
  }
  const along = corners.map(([x,,z])=>x*dx+z*dz);
  const across = corners.map(([x,,z])=>z*dx-x*dz);
  const x0=Math.min(...across), z0=Math.min(...along);
  const width=Math.max(.001,Math.max(...across)-x0), length=Math.max(.001,Math.max(...along)-z0);
  const flip = Math.floor(x0*7+z0*3)%2 === 0;
  return ([x,,z],uv) => {
    const u=(z*dx-x*dz-x0)/width, v=(x*dx+z*dz-z0)/length;
    uv.push(flip ? 1-u : u, flip ? v : 1-v);
  };
}

export function roadPaint(material, coverage) {
  material.alphaMap = coverage;
  material.alphaTest = .28;
  return surfaceDetails(material, 'worn-road-paint', `
    float grit = pavementNoise(groundPosition * 16.0);
    float wear = pavementNoise(groundPosition * 1.8);
    diffuseColor.rgb *= mix(.43,.97,wear*.64 + grit*.36);
  `, shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
      #ifdef USE_ALPHAMAP
        float flakes = texture2D(alphaMap,vAlphaMapUv).g;
        float paint = smoothstep(.09,.81,flakes*.82+wear*.18);
        diffuseColor.a *= paint;
        diffuseColor.rgb *= mix(.45,.98,paint);
      #endif
    `);
  });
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
