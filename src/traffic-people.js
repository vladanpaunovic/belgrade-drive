export function makeTrafficPerson(random = Math.random) {
  const draw = random();
  const mood = draw < .35 ? 'friendly' : draw < .77 ? 'neutral' : 'irritable';
  const patience = { friendly: 8, neutral: 5.8, irritable: 3.1 }[mood] + random() * 1.6;
  const followingGap = { friendly: 4.8, neutral: 4.4, irritable: 4 }[mood];
  return { mood, patience, followingGap, lastHorn: -Infinity, nextLine: 0 };
}

export function trafficLine(person, event, time, random = Math.random) {
  const repeatedHorn = event === 'horn' && time - person.lastHorn < 5;
  if (event === 'horn') person.lastHorn = time;
  if (time < person.nextLine) return;

  if (event === 'greet') {
    if (person.mood === 'friendly' || (person.mood === 'neutral' && random() < .25)) return 'reply';
    return;
  }
  if (person.mood === 'irritable') {
    if (event === 'horn') return repeatedHorn || random() < .7 ? 'traffic-angry-horn' : 'traffic-neutral';
    return 'traffic-angry';
  }
  if (person.mood === 'friendly') return 'traffic-friendly';
  if (event === 'impact' || repeatedHorn || random() < (event === 'horn' ? .23 : .5)) {
    return event === 'horn' && !repeatedHorn ? 'horn' : 'traffic-neutral';
  }
}
