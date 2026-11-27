// Start in the curb lane on Vase Čarapića. The route then follows the mapped streets.
export const spawn = [166.1, 65];
export const initialHeading = Math.atan2(-31, -34);
export const stops = [
  {
    name: 'Studentski trg',
    instruction: 'Take the photo toward Kalemegdan. Follow the route past the National Theatre to Studentski trg.',
    path: [
      spawn, [134, 32], [130, 27], [115, 11], [75, -34], [69, -41],
      [53, -58], [16, -99], [13, -103], [-9, -124], [-41, -155], [-49, -162],
    ],
  },
  {
    name: 'Kalemegdan',
    instruction: 'Follow Uzun Mirkova to the park entrance so you can reach Žika on foot.',
    path: [
      [-49, -162], [-58, -171], [-87, -198], [-105, -214], [-109, -217], [-125, -229],
      [-130, -233], [-140, -243], [-158, -260], [-190, -291], [-196, -297],
      [-203, -304], [-232, -331], [-252, -350], [-282, -378],
    ],
  },
  {
    name: 'Outer Stambol Gate',
    instruction: 'Find Žika beyond the arch so he can give his granddaughter a photo from home.',
    onFoot: true,
    path: [
      [-282, -378], [-291, -387], [-299.1, -402.4], [-300.8, -404.5],
      [-348.4, -464.9], [-380.3, -506.3], [-394.1, -523.4], [-399.4, -527.1],
      [-427, -545.8], [-431, -546], [-434.9, -547.3], [-438.7, -545.3],
      [-459.3, -545.1], [-467.6, -544.6], [-474.8, -542.5],
    ],
  },
];

export const parkWalk = [
  {
    name: 'Southwest gate',
    instruction: 'Enter Akademski park from Studentski trg.',
    path: [[-35, -165], [-20.8, -179.5]],
  },
  {
    name: 'Central path',
    instruction: 'Follow the paved path into the park.',
    path: [[-20.8, -179.5], [-14.8, -186], [-10.2, -190.9], [-13.5, -198.2]],
  },
  {
    name: 'Circular garden',
    instruction: 'Walk down the tree-lined path to the circle.',
    path: [[-13.5, -198.2], [-8.5, -207.9], [-45.6, -242.8]],
  },
];
