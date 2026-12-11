/*
 * Compatibility patch for rn-emoji-keyboard 1.7.0 + React Native 0.88.
 * React Native removed InteractionManager. The keyboard package still calls
 * InteractionManager.runAfterInteractions while rendering emoji categories.
 * requestIdleCallback is the replacement recommended by React Native.
 */
const fs = require('node:fs');
const path = require('node:path');

const target = path.join(
  __dirname,
  '..',
  'node_modules',
  'rn-emoji-keyboard',
  'src',
  'components',
  'EmojiCategory.tsx',
);

if (!fs.existsSync(target)) {
  console.warn(
    '[PladiChat] rn-emoji-keyboard patch skipped: expected source file not found. ' +
      'Check the installed package version and its published file layout.',
  );
  process.exit(0);
}

const original = fs.readFileSync(target, 'utf8');
if (!original.includes('InteractionManager.runAfterInteractions')) {
  if (original.includes('requestIdleCallback(')) {
    console.log('[PladiChat] rn-emoji-keyboard is already compatible.');
    process.exit(0);
  }
  console.warn(
    '[PladiChat] rn-emoji-keyboard patch skipped: expected legacy call not found. ' +
      'Review the package source before applying a manual patch.',
  );
  process.exit(0);
}

const patched = original.replace(
  /InteractionManager\.runAfterInteractions\(/g,
  'requestIdleCallback(',
);
fs.writeFileSync(target, patched, 'utf8');
console.log('[PladiChat] Applied React Native 0.88 emoji keyboard compatibility patch.');
