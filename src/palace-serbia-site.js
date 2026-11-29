import skyline from './skyline-sites.json' with { type: 'json' };

export const palaceSite = skyline.find(site => site.id === 'palaceSerbia');
export const palaceRect = (west, back, east, front) => [[west,back],[east,back],[east,front],[west,front]];
export const palaceHeights = {wing:21.4,gallery:7.8,hall:14.9,pavilion:4.6,ramp:1.15};

// +z faces Bulevar Mihajla Pupina. Simplified from OSM relation 20501339 and the published exterior elevations.
export const palaceWings = [
  [-101,-119],[-86,-119],[-80,-42.6],[-23,-38],[38,-38],[109,-43.7],
  [114,-118],[129,-118],[126,-43],[131,-9],[142,23],[124,23],[113,-9],
  [111.4,-22.9],[38,-17],[-23,-17],[-80.6,-22.6],[-81,-9],[-89,23],
  [-110,23],[-102,-9],[-98,-43],
];

export const palaceGalleries = [
  [[-89,-7],[-28,-2],[-28,15],[-89,9]],
  [[61,-2],[125,-7],[125,9],[61,15]],
];
export const palaceHall = palaceRect(-28,-18,61,30);

export const palacePavilions = [
  {
    canopy: [[-161,20],[-109,20],[-101,24],[-104,70],[-169,52]],
    core: [[-154,25],[-110,25],[-112,58],[-159,45]],
  },
  {
    canopy: [[139,20],[196,21],[204,51],[139,67],[129,26]],
    core: [[143,26],[191,26],[196,46],[143,59]],
  },
];

export const palaceRamps = [
  {ring:palaceRect(-27,30,-12,33), riseEast:true},
  {ring:palaceRect(46,30,60,33), riseEast:false},
];

export const palaceArcade = [-27,-18,-9,0,9,18,27,36,45,54,60].map(x => ({x,z:32.6,width:.65,top:4.8}));

export const palaceColumns = [
  ...palacePavilions.flatMap(({canopy}) => canopy.flatMap(([x,z],i) => {
    const [endX,endZ] = canopy[(i+1)%canopy.length];
    const count = Math.ceil(Math.hypot(endX-x,endZ-z)/5.7);
    return Array.from({length:count},(_,j) => {
      const t = (j+.5)/count;
      return {x:x+(endX-x)*t,z:z+(endZ-z)*t,width:.48,top:4.6};
    });
  })),
  ...[-85,-78,-71,-64,-57,-50,-43,-36,66,73,80,87,94,101,108,115,122].map(x => ({
    x, z:22-.098*Math.abs(x-16.5), width:.55, top:4,
  })),
  ...palaceArcade,
];

export const palaceColumnRing = ({x,z,width}) =>
  palaceRect(x-width/2,z-width/2,x+width/2,z+width/2);

const sin = Math.sin(palaceSite.yaw), cos = Math.cos(palaceSite.yaw);
export function palaceWorldPoint(x,z) {
  return [palaceSite.point[0]+x*cos+z*sin,palaceSite.point[1]-x*sin+z*cos];
}

const palaceFootprints = [
  {ring:palaceWings,roofHeight:palaceHeights.wing},
  ...palaceGalleries.map(ring => ({ring,roofHeight:palaceHeights.gallery})),
  {ring:palaceHall,roofHeight:palaceHeights.hall},
  ...palacePavilions.map(({core:ring}) => ({ring,roofHeight:palaceHeights.pavilion})),
  ...palaceRamps.map(({ring}) => ({ring,roofHeight:palaceHeights.ramp})),
  ...palaceColumns.map(column => ({ring:palaceColumnRing(column),roofHeight:column.top})),
].map(({ring,roofHeight}) => ({ring:ring.map(point => palaceWorldPoint(...point)),roofHeight}));

export function palaceGround(left,top,size) {
  const [x,z] = palaceSite.point;
  return x >= left && x < left+size && z >= top && z < top+size ? palaceFootprints : [];
}

// The bundled surface raster captures the central roof. Fit those samples to the adjacent open ground.
const palaceGroundSamples = [
  [-2400,-336,-455], [-2352,-336,-458],
  [-2400,-288,-458], [-2352,-288,-456], [-2304,-288,-453],
  [-2400,-240,-466], [-2352,-240,-463], [-2304,-240,-454],
];

export function fitPalaceGrade(heights,left,top,step,stride) {
  if (step !== 48 || stride !== 33 || left !== -3072 || top !== -1536) return;
  for (const [x,z,decimetres] of palaceGroundSamples) {
    const index = (x-left)/step + (z-top)/step*stride;
    heights.setInt16(index*2,decimetres,true);
  }
}
