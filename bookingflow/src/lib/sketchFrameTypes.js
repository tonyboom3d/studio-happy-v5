export const SKETCH_FRAME_TYPES = [
  'square',
  'rectangleLandscape',
  'rectanglePortrait',
  'circle',
  'custom',
];

export const SKETCH_FRAME_LABELS = {
  square: 'ריבוע',
  rectangleLandscape: 'מלבן-רוחב',
  rectanglePortrait: 'מלבן-אורך',
  circle: 'עיגול',
  custom: 'צורנית',
  rectangle: 'מלבן',
};

export function isSketchFrameType(value) {
  return SKETCH_FRAME_TYPES.includes(value) || value === 'rectangle';
}

export function sketchFrameLabel(value) {
  return SKETCH_FRAME_LABELS[value] || '';
}
