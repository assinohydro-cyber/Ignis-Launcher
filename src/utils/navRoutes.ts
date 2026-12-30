export interface RouteStep {
  atProgress: number; // 0..1 along route spline
  instruction: string;
  road: string;
  turn: 'straight' | 'right' | 'left' | 'arrive';
}

export interface ActiveRoute {
  label: string;
  query: string;
  distanceKm: number;
  etaMin: number;
  waypoints: Array<[number, number]>; // [x, z] on the flat half-globe map disc (radius ~1.8)
  steps: RouteStep[];
  accentHex: string;
}

export const QUICK_ROUTES: ActiveRoute[] = [
  {
    label: 'Doha Corniche',
    query: 'Doha Corniche, Qatar',
    distanceKm: 4.8,
    etaMin: 9,
    waypoints: [
      [-0.78, 0.88],
      [-0.28, 0.56],
      [0.14, 0.28],
      [0.36, -0.14],
      [0.32, -0.62],
      [0.18, -1.04],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head north', road: 'Al Corniche Approach', turn: 'straight' },
      { atProgress: 0.34, instruction: 'Bear right', road: 'Corniche Promenade', turn: 'right' },
      { atProgress: 0.72, instruction: 'Keep left', road: 'Al Corniche St', turn: 'left' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Doha Corniche', turn: 'arrive' },
    ],
    accentHex: '#8fd0ff',
  },
  {
    label: 'West Bay',
    query: 'West Bay, Doha, Qatar',
    distanceKm: 7.4,
    etaMin: 13,
    waypoints: [
      [-0.76, 0.9],
      [-0.36, 0.42],
      [0.08, 0.16],
      [0.24, -0.34],
      [0.18, -0.78],
      [0.34, -1.16],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head northeast', road: 'C-Ring Rd', turn: 'straight' },
      { atProgress: 0.4, instruction: 'Turn right', road: 'Al Majlis Tuhama St', turn: 'right' },
      { atProgress: 0.76, instruction: 'Curve right', road: 'Diplomatic Area', turn: 'right' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'West Bay Skyline', turn: 'arrive' },
    ],
    accentHex: '#9ce0ff',
  },
  {
    label: 'Hamad Airport',
    query: 'Hamad International Airport, Doha',
    distanceKm: 14.2,
    etaMin: 19,
    waypoints: [
      [-0.86, -0.22],
      [-0.38, -0.02],
      [0.06, 0.24],
      [0.42, 0.56],
      [0.72, 0.88],
      [0.92, 1.06],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head southeast', road: 'D-Ring Rd', turn: 'straight' },
      { atProgress: 0.36, instruction: 'Keep right', road: 'E-Ring Express', turn: 'right' },
      { atProgress: 0.7, instruction: 'Continue straight', road: 'Airport Approach', turn: 'straight' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Hamad Int. Airport', turn: 'arrive' },
    ],
    accentHex: '#84dcff',
  },
  {
    label: 'Mall of Qatar',
    query: 'Mall of Qatar',
    distanceKm: 18.6,
    etaMin: 24,
    waypoints: [
      [0.24, 0.84],
      [-0.12, 0.52],
      [-0.48, 0.16],
      [-0.86, -0.08],
      [-1.18, -0.22],
      [-1.34, -0.32],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head northwest', road: 'Salwa Rd', turn: 'straight' },
      { atProgress: 0.38, instruction: 'Exit left', road: 'Dukhan Hwy', turn: 'left' },
      { atProgress: 0.74, instruction: 'Keep straight', road: 'Al Jahhaniya', turn: 'straight' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Mall of Qatar', turn: 'arrive' },
    ],
    accentHex: '#a4d9ff',
  },
  {
    label: 'Lusail Marina',
    query: 'Lusail Marina Promenade, Qatar',
    distanceKm: 15.9,
    etaMin: 21,
    waypoints: [
      [-0.68, 0.82],
      [-0.42, 0.28],
      [-0.14, -0.22],
      [-0.02, -0.68],
      [0.06, -1.04],
      [-0.08, -1.32],
    ],
    steps: [
      { atProgress: 0.0, instruction: 'Head north', road: 'Al Istiqlal St', turn: 'straight' },
      { atProgress: 0.35, instruction: 'Merge straight', road: 'Lusail Expressway', turn: 'straight' },
      { atProgress: 0.74, instruction: 'Turn left', road: 'Marina Promenade', turn: 'left' },
      { atProgress: 0.94, instruction: 'Arrive', road: 'Lusail Marina', turn: 'arrive' },
    ],
    accentHex: '#92d8ff',
  },
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildRouteForLocation(label: string, query?: string): ActiveRoute {
  const normalized = label.trim().toLowerCase();
  const preset = QUICK_ROUTES.find(
    (r) =>
      r.label.toLowerCase() === normalized ||
      r.query.toLowerCase() === (query || '').trim().toLowerCase()
  );
  if (preset) return preset;

  const seed = hashString(normalized || 'destination');
  const endAngle = ((seed % 360) * Math.PI) / 180;
  const startAngle = endAngle + Math.PI * (0.78 + ((seed % 45) / 180));
  const startR = 0.72 + ((seed % 30) / 100);
  const endR = 0.95 + ((seed % 38) / 100);

  const sx = Math.cos(startAngle) * startR;
  const sz = Math.sin(startAngle) * startR;
  const ex = Math.cos(endAngle) * Math.min(1.32, endR);
  const ez = Math.sin(endAngle) * Math.min(1.32, endR);

  const perpX = -(ez - sz);
  const perpZ = ex - sx;
  const len = Math.max(0.01, Math.hypot(perpX, perpZ));
  const curveSign = seed % 2 === 0 ? 1 : -1;
  const bend = (0.28 + ((seed % 20) / 100)) * curveSign;

  const waypoints: Array<[number, number]> = [
    [sx, sz],
    [
      sx * 0.75 + ex * 0.25 + (perpX / len) * bend * 0.55,
      sz * 0.75 + ez * 0.25 + (perpZ / len) * bend * 0.55,
    ],
    [
      sx * 0.5 + ex * 0.5 + (perpX / len) * bend,
      sz * 0.5 + ez * 0.5 + (perpZ / len) * bend,
    ],
    [
      sx * 0.25 + ex * 0.75 - (perpX / len) * bend * 0.35,
      sz * 0.25 + ez * 0.75 - (perpZ / len) * bend * 0.35,
    ],
    [ex, ez],
  ];

  const distanceKm = Number((3.5 + (seed % 180) / 10).toFixed(1));
  const etaMin = Math.max(5, Math.round(distanceKm * 1.45));

  return {
    label: label.trim() || 'Destination',
    query: query?.trim() || label.trim(),
    distanceKm,
    etaMin,
    waypoints,
    steps: [
      { atProgress: 0.0, instruction: 'Head toward route', road: 'Main Avenue', turn: 'straight' },
      {
        atProgress: 0.38,
        instruction: curveSign > 0 ? 'Bear right' : 'Bear left',
        road: 'Ring Connector',
        turn: curveSign > 0 ? 'right' : 'left',
      },
      {
        atProgress: 0.72,
        instruction: curveSign > 0 ? 'Turn left' : 'Turn right',
        road: 'Approach Rd',
        turn: curveSign > 0 ? 'left' : 'right',
      },
      { atProgress: 0.94, instruction: 'Arrive', road: label.trim(), turn: 'arrive' },
    ],
    accentHex: '#8fd0ff',
  };
}

export function getActiveStep(route: ActiveRoute, progress: number): RouteStep {
  let current = route.steps[0];
  for (const step of route.steps) {
    if (progress >= step.atProgress) {
      current = step;
    }
  }
  return current;
}
