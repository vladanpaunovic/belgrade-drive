import test from 'node:test';
import assert from 'node:assert/strict';
import { playerProfileKey, readPlayerProfile } from '../src/player-identity.js';

const identity = { name: 'Ana', character: 'student' };
const storageWith = profile => ({
  getItem(key) {
    assert.equal(key, playerProfileKey);
    return JSON.stringify(profile);
  },
});

test('a saved starter car carries into later visits', () => {
  const profile = { ...identity, carModel: 'fica' };
  assert.deepEqual(readPlayerProfile(storageWith(profile)), profile);
});

test('an interrupted first drive survives reload for drivers and invited guests', () => {
  for (const firstRide of ['drive', 'meet']) {
    const profile = { ...identity, carModel: 'fica', firstRide };
    assert.deepEqual(readPlayerProfile(storageWith(profile)), profile);
  }
  assert.equal(readPlayerProfile(storageWith({ ...identity, firstRide: 'old' })).firstRide, undefined);
});

test('older profiles and invalid starter models keep the Yugo without repeating setup', () => {
  const fallback = { ...identity, carModel: 'yugo' };
  assert.deepEqual(readPlayerProfile(storageWith(identity)), fallback);
  assert.deepEqual(readPlayerProfile(storageWith({ ...identity, carModel: 'golf6' })), fallback);
});
