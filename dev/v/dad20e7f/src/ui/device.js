// Which hands are playing: fingers on glass, or a mouse and keyboard. Every text that says how to do something asks here,
// so a phone never reads about keys and a computer never reads about fingers. A laptop with a touch screen follows
// whatever was used last. Settings can fix the answer (settings.guide).
//
//   isTouch() -> bool    say(forTouch, forComputer) -> the right one    here({ touch, tablet, computer }) -> the same for words from src/data, tablet only where it differs    onDevice(fn) -> stop()    setGuide('auto'|'phone'|'computer')
const ask = q => { try { return matchMedia(q).matches; } catch { return false; } };
const heard = new Set();
let seen = ask('(pointer: coarse)'), fixed = null, last = null;

export const isTouch = () => fixed ?? seen;
export const say = (forTouch, forComputer) => (isTouch() ? forTouch : forComputer);
export const here = x => (x?.touch ? say('tablet' in x && !isSmall() ? x.tablet : x.touch, x.computer) : x);
/** The layout of a phone, upright or on its side. Anything larger, a tablet too, has the panels of a computer. */
export const isSmall = () => innerWidth < 600 || innerHeight < 480;
/** Was it a finger that touched last, whatever the settings say? A long press sends the event of a right click on Android and Windows. */
export const byFinger = () => seen;
export function onDevice(fn) { heard.add(fn); return () => heard.delete(fn); }
export function setGuide(guide) { fixed = guide === 'phone' ? true : guide === 'computer' ? false : null; tell(); }
/** Opened from the home screen, without the browser around it. */
export const isInstalled = () => !!navigator.standalone || ask('(display-mode: standalone)') || ask('(display-mode: fullscreen)');
export const isApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function tell() {
  const is = isTouch(); if (is === last) return; last = is;
  document.documentElement.dataset.hands = is ? 'touch' : 'mouse';
  for (const fn of heard) { try { fn(is); } catch (e) { console.error(e); } }
}
const saw = touch => { if (seen !== touch) { seen = touch; tell(); } };
addEventListener('pointerdown', e => saw(e.pointerType === 'touch'), true);
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) saw(false); }, { capture: true, passive: true });
tell();
