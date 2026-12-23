const $ = id => document.getElementById(id);
if (!window.THREE) {
  $('info').textContent = 'Library 3D gagal dimuat. Cek koneksi internet, lalu muat ulang halaman.';
  $('play').hidden = true;
} else start();

function start() {
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x050816, 60, 140);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 300);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.setClearColor(0x050816);
document.body.prepend(renderer.domElement);
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize); resize();

scene.add(new THREE.AmbientLight(0x8899bb, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 0.9);
sun.position.set(5, 10, 7); scene.add(sun);

const mat = (color, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, flatShading: true }, extra));

// Pesawat (hidung menghadap -z)
const ship = new THREE.Group();
const body = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 8), mat(0xdfe6ff));
body.rotation.x = -Math.PI / 2; ship.add(body);
const wing = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 0.7), mat(0x3b6cff));
wing.position.z = 0.6; ship.add(wing);
const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.5), mat(0xff4d6d));
fin.position.set(0, 0.45, 0.85); ship.add(fin);
const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 8), new THREE.MeshBasicMaterial({ color: 0xffa629 }));
flame.rotation.x = Math.PI / 2; flame.position.z = 1.6; ship.add(flame);
scene.add(ship);

// Titik bidik
const aim = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 24), new THREE.MeshBasicMaterial({ color: 0x3ee6ff, side: THREE.DoubleSide }));
scene.add(aim);

// Bintang
const starPos = [];
for (let i = 0; i < 400; i++) starPos.push((Math.random() - .5) * 160, (Math.random() - .5) * 100, -Math.random() * 160 + 20);
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.25, fog: false }));
scene.add(stars);

const rockGeo = new THREE.DodecahedronGeometry(1, 0);
const rockMat = mat(0x8b6b55), bigMat = mat(0x9a4f3f);
const laserGeo = new THREE.BoxGeometry(0.1, 0.1, 1.8);
const laserMat = new THREE.MeshBasicMaterial({ color: 0x3ee6ff });
const bitGeo = new THREE.TetrahedronGeometry(0.22);
const bitMat = new THREE.MeshBasicMaterial({ color: 0xffb057 });

let rocks = [], lasers = [], bits = [];
const MAX_LEVEL = 50;
let level, kills, boss = null, star = null, starIn, calm, note = '', noteTime = 0;
const need = () => 5 + Math.floor(level / 10);
const starShape = new THREE.Shape();
for (let i = 0; i < 10; i++) {
  const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.45 : 1;
  starShape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
}
const starItemGeo = new THREE.ShapeGeometry(starShape);
const starItemMat = new THREE.MeshBasicMaterial({ color: 0xffd84d, side: THREE.DoubleSide });
const bossMat = mat(0x7a2f8f);
let running = false, hp, score, time, spawnIn, cooldown, hurt;
let best = 0;
try { best = +localStorage.getItem('meteorBest') || 0; } catch (e) {}

const keys = {};
let firing = false, touching = false, pointer = null;
const LIMIT_X = 8, LIMIT_Y = 4.5;

// Suara sederhana
let audio;
function beep(freq, dur, type) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, audio.currentTime);
  o.frequency.exponentialRampToValueAtTime(40, audio.currentTime + dur);
  g.gain.setValueAtTime(0.07, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + dur);
}

function hud() {
  if (score > best) { best = score; try { localStorage.setItem('meteorBest', best); } catch (e) {} }
  $('hp').textContent = 'Nyawa ' + '❤'.repeat(Math.max(hp, 0));
  $('score').textContent = 'Skor ' + score + '  |  Terbaik ' + best;
}

function say(text) { note = text; noteTime = 2; }

function status() {
  let t = 'Level ' + level + ' / ' + MAX_LEVEL;
  if (boss) t += '  |  Lord: ' + Math.ceil(boss.userData.hp / 2) + ' tembakan lagi';
  else t += '  |  Meteor ' + kills + ' / ' + need();
  if (noteTime > 0) t += '  |  ' + note;
  $('mid').textContent = t;
}

function startLevel(n) {
  level = n; kills = 0; spawnIn = 1.2;
  if (level % 5 === 0) {
    boss = new THREE.Mesh(rockGeo, bossMat);
    boss.scale.setScalar(3.5);
    boss.position.set(0, 0, -90);
    const shots = 10 + level; // level 5 = 15 tembakan, level 50 = 60
    boss.userData = { r: 3.5, hp: shots * 2, t: 0, attack: 2 }; // 1 tembakan = 2 laser
    scene.add(boss);
    say('Lord datang!');
  } else say('Level ' + level);
}

function nextLevel() {
  if (level >= MAX_LEVEL) return gameOver(true);
  startLevel(level + 1);
}

function reset() {
  [...rocks, ...lasers, ...bits].forEach(o => scene.remove(o));
  if (boss) scene.remove(boss);
  if (star) scene.remove(star);
  boss = star = null; starIn = 12; calm = 0; noteTime = 0;
  rocks = []; lasers = []; bits = [];
  hp = 3; score = 0; time = 0; spawnIn = 1; cooldown = 0; hurt = 0;
  ship.position.set(0, 0, 0); pointer = null; firing = false;
  startLevel(1);
  hud();
}

function spawn(from) {
  const big = !from && level >= 3 && Math.random() < 0.18;
  const r = big ? 1.8 : 0.7 + Math.random() * 0.5;
  const m = new THREE.Mesh(rockGeo, big ? bigMat : rockMat);
  m.scale.setScalar(r);
  if (from) m.position.copy(from);
  else m.position.set((Math.random() - .5) * 26, (Math.random() - .5) * 15, -110);
  // Meteor mengincar posisi pesawat, dengan sedikit meleset
  const target = ship.position.clone();
  target.x += (Math.random() - .5) * 5; target.y += (Math.random() - .5) * 3;
  const speed = Math.min(18 + level * 0.35, 48) * (big ? 0.75 : 1);
  m.userData = { r, hp: big ? 3 : 1, v: target.sub(m.position).normalize().multiplyScalar(speed), spin: Math.random() * 2 + 0.5 };
  scene.add(m); rocks.push(m);
}

function shoot() {
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(laserGeo, laserMat);
    l.position.set(ship.position.x + side * 0.6, ship.position.y, -0.8);
    scene.add(l); lasers.push(l);
  }
  beep(900, 0.1, 'square');
}

function explode(pos, n) {
  for (let i = 0; i < n; i++) {
    const b = new THREE.Mesh(bitGeo, bitMat);
    b.position.copy(pos);
    b.userData = { v: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(6 + Math.random() * 8), life: 0.6 };
    scene.add(b); bits.push(b);
  }
  beep(180, 0.3, 'sawtooth');
}

function useStar() {
  rocks.forEach(m => { explode(m.position, 6); scene.remove(m); });
  rocks = [];
  scene.remove(star); star = null;
  calm = 2; // selama 2 detik tidak ada meteor
  say('★ Meteor disapu!');
}

function updateItems(dt) {
  calm = Math.max(0, calm - dt);
  noteTime = Math.max(0, noteTime - dt);
  if (!star) {
    if ((starIn -= dt) > 0) return;
    star = new THREE.Mesh(starItemGeo, starItemMat);
    star.position.set((Math.random() - .5) * 14, (Math.random() - .5) * 7, -70);
    scene.add(star);
    starIn = 18;
  }
  star.position.z += 16 * dt;
  star.rotation.z += 2 * dt;
  // bisa diambil dengan ditabrak atau ditembak
  const hit = star.position.distanceTo(ship.position) < 1.8 || lasers.some(l =>
    Math.hypot(l.position.x - star.position.x, l.position.y - star.position.y) < 1 && Math.abs(l.position.z - star.position.z) < 2);
  if (hit) useStar();
  else if (star.position.z > 12) { scene.remove(star); star = null; }
}

function updateBoss(dt) {
  const u = boss.userData, p = boss.position;
  u.t += dt;
  p.z = Math.min(-32, p.z + 30 * dt);
  p.x = Math.sin(u.t * 0.7) * 6; p.y = Math.sin(u.t * 1.1) * 2.5;
  boss.rotation.x += dt; boss.rotation.y += dt * 0.6;
  if (p.z >= -32 && calm <= 0 && (u.attack -= dt) <= 0) {
    spawn(p);
    u.attack = Math.max(0.6, 1.6 - level * 0.01);
  }
}

function hitBoss(l, oldZ) {
  if (!boss) return false;
  const u = boss.userData, p = boss.position;
  const z = THREE.MathUtils.clamp(p.z, l.position.z - 0.9, oldZ + 0.9);
  if (Math.hypot(l.position.x - p.x, l.position.y - p.y, z - p.z) >= u.r) return false;
  if (--u.hp <= 0) {
    explode(p, 40);
    score += 100 + level * 5;
    scene.remove(boss); boss = null;
    hp = Math.min(3, hp + 1); // hadiah: 1 nyawa
    hud(); nextLevel();
  }
  return true;
}

function gameOver(won) {
  running = false;
  hud();
  $('title').textContent = won ? 'KAMU MENANG!' : 'GAME OVER';
  $('info').textContent = 'Skor kamu: ' + score + ' | Skor terbaik: ' + best;
  $('play').textContent = 'Again';
  $('out').hidden = false;
  $('panel').style.display = 'flex';
}

function update(dt) {
  time += dt;
  let dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let dy = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const p = ship.position, oldX = p.x;
  if (dx || dy) { pointer = null; p.x += dx * 12 * dt; p.y += dy * 10 * dt; }
  else if (pointer) {
    const k = Math.min(1, dt * 8);
    p.x += (pointer.x - p.x) * k; p.y += (pointer.y - p.y) * k;
  }
  p.x = THREE.MathUtils.clamp(p.x, -LIMIT_X, LIMIT_X);
  p.y = THREE.MathUtils.clamp(p.y, -LIMIT_Y, LIMIT_Y);
  ship.rotation.z = THREE.MathUtils.clamp(-(p.x - oldX) / (dt || 1) * 0.05, -0.6, 0.6);
  flame.scale.y = 0.8 + Math.random() * 0.5;

  cooldown -= dt;
  if ((keys.Space || firing || touching) && cooldown <= 0) { shoot(); cooldown = 0.18; }

  updateItems(dt);
  if (boss) updateBoss(dt);
  else if (calm <= 0 && (spawnIn -= dt) <= 0) { spawn(); spawnIn = Math.max(0.35, 1.1 - level * 0.008); }

  for (let i = lasers.length - 1; i >= 0; i--) {
    const l = lasers[i], oldZ = l.position.z;
    l.position.z -= 90 * dt;
    let gone = l.position.z < -110 || hitBoss(l, oldZ);
    if (!running) return;
    for (let j = rocks.length - 1; j >= 0 && !gone; j--) {
      const m = rocks[j], u = m.userData;
      // cek seluruh lintasan laser di frame ini supaya tidak tembus
      const z = THREE.MathUtils.clamp(m.position.z, l.position.z - 0.9, oldZ + 0.9);
      if (Math.hypot(l.position.x - m.position.x, l.position.y - m.position.y, z - m.position.z) < u.r + 0.2) {
        gone = true;
        if (--u.hp <= 0) {
          explode(m.position, u.r > 1.5 ? 22 : 10);
          score += u.r > 1.5 ? 30 : 10;
          scene.remove(m); rocks.splice(j, 1); hud();
          if (!boss && ++kills >= need()) nextLevel();
          if (!running) return;
        }
      }
    }
    if (gone) { scene.remove(l); lasers.splice(i, 1); }
  }

  for (let i = rocks.length - 1; i >= 0; i--) {
    const m = rocks[i], u = m.userData;
    m.position.addScaledVector(u.v, dt);
    m.rotation.x += u.spin * dt; m.rotation.y += u.spin * dt * 0.7;
    if (m.position.distanceTo(p) < u.r + 0.7) {
      explode(m.position, 18);
      scene.remove(m); rocks.splice(i, 1);
      hp--; hurt = 0.3; hud();
      if (hp <= 0) { gameOver(); return; }
    } else if (m.position.z > 14) { scene.remove(m); rocks.splice(i, 1); }
  }
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  if (running) { update(dt); status(); }
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i];
    b.position.addScaledVector(b.userData.v, dt);
    if ((b.userData.life -= dt) <= 0) { scene.remove(b); bits.splice(i, 1); }
  }
  stars.position.z = (stars.position.z + dt * 20) % 40;
  hurt = Math.max(0, hurt - dt);
  renderer.setClearColor(hurt > 0 ? 0x4a0b16 : 0x050816);
  const s = hurt * 0.8;
  camera.position.set(ship.position.x * 0.6 + (Math.random() - .5) * s, ship.position.y * 0.6 + 2.6 + (Math.random() - .5) * s, 8);
  camera.lookAt(ship.position.x * 0.7, ship.position.y * 0.7, -10);
  aim.position.set(ship.position.x, ship.position.y, -18);
  renderer.render(scene, camera);
}

const menu = { title: $('title').textContent, info: $('info').innerHTML };
$('out').addEventListener('click', () => {
  reset();
  $('title').textContent = menu.title;
  $('info').innerHTML = menu.info;
  $('play').textContent = 'Mulai';
  $('out').hidden = true;
});
// tampilkan error di layar supaya mudah dilaporkan
addEventListener('error', e => {
  running = false;
  $('err').textContent = 'Error: ' + e.message;
  $('panel').style.display = 'flex';
});

$('play').addEventListener('click', e => {
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (err) {}
  e.target.blur();
  $('panel').style.display = 'none';
  reset(); running = true;
});

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (running && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; firing = touching = false; });

const canvas = renderer.domElement;
let lastTouch = null;
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') firing = true;
  else { touching = true; lastTouch = { x: e.clientX, y: e.clientY }; }
});
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') {
    pointer = { x: (e.clientX / innerWidth * 2 - 1) * LIMIT_X, y: -(e.clientY / innerHeight * 2 - 1) * LIMIT_Y };
  } else if (lastTouch) {
    const base = pointer || ship.position;
    pointer = {
      x: THREE.MathUtils.clamp(base.x + (e.clientX - lastTouch.x) * 0.045, -LIMIT_X, LIMIT_X),
      y: THREE.MathUtils.clamp(base.y - (e.clientY - lastTouch.y) * 0.045, -LIMIT_Y, LIMIT_Y)
    };
    lastTouch = { x: e.clientX, y: e.clientY };
  }
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { firing = touching = false; lastTouch = null; });

reset();
requestAnimationFrame(loop);
}
