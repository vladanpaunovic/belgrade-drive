import * as THREE from 'three';
import { belgradeTime, latitude, longitude, solarDirection } from './city-time.js';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const endpoint = new URL('https://api.open-meteo.com/v1/forecast');
const fields = [
  'temperature_2m', 'weather_code', 'cloud_cover', 'rain', 'showers',
  'snowfall', 'wind_speed_10m', 'wind_direction_10m',
];
endpoint.search = new URLSearchParams({
  latitude, longitude, current: fields.join(','), timeformat: 'unixtime', timezone: 'Europe/Belgrade',
});
const refreshInterval = 5 * 60 * 1000;
const weatherMaxAge = 45 * 60 * 1000;
const baseSun = new THREE.Vector3(.42, .53, .72).normalize();
const topDay = new THREE.Color('#416e9e');
const horizonDay = new THREE.Color('#bbc4cb');
const overcast = new THREE.Color('#9ba6ad');
const navy = new THREE.Color('#111e36');
const nightHorizon = new THREE.Color('#333643');
const nightGround = new THREE.Color('#665d63');
const dayGround = new THREE.Color('#b19d86');
const twilight = new THREE.Color('#b47d66');
const lightWarm = new THREE.Color('#ffdfb7');
const lightSoft = new THREE.Color('#c5dbf4');

function condition(code) {
  if (code >= 95) return 'Thunderstorms';
  if (code >= 85 || (code >= 71 && code <= 77)) return 'Snow';
  if (code >= 51) return code < 60 ? 'Drizzle' : 'Rain';
  if (code >= 45) return 'Fog';
  return ['Clear', 'Mostly clear', 'Partly cloudy', 'Overcast'][code] ?? 'Cloudy';
}

function weatherSky(scene) {
  const uniforms = {
    photograph: { value: scene.background }, daylight: { value: 1 }, cloud: { value: 0 },
    upper: { value: topDay.clone() }, horizon: { value: horizonDay.clone() },
    sunDirection: { value: baseSun.clone() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D photograph;
      uniform float daylight, cloud;
      uniform vec3 upper, horizon, sunDirection;
      varying vec3 skyDirection;
      void main() {
        vec3 direction = normalize(skyDirection);
        vec2 uv = vec2(fract(atan(direction.z, direction.x) / 6.2831853 + 0.39),
          asin(clamp(direction.y, -1., 1.)) / 3.1415927 + 0.5);
        vec3 photo = texture2D(photograph, uv).rgb;
        float altitude = smoothstep(-.035, .65, direction.y);
        float towardsSun = max(0., dot(direction, sunDirection));
        float clear = daylight * (1. - cloud * .81);
        vec3 gradient = mix(horizon, upper, altitude);
        float cloudDetail = smoothstep(.31, .88, dot(photo, vec3(.2126,.7152,.0722)));
        vec3 sky = mix(gradient, photo, clear * smoothstep(-.04, .09, direction.y) * .80);
        sky += vec3(.62,.46,.29) * pow(towardsSun, 12.) * clear * (1. - altitude * .66) * .28;
        sky += vec3(1.,.78,.52) * pow(towardsSun, 220.) * clear * .39;
        float disc = smoothstep(.99989, .99997, towardsSun);
        sky += vec3(5.1,3.6,2.15) * disc * clear * (1. - cloudDetail * .8);
        gl_FragColor = vec4(sky, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(675, 40, 22), material);
  dome.frustumCulled = false;
  dome.renderOrder = -100;
  scene.add(dome);
  return { dome, uniforms };
}

function precipitation(scene, mobile) {
  const count = mobile ? 360 : 690;
  const state = Array.from({ length: count }, () => [
    Math.random() * 34 - 17, Math.random() * 16 - 3, Math.random() * 34 - 17,
  ]);
  const buffer = new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const rainGeometry = new THREE.BufferGeometry().setAttribute('position', buffer);
  const rain = new THREE.LineSegments(rainGeometry, new THREE.LineBasicMaterial({
    color: '#c3dcfa', transparent: true, depthWrite: false, opacity: 0.32, fog: false,
  }));
  const flakes = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const snowGeometry = new THREE.BufferGeometry().setAttribute('position', flakes);
  const snow = new THREE.Points(snowGeometry, new THREE.PointsMaterial({
    color: '#eef4fb', transparent: true, depthWrite: false, size: 0.1, opacity: 0.78, fog: false,
  }));
  for (const object of [rain, snow]) {
    object.frustumCulled = false;
    object.renderOrder = 5;
    scene.add(object);
  }
  const wrap = (value, half) => ((value + half) % (half * 2) + half * 2) % (half * 2) - half;
  return (dt, camera, wet, snowing, windX, windZ) => {
    const fallingSnow = snowing > 0.035;
    rain.visible = wet > 0.035 && !fallingSnow;
    snow.visible = fallingSnow;
    if (!rain.visible && !snow.visible) return;
    const total = Math.round(count * (fallingSnow ? snowing : wet));
    const velocity = fallingSnow ? 2.1 : 17.5;
    const dx = windX * 0.58;
    const dz = windZ * 0.58;
    for (let i = 0; i < count; i++) {
      const flake = state[i];
      flake[0] = wrap(flake[0] + dx * dt, 17);
      flake[1] = wrap(flake[1] - velocity * dt, 9);
      flake[2] = wrap(flake[2] + dz * dt, 17);
      if (i >= total) continue;
      const x = camera.x + flake[0];
      const y = camera.y + flake[1];
      const z = camera.z + flake[2];
      if (fallingSnow) flakes.setXYZ(i, x, y, z);
      else {
        buffer.setXYZ(i * 2, x, y, z);
        buffer.setXYZ(i * 2 + 1, x - dx * 0.035, y + 0.27 + wet * 0.20, z - dz * 0.035);
      }
    }
    if (fallingSnow) {
      snowGeometry.setDrawRange(0, total);
      flakes.needsUpdate = true;
    } else {
      rainGeometry.setDrawRange(0, total * 2);
      buffer.needsUpdate = true;
    }
  };
}

function headlight(scene, car) {
  const lamp = new THREE.SpotLight('#fff0d8', 0, 46, 0.48, 0.55, 1.55);
  // Keep one lighting program when the player enters or leaves a vehicle.
  scene.add(lamp, lamp.target);
  return strength => {
    lamp.intensity = car.visible ? 84 * strength : 0;
    if (!lamp.intensity) return;
    car.localToWorld(lamp.position.set(0, 0.72, 1.64));
    car.localToWorld(lamp.target.position.set(0, 0.06, 19));
  };
}

export function createWeather({ scene, renderer, sun, ambient, car, scenery, wetness, snowWear, lightFortress, button, status, clockLabel }) {
  const acoustics = { rain: 0, snow: 0, windX: 0, windZ: 0, darkness: 0 };
  const preview = button.querySelector('span');
  const { dome, uniforms } = weatherSky(scene);
  const fall = precipitation(scene, window.innerWidth < 650);
  const lights = headlight(scene,car);
  const direction = baseSun.clone();
  const targetSun = new THREE.Vector3();
  const fog = horizonDay.clone();
  scene.background = null;
  const shadowRight = new THREE.Vector3();
  const shadowUp = new THREE.Vector3();
  const vertical = new THREE.Vector3(0, 1, 0);
  let snapshot;
  let error = false;
  let inFlight = false;
  let checked = 0;
  let live = true;
  try { live = localStorage.getItem('belgrade-city-mode') !== 'afternoon'; } catch { /* Storage may be blocked. */ }
  let previewEpoch;
  let previewStarted;
  let day = live ? smoothstep(solarDirection(Date.now())[1], -0.24, 0.14) : 1;
  let cloud = 0;
  let rain = 0;
  let snow = 0;
  let latestSecond = -1;
  let clock;
  let active;

  async function refresh() {
    if (inFlight || Date.now() - checked < (error ? 60000 : refreshInterval)) return;
    inFlight = true;
    checked = Date.now();
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(6500) });
      if (!response.ok) throw new Error('Weather unavailable');
      const { current } = await response.json();
      if (!Number.isFinite(current?.time) || fields.some(field => !Number.isFinite(current[field])) ||
        Math.abs(Date.now() - current.time * 1000) > weatherMaxAge) throw new Error('Weather timestamp invalid');
      snapshot = current;
      error = false;
    } catch {
      error = true;
    } finally {
      inFlight = false;
      latestSecond = -1;
    }
  }

  function setCityMode() {
    if (!live) {
      previewStarted = Date.now();
      const current = belgradeTime(previewStarted);
      previewEpoch = previewStarted + (17 * 3600 - current.seconds) * 1000;
    } else void refresh();
    preview.textContent = live ? 'Live city' : 'Afternoon';
    button.setAttribute('aria-pressed', String(live));
    latestSecond = -1;
  }

  button.addEventListener('click', () => {
    live = !live;
    try { localStorage.setItem('belgrade-city-mode', live ? 'live' : 'afternoon'); } catch { /* Keep session mode. */ }
    setCityMode();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && live) void refresh();
  });
  setCityMode();

  function updateClock() {
    const realNow = Date.now();
    const epoch = live ? realNow : previewEpoch + (realNow - previewStarted);
    const second = Math.floor(epoch / 1000);
    if (latestSecond === second) return clock;
    latestSecond = second;
    clock = { ...belgradeTime(epoch), epoch };
    if (clockLabel.textContent !== clock.text) clockLabel.textContent = clock.text;
    active = live && snapshot && Math.abs(realNow - snapshot.time * 1000) <= weatherMaxAge ? snapshot : null;
    if (live) targetSun.fromArray(solarDirection(epoch));
    else targetSun.copy(baseSun);
    if (live) void refresh();
    const readout = !live ? 'Clear preview' : active
      ? `${Math.round(active.temperature_2m)}°C · ${condition(active.weather_code)}${error ? ' · Last update' : ''}`
      : error ? 'Weather offline' : 'Loading weather';
    if (status.textContent !== readout) status.textContent = readout;
    const reported = active ? belgradeTime(active.time * 1000).text : null;
    status.title = reported ? `Belgrade local time · Open-Meteo conditions at ${reported}` : 'Belgrade local time';
    return clock;
  }

  function render(dt, camera, follow) {
    const targetDay = live ? smoothstep(targetSun.y, -0.24, 0.14) : 1;
    const targetCloud = active ? clamp(active.cloud_cover / 100, 0, 1) : 0;
    const foggy = active?.weather_code === 45 || active?.weather_code === 48;
    const rainRate = (active?.rain ?? 0) + (active?.showers ?? 0);
    const precipitation = Math.min(1, Math.sqrt(rainRate) * 0.83);
    const snowfall = Math.min(1, Math.sqrt(active?.snowfall ?? 0) * 1.34);
    const factor = 1 - Math.exp(-dt * 1.8);
    day = lerp(day, targetDay, factor);
    cloud = lerp(cloud, targetCloud, factor);
    rain = lerp(rain, precipitation, factor);
    snow = lerp(snow, snowfall, factor);
    snowWear.value = snow;
    wetness.value = lerp(wetness.value, clamp(rain * 0.94 + snow * 0.38, 0, 1), factor);
    direction.lerp(targetDay < 0.05 ? baseSun : targetSun, factor).normalize();

    dome.position.copy(camera.position);
    const sunset = live ? (1 - Math.abs(targetSun.y) / 0.25) * 0.38 : 0;
    fog.copy(horizonDay).lerp(overcast, cloud * 0.54).lerp(twilight, Math.max(0, sunset) * day).lerp(nightHorizon, 1 - day);
    uniforms.daylight.value = day;
    uniforms.cloud.value = cloud;
    uniforms.sunDirection.value.copy(direction);
    uniforms.horizon.value.copy(fog);
    uniforms.upper.value.copy(topDay).lerp(overcast, cloud * 0.88).lerp(navy, 1 - day);
    scene.fog.color.copy(fog);
    scene.fog.density = lerp(scene.fog.density, foggy ? .014 : .00235 + rain * .0031 + cloud * day * .0008, factor);
    scene.environmentIntensity = lerp(.17, .59 + cloud * .18, day);
    ambient.intensity = lerp(.31, .52 + cloud * .34, day);
    ambient.groundColor.copy(nightGround).lerp(dayGround, day);
    ambient.color.copy(navy).lerp(lightSoft, .41 + day * .53);
    renderer.toneMappingExposure = lerp(1.16, 1.13 + cloud * .13, day);
    sun.intensity = live ? 4.1 * smoothstep(direction.y, -.02, .42) * day * (1 - cloud * .92) : 3.9;
    sun.shadow.autoUpdate = sun.intensity > 0.05;
    sun.color.copy(lightWarm).lerp(lightSoft, cloud * 0.8);
    shadowRight.crossVectors(vertical, direction).normalize();
    shadowUp.crossVectors(direction, shadowRight).normalize();
    const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
    const sx = follow.dot(shadowRight), sy = follow.dot(shadowUp);
    sun.target.position.copy(follow).addScaledVector(shadowRight, Math.round(sx / texel) * texel - sx)
      .addScaledVector(shadowUp, Math.round(sy / texel) * texel - sy);
    sun.position.copy(sun.target.position).addScaledVector(direction, 155);
    const darkness = (1 - day) ** 1.5;
    lights(darkness);
    scenery.lightStreet(follow, darkness);
    lightFortress(darkness);
    const wind = (active?.wind_direction_10m ?? 0) * Math.PI / 180;
    const speed = (active?.wind_speed_10m ?? 0) / 3.6;
    Object.assign(acoustics, { rain, snow, darkness, windX: -Math.sin(wind) * speed, windZ: Math.cos(wind) * speed });
    fall(dt, camera.position, rain, snow, acoustics.windX, acoustics.windZ);
    return darkness;
  }
  return { updateClock, render, acoustics };
}
