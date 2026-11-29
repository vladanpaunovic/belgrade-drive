import { driveProfile } from './driving.js';

export const boardingDistance = 3.4;

export function canStepOutOfCar({ speed, kickX, kickZ }) {
  return Math.abs(speed) <= .75 && Math.hypot(kickX, kickZ) <= 1;
}

const models = {
  yugo: { name: 'Zastava Yugo Koral 55', width: 1.54, length: 3.49, height: 1.40, wheelbase: 2.15, paint: '#8c483d',
    layout: '1.1 L · Front-wheel drive · 4-speed',
    character: 'Short gearing and quick steering make the Koral the easiest to dart through city traffic.',
    drive: driveProfile(2.15, 1.54, 3.49, {
      ratios: [3.583, 2.235, 1.461, 1.033], reverseRatio: 3.714, firstGearKph: 45.5, firstGearPull: 3.92, aeroDrag: .000361,
      steeringRate: 16, reverseSpeed: 5.5, brake: 8.8, torquePeakRpm: 3000, throttleRate: 7.5, engineBrake: 1.08,
    }),
  },
  fica: { name: 'Zastava 750 “Fića”', width: 1.38, length: 3.295, height: 1.405, wheelbase: 2, paint: '#cfb17d',
    layout: '767 cc · Rear-wheel drive · 4-speed',
    character: 'The tightest turner in the garage. Its rear engine makes the tail swing wide if you lift mid-corner.',
    drive: driveProfile(2, 1.38, 3.295, {
      ratios: [3.385, 2.055, 1.333, .896], reverseRatio: 4.275, firstGearKph: 30.4, firstGearPull: 2.54, aeroDrag: .000257,
      steeringLock: .78, steeringRate: 11, cornerSlip: .016, liftOff: .023, lean: 1.75, suspensionRate: 7,
      brake: 7.25, redline: 5200, shiftTime: .31, torquePeakRpm: 2500, throttleRate: 4.7, tireGrip: 7.7, engineBrake: .95,
    }),
    engineRear: true,
  },
  stojadin: { name: 'Zastava 101 “Stojadin”', width: 1.59, length: 3.84, height: 1.375, wheelbase: 2.448,
    paint: '#777b47', layout: '1.1 L · Front-wheel drive · 4-speed',
    character: 'The five-door liftback rides softly and leans into bends. Get on the gas early and the nose pushes wide.',
    drive: driveProfile(2.448, 1.59, 3.84, {
      ratios: [3.583, 2.235, 1.454, 1.042], reverseRatio: 3.714, firstGearKph: 47, firstGearPull: 3.63, aeroDrag: .000463,
      steeringLock: .66, steeringRate: 10, powerUndersteer: .25, cornerSlip: .008, lean: 1.38,
      suspensionRate: 8.5, brake: 8.4, shiftTime: .27, torquePeakRpm: 3000, engineBrake: .89,
    }),
  },
  florida: { name: 'Yugo Florida 1.4', width: 1.66, length: 3.93, height: 1.42, wheelbase: 2.50, paint: '#813040',
    layout: '1.4 L · Front-wheel drive · 5-speed',
    character: 'Italdesign’s wedge has the strongest pull at speed and the most settled ride. Fifth gear lets it cruise.',
    drive: driveProfile(2.50, 1.66, 3.93, {
      ratios: [4.091, 2.235, 1.469, 1.043, .862], reverseRatio: 3.714, firstGearKph: 40, firstGearPull: 4.62, aeroDrag: .000344,
      steeringLock: .62, steeringRate: 13, powerUndersteer: .10, cornerSlip: .005, lean: .64,
      suspensionRate: 15, brake: 9.45, redline: 6500, shiftTime: .18, torquePeakRpm: 3750, tireGrip: 9.2, engineBrake: .72,
    }),
  },
  golf6: { name: 'Volkswagen Golf VI', width: 1.79, visualWidth: 2.03, length: 4.20, height: 1.47, wheelbase: 2.58 },
  polo: { name: 'Volkswagen Polo V', width: 1.68, visualWidth: 1.90, length: 3.97, height: 1.45, wheelbase: 2.47 },
  passat: { name: 'Volkswagen Passat B5.5', width: 1.75, length: 4.70, height: 1.46, wheelbase: 2.70 },
  a4: { name: 'Audi A4 B5 Avant', width: 1.73, length: 4.48, height: 1.43, wheelbase: 2.62 },
  astra: { name: 'Opel Astra J GTC', width: 1.84, visualWidth: 2.02, length: 4.47, height: 1.48, wheelbase: 2.70 },
  octavia: { name: 'Škoda Octavia III Combi', width: 1.81, visualWidth: 2.02, length: 4.69, height: 1.46, wheelbase: 2.68 },
  tiguan: { name: 'Volkswagen Tiguan II', width: 1.84, visualWidth: 2.10, length: 4.51, height: 1.68, wheelbase: 2.68 },
  punto: { name: 'Fiat Punto GT', width: 1.63, length: 3.77, height: 1.46, wheelbase: 2.45 },
};

export function vehicleSpecs(type) {
  return models[type];
}

export const garage = ['yugo', 'fica', 'stojadin', 'florida'];
