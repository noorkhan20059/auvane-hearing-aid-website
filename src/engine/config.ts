import { MonotoneSpline } from './math';

export const REST_POINTS = [0, 0.3, 0.56, 0.82, 1] as const;

export const MENU_LINKS = [
  { label: 'Home', target: 0 },
  { label: 'Craft', target: 0.3 },
  { label: 'Controls', target: 0.56 },
  { label: 'Core', target: 0.82 },
] as const;

export interface SectionTextSpec {
  id: string;
  headingTag: 'h1' | 'h2';
  headlineLines: [string, string];
  headlineRange: [number, number];
  copyLines: [string, string] | [string, string, string];
  copyFlat: string;
  copyRange: [number, number];
  enterRate: number;
}

export const SECTIONS: ReadonlyArray<SectionTextSpec> = [
  {
    id: 'sec-1',
    headingTag: 'h1',
    headlineLines: ['Hear the Room', 'Come Alive'],
    headlineRange: [-0.01, 0.06],
    copyLines: ['Quiet craft for the', 'voices you love.'],
    copyFlat: 'Quiet craft for the voices you love.',
    copyRange: [-0.01, 0.05],
    enterRate: 0.62, // 1.61s
  },
  {
    id: 'sec-2',
    headingTag: 'h2',
    headlineLines: ['Polished to', 'Disappear'],
    headlineRange: [0.22, 0.4],
    copyLines: ['Auvane fits', 'effortlessly into', 'your life.'],
    copyFlat: 'Auvane fits effortlessly into your life.',
    copyRange: [0.23, 0.39],
    enterRate: 1.05, // 0.95s
  },
  {
    id: 'sec-3',
    headingTag: 'h2',
    headlineLines: ['Adjust With', 'a Fingertip'],
    headlineRange: [0.47, 0.66],
    copyLines: ['Simple, intuitive', 'control for', 'every setting.'],
    copyFlat: 'Simple, intuitive control for every setting.',
    copyRange: [0.48, 0.65],
    enterRate: 1.05,
  },
  {
    id: 'sec-4',
    headingTag: 'h2',
    headlineLines: ['Clarity at', 'the Centre'],
    headlineRange: [0.72, 0.91],
    copyLines: ['A precision core', 'that keeps', 'every detail real.'],
    copyFlat: 'A precision core that keeps every detail real.',
    copyRange: [0.73, 0.9],
    enterRate: 1.05,
  },
];

export type LabelId =
  | 'pearl'
  | 'wire'
  | 'volume'
  | 'mode'
  | 'link'
  | 'core'
  | 'chip';

export interface LabelSpec {
  id: LabelId;
  defaultText: string;
  range: [number, number];
  desktop: { x: number; y: number; side: 'left' | 'right' };
  mobile: { x: number; y: number; side: 'left' | 'right' };
  interactive?: 'volume' | 'mode' | 'link';
  hoverTilt?: [number, number];
}

export const LABELS: ReadonlyArray<LabelSpec> = [
  {
    id: 'pearl',
    defaultText: 'PEARL CERAMIC',
    range: [0.275, 0.345],
    desktop: { x: -330, y: -262, side: 'right' },
    mobile: { x: 18, y: -238, side: 'right' },
  },
  {
    id: 'wire',
    defaultText: 'LIGHT SOUND WIRE',
    range: [0.282, 0.345],
    desktop: { x: 118, y: 262, side: 'left' },
    mobile: { x: -62, y: 176, side: 'left' },
  },
  {
    id: 'volume',
    defaultText: 'VOLUME',
    range: [0.525, 0.6],
    desktop: { x: -330, y: -198, side: 'right' },
    mobile: { x: -140, y: -176, side: 'right' },
    interactive: 'volume',
    hoverTilt: [0.12, -0.34],
  },
  {
    id: 'mode',
    defaultText: 'ROOM MODE',
    range: [0.532, 0.6],
    desktop: { x: -292, y: -18, side: 'right' },
    mobile: { x: -140, y: -44, side: 'right' },
    interactive: 'mode',
    hoverTilt: [0, -0.42],
  },
  {
    id: 'link',
    defaultText: 'PHONE LINK',
    range: [0.54, 0.6],
    desktop: { x: -210, y: 168, side: 'right' },
    mobile: { x: -140, y: 92, side: 'right' },
    interactive: 'link',
    hoverTilt: [-0.12, -0.34],
  },
  {
    id: 'core',
    defaultText: 'CLARITY CORE',
    range: [0.79, 0.855],
    desktop: { x: -150, y: -150, side: 'right' },
    mobile: { x: -74, y: -218, side: 'right' },
  },
  {
    id: 'chip',
    defaultText: 'SOUND CHIP',
    range: [0.797, 0.855],
    desktop: { x: 440, y: 130, side: 'left' },
    mobile: { x: 36, y: 212, side: 'left' },
  },
];

export const SPECS_ROWS: ReadonlyArray<{ term: string; value: string }> = [
  { term: 'Shell', value: 'Pearl ceramic' },
  { term: 'Seam', value: 'Champagne steel' },
  { term: 'Weight', value: '2.4 g each' },
  { term: 'Battery', value: '26 h, 4 more in the case' },
  { term: 'Water', value: 'Rain and sweat proof' },
  { term: 'Phone', value: 'iOS and Android' },
];

export const ASK_QUESTIONS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: 'Will people notice them?',
    a: 'Very little. The ceramic body sits behind the ear and the slim wire takes on the colour of your skin.',
  },
  {
    q: 'How long does a charge last?',
    a: 'About 26 hours. The case holds four more full charges, so a week away needs no cable.',
  },
  {
    q: 'Can I take calls with them?',
    a: 'Yes. Tap the lower touch point once and calls and music go straight to both ears.',
  },
];

// Monotone splines for the scroll choreography
export const CHOREO = {
  // Case motion
  caseBack: new MonotoneSpline([
    { p: 0, v: 0 },
    { p: 0.12, v: 2.9 },
  ]),
  caseDown: new MonotoneSpline([
    { p: 0.06, v: 0 },
    { p: 0.12, v: -1.6 },
    { p: 0.23, v: -13 },
  ]),
  caseRoll: new MonotoneSpline([
    { p: 0.1, v: 0 },
    { p: 0.22, v: 0.35 },
  ]),

  // Common spin (radians)
  pairSpin: new MonotoneSpline([
    { p: 0.095, v: 0 },
    { p: 0.3, v: Math.PI * 2 },
    { p: 0.58, v: Math.PI * 2 },
    { p: 0.82, v: Math.PI * 2 + 0.5 },
    { p: 1.0, v: Math.PI * 2 },
  ]),

  // Outward face turn (0.36 rad max)
  faceOut: new MonotoneSpline([
    { p: 0.2, v: 0 },
    { p: 0.3, v: 0.36 },
    { p: 0.56, v: 0.36 },
    { p: 0.68, v: 0.036 },
    { p: 0.82, v: 0 },
  ]),

  // Soft focus blur for Aid B
  aidBBlur: new MonotoneSpline([
    { p: 0.44, v: 0 },
    { p: 0.53, v: 1 },
    { p: 0.6, v: 1 },
    { p: 0.68, v: 0 },
  ]),

  // Opening amount for Aid A
  openAmount: new MonotoneSpline([
    { p: 0.66, v: 0 },
    { p: 0.8, v: 1 },
    { p: 0.85, v: 1 },
    { p: 0.94, v: 0 },
  ]),

  // Wire fade in close-up (1 = visible, 0 = hidden)
  wireAlpha: new MonotoneSpline([
    { p: 0.672, v: 1 },
    { p: 0.715, v: 0 },
    { p: 0.875, v: 0 },
    { p: 0.92, v: 1 },
  ]),

  // Pivot moves to the cut
  pivotCut: new MonotoneSpline([
    { p: 0.58, v: 0 },
    { p: 0.82, v: 1 },
    { p: 0.96, v: 0 },
  ]),

  // Desktop curves
  desktop: {
    orbitR: new MonotoneSpline([
      { p: 0.08, v: 2.1 },
      { p: 0.2, v: 2.6 },
      { p: 0.3, v: 2.72 },
      { p: 0.56, v: 1.6 },
      { p: 0.82, v: 2.2 },
    ]),
    aX: new MonotoneSpline([
      { p: 0.1, v: 0 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: 0.65 },
      { p: 0.82, v: 2.0 },
    ]),
    aY: new MonotoneSpline([
      { p: 0.1, v: 0.3 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: 0.1 },
      { p: 0.82, v: 0.15 },
    ]),
    aScale: new MonotoneSpline([
      { p: 0.1, v: 0.86 },
      { p: 0.3, v: 0.98 },
      { p: 0.56, v: 1.42 },
      { p: 0.82, v: 2.22 },
      { p: 0.95, v: 0.8 },
      { p: 1.0, v: 0.58 },
    ]),
    aRoll: new MonotoneSpline([
      { p: 0.08, v: -0.18 },
      { p: 0.19, v: 0.12 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: 0.66 },
      { p: 0.82, v: 2.42 },
      { p: 0.98, v: 0 },
    ]),
    aTurn: new MonotoneSpline([
      { p: 0.58, v: 0 },
      { p: 0.82, v: Math.PI },
    ]),

    bX: new MonotoneSpline([
      { p: 0.1, v: 0 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: 0.75 },
      { p: 0.71, v: 12 },
      { p: 0.87, v: 12 },
      { p: 1.0, v: 0 },
    ]),
    bY: new MonotoneSpline([
      { p: 0.1, v: -0.3 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: 0.35 },
      { p: 0.72, v: 0.7 },
      { p: 0.86, v: -0.3 },
    ]),
    bZ: new MonotoneSpline([
      { p: 0.3, v: 0 },
      { p: 0.56, v: -3 },
      { p: 0.72, v: -3 },
      { p: 0.86, v: 0 },
    ]),
    bScale: new MonotoneSpline([
      { p: 0.1, v: 0.86 },
      { p: 0.3, v: 0.98 },
      { p: 0.56, v: 0.8 },
      { p: 0.86, v: 0.9 },
      { p: 1.0, v: 0.58 },
    ]),
    bRoll: new MonotoneSpline([
      { p: 0.08, v: 0.18 },
      { p: 0.19, v: -0.12 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: -0.03 },
      { p: 0.72, v: 0.3 },
      { p: 0.86, v: 0.4 },
      { p: 0.98, v: 0 },
    ]),
    bTurn: new MonotoneSpline([
      { p: 0.75, v: 0 },
      { p: 0.82, v: Math.PI },
    ]),
  },

  // Mobile portrait curves
  mobile: {
    orbitR: new MonotoneSpline([
      { p: 0.08, v: 1.1 },
      { p: 0.19, v: 1.7 },
      { p: 0.3, v: 1.02 },
      { p: 0.56, v: 0.9 },
      { p: 0.82, v: 1.2 },
    ]),
    aX: new MonotoneSpline([
      { p: 0.1, v: 0 },
      { p: 0.3, v: -0.75 },
      { p: 0.56, v: 1.25 },
      { p: 0.82, v: 0.5 },
    ]),
    aY: new MonotoneSpline([
      { p: 0.1, v: 0.55 },
      { p: 0.18, v: 0.95 },
      { p: 0.3, v: 1.2 },
      { p: 0.56, v: 0 },
      { p: 0.82, v: 0.05 },
    ]),
    aScale: new MonotoneSpline([
      { p: 0.1, v: 0.74 },
      { p: 0.3, v: 0.73 },
      { p: 0.56, v: 1.14 },
      { p: 0.82, v: 1.5 },
      { p: 0.95, v: 0.75 },
      { p: 1.0, v: 0.58 },
    ]),
    aRoll: new MonotoneSpline([
      { p: 0.08, v: -0.18 },
      { p: 0.19, v: 0.12 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: 0.56 },
      { p: 0.82, v: 2.02 },
      { p: 0.98, v: 0 },
    ]),
    aTurn: new MonotoneSpline([
      { p: 0.58, v: 0 },
      { p: 0.82, v: Math.PI },
    ]),

    bX: new MonotoneSpline([
      { p: 0.1, v: 0 },
      { p: 0.3, v: 0.75 },
      { p: 0.56, v: 1.0 },
      { p: 0.71, v: 8 },
      { p: 0.87, v: 8 },
      { p: 1.0, v: 0 },
    ]),
    bY: new MonotoneSpline([
      { p: 0.1, v: -0.45 },
      { p: 0.18, v: -1.1 },
      { p: 0.3, v: -1.4 },
      { p: 0.56, v: 1.1 },
      { p: 0.72, v: 1.3 },
      { p: 0.86, v: -0.6 },
    ]),
    bZ: new MonotoneSpline([
      { p: 0.3, v: 0 },
      { p: 0.56, v: -3 },
      { p: 0.72, v: -3 },
      { p: 0.86, v: 0 },
    ]),
    bScale: new MonotoneSpline([
      { p: 0.1, v: 0.74 },
      { p: 0.3, v: 0.73 },
      { p: 0.56, v: 0.68 },
      { p: 0.86, v: 0.75 },
      { p: 1.0, v: 0.58 },
    ]),
    bRoll: new MonotoneSpline([
      { p: 0.08, v: 0.18 },
      { p: 0.19, v: -0.12 },
      { p: 0.3, v: 0 },
      { p: 0.56, v: -0.03 },
      { p: 0.72, v: 0.3 },
      { p: 0.86, v: 0.4 },
      { p: 0.98, v: 0 },
    ]),
    bTurn: new MonotoneSpline([
      { p: 0.75, v: 0 },
      { p: 0.82, v: Math.PI },
    ]),
  },
} as const;
