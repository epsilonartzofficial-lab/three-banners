// Listens to the page, so that no button is ever silent and nobody has to remember to call for a click.
// A press that names its own sound keeps it. One that says nothing, or only "click", gets what fits the thing pressed:
// a tab, a switch going on or off, a panel opening or closing. data-sound="page" on an element picks a sound by name,
// data-sound="none" keeps it quiet.
const PRESSED = 'button, [role=button], [role=tab], [role=switch], a[href], summary, input[type=checkbox], input[type=radio]';
const HANDS = ['pointerdown', 'pointerup', 'keydown', 'click'];

export class Ears {
  constructor(audio) {
    this.audio = audio; this.node = null; this.spoken = false; this.handAt = this.keyAt = -1e9; this.off = [];
    const on = (type, fn) => { window.addEventListener(type, fn, { capture: true, passive: true }); this.off.push(() => window.removeEventListener(type, fn, { capture: true })); };
    for (const type of HANDS) on(type, () => { this.handAt = performance.now(); });
    on('keydown', () => { this.keyAt = performance.now(); });
    on('click', e => {
      const node = e.target.closest?.(PRESSED); if (!node) return;
      this.node = node; this.spoken = false;
      setTimeout(() => {                                                          // after everybody who listens to this press had a word
        if (!this.spoken) audio.ui('click');
        const radio = node.closest('.cm-box'); if (radio && (radio.hidden || radio.classList.contains('out'))) audio.ui('comms_end');   // sent away in the middle of a word
        this.node = null;
      });
    });
    on('input', e => {
      if (e.target.type !== 'range') return;
      const { min, max, value } = e.target, at = (value - (min || 0)) / ((max || 100) - (min || 0) || 1), heard = audio.shown;
      setTimeout(() => { if (audio.shown === heard) audio.say('slide', 0, { rate: 0.74 + 0.6 * at }); });      // unless the slider played a sample of what it moves
    });
    on('change', e => { if (e.target.tagName === 'SELECT') audio.say('tab', 0); });
    on('focusin', () => { if (performance.now() - this.keyAt < 120 && frontOpen()) audio.say('hover', 0); });    // moving through a menu with the arrow keys
  }

  /** Did a hand touch anything in the last so many milliseconds? Tells the player's own doing from the mission's. */
  recent(ms) { return performance.now() - this.handAt < ms; }

  /** What a plain click on this should sound like, now that the press has done its work. */
  nameOf(node) {
    if (!node) return 'click';
    const own = node.dataset?.sound, is = a => node.getAttribute(a), role = is('role');
    if (own) return own;
    if (role === 'tab' || role === 'radio' || node.type === 'radio') return 'tab';
    if (!node.isConnected) return 'click';                                       // the page it was on is gone, and what it says is old
    if (is('aria-disabled') === 'true') return 'deny';
    if (role === 'switch') return is('aria-checked') === 'true' ? 'on' : 'off';
    if (node.type === 'checkbox') return node.checked ? 'on' : 'off';
    const open = is('aria-expanded'); if (open) return open === 'true' ? 'open' : 'close';
    if (/^close\b/i.test(is('aria-label') || node.textContent.trim())) return 'close';
    return 'click';
  }

  dispose() { for (const f of this.off) f(); }
}

/** A menu of the front end covers the battle. */
export const frontOpen = () => typeof document !== 'undefined' && document.documentElement.classList.contains('front-open');
