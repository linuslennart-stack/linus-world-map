// Split-flap departure board ("Fallblattanzeige") for the title.
import { reduceMotion, sleep } from './util.js';

const POOL = 'ABCDEFGHIJKLMNOPRSTUVWXYZ0123456789';
const pick = () => POOL[Math.floor(Math.random() * POOL.length)];

export class Board {
  constructor(el, rows) {
    this.el = el;
    this.cells = [];
    this.busy = false;
    el.textContent = '';
    for (const text of rows) {
      const row = document.createElement('span');
      row.className = 'row';
      row.setAttribute('aria-hidden', 'true');
      for (const ch of text) {
        const c = document.createElement('span');
        c.className = 'cell' + (ch === ' ' ? ' blank' : '');
        c.innerHTML = '<span class="half up"><i></i></span><span class="half dn"><i></i></span><span class="leaf up"><i></i></span><span class="leaf dn"><i></i></span>';
        row.append(c);
        const [hu, hd, lu, ld] = c.children;
        this.cells.push({ hu: hu.firstChild, hd: hd.firstChild, lu, ld, luI: lu.firstChild, ldI: ld.firstChild, cur: ' ', target: ch });
      }
      el.append(row);
    }
    el.addEventListener('click', () => this.play({ fromCurrent: true }));
  }

  set(cell, ch) {
    cell.cur = ch;
    cell.hu.textContent = ch;
    cell.hd.textContent = ch;
  }

  async flip(cell, next, dur) {
    const cur = cell.cur;
    cell.hu.textContent = next;          // static top already shows the next sign
    cell.luI.textContent = cur;          // falling leaf: old sign, top half
    cell.ldI.textContent = next;         // rising leaf: new sign, bottom half
    cell.lu.style.visibility = 'visible';
    const a = cell.lu.animate(
      [{ transform: 'rotateX(0deg)', filter: 'brightness(1)' }, { transform: 'rotateX(-90deg)', filter: 'brightness(.45)' }],
      { duration: dur * 0.5, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
    await a.finished;
    cell.lu.style.visibility = 'hidden';
    cell.ld.style.visibility = 'visible';
    const b = cell.ld.animate(
      [{ transform: 'rotateX(90deg)', filter: 'brightness(1.6)' }, { transform: 'rotateX(0deg)', filter: 'brightness(1)' }],
      { duration: dur * 0.5, easing: 'cubic-bezier(.2,.6,.3,1.25)', fill: 'forwards' });
    await b.finished;
    cell.hd.textContent = next;
    cell.cur = next;
    cell.ld.style.visibility = 'hidden';
    a.cancel();
    b.cancel();
  }

  async play({ fromCurrent = false } = {}) {
    if (this.busy) return;
    this.busy = true;
    if (reduceMotion()) {
      this.cells.forEach((c) => this.set(c, c.target));
      this.busy = false;
      return;
    }
    if (!fromCurrent) this.cells.forEach((c) => this.set(c, ' '));
    await Promise.all(this.cells.map(async (cell, i) => {
      if (cell.target === ' ') return;
      await sleep(140 + i * 60);
      const n = 4 + Math.floor(Math.random() * 5) + Math.floor(i * 0.55);
      for (let k = 0; k < n; k++) await this.flip(cell, pick(), 86);
      await this.flip(cell, cell.target, 150);
    }));
    this.busy = false;
  }
}
