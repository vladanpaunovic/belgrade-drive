const latin = Object.fromEntries(Array.from('абвгдђежзијклљмнњопрстћуфхцчџш').map((letter, i) =>
  [letter, 'a b v g d dj e z z i j k l lj m n nj o p r s t c u f h c c dz s'.split(' ')[i]]));

export function addressKey(text) {
  return String(text).toLowerCase().replace(/[а-шђћјљњџ]/gu, letter => latin[letter] ?? letter)
    .replaceAll('đ', 'dj').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/(?<=\d)[–—](?=\d)/g, '-')
    .replace(/-(?!\d)|(?<!\d)-/g, ' ')
    .replace(/[^a-z0-9/-]+/g, ' ').trim()
    .replace(/\bknez mihailova\b/g, 'kneza mihaila')
    .replace(/\b27 marta\b/g, 'dvadeset sedmog marta');
}

export function createAddressSearch(data, landmarks, locations) {
  const areas = locations.map(([name, x, z]) => ({ name, x, z, type: 'Area' }));
  const places = [
    ...areas,
    ...landmarks.map(({ name, area, point: [x, z] }) => ({ name, area, x, z, type: 'Landmark' })),
    ...data.streets.map(([street, x, z]) => ({ name: street, street, x, z, type: 'Street' })),
  ];
  function districtFor(x, z) {
    let closest;
    let nearest = Infinity;
    for (const area of areas) {
      const distance = (x - area.x) ** 2 + (z - area.z) ** 2;
      if (distance < nearest) {
        nearest = distance;
        closest = area.name;
      }
    }
    return closest ?? 'Beograd';
  }

  const addressesByStreet = new Map();
  for (const address of data.addresses) {
    const key = addressKey(address[0]);
    if (!addressesByStreet.has(key)) addressesByStreet.set(key, []);
    addressesByStreet.get(key).push(address);
  }

  const areaFor = (x, z, mapped) => mapped && addressKey(mapped) !== 'beograd' ? mapped : districtFor(x, z);
  const index = places.map(place => {
    const area = place.area ?? (place.type === 'Area' ? 'Beograd' : areaFor(place.x, place.z));
    const key = addressKey(place.name);
    return { place: { ...place, area }, key, terms: addressKey([key, area, 'Beograd Belgrade'].join(' ')).split(' ') };
  });
  const streetIndex = [...addressesByStreet].map(([key, records]) => [key, key.split(' '), records]);

  function matches(terms, words, prefix) {
    return words.every((word, i) => terms.some(term =>
      prefix && i === words.length - 1 ? term.startsWith(word) : term === word));
  }

  return (query, origin) => {
    const key = addressKey(query);
    if (key.length < 2) return [];
    const words = key.split(' ');
    const houseIndex = words.findLastIndex((word, i) => i > 0 && /^\d+[a-z]*(?:[/-]\d+[a-z]*)?$/.test(word));
    const hasNamedMatch = index.some(entry => entry.key === key);
    const number = hasNamedMatch ? undefined : words[houseIndex];
    const streetWords = number ? words.filter((_, i) => i !== houseIndex) : words;
    const streetQuery = streetWords.join(' ');
    const found = [];
    function add(place, name, rank) {
      const distance = (origin.x - place.x) ** 2 + (origin.z - place.z) ** 2;
      found.push({ place, name, rank, distance });
    }

    for (const { place, key: name, terms } of index) {
      if (number && place.type !== 'Street') continue;
      if (matches(terms, streetWords, houseIndex !== words.length - 1 || !number)) {
        add(place, name, (number ? 5 : 0) + (name === streetQuery ? 0 : name.startsWith(streetQuery) ? 1 : 2));
      }
    }

    if (number) {
      for (const [name, terms, records] of streetIndex) {
        if (!terms.some(term => streetWords.includes(term))) continue;
        for (const [street, house, x, z, locality] of records) {
          if (addressKey(house) !== number) continue;
          const area = areaFor(x, z, locality);
          const addressTerms = [...terms, ...addressKey(`${area} ${districtFor(x, z)} Beograd Belgrade`).split(' ')];
          if (!matches(addressTerms, streetWords, houseIndex !== words.length - 1)) continue;
          add({ name: `${street} ${house}`, type: 'Address', street, x, z, area },
            name, name === streetQuery ? 0 : streetQuery.startsWith(name) ? 1 : 2);
        }
      }
    }

    found.sort((a, b) => a.rank - b.rank || a.distance - b.distance);
    const results = [];
    const seen = new Set();
    const hasAddress = found.some(({ place }) => place.type === 'Address');
    for (const { place, name } of found) {
      if (hasAddress && place.type !== 'Address') continue;
      const id = `${place.type}/${name}/${place.area}`;
      if (seen.has(id)) continue;
      seen.add(id);
      results.push(number && !hasAddress ? { ...place, missingNumber: true } : place);
      if (results.length === 9) break;
    }
    return results;
  };
}
