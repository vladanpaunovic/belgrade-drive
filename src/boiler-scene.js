import * as THREE from 'three';
import { makePedestrian } from './actors.js';
import { loadModel } from './asset-models.js';
import { makeTransitVehicle, transitSign } from './transit-models.js';
import { boilerGuide, forecourt, platform, zikaPoint } from './boiler-campaign.js';

function grayHair(body) {
  body.traverse(mesh => {
    const hairCards = mesh.material?.name === 'm013_opacity';
    if (!hairCards && mesh.material?.name !== 'm013_head') return;
    const material = mesh.material.clone();
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float hairLuminance = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        float hairCoverage = ${hairCards ? '1.0' : '(1.0 - smoothstep(.28, .45, vMapUv.y)) * (1.0 - smoothstep(.06, .19, hairLuminance))'};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.065 + hairLuminance * 1.25), hairCoverage * .85);
      `);
    };
    material.customProgramCacheKey = () => hairCards ? 'zika-hair-cards' : 'zika-temples';
    mesh.material = material;
  });
}

export function createBoilerScene(scene, people, ground) {
  const group=new THREE.Group();
  group.name='Ugasi bojler';
  scene.add(group);
  const actors=new Map();
  const parts=new Map();
  let coach, loading=false, roll=0, lastWalk=0;
  function place(obj,x,z,dy=0) {
    obj.position.set(x,ground(x,z)+dy,z);
    obj.visible=true;
  }
  function actor(name, asset) {
    if (!actors.has(name)) {
      const a=makePedestrian(group,people[asset]);
      a.pedestrian.name=name;
      if (name==='Žika') grayHair(a.pedestrian);
      actors.set(name,a);
    }
    return actors.get(name);
  }
  function standing(name,asset,point,dt,viewer,walking=false) {
    const a=actor(name,asset), b=a.pedestrian;
    place(b,...point);
    b.scale.setScalar(1);
    b.rotation.set(0,walking?Math.atan2(platform[0]-forecourt[0],platform[1]-forecourt[1]):
      Math.atan2(viewer.x-point[0],viewer.z-point[1]),0);
    a.animate(walking?'walk':'idle',dt,walking?1:0);
    return a;
  }
  function seated(name,asset,car,x,z,dt) {
    if (!car) return;
    const a=actor(name,asset), b=a.pedestrian;
    b.visible=true;
    car.getWorldQuaternion(b.quaternion);
    b.position.set(x,-.13,z);
    car.localToWorld(b.position);
    b.scale.setScalar(.80);
    a.animate('idle',dt);
    a.pose.placeFoot('left',.14,.44,.51,.08);
    a.pose.placeFoot('right',-.14,.44,.51,.08);
    a.pose.reach('left',.19,.69,.35,1);
    a.pose.reach('right',-.19,.69,.35,1);
  }
  function prop(key) {
    if (parts.has(key)) return parts.get(key);
    const g=new THREE.Group();group.add(g);parts.set(key,g);
    const mesh=(geo,color,x,y,z,rz=0)=>{
      const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:.62}));
      m.position.set(x,y,z);m.rotation.z=rz;m.castShadow=true;g.add(m);
    };
    const box=(w,h,d,c,x,y,z,rz)=>mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z,rz);
    if (key==='pot') {
      mesh(new THREE.CylinderGeometry(.135,.12,.13,28),'#9b3834',0,.08,0);
      mesh(new THREE.CylinderGeometry(.14,.14,.013,28),'#ede5d1',0,.15,0);
      box(.055,.025,.025,'#262823',0,.167,0);
      for (const x of [-.15,.15]) box(.05,.02,.056,'#403734',x,.115,0);
    } else if (key==='chair') {
      box(.44,.045,.40,'#998264',0,.45,0);box(.44,.25,.04,'#948067',0,.71,-.17);
      for (const z of [-.15,.15]) for(const sign of [-1,1]) box(.028,.58,.03,'#665d51',sign*.12,.23,z,sign*.46);
    } else if (key==='slip') {
      box(.052,.030,.006,'#c4bca6',0,0,0);
    } else if (key==='shoes') {
      for(const x of [-.1,.1]) {
        const shoe=new THREE.SphereGeometry(1,12,8);shoe.scale(.065,.067,.15);
        mesh(shoe,'#443027',x,.07,0);
      }
    } else {
      box(.45,.60,.22,'#54645e',0,.34,0);box(.18,.034,.03,'#22292a',0,.72,0);
      for(const x of [-.08,.08]) box(.018,.09,.02,'#9c9e98',x,.665,0);
      for(const x of [-.15,.15]) box(.05,.05,.09,'#242525',x,.028,0);
    }
    return g;
  }
  function fixed(key,point,offset=0) { const p=prop(key);place(p,point[0]+offset,point[1]); }
  const direction=Math.atan2(platform[0]-forecourt[0],platform[1]-forecourt[1]);
  function stationBus(dt,departed) {
    if (!coach && !loading) {
      loading=true;
      loadModel('city-bus.glb').then(model=>{
        coach=makeTransitVehicle(group,model,3);
        coach.front.material=coach.rear.material=transitSign('WIEN','BEČ');
      }).catch(()=>{ loading=false; });
    }
    if (!coach) return;
    roll=departed?Math.min(65,roll+dt*(1.5+roll*.65)):0;
    const x=platform[0]+Math.sin(direction)*(roll-3.1)-Math.cos(direction)*2.4;
    const z=platform[1]+Math.cos(direction)*(roll-3.1)+Math.sin(direction)*2.4;
    place(coach.body,x,z);
    coach.body.rotation.y=direction;
    coach.body.visible=roll<65;
  }
  function update(s,viewer,car,dt,shared,carrying) {
    group.visible=!!s;
    if (!s) return;
    for (const a of actors.values()) a.pedestrian.visible=false;
    for (const p of parts.values()) p.visible=false;
    if (coach) coach.body.visible=false;
    const guide=boilerGuide(s,car?.position), point=guide.point;
    const near=p=>p && Math.hypot(viewer.x-p[0],viewer.z-p[1])<115;
    const sites={pot:['Vera','commuter','pot'],shoes:['Obućar','rade','shoes'],chair:['Milica','student','chair'],lena:['Lena','walker','case']};
    if (sites[s.step] && near(point)) {
      const [name,asset,key]=sites[s.step];
      standing(name,asset,point,dt,viewer);
      fixed(key,point,.65);
    }
    if (['lena','tickets','sit','arm','escort','caught','missed','done'].includes(s.step) && near([-20.8,-179.5])) fixed('chair',[-20.8,-179.5],.65);
    if (s.step==='hire' && near(point)) standing('Žika','local',point,dt,viewer);
    else if (s.step==='escort' && near(forecourt)) {
      const p=zikaPoint(s);
      const a=standing('Žika','local',p,dt,viewer,s.walked>lastWalk+.00001);
      lastWalk=s.walked;
      if (carrying) { const pot=prop('pot');a.pose.hand.getWorldPosition(pot.position);pot.visible=true; }
    } else if (s.step!=='hire' && !s.outcome && car && near([car.position.x,car.position.z])) {
      seated('Žika','local',car,shared ? .29 : -.329,shared ? -.72 : -.15,dt);
      if (s.step==='arm') actors.get('Žika').pose.lean(.45);
      if (s.step==='tickets' && !near(forecourt)) seated('Lena','walker',car,-.31,-.76,dt);
    }
    if (car && !shared && near([car.position.x,car.position.z])) {
      const mount=(key,x,y,z)=>{
        const item=prop(key);item.position.set(x,y,z);car.localToWorld(item.position);
        car.getWorldQuaternion(item.quaternion);item.visible=true;
      };
      if (s.fixed) mount('slip',-.61,.83,.04);
      if (['shoes','chair','lena','tickets','sit','arm'].includes(s.step)) mount('pot',-.20,.41,-.78);
      if (['chair','lena','tickets','sit','arm'].includes(s.step)) mount('shoes',-.29,.22,.28);
    }
    const station=['tickets','sit','arm','escort','caught','missed'].includes(s.step) && near(forecourt);
    if (!station) return;
    stationBus(dt,!!s.outcome);
    if (s.step!=='caught') {
      const p=s.step==='tickets'?forecourt:platform;
      standing('Lena','walker',[p[0]+1,p[1]],dt,viewer);
      fixed('case',p,1.7);
      if (s.step==='missed') standing('Žika','local',[p[0]+2,p[1]+1],dt,viewer);
    } else if (coach && roll<65) {
      seated('Žika','local',coach.body,-.88,.65,dt);
      const body=actors.get('Žika').pedestrian;body.position.y+=1.32;
      seated('Lena','walker',coach.body,-.38,.65,dt);actors.get('Lena').pedestrian.position.y+=1.32;
    }
  }
  return {update, mouth:name=>actors.get(name)?.pose.mouth};
}
