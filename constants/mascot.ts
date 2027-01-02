// Centralized Pixar 3D mascot expression pack ("Milo")
// Swap or revert artwork in one place without touching screens.

export const MASCOT_NAME = 'Milo';

export const MASCOT_IMAGES = {
  wave: require('../assets/avatars/monkey_pixar_3d.png'),
  thinking: require('../assets/avatars/monkey_pixar_thinking.png'),
  celebrate: require('../assets/avatars/monkey_pixar_celebrate.png'),
  reading: require('../assets/avatars/monkey_pixar_reading.png'),
} as const;

export type MascotMood = keyof typeof MASCOT_IMAGES;
