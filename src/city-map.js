import { ui } from './hud.js';
import sites from './landmark-sites.json';
import { routeColor } from './navigation.js';

export function setupCityMap(manifest, playerPosition, visited, navigation, players = () => [], roadworks = () => []) {
  const dialog = ui['city-map'];
  const canvas = ui['city-overview'];
  const select = ui['city-destination'];
  const status = ui['city-map-status'];
  const navigate = ui['city-navigate'];
  const searchField = ui['address-query'];
  const searchStatus = ui['address-status'];
  const results = ui['address-results'];
  let searchVersion = 0;
  const locations = manifest.locations.map(([name,x,z])=>({name,x,z}));
  const landmarks = sites.map(site => ({ name:site.name, x:site.point[0], z:site.point[1], site }));
  const destinations = [...locations,...landmarks];
  const [width,height,margin,scale] = manifest.mapScale;
  const [west,,north] = manifest.bounds;
  const bitmap = new Image();
  const ctx = canvas.getContext('2d');
  canvas.width = width;
  canvas.height = height;
  ctx.imageSmoothingQuality = 'high';
  const full = [0,0,width,height];
  const picture = ({x,z}) => [margin+(x-west)*scale,margin+(z-north)*scale];
  const [urbanX,urbanY] = picture({x:-10500,z:-7500});
  const urbanWidth = 18300*scale;
  const urban = [urbanX,urbanY,urbanWidth,urbanWidth*height/width];
  let view = urban;
  let destination = locations[0];
  let busy = false;

  const list = new Map(destinations.map(location=>[location.name,location]));
  const group = document.createElement('optgroup');
  group.label = 'Landmarks';
  const landmarkButtons = new Map();
  for (const place of landmarks) {
    group.append(new Option(place.name,place.name));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'map-landmark';
    const name = document.createElement('span');
    name.textContent = place.name;
    const area = document.createElement('small');
    area.textContent = place.site.area;
    button.append(name,area);
    button.addEventListener('click',()=>selectDestination(place,true));
    ui['city-landmarks'].append(button);
    landmarkButtons.set(place.name,button);
  }
  select.append(group);
  for (const {name} of locations) select.append(new Option(name));
  const pin = new Option('Map pin','pin');
  pin.hidden = true;
  select.append(pin);

  const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
  function position(place, frame = view) {
    const [x,z] = picture(place);
    return [(x-frame[0])*width/frame[2],(z-frame[1])*height/frame[3]];
  }
  function inFrame(place, frame = view) {
    const [x,z] = position(place,frame);
    return x>=0 && x<=width && z>=0 && z<=height;
  }
  function marker(place, radius, color, diamond = false) {
    if (!inFrame(place)) return;
    ctx.save();
    ctx.translate(...position(place));
    ctx.fillStyle = color;
    ctx.strokeStyle = '#111d1b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (diamond) {
      ctx.rotate(Math.PI/4);
      ctx.rect(-radius,-radius,radius*2,radius*2);
    } else {
      ctx.arc(0,0,radius,0,2*Math.PI);
    }
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = '#1d2b28';
    ctx.fillRect(0,0,width,height);
    if (bitmap.naturalWidth) {
      const [x, y, w, h] = view;
      const scaleX = bitmap.naturalWidth / width;
      const scaleY = bitmap.naturalHeight / height;
      ctx.drawImage(bitmap, x * scaleX, y * scaleY, w * scaleX, h * scaleY, 0, 0, width, height);
    }
    if (navigation.route?.length > 1) {
      ctx.beginPath();
      for (const [i, [x, z]] of navigation.route.entries()) {
        const point = position({ x, z });
        if (i === 0) ctx.moveTo(...point);
        else ctx.lineTo(...point);
      }
      ctx.lineJoin = 'round';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#132a31';
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.strokeStyle = routeColor;
      ctx.stroke();
    }
    for (const { path } of roadworks()) {
      ctx.beginPath();
      for (const [i, [x, z]] of path.entries()) {
        const point = position({ x, z });
        if (i === 0) ctx.moveTo(...point);
        else ctx.lineTo(...point);
      }
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ff936b';
      ctx.setLineDash([8, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const place of locations) marker(place,6,'#afbdad');
    for (const place of landmarks) marker(place,8,visited.has(place.site.id)?'#a0e3c6':'#ffc16b',true);
    marker(destination,12,routeColor,true);

    if (view===urban) {
      ctx.font = '600 29px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#172521';
      for (const place of landmarks) {
        if (!inFrame(place)) continue;
        const [x,y] = position(place);
        ctx.fillStyle = place===destination?'#ffcf89':'#faf0df';
        ctx.textAlign = x>width*.66?'right':'left';
        const offset = ctx.textAlign==='right'?-21:21;
        ctx.strokeText(place.name,x+offset,y);
        ctx.fillText(place.name,x+offset,y);
      }
    }
    // Stack names for passengers and players standing at the same corner.
    const labels = [];
    ctx.font = 'bold 27px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#172521';
    for (const peer of players()) {
      if (!inFrame(peer)) continue;
      marker(peer,14,'#e3b6fc');
      const [x,y] = position(peer);
      const w = ctx.measureText(peer.name).width;
      const left = Math.max(5, x + 20 + w < width ? x + 20 : x - 20 - w);
      let top = Math.max(17,Math.min(height-17,y));
      while (labels.some(label => left < label.right && left+w > label.left && Math.abs(top-label.y)<31)) {
        top += 31;
        if (top > height-17) break;
      }
      if (top > height-17) continue;
      labels.push({ left, right:left+w, y:top });
      ctx.strokeText(peer.name,left,top);
      ctx.fillStyle = '#f5ddff';
      ctx.fillText(peer.name,left,top);
    }
    marker(playerPosition(),8,'#93d7b9');
  }

  function setView(next) {
    view = next;
    ui['map-central'].setAttribute('aria-pressed',String(view===urban));
    ui['map-whole'].setAttribute('aria-pressed',String(view===full));
    draw();
  }

  function selectDestination(place, reveal = false) {
    if (!place || busy) return;
    destination = place;
    const isPin = !list.has(place.name);
    pin.hidden = !isPin;
    pin.textContent = isPin ? place.name : 'Map pin';
    select.value = isPin ? 'pin' : place.name;
    for (const [name,button] of landmarkButtons) button.setAttribute('aria-pressed',String(place.name===name));
    for (const button of results.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.place === placeKey(place)));
    }
    ui['map-selection'].textContent = place.area ? `${place.name} · ${place.area}` : place.name;
    status.textContent = place.site?.detail ?? '';
    if (reveal && !inFrame(place)) setView(full);
    else draw();
  }

  function placeKey(place) {
    return `${place.name}/${place.x}/${place.z}`;
  }

  ui['address-form'].addEventListener('submit', async event => {
    event.preventDefault();
    const query = searchField.value.trim();
    if (busy) return;
    if (query.length < 2) {
      searchStatus.textContent = 'Enter at least two characters to find a destination.';
      searchField.focus();
      return;
    }
    const version = ++searchVersion;
    results.hidden = true;
    results.replaceChildren();
    searchStatus.textContent = 'Finding places you can route to…';
    try {
      const matches = await navigation.search(query);
      if (version !== searchVersion) return;
      searchStatus.textContent = matches.length === 0 ? 'No places found. Try a street or district name.'
        : matches[0].missingNumber ? 'That house number is unavailable. Pick a matching street to get close.' : '';
      for (const place of matches) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        const name = document.createElement('strong');
        const detail = document.createElement('small');
        button.type = 'button';
        button.dataset.place = placeKey(place);
        button.setAttribute('aria-pressed', String(button.dataset.place === placeKey(destination)));
        name.textContent = place.name;
        detail.textContent = `${place.area} · ${place.type}`;
        button.append(name, detail);
        item.append(button);
        results.append(item);
        button.addEventListener('click', () => {
          selectDestination(list.get(place.name) ?? place, true);
          navigate.focus({ preventScroll: true });
        });
      }
      results.hidden = matches.length === 0;
      if (!busy && matches.length === 1) selectDestination(list.get(matches[0].name) ?? matches[0], true);
    } catch (error) {
      if (version === searchVersion) searchStatus.textContent = error.message;
    }
  });
  searchField.addEventListener('input', () => {
    searchVersion++;
    results.hidden = true;
    searchStatus.textContent = '';
  });

  let refresh;
  dialog.addEventListener('close',()=>clearInterval(refresh));
  bitmap.addEventListener('load',draw);

  ui['map-central'].addEventListener('click',()=>setView(urban));
  ui['map-whole'].addEventListener('click',()=>setView(full));
  ui['open-city-map'].addEventListener('click',()=>{
    bitmap.src ||= `${import.meta.env.BASE_URL}data/city/overview.webp`;
    ui['landmark-progress'].textContent = `Landmarks · ${visited.size} of ${sites.length} visited`;
    for (const {site} of landmarks) {
      const seen = visited.has(site.id);
      group.querySelector(`option[value="${site.name}"]`).textContent = seen?`✓ ${site.name}`:site.name;
      landmarkButtons.get(site.name).dataset.visited = String(seen);
    }
    const player = playerPosition();
    setView([player,...players()].every(person=>inFrame(person,urban))?urban:full);
    selectDestination(navigation.destination ?? destinations.reduce((a,b)=>distance(a,player)<=distance(b,player)?a:b), true);
    dialog.showModal();
    clearInterval(refresh);
    refresh = setInterval(draw,1000);
  });
  ui['close-city-map'].addEventListener('click',()=>{ if (!busy) dialog.close(); });
  dialog.addEventListener('cancel',event=>{ if (busy) event.preventDefault(); });
  select.addEventListener('change',()=>{ if (select.value!=='pin') selectDestination(list.get(select.value),true); });
  canvas.addEventListener('click',event=>{
    if (busy) return;
    const rect = canvas.getBoundingClientRect();
    const px = (event.clientX-rect.left)/rect.width;
    const py = (event.clientY-rect.top)/rect.height;
    const point = { name:'Map pin', x:(view[0]+px*view[2]-margin)/scale+west, z:(view[1]+py*view[3]-margin)/scale+north };
    const nearest = destinations.reduce((a,b)=>distance(a,point)<=distance(b,point)?a:b);
    const radius = 17*view[2]/width/scale;
    selectDestination(distance(nearest,point)<radius?nearest:point);
  });
  const runAction = (button, label, action) => button.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    const controls = [select, navigate, searchField, ui['address-submit'], ui['close-city-map'],
      ui['map-central'], ui['map-whole'], ui['flight-mode'], ui['flight-look'], ...landmarkButtons.values(), ...results.querySelectorAll('button')];
    for (const control of controls) control.disabled = true;
    status.textContent = label(destination);
    try {
      await action(destination);
      dialog.close();
      ui.world.focus({ preventScroll: true });
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      for (const control of controls) control.disabled = false;
      if (dialog.open) button.focus();
    }
  });
  runAction(navigate, place => `Finding your route to ${place.name}…`, place => navigation.start(place));
  return dialog;
}
