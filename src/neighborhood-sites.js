// Street-facing positions from the bundled OSM footprints and footways.
export const kolarac = {
  name: 'Kolarac',
  address: 'Studentski trg 5',
  point: [-101.5, -202.9],
  board: [-105.8, -203.5],
  toward: [-96, -209.7],
};

export const academicPark = { name: 'Akademski park', point: [38.9, -190.9] };

export const kinoteka = {
  name: 'Kinoteka',
  address: 'Uzun Mirkova 1',
  point: [-155, -246.1],
  board: [-154.1, -244.6],
  toward: [-156.4, -250.5],
};

export const radeToCinema = [
  [37.1, -192.6], [20.6, -208.1], [22.7, -211], [23.8, -215], [21.3, -223],
  [15.6, -226.3], [10.4, -225.8], [5.4, -222.4], [-32.4, -258.1],
  [-30.3, -255.1], [-29.5, -251.8], [-31.2, -245.3], [-36.5, -241.3], [-45.6, -242.8],
  [-59.4, -228.3], [-63.2, -224.5], [-65.4, -222.2], [-68, -219.5],
  [-103.6, -252.3], [-107.6, -255.9], [-111.2, -259.2],
  [-130.3, -240.9], [-136, -234.8], [-144.7, -239.5], [-150.5, -243.2],
];

export const kolaracToPark = [
  kolarac.point, [-91.8, -192], [-69.2, -172.5], [-63.1, -164.9], [-57.6, -170.7], [-53.2, -175.4],
  [-33.7, -188], [-22.5, -177.7], [-20.8, -179.5], [-14.8, -186],
  [-10.2, -190.9], [6.8, -193.4], [20.6, -208.1], academicPark.point,
];

// People arriving to read a programme slow down and face it at the end of the walk.
export const neighborhoodFootTraffic = [
  { points: [[-91.8, -192], [-104, -203.7]], destination: kolarac.board, pause: 17, level: .09 },
  { points: [[-162.2, -256.8], [-153, -247.4]], destination: kinoteka.board, pause: 21, level: .09 },
];
