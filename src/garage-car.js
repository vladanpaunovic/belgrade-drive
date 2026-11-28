import { sourcedCar, trafficPlaceholder } from './asset-models.js';
import { buildClassicCar } from './classic-cars.js';
import { finishVehicle } from './vehicle-wear.js';
import { vehicleSpecs } from './vehicles.js';

const dry = { wetness: { value: 0 }, snow: { value: 0 } };
const finishes = {
  yugo: { age: .67, dirt: .65, seed: 1.3, hero: true },
  fica: { age: .60, dirt: .44, seed: 3.9 },
  stojadin: { age: .38, dirt: .52, seed: 7.7 },
  florida: { age: .64, dirt: .61, seed: 11.5 },
};

export function buildGarageCar(assets, model, color = vehicleSpecs(model).paint, weather = dry) {
  // A guest can encounter another player's Yugo before its streamed model arrives.
  // The other garage cars have procedural bodies available during that interval.
  if (model === 'yugo' && !assets.yugo) return trafficPlaceholder(model, color);
  const entry = assets[model] ? sourcedCar(assets[model], model, color) : buildClassicCar(model, color);
  const disposeFinish = finishVehicle(entry.car, vehicleSpecs(model), { ...finishes[model], texture: assets.carWearTexture }, weather);
  return { ...entry, dispose() {
    disposeFinish();
    entry.dispose();
  } };
}
