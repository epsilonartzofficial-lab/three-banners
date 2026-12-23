// The clock of the screen: which of its frames are drawn, and how many it asks for at most. There is one on the page, main.js
// shows it every animation frame, in the menus too, and world.js wants to know whether few frames are the screen's own doing.
//
//   screenClock.frame(now, fps) -> draw this one?      fps: the player's limit, 0 is none
//   screenClock.slow            the screen has never asked for more than about 40 a second, not even with nothing to draw

const ROW = 6, QUICK = 140;                 // so many frames in so many milliseconds. A late frame brings the next one too early, so one gap alone proves nothing

export class ScreenClock {
  constructor() { this.due = 0; this.seen = 0; this.quick = false; this.at = new Array(ROW).fill(-1e9); }
  get slow() { return !this.quick && this.seen > 30; }

  /**
   * The next frame has a time when it is due, whenever the last one really came: measured from the last one, a limit of 60 on a
   * screen of 75 or 90 Hz would leave out every second frame. One that comes on time sets the time anew, so a screen of 60.05 Hz never loses one.
   */
  frame(now, fps) {
    if (!this.quick) { const i = this.seen++ % ROW; this.quick = now - this.at[i] < QUICK; this.at[i] = now; }
    if (!fps) return true;
    const late = now - this.due, step = 1000 / fps; if (late < -1) return false;
    this.due = late < 1 ? now + step : Math.max(this.due + step, now - step); return true;
  }
}
export const screenClock = new ScreenClock();
