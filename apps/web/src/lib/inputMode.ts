/** Records how the user is working, so CSS can skip motion for keyboard actions. */
export function watchInputMode() {
  const root = document.documentElement;
  const set = (mode: 'keyboard' | 'pointer') => {
    if (root.dataset.input !== mode) root.dataset.input = mode;
  };
  addEventListener('keydown', () => set('keyboard'), true);
  addEventListener('pointerdown', () => set('pointer'), true);
}
