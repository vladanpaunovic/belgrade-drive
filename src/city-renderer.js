import * as THREE from 'three';

const fullscreen = `
  varying vec2 screenUv;
  void main() {
    screenUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const depthFunctions = `
  uniform sampler2D cityDepth;
  uniform mat4 inverseProjection;
  vec3 eyePosition(vec2 uv, float depth) {
    vec4 position = inverseProjection * vec4(uv * 2. - 1., depth * 2. - 1., 1.);
    return position.xyz / position.w;
  }
  vec2 depthTexelCenter(vec2 uv) {
    vec2 size = vec2(textureSize(cityDepth, 0));
    vec2 texel = clamp(floor(uv * size), vec2(0.), size - 1.);
    return (texel + .5) / size;
  }
  vec3 positionAt(vec2 uv) {
    vec2 center = depthTexelCenter(uv);
    return eyePosition(center, texture2D(cityDepth, center).r);
  }
`;

const surfaceEffects = `
  varying vec2 screenUv;
  uniform sampler2D cityColor;
  uniform mat4 cityProjection;
  uniform vec2 pixel;
  uniform float wetness;
  ${depthFunctions}

  vec3 normalAt(vec2 uv, vec3 p) {
    vec2 dx = vec2(pixel.x, 0.), dy = vec2(0., pixel.y);
    vec3 left = p - positionAt(uv - dx), right = positionAt(uv + dx) - p;
    vec3 down = p - positionAt(uv - dy), up = positionAt(uv + dy) - p;
    vec3 n = cross(abs(left.z) < abs(right.z) ? left : right,
                   abs(down.z) < abs(up.z) ? down : up);
    return n / max(length(n), 0.00000001);
  }

  float occlusion(vec2 center, vec3 p, vec3 normal) {
    float radius = .95;
    vec2 footprint = min(vec2(44.) * pixel,
      vec2(cityProjection[0][0], cityProjection[1][1]) * (.5 * radius / max(.1, -p.z)));
    float sum = 0.;
    for (int i = 0; i < AO_SAMPLES; ++i) {
      float angle = float(i) * 2.399963;
      float ring = sqrt((float(i) + .5) / float(AO_SAMPLES));
      vec2 uv = center + vec2(cos(angle), sin(angle)) * ring * footprint;
      vec3 delta = positionAt(uv) - p;
      float span = length(delta);
      float facing = max(0., dot(delta, normal) / max(.018, span) - .085);
      sum += facing * (1. - smoothstep(.05, radius, span));
    }
    return clamp(sum * (3.4 / float(AO_SAMPLES)), 0., .58) * (1. - smoothstep(35., 68., -p.z));
  }

  vec2 screenAt(vec3 p) {
    vec4 projected = cityProjection * vec4(p, 1.);
    return projected.xy / projected.w * .5 + .5;
  }

  bool inFrame(vec2 uv) {
    return all(greaterThan(uv, vec2(.002))) && all(lessThan(uv, vec2(.998)));
  }

  vec3 reflection(vec3 p, vec3 n, float gloss) {
    vec3 view = normalize(p);
    vec3 direction = reflect(view, n);
    vec3 origin = p + .075 * n;
    float earlier = .18;
    for (int i = 0; i < REFLECTION_STEPS; ++i) {
      float step = float(i + 1);
      float distance = .23 + .112 * step * step;
      vec3 ray = origin + direction * distance;
      if (ray.z > -.17) break;
      vec2 uv = screenAt(ray);
      if (!inFrame(uv)) break;
      float depth = texture2D(cityDepth, uv).r;
      float gap = eyePosition(uv, depth).z - ray.z;
      if (gap >= 0.) {
        float later = distance;
        for (int j = 0; j < 4; ++j) {
          float halfStep = (earlier + later) * .5;
          ray = origin + direction * halfStep;
          uv = screenAt(ray);
          if (positionAt(uv).z > ray.z) later = halfStep;
          else earlier = halfStep;
        }
        vec3 hit = positionAt(uv);
        float matched = 1. - smoothstep(.10, .55, abs(hit.z - ray.z));
        float reflectionMask = texture2D(cityColor, uv).a;
        float fresnel = .14 + .86 * pow(1. - clamp(dot(n, -view), 0., 1.), 3.);
        vec2 edge = min(uv, 1. - uv);
        float sides = smoothstep(.008, .12, min(edge.x, edge.y));
        float fade = (1. - smoothstep(10., 27., distance)) * (1. - smoothstep(24., 58., -p.z));
        vec3 color = texture2D(cityColor, uv).rgb;
        return min(color, vec3(3.2)) * (gloss * fresnel * sides * fade * matched * smoothstep(.82, .99, reflectionMask));
      }
      earlier = distance;
    }
    return vec3(0.);
  }

  void main() {
    // Half-resolution pixels can land on the boundaries of full-resolution
    // depth texels. Use the same texel centers for depth and projection.
    vec2 center = depthTexelCenter(screenUv);
    float depth = texture2D(cityDepth, center).r;
    vec3 p = eyePosition(center, depth);
    if (depth >= .99999 || p.z < -68.) {
      gl_FragColor = vec4(0.);
      return;
    }
    vec3 normal = normalAt(center, p);
    float shade = occlusion(center, p, normal);
    vec3 reflected = vec3(0.);
    // Only street glass and wet asphalt write a reflection mask.
    float mask = texture2D(cityColor, center).a;
    float glass = 1. - smoothstep(.02, .08, abs(mask - .37));
    float asphalt = step(.54, mask) * (1. - mask) * step(.015, wetness);
    float gloss = glass * .48 + asphalt * 1.9;
    if (gloss > .025 && p.z > -58.) reflected = reflection(p, normal, gloss);
    gl_FragColor = vec4(reflected, shade);
  }
`;

const composite = `
  #include <common>
  varying vec2 screenUv;
  uniform sampler2D cityColor;
  uniform sampler2D effects;
  uniform vec2 effectSize;
  uniform vec2 pixel;
  ${depthFunctions}

  vec4 filteredEffects(vec2 uv, float z) {
    vec2 grid = uv * effectSize - .5;
    vec2 mixFactor = fract(grid);
    vec2 base = (floor(grid) + .5) / effectSize;
    vec4 sum = vec4(0.);
    float weights = 0.;
    for (int i = 0; i < 4; ++i) {
      vec2 corner = vec2(float(i - 2 * (i / 2)), float(i / 2));
      vec2 sampleUv = base + corner / effectSize;
      vec2 bilinear = mix(1. - mixFactor, mixFactor, corner);
      float delta = abs(positionAt(sampleUv).z - z);
      float weight = bilinear.x * bilinear.y * exp2(-delta / max(.095, abs(z) * .012));
      sum += texture2D(effects, sampleUv) * weight;
      weights += weight;
    }
    return sum / max(weights, .005);
  }

  vec3 halo(vec2 uv) {
    vec3 glow = vec3(0.);
    for (int i = 0; i < 5; ++i) {
      float angle = float(i) * 2.399963;
      float distance = 3. + float(i) * 1.7;
      vec3 color = texture2D(cityColor, uv + vec2(cos(angle),sin(angle)) * distance * pixel).rgb;
      glow += min(vec3(2.2), max(vec3(0.), color - 1.25));
    }
    return glow * .052;
  }

  void main() {
    vec3 base = texture2D(cityColor, screenUv).rgb;
    float depth = texture2D(cityDepth, screenUv).r;
    if (depth < .99999) {
      vec4 shading = filteredEffects(screenUv, eyePosition(screenUv, depth).z);
      base = base * (1. - shading.a * .72) + shading.rgb * .88;
    }
    gl_FragColor = vec4(base + halo(screenUv), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCityRenderer(renderer, wetness) {
  const drawingSize = new THREE.Vector2();
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 650;
  const floatColor = renderer.extensions.has('EXT_color_buffer_float');
  const type = floatColor ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const city = new THREE.WebGLRenderTarget(1, 1, {
    type,
    samples: floatColor ? (mobile ? 2 : 4) : 0,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  const effects = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const uniforms = {
    cityColor: { value: city.texture },
    cityDepth: { value: city.depthTexture },
    effects: { value: effects.texture },
    cityProjection: { value: null },
    inverseProjection: { value: null },
    effectSize: { value: new THREE.Vector2() },
    pixel: { value: new THREE.Vector2() },
    wetness,
  };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = (fragmentShader, defines = {}) => new THREE.ShaderMaterial({
    uniforms, vertexShader: fullscreen, fragmentShader, defines,
    depthTest: false, depthWrite: false,
  });
  const surface = material(surfaceEffects, { AO_SAMPLES: mobile ? 9 : 13, REFLECTION_STEPS: mobile ? 11 : 15 });
  const display = material(composite);
  const screen = new THREE.Mesh(geometry, surface);
  screen.frustumCulled = false;
  const output = new THREE.Scene();
  const screenCamera = new THREE.Camera();
  output.add(screen);
  renderer.info.autoReset = false;

  function compile(object, camera, targetScene, target) {
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      return renderer.compileAsync(object, camera, targetScene);
    } finally {
      renderer.setRenderTarget(previous);
    }
  }

  function prepareScreen() {
    screen.material = surface;
    const surfaceReady = compile(output, screenCamera, null, effects);
    screen.material = display;
    return Promise.all([surfaceReady, compile(output, screenCamera, null, null)]);
  }

  async function prepare(object, camera, targetScene) {
    // Compile with the same color target, tone mapping and lights used by the city pass.
    const programs = compile(object, camera, targetScene, city);
    const textures = new Set();
    object.traverse(object=>{
      if (!object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value?.isTexture && value.image && !value.isRenderTargetTexture) textures.add(value);
        }
      }
    });
    let start = performance.now();
    for (const texture of textures) {
      renderer.initTexture(texture);
      if (performance.now()-start > 10) {
        await new Promise(resolve=>requestAnimationFrame(resolve));
        start = performance.now();
      }
    }
    await programs;
  }

  function render(scene, camera) {
    renderer.getDrawingBufferSize(drawingSize);
    const { x: width, y: height } = drawingSize;
    if (width !== city.width || height !== city.height) {
      const scale = mobile ? .44 : .5;
      city.setSize(width, height);
      effects.setSize(Math.max(1, Math.ceil(width * scale)), Math.max(1, Math.ceil(height * scale)));
      uniforms.pixel.value.set(1 / width, 1 / height);
      uniforms.effectSize.value.set(effects.width, effects.height);
    }
    uniforms.cityProjection.value = camera.projectionMatrix;
    uniforms.inverseProjection.value = camera.projectionMatrixInverse;
    renderer.info.reset();
    renderer.setRenderTarget(city);
    renderer.render(scene, camera);
    screen.material = surface;
    renderer.setRenderTarget(effects);
    renderer.render(output, screenCamera);
    screen.material = display;
    renderer.setRenderTarget(null);
    renderer.render(output, screenCamera);
  }
  return {prepare, prepareScreen, render};
}
