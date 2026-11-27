// Metres in the city's OSM projection. The final walk follows the station forecourt in Blok 42.
export const forecourt = [-3182.5, 1247];
export const platform = [-3224.5, 1217.5];
const phases = {
  hire: ['Vrati šerpu', 'Meet Žika at the Kalemegdan entrance.', 'Take Žika for a drive', [-281, -381], 'pot'],
  pot: ['Vera’s kitchen', 'Return the enamel pot to Vera in Dorćol.', 'Return the pot', [259.5, -359.7], 'shoes'],
  shoes: ['The good shoes', 'Collect Žika’s polished shoes near Uzun Mirkova.', 'Collect his shoes', [-155, -246.1], 'chair'],
  chair: ['Studentski trg', 'Bring Žika’s folding chair to Milica in the park.', 'Unfold the chair', [-20.8, -179.5], 'lena'],
  lena: ['One suitcase', 'Pick up Lena and her suitcase in Dorćol.', 'Load the suitcase', [290.53, -324.05], 'tickets'],
  tickets: ['Dva mesta', 'Park by the forecourt in Blok 42. Find the platform on Lena’s phone.', 'Read Lena’s tickets', forecourt, 'sit'],
  sit: ['The passenger seat', 'Go back to Žika at the parked car.', 'Sit with Žika', forecourt, 'arm'],
  arm: ['The good shoes', 'Wait for Žika to put on his shoes, then offer him your arm.', 'Offer your arm', forecourt, 'escort'],
  escort: ['Sedamnaest, do prozora', 'Get Žika to seat 17. Walk beside him, or go ahead to hold the coach.', 'Hold the coach', platform],
  caught: ['Seat 17', 'Žika and Lena have a window seat. Take an ordinary drive to hear from them.', '', null],
  missed: ['The morning coach', 'Žika booked two seats for tomorrow. Take a drive to hear from Vienna.', '', null],
  done: ['Stigli smo kući', 'Žika has called from Vienna.', '', null],
};
export function newBoiler() {
  return { step:'hire', walked:0, seconds:88, held:false, photo:false, outcome:null };
}
export function validBoiler(s) {
  return s && Object.hasOwn(phases,s.step) && Number.isFinite(s.walked) && s.walked>=0 && s.walked<=1 &&
    Number.isFinite(s.seconds) && s.seconds>=0 && s.seconds<=108 && typeof s.held==='boolean' &&
    typeof s.photo==='boolean' && [null,'caught','missed'].includes(s.outcome);
}
export function chapter(s) {
  return ['hire','pot','shoes','chair'].includes(s.step) ? 1 : ['lena','tickets','sit'].includes(s.step) ? 2 : 3;
}
export function zikaPoint(s) {
  return forecourt.map((v,i)=>v+(platform[i]-v)*s.walked);
}
const gap=(a,b)=>Math.hypot(a.x-b[0],a.z-b[1]);
export function boilerGuide(s, parked) {
  const [title,detail,action,loc]=phases[s.step];
  const carAtStation=parked && gap(parked,forecourt)<36;
  const point=['sit','arm'].includes(s.step) && carAtStation ? [parked.x,parked.z] : loc;
  return {title,detail,action,point};
}
export function boilerAction(s, player, parked, partner=false) {
  if (player.driving) return;
  const {point,action}=boilerGuide(s,parked);
  if (!point || gap(player,point)>4.3) return;
  if (['tickets','sit','arm'].includes(s.step) && (!parked || gap(parked,forecourt)>=36)) return;
  if (s.step==='escort') {
    if (s.walked>=.99 && !partner) return 'Help Žika aboard';
    if (!s.held) return action;
    return;
  }
  if (s.step==='arm' && partner) return;
  return action;
}
export function stepBoiler(s, player, parked, partner=false) {
  const action=boilerAction(s,player,parked,partner);
  if (!action) return;
  const previous=s.step;
  if (previous==='escort') {
    if (action==='Hold the coach') {
      s.held=true;
      s.seconds+=20;
      return 'held';
    }
    s.step=s.outcome='caught';
    return 'caught';
  }
  s.step=phases[previous][4];
  return previous==='tickets'?'reveal':previous;
}
const walkLength=Math.hypot(platform[0]-forecourt[0],platform[1]-forecourt[1]);
export function walkBoiler(s, dt, escort, carryingPot=false) {
  if (s.step!=='escort') return;
  s.seconds=Math.max(0,s.seconds-dt);
  if (s.seconds===0) {
    s.step=s.outcome='missed';
    return 'missed';
  }
  if (!escort || escort.driving || gap(escort,zikaPoint(s))>4.1) return;
  s.walked=Math.min(1,s.walked+dt*(carryingPot ? .86 : 1.07)/walkLength);
}
