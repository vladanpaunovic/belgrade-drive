// Rows store kind, world X/Z in metres and road heading in degrees, followed by kind-specific values.
// Stop rows append roof, name, ref and optional amenity bits (1 = seat, 2 = bin).
// Local axes follow the carriageway and its right-hand verge, in metres.
export function streetFrame([,x,z,degrees]) {
  const angle = degrees*Math.PI/180, dx = Math.cos(angle), dz = Math.sin(angle);
  return (along,across) => [x+dx*along-dz*across,z+dz*along+dx*across];
}

// Matching footprints are used by the streaming client and the authoritative movement server.
export function furnitureFootprints(feature) {
  const kind = feature[0];
  if (!['signal','stop','lamp','bench','bin','utility'].includes(kind)) return [];
  const point = streetFrame(feature);
  const rect = (a,c,w,d) => [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>point(a+u*w/2,c+v*d/2));
  if (kind==='bench') return [rect(0,0,1.65,.48)];
  if (kind==='bin') return [rect(0,0,.44,.44)];
  if (kind==='utility') return [rect(0,0,.22,.22)];
  if (kind==='stop') {
    const roof=feature[4], flags=stopAmenities(feature);
    const rings=roof ? [rect(-2.1,.78,.10,.10),rect(2.1,.78,.10,.10)] : [rect(0,0,.14,.14)];
    if (flags & 1) rings.push(rect(roof?0:1.45,.36,2.25,.48));
    if (flags & 2) rings.push(rect(roof?2.75:-1,.36,.44,.44));
    return rings;
  }
  return [rect(0,0,.14,.14)];
}

export const stopAmenities = feature => Number.isInteger(feature[7]) ? feature[7] : Number(Boolean(feature[4]));
