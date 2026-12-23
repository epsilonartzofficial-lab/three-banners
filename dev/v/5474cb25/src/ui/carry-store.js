// The drawer in which the browser keeps one battle: IndexedDB, only the newest. Whatever goes wrong here (a private window, a
// full disk, a record from who knows when) is no news for the player: the answer is false or null, and there is no offer.
//
//   put(record) -> true when it is really kept     read() -> { head, body } or null     mark(head) changes the label only     clear()
//   A battle on its way to a new version lies in a place of its own as well: put(record, true), and arrive(at) takes it from there.
//   Two windows share this drawer, and one that keeps its own battle in between must not swap the two.
const NAME = 'threebanners', BOX = 'battle', TRIP = 'trip', PATIENCE = 4000;
let door = null, line = Promise.resolve();

function open() {
  return (door ??= new Promise((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(BOX);
    r.onsuccess = () => { const db = r.result, shut = () => { door = null; }; db.onclose = shut; db.onversionchange = () => { db.close(); shut(); }; ok(db); };
    r.onerror = r.onblocked = () => no(r.error || new Error('blocked'));
  }).catch(e => { door = null; throw e; }));
}
/** One after the other, so that the last word is the last one written. A drawer that never answers does not hold up anybody. */
function ask(mode, work, otherwise) {
  const job = async () => {
    const db = await open();
    return new Promise((ok, no) => { const t = db.transaction(BOX, mode), got = work(t.objectStore(BOX)); t.oncomplete = () => ok(got?.result ?? got?.map?.(r => r.result) ?? true); t.onerror = t.onabort = () => no(t.error); });
  };
  const late = new Promise((_, no) => setTimeout(() => no(new Error('no answer')), PATIENCE)), done = line.then(() => Promise.race([job(), late])).catch(() => otherwise);
  line = done; return done;
}

export const store = {
  put: ({ head, body }, trip = false) => ask('readwrite', s => { if (trip) s.put({ head, body }, TRIP); s.put(body, 'body'); s.put(head, 'head'); }, false),
  mark: head => ask('readwrite', s => { const r = s.get('head'); r.onsuccess = () => { if (r.result?.at === head.at) s.put(head, 'head'); }; }, false),
  clear: () => ask('readwrite', s => { s.delete('body'); s.delete('head'); }, false),
  async arrive(at) { const [r] = await ask('readwrite', s => { const got = s.get(TRIP); s.delete(TRIP); return [got]; }, []); return r?.head?.at === at && r.body ? r : null; },
  async read() { const [head, body] = await ask('readonly', s => [s.get('head'), s.get('body')], []); return head && body && head.tick === body.tick ? { head, body } : null; },
};
