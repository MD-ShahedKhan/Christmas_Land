/** Three children in the snow. They chase each other, have a snowball fight, run off to the city, and come back. */
const SHEET = { width: 128, height: 168, columns: 8, rows: 6 }; // each child has five running views and a throw
const TALL = 1.402; // metres of scene in one cell of the sheet
const FEET = 0.949; // where the feet are in a cell, from the top
const STRIDE = 5.2; // how far the legs swing for each metre

const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The way to the city: the path drawn by art/scene.metal, with a step to the right to get past the chapel. */
function path(z) {
  const t = Math.max(z - 6, 0);
  return 0.3 - 1.5 * Math.sin(t * 0.07) * smooth(0, 14, t) + 0.00045 * t * t + 1.1 * smooth(12, 20, z) * (1 - smooth(28, 40, z));
}

const sheet = new Image();
sheet.src = "img/children.webp";

let mode = "chase", until = 9;
let clock = 0;
let balls = [], puffs = [];
const children = [0, 1, 2].map((id) => ({ id, x: id - 1.2, z: 5 + (id % 2), heading: 0, stride: id * 2, throwing: -1, wait: 0, lane: (id - 1) * 0.42 }));

function steer(child, x, z, speed, dt) {
  const want = Math.atan2(z - child.z, x - child.x);
  const off = Math.atan2(Math.sin(want - child.heading), Math.cos(want - child.heading));
  child.heading += Math.max(-6 * dt, Math.min(6 * dt, off));
  child.x += Math.cos(child.heading) * speed * dt;
  child.z += Math.sin(child.heading) * speed * dt;
  child.stride += speed * dt * STRIDE;
}

function throwAt(child, other) {
  const time = 0.75;
  balls.push({ x: child.x, z: child.z, y: 0.95, vx: (other.x - child.x) / time, vz: (other.z - child.z) / time, vy: 0.5 * 9.8 * time - 0.25 / time, left: time });
}

function enter(next, seconds) {
  mode = next;
  until = clock + seconds;
  for (const child of children) { child.throwing = -1; child.wait = rnd(0.2, 1.4); }
}

function move(dt, play) {
  clock += dt;
  if (mode === "chase") {
    for (const child of children) {
      const a = clock * 1.55 + (child.id * 2 * Math.PI) / 3 + 0.6;
      steer(child, play.x + Math.cos(a) * play.size * 1.15, 5.4 + Math.sin(a) * 1.25, 2.1, dt);
    }
    if (clock > until) enter("fight", 10);
  } else if (mode === "fight") {
    for (const child of children) {
      const [x, z] = play.spots[child.id], other = children[child.id === 1 ? 2 * Math.round(Math.random()) : 1];
      if (child.throwing < 0 && Math.hypot(x - child.x, z - child.z) > 0.16) { steer(child, x, z, 1.9, dt); continue; }
      if (child.throwing < 0) {
        child.heading = other.x > child.x ? 0 : Math.PI;
        child.wait -= dt;
        if (child.wait <= 0) { child.throwing = 0; child.target = other; child.thrown = false; }
      } else {
        child.throwing += dt / 0.8;
        if (child.throwing > 0.55 && !child.thrown) { child.thrown = true; throwAt(child, child.target); }
        if (child.throwing >= 1) { child.throwing = -1; child.wait = rnd(0.5, 1.7); }
      }
    }
    if (clock > until) enter("leave", 40);
  } else if (mode === "leave") {
    for (const child of children) steer(child, path(child.z + 1.6) + child.lane, child.z + 1.6, 3.7 - child.id * 0.22, dt);
    if (children.every((child) => child.z > 62)) enter("away", 2.5);
  } else if (mode === "away") {
    if (clock > until) {
      for (const child of children) { child.z = 44 + child.id * 1.8; child.x = path(child.z) + child.lane; child.heading = -Math.PI / 2; }
      enter("back", 40);
    }
  } else {
    for (const child of children) {
      if (child.z > 7) steer(child, path(child.z - 1.6) + child.lane, child.z - 1.6, 3.6 - child.id * 0.15, dt);
      else steer(child, play.x + child.lane, 5, 1.8, dt);
    }
    if (children.every((child) => child.z < 7.2)) enter("chase", 9);
  }

  balls = balls.filter((ball) => {
    ball.x += ball.vx * dt; ball.z += ball.vz * dt; ball.y += ball.vy * dt; ball.vy -= 9.8 * dt; ball.left -= dt;
    if (ball.left > 0) return true;
    for (let i = 0; i < 12; i++) puffs.push({ x: ball.x, z: ball.z, y: ball.y, vx: rnd(-1.1, 1.1), vy: rnd(0, 1.8), life: 1 });
    return false;
  });
  puffs = puffs.filter((puff) => {
    puff.x += puff.vx * dt; puff.y += puff.vy * dt; puff.vy -= 5 * dt; puff.life -= dt * 1.9;
    return puff.life > 0;
  });
}

/** Moves the children on by `dt` seconds and draws them. pen draws in pixels; size is the picture's size on screen. */
export function drawChildren(pen, dt, layout, size) {
  for (let left = Math.min(dt, 0.4); left > 0; left -= 0.05) move(Math.min(left, 0.05), layout.play);
  if (!sheet.complete || !sheet.naturalWidth) return;
  const at = (x, y, z) => {
    const d = z - layout.back;
    return [(0.5 + (x * layout.lens) / d / layout.aspect) * size.width, (layout.horizon - ((y - layout.eye) * layout.lens) / d) * size.height, (layout.lens / d) * size.height];
  };

  if (mode !== "away") for (const child of [...children].sort((a, b) => b.z - a.z)) {
    const [x, y, metre] = at(child.x, 0, child.z);
    const seen = 1 - smooth(46, 61, child.z);
    if (seen <= 0) continue;
    const c = Math.cos(child.heading), s = Math.sin(child.heading), throwing = child.throwing >= 0;
    const view = throwing ? 5 : Math.round((Math.atan2(s, Math.abs(c)) * 180 / Math.PI + 90) / 45);
    const standing = mode === "fight" && !throwing && child.wait > 0 && Math.hypot(layout.play.spots[child.id][0] - child.x, layout.play.spots[child.id][1] - child.z) <= 0.16;
    const row = child.id * SHEET.rows + (standing ? 5 : view);
    const turns = ((child.stride / (2 * Math.PI)) % 1 + 1) % 1;
    const column = throwing ? Math.min(7, Math.floor(child.throwing * 8)) : standing ? 7 : Math.floor(turns * 8);

    pen.globalAlpha = seen * 0.42;
    pen.save();
    pen.translate(x - metre * 0.16, y + metre * 0.03);
    pen.scale(metre * 0.52, metre * 0.11);
    const shade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, "rgba(14,18,28,1)");
    shade.addColorStop(1, "rgba(14,18,28,0)");
    pen.fillStyle = shade;
    pen.fillRect(-1, -1, 2, 2);
    pen.restore();

    pen.globalAlpha = seen;
    pen.save();
    pen.translate(x, y);
    if (c < -0.05) pen.scale(-1, 1);
    const h = TALL * metre, w = (h * SHEET.width) / SHEET.height;
    pen.drawImage(sheet, column * SHEET.width, row * SHEET.height, SHEET.width, SHEET.height, -w / 2, -h * FEET, w, h);
    pen.restore();
  }

  pen.fillStyle = "#eef3f8";
  for (const ball of balls) {
    const [x, y, metre] = at(ball.x, ball.y, ball.z);
    pen.globalAlpha = 1;
    pen.beginPath(); pen.arc(x, y, Math.max(1.4, metre * 0.045), 0, 6.3); pen.fill();
  }
  for (const puff of puffs) {
    const [x, y, metre] = at(puff.x, puff.y, puff.z);
    pen.globalAlpha = puff.life * 0.85;
    pen.beginPath(); pen.arc(x, y, Math.max(0.8, metre * 0.022), 0, 6.3); pen.fill();
  }
  pen.globalAlpha = 1;
}
