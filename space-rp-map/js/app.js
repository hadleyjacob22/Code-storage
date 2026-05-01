/* ============================================================
   STAR COMMAND — Interactive RP Space Map
   ============================================================ */

(() => {
'use strict';

/* ---------- helpers ---------- */
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;
const hexToRgb = hex => {
  const n = parseInt(hex.replace('#',''), 16);
  return [(n>>16)&255, (n>>8)&255, n&255];
};
const rgbStr = (r,g,b,a=1) => `rgba(${r},${g},${b},${a})`;

/* ---------- DATA MODEL ---------- */
class StarMap {
  constructor() {
    this.systems = new Map();      // id -> {id,name,x,y,color,factionId,isChokepoint,planets:[{id,name}]}
    this.connections = new Set();   // "id1:id2" (sorted)
    this.factions = new Map();      // id -> {id,name,color}
    this.adminCode = 'admin';       // default code
  }

  /* --- Systems --- */
  addSystem(x, y, name) {
    const id = uid();
    const sys = { id, name: name || `SYS-${id.slice(0,4).toUpperCase()}`,
                  x, y, color: '#ffffff', factionId: null,
                  isChokepoint: false, planets: [{ id: uid(), name: 'Planet I' }] };
    this.systems.set(id, sys);
    return sys;
  }
  removeSystem(id) {
    this.systems.delete(id);
    for (const c of [...this.connections]) {
      const [a,b] = c.split(':');
      if (a === id || b === id) this.connections.delete(c);
    }
  }
  getSystem(id) { return this.systems.get(id); }

  /* --- Connections --- */
  connKey(a, b) { return a < b ? `${a}:${b}` : `${b}:${a}`; }
  addConnection(a, b) {
    if (a === b) return { ok: false, msg: 'Cannot connect a system to itself.' };
    if (this.connections.has(this.connKey(a,b))) return { ok: false, msg: 'Already connected.' };
    if (this.getConnectionCount(a) >= 4) return { ok: false, msg: `${this.getSystem(a)?.name} already has 4 connections.` };
    if (this.getConnectionCount(b) >= 4) return { ok: false, msg: `${this.getSystem(b)?.name} already has 4 connections.` };
    // chokepoint check
    const sysA = this.getSystem(a), sysB = this.getSystem(b);
    if (sysA?.isChokepoint && this.getConnectionCount(a) >= 2)
      return { ok: false, msg: `${sysA.name} is a chokepoint (max 2 links).` };
    if (sysB?.isChokepoint && this.getConnectionCount(b) >= 2)
      return { ok: false, msg: `${sysB.name} is a chokepoint (max 2 links).` };
    this.connections.add(this.connKey(a,b));
    return { ok: true };
  }
  removeConnection(a, b) { this.connections.delete(this.connKey(a,b)); }
  hasConnection(a, b) { return this.connections.has(this.connKey(a,b)); }
  getConnectionCount(id) {
    let n = 0;
    for (const c of this.connections) { const [a,b] = c.split(':'); if (a===id||b===id) n++; }
    return n;
  }
  getNeighbors(id) {
    const out = [];
    for (const c of this.connections) {
      const [a,b] = c.split(':');
      if (a === id) out.push(b);
      else if (b === id) out.push(a);
    }
    return out;
  }

  /* --- Factions --- */
  addFaction(name, color) {
    const id = uid();
    this.factions.set(id, { id, name, color });
    return id;
  }
  removeFaction(id) {
    this.factions.delete(id);
    for (const s of this.systems.values()) { if (s.factionId === id) s.factionId = null; }
  }

  /* --- Planets --- */
  addPlanet(sysId, name) {
    const sys = this.getSystem(sysId);
    if (!sys || sys.planets.length >= 5) return false;
    sys.planets.push({ id: uid(), name: name || `Planet ${['I','II','III','IV','V'][sys.planets.length]}` });
    return true;
  }
  removePlanet(sysId, planetId) {
    const sys = this.getSystem(sysId);
    if (!sys || sys.planets.length <= 1) return false;
    sys.planets = sys.planets.filter(p => p.id !== planetId);
    return true;
  }

  /* --- Validation --- */
  isConnected() {
    const ids = [...this.systems.keys()];
    if (ids.length <= 1) return true;
    const visited = new Set();
    const queue = [ids[0]];
    visited.add(ids[0]);
    while (queue.length) {
      const cur = queue.shift();
      for (const nb of this.getNeighbors(cur)) {
        if (!visited.has(nb)) { visited.add(nb); queue.push(nb); }
      }
    }
    return visited.size === ids.length;
  }

  validate() {
    const msgs = [];
    // connectivity
    if (this.systems.size > 1 && !this.isConnected())
      msgs.push({ type: 'error', text: 'Map is disconnected — some systems are unreachable.' });
    // chokepoints
    for (const s of this.systems.values()) {
      if (s.isChokepoint) {
        const cc = this.getConnectionCount(s.id);
        if (cc !== 2) msgs.push({ type: 'warn', text: `Chokepoint "${s.name}" should have exactly 2 connections (has ${cc}).` });
        if (cc === 1) msgs.push({ type: 'error', text: `Chokepoint "${s.name}" is a dead end — chokepoints cannot be dead ends.` });
      }
    }
    // max connections
    for (const s of this.systems.values()) {
      if (this.getConnectionCount(s.id) > 4)
        msgs.push({ type: 'error', text: `"${s.name}" has more than 4 connections.` });
    }
    if (msgs.length === 0) msgs.push({ type: 'ok', text: 'Map is valid.' });
    return msgs;
  }

  /* --- Serialization --- */
  toJSON() {
    return {
      systems: [...this.systems.values()],
      connections: [...this.connections],
      factions: [...this.factions.values()],
      adminCode: this.adminCode
    };
  }
  static fromJSON(data) {
    const m = new StarMap();
    if (data.systems) for (const s of data.systems) m.systems.set(s.id, s);
    if (data.connections) for (const c of data.connections) m.connections.add(c);
    if (data.factions) for (const f of data.factions) m.factions.set(f.id, f);
    if (data.adminCode) m.adminCode = data.adminCode;
    return m;
  }

  save() { localStorage.setItem('starmap', JSON.stringify(this.toJSON())); }
  static load() {
    const raw = localStorage.getItem('starmap');
    if (raw) { try { return StarMap.fromJSON(JSON.parse(raw)); } catch(e) { console.warn('Failed to load',e); } }
    return null;
  }
}

/* ---------- GENERATE SAMPLE MAP ---------- */
function generateSampleMap() {
  const m = new StarMap();
  // factions
  const f1 = m.addFaction('Terran Dominion', '#3388ff');
  const f2 = m.addFaction('Crimson Empire', '#ff4444');
  const f3 = m.addFaction('Verdant Concord', '#44cc44');

  // systems - designed with chokepoints, dead ends, varying distances
  const layout = [
    // Core cluster
    { name: 'Sol Prime',      x: 0,    y: 0,    faction: f1, planets: ['Earth','Mars','Luna'] },
    { name: 'Arcturus',       x: 180,  y: -80,  faction: f1, planets: ['Arcturus I','Arcturus II'] },
    { name: 'Vega Station',   x: -160, y: -100, faction: f1, planets: ['Vega Prime'] },

    // Chokepoint between Terran and Crimson
    { name: 'Nexus Gate',     x: 380,  y: -40,  faction: null, choke: true, planets: ['Nexus'] },

    // Crimson territory
    { name: 'Kragos',         x: 560,  y: -120, faction: f2, planets: ['Kragos Prime','Kragos Minor'] },
    { name: 'Infernus',       x: 620,  y: 60,   faction: f2, planets: ['Infernus I','Infernus II','Infernus III'] },
    { name: 'Blood Reach',    x: 760,  y: -60,  faction: f2, planets: ['Blood Prime'] },
    { name: 'Ember',          x: 800,  y: 100,  faction: f2, planets: ['Ember I'] }, // dead end

    // Southern route
    { name: 'Waypoint Delta', x: 100,  y: 200,  faction: null, planets: ['Delta I','Delta II'] },
    { name: 'Crossroads',     x: 280,  y: 250,  faction: null, planets: ['Crossroads Hub'] },

    // Chokepoint south
    { name: 'Narrow Pass',    x: 450,  y: 280,  faction: null, choke: true, planets: ['Pass Station'] },

    // Verdant territory
    { name: 'Sylvanus',       x: 200,  y: -260, faction: f3, planets: ['Sylvanus I','Sylvanus II'] },
    { name: 'Thornworld',     x: 50,   y: -320, faction: f3, planets: ['Thornworld'] },
    { name: 'Bloomhaven',     x: 350,  y: -280, faction: f3, planets: ['Bloom I','Bloom II','Bloom III'] },
    { name: 'Spore Reach',    x: 400,  y: -420, faction: f3, planets: ['Spore Prime'] }, // dead end

    // Neutral systems
    { name: 'Outpost Sigma',  x: -280, y: 60,   faction: null, planets: ['Sigma'] }, // dead end
    { name: 'Freeport',       x: -100, y: 180,  faction: null, planets: ['Freeport I','Freeport II'] },
    { name: 'Drift',          x: 580,  y: 240,  faction: null, planets: ['Drift Station'] },
  ];

  const sysIds = [];
  for (const l of layout) {
    const s = m.addSystem(l.x, l.y, l.name);
    s.factionId = l.faction;
    s.isChokepoint = !!l.choke;
    s.planets = l.planets.map(n => ({ id: uid(), name: n }));
    sysIds.push(s.id);
  }

  // connections (by index into layout)
  const links = [
    [0,1],[0,2],[0,8],[0,16],  // Sol Prime hub
    [1,3],[1,11],               // Arcturus -> Nexus Gate, Sylvanus
    [2,16],                     // Vega -> Outpost
    [3,4],[3,5],                // Nexus Gate chokepoint -> Kragos, Infernus
    [4,6],[4,13],               // Kragos -> Blood Reach, Bloomhaven
    [5,6],[5,7],                // Infernus -> Blood Reach, Ember(dead end)
    [6,17],                     // Blood Reach -> Drift
    [8,9],[8,16_1 ? 0: 16],     // Waypoint -> Crossroads, but let me fix this
    [9,10],                     // Crossroads -> Narrow Pass
    [10,17],                    // Narrow Pass -> Drift
    [11,12],[11,13],            // Sylvanus -> Thornworld, Bloomhaven
    [13,14],                    // Bloomhaven -> Spore Reach (dead end)
    [0,16],                     // already have this, let me redo
  ];

  // Let me redo the connections more carefully
  // Clear any auto-added and do manually
  const addLink = (i,j) => m.addConnection(sysIds[i], sysIds[j]);

  // Sol Prime (0): connects to Arcturus(1), Vega(2), Waypoint(8), Freeport(16)
  // Wait, index 16 is Outpost Sigma, 16 is Freeport? Let me recount.
  // 0-Sol, 1-Arcturus, 2-Vega, 3-Nexus Gate, 4-Kragos, 5-Infernus,
  // 6-Blood Reach, 7-Ember, 8-Waypoint Delta, 9-Crossroads, 10-Narrow Pass,
  // 11-Sylvanus, 12-Thornworld, 13-Bloomhaven, 14-Spore Reach, 15-Outpost Sigma,
  // 16-Freeport, 17-Drift

  addLink(0, 1);   // Sol - Arcturus
  addLink(0, 2);   // Sol - Vega
  addLink(0, 8);   // Sol - Waypoint
  addLink(2, 15);  // Vega - Outpost (dead end for Outpost)
  addLink(1, 3);   // Arcturus - Nexus Gate
  addLink(1, 11);  // Arcturus - Sylvanus
  addLink(3, 4);   // Nexus Gate - Kragos (chokepoint has 2)
  addLink(3, 5);   // Nexus Gate - Infernus... wait, chokepoint should only have 2
  // Nexus Gate is chokepoint = 2 links only. So: Arcturus - Nexus - Kragos
  // Let me redesign:
  // Nexus Gate (chokepoint): Arcturus(1) <-> Nexus(3) <-> Kragos(4) — exactly 2

  // So remove the Nexus-Infernus link and connect Infernus differently
  // Kragos(4) connects to: Nexus(3), Blood Reach(6), Infernus(5)
  // Infernus(5) connects to: Kragos(4), Ember(7)
  // Blood Reach(6): Kragos(4), Drift(17)

  // Actually let me just clear connections and redo properly:
  m.connections.clear();

  // Terran core
  m.addConnection(sysIds[0], sysIds[1]);   // Sol - Arcturus
  m.addConnection(sysIds[0], sysIds[2]);   // Sol - Vega
  m.addConnection(sysIds[0], sysIds[8]);   // Sol - Waypoint Delta
  m.addConnection(sysIds[0], sysIds[16]);  // Sol - Freeport (4 max for Sol)

  // Vega - Outpost Sigma (dead end)
  m.addConnection(sysIds[2], sysIds[15]);  // Vega - Outpost Sigma

  // Arcturus routes
  m.addConnection(sysIds[1], sysIds[3]);   // Arcturus - Nexus Gate
  m.addConnection(sysIds[1], sysIds[11]);  // Arcturus - Sylvanus

  // Nexus Gate chokepoint (exactly 2: Arcturus and Kragos)
  m.addConnection(sysIds[3], sysIds[4]);   // Nexus - Kragos

  // Crimson territory
  m.addConnection(sysIds[4], sysIds[5]);   // Kragos - Infernus
  m.addConnection(sysIds[4], sysIds[6]);   // Kragos - Blood Reach
  m.addConnection(sysIds[5], sysIds[7]);   // Infernus - Ember (dead end)
  m.addConnection(sysIds[5], sysIds[6]);   // Infernus - Blood Reach
  m.addConnection(sysIds[6], sysIds[17]);  // Blood Reach - Drift

  // Southern route
  m.addConnection(sysIds[8], sysIds[9]);   // Waypoint - Crossroads
  m.addConnection(sysIds[16], sysIds[8]);  // Freeport - Waypoint
  m.addConnection(sysIds[9], sysIds[10]);  // Crossroads - Narrow Pass

  // Narrow Pass chokepoint (exactly 2: Crossroads and Drift)
  m.addConnection(sysIds[10], sysIds[17]); // Narrow Pass - Drift

  // Verdant territory
  m.addConnection(sysIds[11], sysIds[12]); // Sylvanus - Thornworld
  m.addConnection(sysIds[11], sysIds[13]); // Sylvanus - Bloomhaven
  m.addConnection(sysIds[13], sysIds[14]); // Bloomhaven - Spore Reach (dead end)
  m.addConnection(sysIds[13], sysIds[4]);  // Bloomhaven - Kragos (inter-faction link)

  return m;
}

/* ---------- RENDERER ---------- */
class Renderer {
  constructor(canvas, app) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.app = app;
    this.cam = { x: 0, y: 0, zoom: 1 };
    this.stars = this._generateStars(600);
    this.nebulae = this._generateNebulae(5);
    this.time = 0;
    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
  }

  _generateStars(n) {
    const stars = [];
    for (let i = 0; i < n; i++) {
      stars.push({
        x: Math.random() * 4000 - 2000,
        y: Math.random() * 4000 - 2000,
        r: Math.random() * 1.5 + 0.3,
        brightness: Math.random() * 0.6 + 0.4,
        twinkleSpeed: Math.random() * 0.02 + 0.005,
        twinkleOffset: Math.random() * Math.PI * 2,
        layer: Math.random() < 0.3 ? 0.3 : Math.random() < 0.6 ? 0.6 : 1
      });
    }
    return stars;
  }

  _generateNebulae(n) {
    const nebulae = [];
    const colors = ['#1a0033','#001133','#0a1a00','#1a0a00','#000a1a'];
    for (let i = 0; i < n; i++) {
      nebulae.push({
        x: Math.random() * 3000 - 1500,
        y: Math.random() * 3000 - 1500,
        rx: Math.random() * 400 + 200,
        ry: Math.random() * 300 + 150,
        color: colors[i % colors.length],
        rotation: Math.random() * Math.PI
      });
    }
    return nebulae;
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx - this.cam.x) * this.cam.zoom + this.w / 2,
      y: (wy - this.cam.y) * this.cam.zoom + this.h / 2
    };
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.w / 2) / this.cam.zoom + this.cam.x,
      y: (sy - this.h / 2) / this.cam.zoom + this.cam.y
    };
  }

  render(map) {
    this.time += 0.016;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    // background
    this._drawBackground(ctx);

    // grid
    this._drawGrid(ctx);

    // territories
    this._drawTerritories(ctx, map);

    // connections
    this._drawConnections(ctx, map);

    // systems
    this._drawSystems(ctx, map);

    // connection-in-progress
    if (this.app.connectFrom) {
      const fromSys = map.getSystem(this.app.connectFrom);
      if (fromSys) {
        const sp = this.worldToScreen(fromSys.x, fromSys.y);
        ctx.strokeStyle = 'rgba(0,255,200,0.5)';
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(this.app.mouseX, this.app.mouseY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  _drawBackground(ctx) {
    // deep space gradient
    const bg = ctx.createRadialGradient(this.w/2, this.h/2, 0, this.w/2, this.h/2, this.w*0.8);
    bg.addColorStop(0, '#060818');
    bg.addColorStop(0.5, '#030510');
    bg.addColorStop(1, '#010208');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.w, this.h);

    // nebulae (parallax layer)
    for (const n of this.nebulae) {
      const p = this.worldToScreen(n.x * 0.5, n.y * 0.5);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(n.rotation);
      ctx.globalAlpha = 0.15;
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, n.rx * this.cam.zoom * 0.5);
      grad.addColorStop(0, n.color);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, n.rx * this.cam.zoom * 0.5, n.ry * this.cam.zoom * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // stars (parallax)
    for (const s of this.stars) {
      const px = (s.x * s.layer - this.cam.x * s.layer) * this.cam.zoom + this.w / 2;
      const py = (s.y * s.layer - this.cam.y * s.layer) * this.cam.zoom + this.h / 2;
      if (px < -10 || px > this.w+10 || py < -10 || py > this.h+10) continue;
      const twinkle = 0.5 + 0.5 * Math.sin(this.time * s.twinkleSpeed * 60 + s.twinkleOffset);
      const alpha = s.brightness * twinkle;
      ctx.fillStyle = `rgba(200,220,255,${alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawGrid(ctx) {
    const gridSize = 100;
    ctx.strokeStyle = 'rgba(0,80,130,0.08)';
    ctx.lineWidth = 0.5;

    const topLeft = this.screenToWorld(0, 0);
    const botRight = this.screenToWorld(this.w, this.h);
    const startX = Math.floor(topLeft.x / gridSize) * gridSize;
    const startY = Math.floor(topLeft.y / gridSize) * gridSize;

    ctx.beginPath();
    for (let wx = startX; wx <= botRight.x; wx += gridSize) {
      const s = this.worldToScreen(wx, 0);
      ctx.moveTo(s.x, 0);
      ctx.lineTo(s.x, this.h);
    }
    for (let wy = startY; wy <= botRight.y; wy += gridSize) {
      const s = this.worldToScreen(0, wy);
      ctx.moveTo(0, s.y);
      ctx.lineTo(this.w, s.y);
    }
    ctx.stroke();
  }

  _drawTerritories(ctx, map) {
    // For each faction with 2+ systems, draw territory
    for (const faction of map.factions.values()) {
      const factionSystems = [...map.systems.values()].filter(s => s.factionId === faction.id);
      if (factionSystems.length < 2) continue;

      const [r,g,b] = hexToRgb(faction.color);

      // For each system in the faction, draw influence area
      // The radius extends halfway to the nearest non-faction neighbor
      // (or a default if no connections)

      // First, compute territory radius for each system
      const radii = new Map();
      for (const sys of factionSystems) {
        let minDist = 300; // default max radius
        const neighbors = map.getNeighbors(sys.id);
        for (const nId of neighbors) {
          const neighbor = map.getSystem(nId);
          if (neighbor) {
            const d = dist(sys, neighbor);
            if (neighbor.factionId !== faction.id) {
              minDist = Math.min(minDist, d / 2);
            } else {
              // same faction — we'll connect them, radius still bounded
              minDist = Math.min(minDist, d * 0.6);
            }
          }
        }
        // Also check proximity to non-faction systems that aren't neighbors
        for (const other of map.systems.values()) {
          if (other.id === sys.id) continue;
          if (other.factionId === faction.id) continue;
          const d = dist(sys, other);
          minDist = Math.min(minDist, d / 2);
        }
        radii.set(sys.id, Math.max(minDist, 30));
      }

      // Draw territory blobs using offscreen approach with blur
      ctx.save();

      // Draw circles for each system
      for (const sys of factionSystems) {
        const sp = this.worldToScreen(sys.x, sys.y);
        const rad = radii.get(sys.id) * this.cam.zoom;

        // Outer glow
        const grad = ctx.createRadialGradient(sp.x, sp.y, rad * 0.2, sp.x, sp.y, rad);
        grad.addColorStop(0, rgbStr(r,g,b,0.12));
        grad.addColorStop(0.6, rgbStr(r,g,b,0.06));
        grad.addColorStop(1, rgbStr(r,g,b,0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw connecting tubes between same-faction connected systems
      for (const conn of map.connections) {
        const [aId, bId] = conn.split(':');
        const sysA = map.getSystem(aId);
        const sysB = map.getSystem(bId);
        if (!sysA || !sysB) continue;
        if (sysA.factionId !== faction.id || sysB.factionId !== faction.id) continue;

        const sp1 = this.worldToScreen(sysA.x, sysA.y);
        const sp2 = this.worldToScreen(sysB.x, sysB.y);
        const dx = sp2.x - sp1.x;
        const dy = sp2.y - sp1.y;
        const len = Math.hypot(dx, dy);
        if (len === 0) continue;
        const nx = -dy / len;
        const ny = dx / len;
        const width = Math.min(radii.get(aId), radii.get(bId)) * this.cam.zoom * 0.5;

        ctx.fillStyle = rgbStr(r,g,b,0.06);
        ctx.beginPath();
        ctx.moveTo(sp1.x + nx * width, sp1.y + ny * width);
        ctx.lineTo(sp2.x + nx * width, sp2.y + ny * width);
        ctx.lineTo(sp2.x - nx * width, sp2.y - ny * width);
        ctx.lineTo(sp1.x - nx * width, sp1.y - ny * width);
        ctx.closePath();
        ctx.fill();
      }

      // Draw territory border
      // Use convex hull of all faction system positions expanded by their radii
      if (factionSystems.length >= 2) {
        const points = [];
        const numPoints = 24;
        for (const sys of factionSystems) {
          const sp = this.worldToScreen(sys.x, sys.y);
          const rad = radii.get(sys.id) * this.cam.zoom;
          for (let i = 0; i < numPoints; i++) {
            const angle = (i / numPoints) * Math.PI * 2;
            points.push({
              x: sp.x + Math.cos(angle) * rad,
              y: sp.y + Math.sin(angle) * rad
            });
          }
        }

        const hull = this._convexHull(points);
        if (hull.length >= 3) {
          // Draw smooth border
          ctx.strokeStyle = rgbStr(r,g,b,0.3);
          ctx.lineWidth = 1.5;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          // Use catmull-rom to smooth the hull
          this._drawSmoothCurve(ctx, hull, true);
          ctx.stroke();
          ctx.setLineDash([]);

          // Fill with very subtle color
          ctx.fillStyle = rgbStr(r,g,b,0.03);
          ctx.beginPath();
          this._drawSmoothCurve(ctx, hull, true);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  _convexHull(points) {
    if (points.length < 3) return points;
    // Graham scan
    const sorted = [...points].sort((a,b) => a.y - b.y || a.x - b.x);
    const pivot = sorted[0];
    const rest = sorted.slice(1).sort((a,b) => {
      const angleA = Math.atan2(a.y - pivot.y, a.x - pivot.x);
      const angleB = Math.atan2(b.y - pivot.y, b.x - pivot.x);
      if (angleA !== angleB) return angleA - angleB;
      return dist(pivot, a) - dist(pivot, b);
    });
    const stack = [pivot];
    for (const p of rest) {
      while (stack.length > 1) {
        const a = stack[stack.length - 2];
        const b = stack[stack.length - 1];
        const cross = (b.x-a.x)*(p.y-a.y) - (b.y-a.y)*(p.x-a.x);
        if (cross <= 0) stack.pop(); else break;
      }
      stack.push(p);
    }
    return stack;
  }

  _drawSmoothCurve(ctx, pts, closed) {
    if (pts.length < 2) return;
    if (pts.length === 2) {
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      return;
    }
    const n = pts.length;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      if (!closed && i === 0) { ctx.moveTo(p1.x, p1.y); continue; }
      if (!closed && i >= n - 1) break;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
    }
    if (closed) ctx.closePath();
  }

  _drawConnections(ctx, map) {
    for (const conn of map.connections) {
      const [aId, bId] = conn.split(':');
      const sysA = map.getSystem(aId);
      const sysB = map.getSystem(bId);
      if (!sysA || !sysB) continue;

      const sp1 = this.worldToScreen(sysA.x, sysA.y);
      const sp2 = this.worldToScreen(sysB.x, sysB.y);

      // Connection line
      const isHovered = this.app.hoveredConnection === conn;

      // Glow
      ctx.strokeStyle = isHovered ? 'rgba(0,200,255,0.25)' : 'rgba(0,140,200,0.12)';
      ctx.lineWidth = isHovered ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(sp1.x, sp1.y);
      ctx.lineTo(sp2.x, sp2.y);
      ctx.stroke();

      // Core line
      ctx.strokeStyle = isHovered ? 'rgba(0,220,255,0.6)' : 'rgba(0,160,220,0.3)';
      ctx.lineWidth = isHovered ? 1.5 : 0.8;
      ctx.beginPath();
      ctx.moveTo(sp1.x, sp1.y);
      ctx.lineTo(sp2.x, sp2.y);
      ctx.stroke();

      // Animated travel dots
      const speed = 0.3;
      const t = ((this.time * speed) % 1);
      const dx = sp2.x - sp1.x;
      const dy = sp2.y - sp1.y;
      const dotX = sp1.x + dx * t;
      const dotY = sp1.y + dy * t;
      ctx.fillStyle = 'rgba(0,200,255,0.3)';
      ctx.beginPath();
      ctx.arc(dotX, dotY, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Midpoint marker (for territory boundary)
      if (sysA.factionId && sysB.factionId && sysA.factionId !== sysB.factionId) {
        const mx = (sp1.x + sp2.x) / 2;
        const my = (sp1.y + sp2.y) / 2;
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.arc(mx, my, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _drawSystems(ctx, map) {
    for (const sys of map.systems.values()) {
      const sp = this.worldToScreen(sys.x, sys.y);
      const isSelected = this.app.selectedSystem === sys.id;
      const isHovered = this.app.hoveredSystem === sys.id;
      const baseRadius = 8;
      const r = isSelected ? baseRadius + 3 : isHovered ? baseRadius + 2 : baseRadius;

      const [cr,cg,cb] = hexToRgb(sys.color);
      const faction = sys.factionId ? map.factions.get(sys.factionId) : null;
      const displayColor = faction ? faction.color : sys.color;
      const [dr,dg,db] = hexToRgb(displayColor);

      // Outer glow
      const glow = ctx.createRadialGradient(sp.x, sp.y, r * 0.5, sp.x, sp.y, r * 3);
      glow.addColorStop(0, rgbStr(dr,dg,db,0.3));
      glow.addColorStop(0.5, rgbStr(dr,dg,db,0.1));
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 3, 0, Math.PI * 2);
      ctx.fill();

      // System dot
      const grad = ctx.createRadialGradient(sp.x - r*0.3, sp.y - r*0.3, 0, sp.x, sp.y, r);
      grad.addColorStop(0, rgbStr(Math.min(dr+80,255), Math.min(dg+80,255), Math.min(db+80,255), 1));
      grad.addColorStop(0.7, rgbStr(dr,dg,db,0.9));
      grad.addColorStop(1, rgbStr(dr*0.6|0, dg*0.6|0, db*0.6|0, 0.8));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Border ring
      ctx.strokeStyle = isSelected ? '#00ffff' : rgbStr(dr,dg,db,0.6);
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r + 2, 0, Math.PI * 2);
      ctx.stroke();

      // Chokepoint indicator
      if (sys.isChokepoint) {
        ctx.strokeStyle = 'rgba(255,200,0,0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Dead end indicator (1 connection)
      const connCount = map.getConnectionCount(sys.id);
      if (connCount === 1) {
        ctx.strokeStyle = 'rgba(255,100,100,0.4)';
        ctx.lineWidth = 1;
        const sz = r + 8;
        ctx.strokeRect(sp.x - sz, sp.y - sz, sz * 2, sz * 2);
      }

      // Planet orbits (when zoomed in or hovered/selected)
      if (this.cam.zoom > 0.7 || isHovered || isSelected) {
        this._drawPlanets(ctx, sys, sp, r);
      }

      // Name label
      if (this.cam.zoom > 0.4 || isHovered || isSelected) {
        ctx.font = `${isSelected ? 11 : 10}px 'Courier New', monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = isSelected ? '#ffffff' : 'rgba(180,220,255,0.7)';
        ctx.shadowColor = rgbStr(dr,dg,db,0.5);
        ctx.shadowBlur = 4;
        ctx.fillText(sys.name, sp.x, sp.y + r + 16);
        ctx.shadowBlur = 0;
      }

      // Connection count badge
      if (isHovered || isSelected) {
        ctx.font = '9px monospace';
        ctx.fillStyle = 'rgba(150,200,255,0.6)';
        ctx.fillText(`${connCount}/4 links · ${sys.planets.length} planets`, sp.x, sp.y + r + 28);
      }
    }
  }

  _drawPlanets(ctx, sys, sp, sysRadius) {
    const count = sys.planets.length;
    if (count === 0) return;
    const orbitBase = sysRadius + 8;
    const orbitStep = 6;

    for (let i = 0; i < count; i++) {
      const orbitR = orbitBase + i * orbitStep;
      const angle = this.time * (0.3 + i * 0.15) + i * (Math.PI * 2 / count);
      const px = sp.x + Math.cos(angle) * orbitR;
      const py = sp.y + Math.sin(angle) * orbitR;
      const planetR = 2.5 - i * 0.2;

      // Orbit ring
      ctx.strokeStyle = 'rgba(100,160,200,0.12)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, orbitR, 0, Math.PI * 2);
      ctx.stroke();

      // Planet dot
      ctx.fillStyle = 'rgba(180,220,255,0.7)';
      ctx.beginPath();
      ctx.arc(px, py, planetR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/* ---------- APP CONTROLLER ---------- */
class App {
  constructor() {
    this.canvas = document.getElementById('map-canvas');
    this.map = StarMap.load() || generateSampleMap();
    this.renderer = new Renderer(this.canvas, this);

    // state
    this.isAdmin = false;
    this.adminAuthenticated = false;
    this.selectedSystem = null;
    this.hoveredSystem = null;
    this.hoveredConnection = null;
    this.currentTool = 'select';
    this.connectFrom = null;
    this.draggingSystem = null;
    this.isPanning = false;
    this.panStart = null;
    this.mouseX = 0;
    this.mouseY = 0;

    this._bindEvents();
    this._bindAdminUI();
    this._loop();
    this._updateStatusBar();
    this.map.save();
  }

  /* --- main loop --- */
  _loop() {
    this.renderer.render(this.map);
    requestAnimationFrame(() => this._loop());
  }

  /* --- events --- */
  _bindEvents() {
    const c = this.canvas;

    c.addEventListener('mousedown', e => this._onMouseDown(e));
    c.addEventListener('mousemove', e => this._onMouseMove(e));
    c.addEventListener('mouseup', e => this._onMouseUp(e));
    c.addEventListener('wheel', e => this._onWheel(e), { passive: false });
    c.addEventListener('dblclick', e => this._onDoubleClick(e));
    c.addEventListener('contextmenu', e => e.preventDefault());

    // touch support
    let lastTouchDist = null;
    c.addEventListener('touchstart', e => {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        this._onMouseDown({ clientX: t.clientX, clientY: t.clientY, button: 0, preventDefault:()=>{} });
      }
      if (e.touches.length === 2) {
        lastTouchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
      e.preventDefault();
    }, { passive: false });

    c.addEventListener('touchmove', e => {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        this._onMouseMove({ clientX: t.clientX, clientY: t.clientY });
      }
      if (e.touches.length === 2 && lastTouchDist !== null) {
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const scale = d / lastTouchDist;
        this.renderer.cam.zoom = clamp(this.renderer.cam.zoom * scale, 0.15, 5);
        lastTouchDist = d;
      }
      e.preventDefault();
    }, { passive: false });

    c.addEventListener('touchend', e => {
      if (e.touches.length === 0) {
        this._onMouseUp({ clientX: 0, clientY: 0 });
        lastTouchDist = null;
      }
    });

    // keyboard
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        this.connectFrom = null;
        this.selectedSystem = null;
        this._updateSystemEditor();
        this._hideDetail();
      }
      if (e.key === 'Delete' && this.isAdmin && this.selectedSystem) {
        this._deleteSelectedSystem();
      }
    });

    // buttons
    document.getElementById('btn-toggle-admin').addEventListener('click', () => this._toggleAdmin());
    document.getElementById('btn-reset-view').addEventListener('click', () => this._resetView());
    document.getElementById('detail-close').addEventListener('click', () => this._hideDetail());
  }

  _onMouseDown(e) {
    const mx = e.clientX, my = e.clientY;
    this.mouseX = mx; this.mouseY = my;

    // check if clicking on a system
    const hitSys = this._hitTestSystem(mx, my);

    if (e.button === 2 || e.button === 1) {
      // right/middle click = pan
      this.isPanning = true;
      this.panStart = { x: mx, y: my, camX: this.renderer.cam.x, camY: this.renderer.cam.y };
      this.canvas.classList.add('dragging');
      return;
    }

    if (this.isAdmin && this.currentTool === 'add-system') {
      const wp = this.renderer.screenToWorld(mx, my);
      const sys = this.map.addSystem(wp.x, wp.y);
      this.selectedSystem = sys.id;
      this._updateSystemEditor();
      this.map.save();
      this._updateStatusBar();
      return;
    }

    if (this.isAdmin && this.currentTool === 'add-connection') {
      if (hitSys) {
        if (!this.connectFrom) {
          this.connectFrom = hitSys;
        } else {
          const result = this.map.addConnection(this.connectFrom, hitSys);
          if (!result.ok) this._showValidation([{ type: 'error', text: result.msg }]);
          else this._showValidation(this.map.validate());
          this.connectFrom = null;
          this.map.save();
        }
      }
      return;
    }

    if (this.isAdmin && this.currentTool === 'remove') {
      if (hitSys) {
        this.map.removeSystem(hitSys);
        if (this.selectedSystem === hitSys) {
          this.selectedSystem = null;
          this._updateSystemEditor();
        }
        this.map.save();
        this._updateStatusBar();
        this._showValidation(this.map.validate());
      } else {
        // check connection hit
        const hitConn = this._hitTestConnection(mx, my);
        if (hitConn) {
          const [a,b] = hitConn.split(':');
          this.map.removeConnection(a,b);
          this.map.save();
          this._showValidation(this.map.validate());
        }
      }
      return;
    }

    // Select tool or viewer mode
    if (hitSys) {
      this.selectedSystem = hitSys;
      if (this.isAdmin) {
        this.draggingSystem = hitSys;
        this._updateSystemEditor();
      }
      this._showDetail(hitSys);
    } else {
      // Start panning
      this.isPanning = true;
      this.panStart = { x: mx, y: my, camX: this.renderer.cam.x, camY: this.renderer.cam.y };
      this.canvas.classList.add('dragging');
    }
  }

  _onMouseMove(e) {
    const mx = e.clientX, my = e.clientY;
    this.mouseX = mx; this.mouseY = my;

    if (this.isPanning && this.panStart) {
      const dx = (mx - this.panStart.x) / this.renderer.cam.zoom;
      const dy = (my - this.panStart.y) / this.renderer.cam.zoom;
      this.renderer.cam.x = this.panStart.camX - dx;
      this.renderer.cam.y = this.panStart.camY - dy;
      this._updateCoords(mx, my);
      return;
    }

    if (this.draggingSystem) {
      const wp = this.renderer.screenToWorld(mx, my);
      const sys = this.map.getSystem(this.draggingSystem);
      if (sys) { sys.x = wp.x; sys.y = wp.y; this.map.save(); }
      return;
    }

    // hover detection
    const hitSys = this._hitTestSystem(mx, my);
    this.hoveredSystem = hitSys;

    const hitConn = hitSys ? null : this._hitTestConnection(mx, my);
    this.hoveredConnection = hitConn;

    // cursor
    if (this.isAdmin) {
      if (this.currentTool === 'add-system') {
        this.canvas.classList.add('crosshair');
        this.canvas.classList.remove('dragging');
      } else {
        this.canvas.classList.remove('crosshair');
      }
    }

    // tooltip
    if (hitSys) {
      this._showTooltip(mx, my, hitSys);
    } else {
      this._hideTooltip();
    }

    this._updateCoords(mx, my);
  }

  _onMouseUp(e) {
    this.isPanning = false;
    this.panStart = null;
    this.draggingSystem = null;
    this.canvas.classList.remove('dragging');
  }

  _onWheel(e) {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = clamp(this.renderer.cam.zoom * factor, 0.15, 5);

    // zoom toward cursor
    const wp = this.renderer.screenToWorld(e.clientX, e.clientY);
    this.renderer.cam.zoom = newZoom;
    const wpAfter = this.renderer.screenToWorld(e.clientX, e.clientY);
    this.renderer.cam.x -= (wpAfter.x - wp.x);
    this.renderer.cam.y -= (wpAfter.y - wp.y);

    this._updateZoomDisplay();
  }

  _onDoubleClick(e) {
    const hitSys = this._hitTestSystem(e.clientX, e.clientY);
    if (hitSys) {
      this.selectedSystem = hitSys;
      this._showDetail(hitSys);
      if (this.isAdmin) this._updateSystemEditor();
    }
  }

  /* --- hit testing --- */
  _hitTestSystem(mx, my) {
    const hitRadius = 16;
    for (const sys of this.map.systems.values()) {
      const sp = this.renderer.worldToScreen(sys.x, sys.y);
      if (Math.hypot(mx - sp.x, my - sp.y) < hitRadius) return sys.id;
    }
    return null;
  }

  _hitTestConnection(mx, my) {
    const threshold = 8;
    for (const conn of this.map.connections) {
      const [aId, bId] = conn.split(':');
      const a = this.map.getSystem(aId);
      const b = this.map.getSystem(bId);
      if (!a || !b) continue;
      const sp1 = this.renderer.worldToScreen(a.x, a.y);
      const sp2 = this.renderer.worldToScreen(b.x, b.y);
      const d = this._pointLineDistance(mx, my, sp1.x, sp1.y, sp2.x, sp2.y);
      if (d < threshold) return conn;
    }
    return null;
  }

  _pointLineDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx*dx + dy*dy;
    if (lenSq === 0) return Math.hypot(px-x1, py-y1);
    let t = ((px-x1)*dx + (py-y1)*dy) / lenSq;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (x1 + t*dx), py - (y1 + t*dy));
  }

  /* --- Admin UI --- */
  _toggleAdmin() {
    if (!this.isAdmin) {
      document.getElementById('admin-panel').classList.remove('hidden');
      document.getElementById('admin-auth').style.display = 'block';
      document.getElementById('admin-tools').classList.add('hidden');
      document.getElementById('admin-password').value = '';
      document.getElementById('admin-password').focus();
    } else {
      this.isAdmin = false;
      this.adminAuthenticated = false;
      document.getElementById('admin-panel').classList.add('hidden');
      document.getElementById('mode-label').textContent = 'VIEWER MODE';
      document.getElementById('mode-label').classList.remove('admin-mode');
      this.currentTool = 'select';
      this.connectFrom = null;
      this.canvas.classList.remove('crosshair');
    }
  }

  _bindAdminUI() {
    // Auth
    document.getElementById('btn-admin-login').addEventListener('click', () => this._adminLogin());
    document.getElementById('admin-password').addEventListener('keydown', e => {
      if (e.key === 'Enter') this._adminLogin();
    });

    // Tools
    for (const btn of document.querySelectorAll('.tool-btn')) {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentTool = btn.dataset.tool;
        this.connectFrom = null;
        this.canvas.classList.toggle('crosshair', this.currentTool === 'add-system');
      });
    }

    // Factions
    document.getElementById('btn-add-faction').addEventListener('click', () => this._addFaction());

    // System editor
    document.getElementById('sys-name-input').addEventListener('change', e => this._updateSelectedSystem('name', e.target.value));
    document.getElementById('sys-color-input').addEventListener('input', e => this._updateSelectedSystem('color', e.target.value));
    document.getElementById('sys-faction-select').addEventListener('change', e => this._updateSelectedSystem('factionId', e.target.value || null));
    document.getElementById('sys-chokepoint-input').addEventListener('change', e => {
      const sys = this.map.getSystem(this.selectedSystem);
      if (!sys) return;
      const cc = this.map.getConnectionCount(sys.id);
      if (e.target.checked && cc > 2) {
        this._showValidation([{ type: 'error', text: 'Cannot make chokepoint: system has more than 2 connections.' }]);
        e.target.checked = false;
        return;
      }
      if (e.target.checked && cc === 1) {
        this._showValidation([{ type: 'error', text: 'Cannot make chokepoint: system is a dead end.' }]);
        e.target.checked = false;
        return;
      }
      this._updateSelectedSystem('isChokepoint', e.target.checked);
    });
    document.getElementById('btn-add-planet').addEventListener('click', () => this._addPlanet());
    document.getElementById('btn-delete-system').addEventListener('click', () => this._deleteSelectedSystem());

    // Map actions
    document.getElementById('btn-export').addEventListener('click', () => this._exportMap());
    document.getElementById('btn-import').addEventListener('click', () => document.getElementById('import-file').click());
    document.getElementById('import-file').addEventListener('change', e => this._importMap(e));
    document.getElementById('btn-set-password').addEventListener('click', () => this._setPassword());
    document.getElementById('btn-generate-map').addEventListener('click', () => {
      if (confirm('This will replace the current map. Continue?')) {
        this.map = generateSampleMap();
        this.map.save();
        this.selectedSystem = null;
        this._updateSystemEditor();
        this._updateStatusBar();
        this._updateFactionList();
        this._showValidation(this.map.validate());
      }
    });
  }

  _adminLogin() {
    const pwd = document.getElementById('admin-password').value;
    if (pwd === this.map.adminCode) {
      this.isAdmin = true;
      this.adminAuthenticated = true;
      document.getElementById('admin-auth').style.display = 'none';
      document.getElementById('admin-tools').classList.remove('hidden');
      document.getElementById('mode-label').textContent = 'ADMIN MODE';
      document.getElementById('mode-label').classList.add('admin-mode');
      document.getElementById('admin-auth-msg').textContent = '';
      this._updateFactionList();
      this._updateFactionSelect();
      this._showValidation(this.map.validate());
    } else {
      const msg = document.getElementById('admin-auth-msg');
      msg.textContent = 'ACCESS DENIED';
      msg.className = 'msg error';
    }
  }

  _addFaction() {
    const name = document.getElementById('faction-name-input').value.trim();
    const color = document.getElementById('faction-color-input').value;
    if (!name) return;
    this.map.addFaction(name, color);
    document.getElementById('faction-name-input').value = '';
    this._updateFactionList();
    this._updateFactionSelect();
    this.map.save();
  }

  _updateFactionList() {
    const container = document.getElementById('faction-list');
    container.innerHTML = '';
    for (const f of this.map.factions.values()) {
      const div = document.createElement('div');
      div.className = 'faction-item';
      div.innerHTML = `<span><span class="faction-swatch" style="background:${f.color}"></span>${f.name}</span>`;
      const rmBtn = document.createElement('button');
      rmBtn.className = 'faction-remove';
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', () => {
        this.map.removeFaction(f.id);
        this._updateFactionList();
        this._updateFactionSelect();
        this._updateSystemEditor();
        this.map.save();
      });
      div.appendChild(rmBtn);
      container.appendChild(div);
    }
  }

  _updateFactionSelect() {
    const sel = document.getElementById('sys-faction-select');
    sel.innerHTML = '<option value="">None</option>';
    for (const f of this.map.factions.values()) {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.name;
      sel.appendChild(opt);
    }
  }

  _updateSelectedSystem(prop, value) {
    const sys = this.map.getSystem(this.selectedSystem);
    if (!sys) return;
    sys[prop] = value;
    this.map.save();
    this._showValidation(this.map.validate());
  }

  _updateSystemEditor() {
    const editor = document.getElementById('system-editor');
    if (!this.selectedSystem || !this.isAdmin) {
      editor.style.display = 'none';
      return;
    }
    const sys = this.map.getSystem(this.selectedSystem);
    if (!sys) { editor.style.display = 'none'; return; }

    editor.style.display = 'block';
    document.getElementById('sys-name-input').value = sys.name;
    document.getElementById('sys-color-input').value = sys.color;
    document.getElementById('sys-faction-select').value = sys.factionId || '';
    document.getElementById('sys-chokepoint-input').checked = sys.isChokepoint;
    document.getElementById('planet-count').textContent = sys.planets.length;

    // planets list
    const pList = document.getElementById('planet-list');
    pList.innerHTML = '';
    for (const p of sys.planets) {
      const div = document.createElement('div');
      div.className = 'planet-edit-item';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = p.name;
      inp.addEventListener('change', () => { p.name = inp.value; this.map.save(); });
      div.appendChild(inp);
      if (sys.planets.length > 1) {
        const rmBtn = document.createElement('button');
        rmBtn.className = 'danger-btn';
        rmBtn.textContent = '×';
        rmBtn.addEventListener('click', () => {
          this.map.removePlanet(sys.id, p.id);
          this._updateSystemEditor();
          this.map.save();
        });
        div.appendChild(rmBtn);
      }
      pList.appendChild(div);
    }
  }

  _addPlanet() {
    if (!this.selectedSystem) return;
    if (!this.map.addPlanet(this.selectedSystem)) {
      this._showValidation([{ type: 'warn', text: 'Maximum 5 planets per system.' }]);
      return;
    }
    this._updateSystemEditor();
    this.map.save();
  }

  _deleteSelectedSystem() {
    if (!this.selectedSystem) return;
    const sys = this.map.getSystem(this.selectedSystem);
    if (sys && confirm(`Delete system "${sys.name}"?`)) {
      this.map.removeSystem(this.selectedSystem);
      this.selectedSystem = null;
      this._updateSystemEditor();
      this._hideDetail();
      this.map.save();
      this._updateStatusBar();
      this._showValidation(this.map.validate());
    }
  }

  _exportMap() {
    const data = JSON.stringify(this.map.toJSON(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'starmap.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  _importMap(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        this.map = StarMap.fromJSON(data);
        this.map.save();
        this.selectedSystem = null;
        this._updateSystemEditor();
        this._updateFactionList();
        this._updateFactionSelect();
        this._updateStatusBar();
        this._showValidation(this.map.validate());
      } catch(err) {
        alert('Failed to import: ' + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  _setPassword() {
    const newPwd = prompt('Set new admin access code:');
    if (newPwd !== null && newPwd.trim()) {
      this.map.adminCode = newPwd.trim();
      this.map.save();
      this._showValidation([{ type: 'ok', text: 'Access code updated.' }]);
    }
  }

  /* --- Detail & Tooltip --- */
  _showDetail(sysId) {
    const sys = this.map.getSystem(sysId);
    if (!sys) return;
    const panel = document.getElementById('detail-panel');
    const title = document.getElementById('detail-title');
    const body = document.getElementById('detail-body');

    title.textContent = sys.name;
    const faction = sys.factionId ? this.map.factions.get(sys.factionId) : null;
    const connCount = this.map.getConnectionCount(sys.id);
    const neighbors = this.map.getNeighbors(sys.id).map(id => this.map.getSystem(id)?.name || '?');

    let html = '';
    if (faction) {
      html += `<div style="margin-bottom:8px;"><span class="faction-tag" style="background:${faction.color}33;border:1px solid ${faction.color}66;color:${faction.color}">${faction.name}</span></div>`;
    }
    html += `<div style="color:#5599aa;font-size:10px;margin-bottom:6px;">COORDINATES: ${Math.round(sys.x)}, ${Math.round(sys.y)}</div>`;
    html += `<div style="color:#5599aa;font-size:10px;margin-bottom:6px;">CONNECTIONS: ${connCount}/4</div>`;
    if (sys.isChokepoint) html += `<div style="color:#ffaa44;font-size:10px;margin-bottom:6px;">&#9888; CHOKEPOINT</div>`;
    if (connCount === 1) html += `<div style="color:#ff6666;font-size:10px;margin-bottom:6px;">&#9632; DEAD END</div>`;
    if (connCount === 0 && this.map.systems.size > 1) html += `<div style="color:#ff4444;font-size:10px;margin-bottom:6px;">&#9888; ISOLATED</div>`;

    html += `<div style="margin-top:8px;color:#5599aa;font-size:10px;">PLANETS (${sys.planets.length})</div>`;
    for (const p of sys.planets) {
      html += `<div class="planet-item">&#9679; ${p.name}</div>`;
    }

    if (neighbors.length > 0) {
      html += `<div style="margin-top:8px;color:#5599aa;font-size:10px;">CONNECTED TO</div>`;
      for (const n of neighbors) {
        html += `<div class="planet-item" style="color:#77aacc;">&#8594; ${n}</div>`;
      }
    }

    body.innerHTML = html;
    panel.classList.remove('hidden');
  }

  _hideDetail() {
    document.getElementById('detail-panel').classList.add('hidden');
  }

  _showTooltip(mx, my, sysId) {
    const sys = this.map.getSystem(sysId);
    if (!sys) return;
    const tip = document.getElementById('tooltip');
    const faction = sys.factionId ? this.map.factions.get(sys.factionId) : null;
    tip.innerHTML = `<strong>${sys.name}</strong><br>` +
      (faction ? `<span style="color:${faction.color}">${faction.name}</span><br>` : '') +
      `${sys.planets.length} planet${sys.planets.length !== 1 ? 's' : ''} · ${this.map.getConnectionCount(sys.id)} links` +
      (sys.isChokepoint ? '<br><span style="color:#ffaa44">Chokepoint</span>' : '');
    tip.style.left = (mx + 16) + 'px';
    tip.style.top = (my - 10) + 'px';
    tip.classList.remove('hidden');
  }

  _hideTooltip() {
    document.getElementById('tooltip').classList.add('hidden');
  }

  _showValidation(msgs) {
    const container = document.getElementById('validation-messages');
    if (!container) return;
    container.innerHTML = msgs.map(m => `<div class="${m.type}">${m.type === 'error' ? '&#9888; ' : m.type === 'warn' ? '&#9679; ' : '&#10003; '}${m.text}</div>`).join('');
  }

  /* --- Status bar --- */
  _updateStatusBar() {
    document.getElementById('system-count').textContent = `Systems: ${this.map.systems.size}`;
  }

  _updateCoords(mx, my) {
    const wp = this.renderer.screenToWorld(mx, my);
    document.getElementById('coordinates').textContent = `X: ${Math.round(wp.x)} Y: ${Math.round(wp.y)}`;
  }

  _updateZoomDisplay() {
    document.getElementById('zoom-level').textContent = `Zoom: ${Math.round(this.renderer.cam.zoom * 100)}%`;
  }

  _resetView() {
    this.renderer.cam.x = 0;
    this.renderer.cam.y = 0;
    this.renderer.cam.zoom = 1;
    this._updateZoomDisplay();
  }
}

/* ---------- BOOT ---------- */
window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });

})();
