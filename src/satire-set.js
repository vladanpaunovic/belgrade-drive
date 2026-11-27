import * as THREE from 'three';

export function createSatireSet(scene, ground, accent) {
  const root = new THREE.Group();
  root.name = 'Satire mission set';
  scene.add(root);
  const used = [];
  function material(color, props = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: .8, ...props });
    used.push(m);
    return m;
  }
  const paint = material(accent);
  const dark = material('#343d40');
  const aluminum = material('#8b8e89', { metalness: .3 });
  const rubber = material('#28292a');
  const wood = material('#916a4a');
  const paper = material('#f4ebce');
  const orange = material('#da6b31');
  const bindings = ['#4f6265','#824d42','#5b624b'].map(color => material(color));
  const green = material('#55c995', { emissive: '#3caa87', emissiveIntensity: .6 });
  const red = material('#c64e42', { emissive: '#af493a', emissiveIntensity: .45 });

  function mesh(group, geometry, m, x, y, z) {
    used.push(geometry);
    const part = new THREE.Mesh(geometry, m);
    part.position.set(x, y, z);
    part.castShadow = true;
    part.receiveShadow = true;
    group.add(part);
    return part;
  }
  function box(group, m, x, y, z, w, h, d) {
    return mesh(group, new THREE.BoxGeometry(w, h, d), m, x, y, z);
  }
  function tube(group, m, x, y, z, r, h, top = r) {
    return mesh(group, new THREE.CylinderGeometry(top, r, h, 12), m, x, y, z);
  }
  function sign(group, name, w, h, x, y, z, background = accent) {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 192;
    const context = canvas.getContext('2d');
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#e8e3d9';
    context.lineWidth = 4;
    context.strokeRect(11, 11, canvas.width - 22, canvas.height - 22);
    context.fillStyle = '#f7f3e8';
    context.font = 'bold 45px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(name, canvas.width / 2, canvas.height / 2, canvas.width - 44);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    used.push(texture);
    return mesh(group, new THREE.PlaneGeometry(w,h), material('#ffffff', { map: texture, side: THREE.DoubleSide }), x, y, z);
  }

  function table(group) {
    for (const x of [-.37,.37]) {
      for (const z of [-.19,.19]) box(group, aluminum, x,.44,z,.055,.88,.055);
    }
    box(group, wood, 0,.9,0,.96,.085,.56);
    box(group, paint, 0,.59,.242,.76,.41,.055);
  }

  function crate(group) {
    for (const side of [-1,1]) {
      box(group, wood, side*.205,.16,0,.035,.32,.31);
      box(group, wood, 0,.16,side*.144,.41,.32,.035);
    }
    box(group, wood, 0,.021,0,.43,.043,.32);
    for (let i=0;i<5;i++) {
      box(group, bindings[i%3], (i-2)*.07,.235,0,.05,.23+i*.007,.245);
      box(group, paper, (i-2)*.07,.255,.122,.034,.174,.012);
    }
  }

  function prop(kind, at, options = {}) {
    const group = new THREE.Group();
    const sheets = [];
    group.name = kind;
    if (at) group.position.set(at[0], ground(...at), at[1]);
    root.add(group);
    if (kind === 'papers') {
      box(group, wood, 0,.082,0,.39,.164,.27);
      box(group, paper, 0,.172,0,.34,.035,.224).rotation.y = .06;
      sign(group, options.placard,.31,.119,0,.084,.139,'#584937');
    } else if (kind === 'books') {
      crate(group);
      if (options.placard) sign(group, options.placard, .32,.128,0,.19,.167,'#654b32');
    } else if (kind === 'gate') {
      group.rotation.y = options.heading;
      for (const x of [-2.65,2.65]) {
        box(group, rubber, x,.022,0,.42,.044,.42);
        tube(group, orange, x,.285,0,.18,.5,.044);
        tube(group, paper, x,.337,0,.088,.08,.063);
      }
    } else if (kind === 'sign') {
      tube(group, aluminum, 0,.70,0,.035,1.4);
      box(group, rubber, 0,.04,0,.35,.08,.35);
      const arrow = new THREE.Group();
      group.add(arrow);
      const profile = new THREE.Shape()
        .moveTo(-.11, -.34).lineTo(.11, -.34).lineTo(.11,.12).lineTo(.26,.12)
        .lineTo(0,.47).lineTo(-.26,.12).lineTo(-.11,.12).closePath();
      const plate = new THREE.ExtrudeGeometry(profile, { depth: .043, bevelEnabled: false });
      plate.rotateX(Math.PI / 2);
      mesh(arrow, plate, paint,0,1.45,0);
      mesh(arrow, new THREE.BoxGeometry(.067,.006,.51), paper,0,1.454,-.10);
      if (options.placard) sign(group, options.placard,.75,.28,0,1.23,.046,'#504734');
      return { group, point: arrow };
    } else if (kind === 'podium') {
      box(group, dark, 0,.06,0,.86,.12,.59);
      box(group, wood,0,.63,0,.68,1.06,.47);
      box(group, paint,0,1.22,0,.84,.14,.53);
      tube(group, rubber,.19,1.40,0,.026,.28);
      sign(group,'BEOGRAD 2027',.64,.26,0,.81,.246);
      sign(group,'3 KAPIJE · 2 MINUTA',1.60,.64,1.24,1.35,-.16,'#273c4f');
      for (const x of [.54,1.94]) tube(group, aluminum,x,.50,-.18,.03,1);
    } else {
      table(group);
      if (kind === 'mic') {
        tube(group, rubber, 0,.975,0,.11,.07);
        tube(group, aluminum, 0,1.22,0,.018,.46);
        tube(group, dark, 0,1.45,0,.053,.09).rotation.x = Math.PI * .22;
        const light = box(group, red, .255,.975,.055,.105,.067,.1);
        sign(group,'REČ',.72,.28,0,.59,.277);
        return { group, signal(open) { light.material = open ? green : red; } };
      }
      if (kind === 'student-table') {
        sign(group,'PEŠAČKI PRELAZI',.73,.29,0,.59,.277,'#304f43');
        box(group, paper,.26,.96,-.10,.20,.023,.22).rotation.y=.13;
        tube(group, rubber,-.31,.997,-.14,.041,.115);
      } else if (kind === 'studio') {
        sign(group,'UŽIVO',.52,.21,0,.60,.277,'#a52c24');
        const camera = new THREE.Group();
        camera.position.set(-.8,0,-.11);
        group.add(camera);
        for (const x of [-.15,.15]) box(camera, rubber,x,.51,0,.048,1.04,.048).rotation.z = x;
        box(camera, dark,0,1.14,0,.22,.23,.38);
        tube(camera, rubber,0,1.14,.22,.10,.16).rotation.x = Math.PI/2;
        tube(camera, aluminum,0,1.14,.305,.069,.016).rotation.x = Math.PI/2;
        box(camera, red,0,1.27,.13,.09,.034,.045);
        const sheet = sign(group,'VANREDNO',.34,.14,.14,1.03,.06,'#75322d');
        sheet.rotation.x = -.62;
      } else if (kind === 'laptop') {
        box(group, dark,0,.968,.052,.48,.045,.30);
        box(group, aluminum,0,1.13,-.093,.48,.29,.037).rotation.x = -.14;
        sign(group,'SLIDE 01 / 02',.438,.175,0,1.15,-.062,'#253953');
        sign(group,'PRE / POSLE',.75,.28,0,.59,.277,'#51443a');
      } else if (kind === 'bookstall') {
        for (let i=0;i<6;i++) {
          box(group, bindings[i%3],(i-2.5)*.105,1.08,-.12,.089,.29,.19);
          box(group, paper,(i-2.5)*.105,1.085,-.02,.066,.24,.01);
        }
        sign(group,'SAJAM KNJIGA',.74,.28,0,.59,.277,'#594336');
      } else if (kind === 'terminal') {
        box(group, dark,0,1.12,-.09,.54,.37,.11);
        sign(group,'E-ŠALTER',.49,.32,0,1.12,-.031,'#1d3947');
        box(group, aluminum,0,.967,.105,.48,.055,.19);
        if (options.placard) sign(group,options.placard,.72,.28,0,.59,.277);
      } else if (kind === 'press') {
        box(group, dark,0,1.095,-.04,.53,.29,.35);
        box(group, paper,0,1.16,.16,.3,.015,.23);
        sign(group,'ŠTAMPA',.72,.28,0,.59,.277);
      } else {
        const count = options.count ?? 1;
        for (let i=0;i<count;i++) {
          sheets.push(box(group, options.color ? material(options.color) : paper, (i-(count-1)/2)*.23,.957,.03,.18,.022,.21));
        }
        if (kind === 'stamp') {
          box(group, rubber,.23,.97,.03,.14,.065,.13);
          tube(group, wood,.23,1.035,.03,.038,.105);
        }
        sign(group,options.placard ?? (kind === 'stamp' ? 'PEČAT' : 'OBRAZAC'),.72,.28,0,.59,.277);
      }
    }
    return { group, sheets };
  }

  return {
    root, prop,
    dispose() {
      root.removeFromParent();
      for (const item of used) item.dispose();
    },
  };
}
