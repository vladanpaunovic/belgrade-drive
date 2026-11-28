import {Color} from 'three';
import {parkingFrame,parkedPaint} from './parked-cars.js';
import {drapePolygon} from './terrain-paint.js';

const paints = parkedPaint.map(hex=>new Color(hex));
const glass = new Color('#384b55'), trim = new Color('#303236'), rubber = new Color('#292928');
const rim = new Color('#999e9e'), lamp = new Color('#d0d6d3'), tail = new Color('#a2262a');
const plate = new Color('#deded7'), stripe = new Color('#365489');
const contact = new Color('#444441'), marking = new Color('#b5b0a0');
const parkingSurface = .045;

export function addParkingMeshes(cellAt, rows, height, step) {
  for (const row of rows) {
    const {x,z,point,profile} = parkingFrame(row);
    const [,,,variant,paint] = row;
    const mesh = cellAt(x,z).body;
    const flat = (corners,color,lift) => drapePolygon(mesh,corners.map(([u,v])=>{
      const [px,pz] = point(u,v);
      return [px,height(px,pz)+lift,pz];
    }),height,lift,color,step);
    // Leave real gaps and use worn separators only on inferred multi-stall runs.
    if (paint===1) {
      flat([[-1.26,-2.5],[-1.16,-2.5],[-1.16,2.5],[-1.26,2.5]],marking,.056);
      flat([[1.16,-2.5],[1.26,-2.5],[1.26,2.5],[1.16,2.5]],marking,.056);
    } else if (paint===2) {
      for (const end of [-1,1]) {
        const v = end*3;
        flat([[-1.16,v-.05],[1.16,v-.05],[1.16,v+.05],[-1.16,v+.05]],marking,.056);
      }
    }
    if (!profile) continue;
    const half = profile.width/2, length = profile.length;
    const axle = length*.315, track = half*.81;
    const surface = (u,v) => height(...point(u,v));
    const ground = [-1,1].map(v=>[-1,1].map(u=>surface(track*u,axle*v)));
    const y0 = ground.flat().reduce((sum,y)=>sum+y,0)/4;
    const roll = (ground[0][1]+ground[1][1]-ground[0][0]-ground[1][0])/(4*track);
    const pitch = (ground[1][0]+ground[1][1]-ground[0][0]-ground[0][1])/(4*axle);
    const at = (u,y,v) => {
      const [px,pz] = point(u,v);
      return [px,y0+parkingSurface+y+u*roll+v*pitch,pz];
    };
    const base = paints[Math.floor(variant/3)];
    const panels = base.clone().multiplyScalar(.83), bonnet = base.clone().multiplyScalar(1.05);
    const ring = (w,h,nose,chamfer) => [
      [-w+chamfer,-nose], [w-chamfer,-nose], [w,-nose+chamfer], [w,nose-chamfer],
      [w-chamfer,nose], [-w+chamfer,nose], [-w,nose-chamfer], [-w,-nose+chamfer],
    ].map(([u,v])=>at(u,h,v));
    const lower = ring(half*.96,.32,length*.49,.16);
    const belt = ring(half,.80,length/2,.21);
    for (let i=0;i<8;i++) {
      const j = (i+1)%8;
      mesh.quad(lower[i],lower[j],belt[j],belt[i],i%4===0 ? base : panels);
    }
    const cabin = [
      at(-half*.91,.82,-length*profile.back),at(half*.91,.82,-length*profile.back),
      at(half*.91,.82,length*profile.front),at(-half*.91,.82,length*profile.front),
    ];
    const roof = [
      at(-half*.71,profile.top,-length*profile.rear*.67),at(half*.71,profile.top,-length*profile.rear*.67),
      at(half*.71,profile.top,length*.115),at(-half*.71,profile.top,length*.115),
    ];
    mesh.quad(belt[0],belt[1],cabin[1],cabin[0],base);
    mesh.tri(belt[1],belt[2],cabin[1],base);
    mesh.quad(belt[2],belt[3],cabin[2],cabin[1],base);
    mesh.tri(belt[3],belt[4],cabin[2],bonnet);
    mesh.quad(belt[4],belt[5],cabin[3],cabin[2],bonnet);
    mesh.tri(belt[5],belt[6],cabin[3],bonnet);
    mesh.quad(belt[6],belt[7],cabin[0],cabin[3],base);
    mesh.tri(belt[7],belt[0],cabin[0],base);
    mesh.quad(...roof,bonnet);
    for (let i=0;i<4;i++) {
      const j = (i+1)%4;
      const edges = [cabin[i],cabin[j],roof[j],roof[i]];
      const inset = (u,v) => edges[0].map((p,k)=>
        ((p*(1-u)+edges[1][k]*u)*(1-v)+(edges[3][k]*(1-u)+edges[2][k]*u)*v));
      const bottom = [inset(.07,.10),inset(.93,.10)];
      const top = [inset(.07,.91),inset(.93,.91)];
      mesh.quad(edges[0],edges[1],bottom[1],bottom[0],base);
      mesh.quad(edges[1],edges[2],top[1],bottom[1],base);
      mesh.quad(edges[2],edges[3],top[0],top[1],base);
      mesh.quad(edges[3],edges[0],bottom[0],top[0],base);
      if (i%2) {
        const a = inset(.47,.10), b = inset(.53,.10), c = inset(.53,.91), d = inset(.47,.91);
        mesh.quad(bottom[0],a,d,top[0],glass);
        mesh.quad(a,b,c,d,trim);
        mesh.quad(b,bottom[1],top[1],c,glass);
      } else mesh.quad(bottom[0],bottom[1],top[1],top[0],glass);
    }
    for (const sign of [-1,1]) {
      const end = sign*(length/2+.012);
      const face = (u,v,bottom,top,color,lift=0) => mesh.quad(
        at(u,bottom,end+sign*lift),at(v,bottom,end+sign*lift),
        at(v,top,end+sign*lift),at(u,top,end+sign*lift),color);
      face(-half*.74,half*.74,.40,.49,trim);
      face(-half*.73,-half*.34,.61,.75,sign===1 ? lamp : tail);
      face(half*.34,half*.73,.61,.75,sign===1 ? lamp : tail);
      face(-.235,.235,.52,.62,plate);
      face(-.236,-.195,.52,.62,stripe,.001);
      face(-.157,.157,.55,.582,trim,.001);
    }
    for (const side of [-1,1]) for (const end of [-1,1]) {
      const offset = surface(track*side,axle*end) - y0 - roll*track*side - pitch*axle*end;
      const wheel = (radius,u,i) => {
        const angle = i*Math.PI/4;
        return at(u*side,.286+offset+Math.sin(angle)*radius,axle*end+Math.cos(angle)*radius);
      };
      for (let i=0;i<8;i++) {
        const outer = half*.99, inner = half*.72;
        mesh.quad(wheel(.292,inner,i),wheel(.292,inner,i+1),wheel(.292,outer,i+1),wheel(.292,outer,i),rubber);
        mesh.quad(wheel(.292,outer,i),wheel(.292,outer,i+1),wheel(.157,outer,i+1),wheel(.157,outer,i),rubber);
      }
      for (let i=1;i<7;i++) mesh.tri(wheel(.157,half*.991,0),wheel(.157,half*.991,i),wheel(.157,half*.991,i+1),rim);
    }
    flat([[-half*.85,-length*.43],[half*.85,-length*.43],[half*.85,length*.43],[-half*.85,length*.43]],contact,.051);
  }
}
