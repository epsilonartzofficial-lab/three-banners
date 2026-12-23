// The door to the toolkit, and all of it that the live game ever sees. The panel, the rules and the file from outside are
// fetched only in development, and only with the switch 'toolkit' on. Until then, and without them, every question here is
// answered with no: no key, no entry in the menu, no command, and the numbers are the usual ones.
import { on, channel, onSwitch } from '../features.js';

let desk = null, coming = null, battle = null;
const PATIENCE = 5000;                             // no battle waits longer for it. What comes later joins the one that runs
export const toolkit = {
  /** Resolves when it is there, or when there is nothing to wait for. Whatever goes wrong with it, the battle begins. */
  load() {
    if (channel() === 'production' || !on('toolkit')) return Promise.resolve();
    coming ||= import('./toolkit-desk.js').then(m => { m.desk.open(); desk = m.desk; if (battle) desk.begin(battle); }).catch(e => { desk = coming = null; console.warn('The toolkit stays away', e); });
    let late; return Promise.race([coming, new Promise(go => { late = setTimeout(go, PATIENCE); })]).finally(() => clearTimeout(late));
  },
  get ready() { return !!desk?.ready; },
  /** For createGame: may the numbers of the battle that is about to begin be changed? */
  get book() { return desk?.book || null; },
  begin(sim) { battle = sim; desk?.begin(sim); }, end() { battle = null; desk?.end(); },
  /** The numbers of a battle that was put away have to be in force before its units are taken out again, see carry.js. */
  prepare(own) { desk?.prepare(own); },
  panel: hud => desk?.panelFor(hud) || null,
  show() { desk?.show(); },
  /** What the end of a battle says about it, or ''. */
  get words() { return desk?.words || ''; },
};
onSwitch(f => { if (f.id === 'toolkit') toolkit.load(); });
