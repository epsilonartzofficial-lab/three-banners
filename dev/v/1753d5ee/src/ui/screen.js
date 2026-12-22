// Full screen, for a game that lives in a browser tab. Phones that do not offer it (iPhone) never see the switch.
export const canFull = () => !!document.fullscreenEnabled;
export const isFull = () => !!document.fullscreenElement;
export async function setFull(on) {
  try {
    if (!on) { if (isFull()) await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await navigator.keyboard?.lock?.(['Escape']);          // Esc keeps cancelling orders; holding it down still leaves full screen
  } catch { /* the browser said no: the game plays the same in the tab */ }
}
