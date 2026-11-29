// Atlas swatches are shared by every modeled house. Layouts describe rooms along
// the entire elevation: [wall fraction, opening width in metres, artwork].
const sash = 2, picture = 3, narrow = 4, door = 5, porch = 6, balcony = 7;
const vertical = {
  [sash]: [.29,.76], [picture]: [.28,.78], [narrow]: [.42,.76],
  [door]: [.025,.81], [porch]: [.025,.86], [balcony]: [.15,.86],
};
const elevations = Object.entries({
  blind: [[]],
  utility: [[[.63,.72,narrow]]],
  gable: [[[.29,1.12,sash],[.71,1.12,sash]]],
  single: [[[.57,1.58,picture]], [[.46,1.14,sash]]],
  offsetPair: [[[.29,1.76,picture],[.75,.83,narrow]], [[.29,1.26,sash],[.75,1.06,sash]]],
  yard: [[[.21,.92,narrow],[.50,1.25,sash],[.84,1.55,picture]], [[.32,1.2,sash],[.73,1.12,sash]]],
  cottage: [[[.25,1.22,sash],[.73,1.05,door]], [[.26,1.3,sash],[.74,.78,narrow]]],
  livingRoom: [[[.31,2.23,picture],[.79,1.08,door]], [[.31,1.48,sash],[.73,1.38,sash]]],
  centred: [[[.21,1.18,sash],[.50,1.06,door],[.79,1.18,sash]], [[.22,1.18,sash],[.74,1.48,sash]]],
  veranda: [[[.18,1.23,sash],[.44,1.42,sash],[.78,2.32,porch]], [[.26,1.52,sash],[.74,2.18,balcony]]],
  raised: [[[.28,2.02,picture],[.65,1.24,porch],[.86,.62,narrow]], [[.31,2.75,balcony],[.80,1.18,sash]]],
  longhouse: [[[.14,1.25,sash],[.32,1.25,sash],[.62,1.32,door],[.89,1.61,picture]],
    [[.20,1.30,sash],[.52,1.64,picture],[.87,1.28,sash]]],
  apartment: [[[.13,1.75,picture],[.32,1.20,sash],[.51,1.22,door],[.80,2.35,picture]],
    [[.13,1.75,picture],[.32,1.20,sash],[.51,.79,narrow],[.80,2.62,balcony]]],
  walkup: [[[.13,1.64,picture],[.43,1.17,sash],[.67,1.49,porch],[.88,1.08,sash]],
    [[.17,2.60,balcony],[.44,1.65,picture],[.67,.77,narrow],[.88,1.16,sash]]],
  longSide: [[[.11,1.2,sash],[.25,1.25,sash],[.53,.80,narrow],[.71,1.45,sash],[.89,1.4,sash]]],
  longWalkup: [[[.10,1.6,sash],[.23,1.75,picture],[.42,1.32,door],[.60,1.39,sash],[.80,2.24,picture],[.93,1.32,sash]],
    [[.10,1.6,sash],[.23,1.75,picture],[.42,.80,narrow],[.60,1.39,sash],[.80,2.75,balcony],[.93,1.32,sash]]],
}).map(([name,[ground,upper]],id) => {
  // Adjacent rooms leave enough wall between trim edges even on the shortest elevation.
  const fit = row => row.map(([center,meters,art],i) => ({
    center,meters:art === sash ? meters * 1.44 : meters,art,limit: Math.min(center,1-center,
      (center-(row[i-1]?.[0] ?? -1))*.42,((row[i+1]?.[0] ?? 2)-center)*.42),
  }));
  const base = fit(ground);
  return {name,id,rows:[base,upper ? fit(upper) : base]};
});
const plans = Object.fromEntries(elevations.map(plan => [plan.name,plan]));
const textures = { plaster:8, brick:9, traditional:10, renderedBase:11 };

export function residentialWallFinish(profile, use, area, height, style, mapped, traditional, seed) {
  if (style >= 4 || profile.period || profile.estateBlock || [3,5,6,7].includes(profile.family)) return;
  // Taller urban infill and interwar façades have their own full-height bays and shop floors.
  if (profile.levels >= 4 && (profile.family === 2 || profile.family === 4)) return;
  if (profile.levels < 1 || profile.levels > 5 || height < 2.55 || height > 16.5) return;
  if (use === 0 ? area < 30 || area > 420 || height > 12 :
      use === 1 ? area < 24 : use !== 2 || area > 640) return;
  if (mapped) {
    if (mapped === '#ab7964') return textures.brick;
    // The importer encodes these named finishes as colors. Preserve their existing path.
    if (['#a5bfca','#a78768','#9ca5aa','#a4a9a6','#abaeab','#b7af9d','#c8b99b'].includes(mapped)) return;
    return textures.plaster;
  }
  if (!traditional && (seed >>> 12) % 11 < (profile.levels > 1 ? 3 : 1)) return textures.brick;
  if (traditional) return textures.traditional;
  return (seed >>> 22) % 5 === 0 ? textures.renderedBase : textures.plaster;
}

export function residentialWallLayout(length, {primary,street,gable,blocked,traditional,levels,use,seed,edge,finish}) {
  const alternate = (seed >>> 18) % 3;
  const mirror = ((seed >>> 24) + edge) % 2 !== 0;
  let plan;
  if (blocked || length < 2.7) plan = plans.blind;
  else if (!primary) {
    if (length < 4.4) plan = street || gable ? plans.single : plans.utility;
    else if (length < 7.4) plan = gable || traditional ? plans.gable : alternate ? plans.offsetPair : plans.single;
    else if (length < 14) plan = gable ? plans.gable : street || alternate ? plans.yard : plans.offsetPair;
    else plan = plans.longSide;
  } else if (length < 5.6) plan = alternate && !traditional ? plans.livingRoom : plans.cottage;
  else if (length < 8) plan = traditional || alternate === 0 ? plans.centred :
    levels > 1 && !gable && length >= 6.6 ? plans.raised : plans.livingRoom;
  else if (length >= 22) plan = levels >= 3 || use === 2 ? plans.longWalkup : plans.longhouse;
  else if (traditional) plan = length > 11 ? plans.longhouse : plans.centred;
  else if (levels >= 3 || use === 2 && length >= 11) plan = alternate ? plans.apartment : plans.walkup;
  else if (gable) plan = alternate ? plans.centred : plans.livingRoom;
  else if (levels > 1 && alternate === 1) plan = plans.raised;
  else plan = alternate === 2 ? plans.veranda : plans.longhouse;

  const frontage = Math.min(255,Math.round(length * 4));
  const opening = row => {
    const shape = plan.rows[row].find(({art}) => row ? art === balcony : art === porch || art === door);
    if (!shape) return;
    const half = Math.min(shape.limit,shape.meters/(frontage/2));
    const center = mirror ? 1-shape.center : shape.center;
    const [low,high] = vertical[shape.art];
    const bounds = {left:center-half,right:center+half,low:row+low,high:row+high};
    if (!row) bounds.depth = shape.art === porch ? .34 : .16;
    return bounds;
  };
  return {family:finish,bays:1,frontage,phase:plan.id + (plan.id && mirror ? 32 : 0),
    entry:opening(0),balcony:levels > 1 ? opening(1) : undefined};
}

const glValue = n => n.toFixed(6);
const glRow = row => row.map(({center,meters,limit,art}) =>
  `opening = houseOpening(u, length, ${glValue(center)}, ${glValue(meters)}, ${glValue(limit)}, ${glValue(art)});
    if (opening.x > 0.0) return opening;`).join('\n');

export const residentialShader = `
#ifdef USE_MAP
vec3 houseOpening(float u, float length, float center, float width, float limit, float art) {
  float span = 2.0 * min(limit, width * .5 / length);
  float x = (u - center) / span + .5;
  return x >= 0.0 && x <= 1.0 ? vec3(art,x,span) : vec3(0.0);
}

vec3 houseElevation(float plan, bool ground, float u, float length) {
  vec3 opening;
  ${elevations.filter(({id}) => id).map(({id,rows:[ground,upper]}) => `
  if (plan == ${glValue(id)}) {
    ${ground === upper ? glRow(ground) :
      `if (ground) { ${glRow(ground)} } else { ${glRow(upper)} }`}
  }`).join(' else ')}
  return vec3(0.0);
}

// The unused bottom of the office and service columns holds eight 128 px squares.
vec3 houseSwatch(sampler2D atlas, float art, vec2 uv, vec2 dx, vec2 dy) {
  const vec2 atlasSize = vec2(2048.0,1024.0);
  vec2 cell = vec2(1280.0 + mod(art,4.0) * 128.0, (1.0 - floor(art / 4.0)) * 128.0);
  // Keep the coarsest sampled mip inside the gutter, even at grazing angles.
  float shrink = min(1.0, .065 / max(.0001,max(length(dx),length(dy))));
  return textureGrad(atlas,(cell + 8.0 + uv * 112.0) / atlasSize,
    dx * (112.0 * shrink) / atlasSize, dy * (112.0 * shrink) / atlasSize).rgb;
}

vec3 houseColor(sampler2D atlas, vec2 uv, vec2 dx, vec2 dy, float finish, float packed, float lengthCode, vec3 tint) {
  float wallLength = max(1.0,lengthCode * .25);
  float floorY = fract(uv.y);
  bool ground = uv.y < 1.0;
  bool brick = finish == 9.0;
  vec2 wallScale = vec2(wallLength / (brick ? 3.25 : 4.4),brick ? 2.0 : 1.0);
  float distanceFade = smoothstep(.12,.34,max(length(dx * wallScale), length(dy * wallScale)));
  vec3 wall = houseSwatch(atlas, float(brick),fract(uv * wallScale),dx * wallScale,dy * wallScale);
  wall = mix(wall,brick ? vec3(.46,.24,.15) : vec3(.76,.72,.64),distanceFade);
  float plinth = finish == 11.0 ? .24 : finish == 10.0 ? .17 : brick ? .12 : .085;
  float groundBand = smoothstep(plinth-.012,plinth+.014,uv.y);
  // The darker base and its projecting cap remain visible across a whole elevation.
  float cap = smoothstep(plinth-.025,plinth-.012,uv.y) * (1.0-smoothstep(plinth+.002,plinth+.015,uv.y));
  vec3 surface = mix(wall * vec3(.47,.46,.44),wall,groundBand) + .10 * cap;
  if (finish == 10.0 && uv.y >= 0.0) {
    surface *= 1.0 + .11 * smoothstep(.89,.92,floorY) * (1.0-smoothstep(.95,.98,floorY));
  }
  surface *= tint;
  if (uv.y < 0.0 || packed == 0.0) return surface;

  float direction = packed >= 32.0 ? -1.0 : 1.0;
  float u = direction < 0.0 ? 1.0-uv.x : uv.x;
  vec3 opening = houseElevation(mod(packed,32.0),ground,u,wallLength);
  float art = opening.x;
  if (art == 0.0) return surface;
  ${Object.entries(vertical).map(([art,[low,high]],i) =>
    `${i ? 'else ' : 'vec2 bounds; if '}${i ? 'if ' : ''}(art == ${glValue(+art)}) bounds = vec2(${glValue(low)},${glValue(high)});`).join('\n')}
  else return surface;
  vec2 local = vec2(opening.y,(floorY-bounds.x)/(bounds.y-bounds.x));
  if (local.y < 0.0 || local.y > 1.0) return surface;
  vec2 scale = vec2(direction / opening.z,1.0 / (bounds.y-bounds.x));
  vec2 pixel = abs(dx * scale) + abs(dy * scale);
  float fade = max(pixel.x,pixel.y);
  vec2 edge = min(local,1.0 - local);
  vec2 coverage = smoothstep(vec2(0.0),clamp(pixel*.65,vec2(.009),vec2(.28)),edge);
  vec3 trim = houseSwatch(atlas,art,local,dx * scale,dy * scale);
  return mix(surface,trim * mix(tint,vec3(1.0),.77),
    coverage.x * coverage.y * (1.0-smoothstep(.16,.40,fade)));
}
#endif
`;
