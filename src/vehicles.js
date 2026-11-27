import { driveProfile } from './driving.js';

const models = {
  yugo: { name: 'Zastava Yugo Koral 55', width: 1.54, length: 3.49, height: 1.40, wheelbase: 2.15 },
  fica: { name: 'Zastava 750 “Fića”', width: 1.378, length: 3.295, height: 1.405, wheelbase: 2.01,
    drive: driveProfile(2.01, 1.378, 3.295, [6.5, 10.7, 16, 23], [6.1, 4.35, 3.0, 2.0]), sound: [.76,.67] },
  stojadin: { name: 'Zastava 101 “Stojadin”', width: 1.59, length: 3.84, height: 1.375, wheelbase: 2.448,
    drive: driveProfile(2.448, 1.59, 3.84, [7.3, 13.8, 22.5, 34], [7.5, 6.15, 4.45, 3.1]), sound: [.94,.79] },
  florida: { name: 'Yugo Florida', width: 1.66, length: 3.93, height: 1.42, wheelbase: 2.50,
    drive: driveProfile(2.50, 1.66, 3.93, [8.1, 15.3, 23, 32, 41], [8.7, 6.65, 5.1, 3.8, 2.8]), sound: [1.14,.87] },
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
