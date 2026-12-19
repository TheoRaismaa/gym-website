import { useEffect } from 'react';

/** Less than this is the browser's own bars coming and going, not a keyboard. */
const KEYBOARD = 150;

const TYPED_IN = 'input:not([type=checkbox], [type=radio]), textarea';

/**
 * Phones lay the keyboard over the page instead of making room for it, and then move the page to show
 * the field. Here the app and its panels shrink to the part that is still visible, so the field stays in sight.
 * The sizes are used in styles.css.
 */
export function useKeyboardRoom() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    let width = 0;
    let full = 0;

    const place = () => {
      if (!matchMedia('(max-width: 899px)').matches || view.scale !== 1) {
        delete root.dataset.keyboard;
        return;
      }
      // Only a field that is typed in opens the keyboard. Until then, this is the height without one.
      const typing = !!document.activeElement?.matches(TYPED_IN);
      full = typing && view.width === width ? Math.max(full, view.height) : view.height;
      width = view.width;
      // iPhones move the whole page for the keyboard, and can leave it there.
      window.scrollTo(0, 0);
      if (full - view.height > KEYBOARD) {
        root.style.setProperty('--view-height', `${view.height}px`);
        root.style.setProperty('--view-top', `${view.offsetTop}px`);
        root.dataset.keyboard = 'open';
      } else {
        delete root.dataset.keyboard;
      }
    };

    const reveal = () => {
      const field = document.activeElement;
      if (!root.dataset.keyboard || !field?.matches(TYPED_IN)) return;
      const area = field.closest('dialog, main');
      if (!area) return;
      const box = (field.closest('label') ?? field).getBoundingClientRect();
      const visible = area.getBoundingClientRect();
      const above = box.top - visible.top - 12;
      const below = box.bottom - visible.bottom + 12;
      // With a field taller than the space, its top matters most.
      if (above < 0) area.scrollTop += above;
      else if (below > 0) area.scrollTop += Math.min(below, above);
    };

    const resized = () => { place(); reveal(); };
    // Going to the next field doesn't resize anything, because the keyboard is already open.
    const focused = () => requestAnimationFrame(reveal);
    place();
    view.addEventListener('resize', resized);
    view.addEventListener('scroll', place);
    document.addEventListener('focusin', focused);
    return () => {
      view.removeEventListener('resize', resized);
      view.removeEventListener('scroll', place);
      document.removeEventListener('focusin', focused);
      delete root.dataset.keyboard;
    };
  }, []);
}
