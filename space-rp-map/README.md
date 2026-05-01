# Star Command — Interactive RP Space Map

An interactive, browser-based space map for roleplay servers. Features a sci-fi holographic display theme with faction territories, chokepoints, and full admin controls.

## Features

### Map
- **Systems** represented as glowing dots with 1–5 orbiting planets
- **Connections** (travel lanes) between systems — max 4 per system
- **Faction territories** that expand when a faction controls 2+ systems, extending halfway along connection lines and stopping at rival faction borders
- **Chokepoints** (exactly 2 connections, cannot be dead ends) with yellow dashed indicators
- **Dead ends** (1 connection) with red square indicators
- **Varying distances** between systems for strategic depth
- Fully connected graph — every system is reachable from any other

### Viewer Mode (Players)
- Pan (click-drag) and zoom (scroll wheel) the map
- Click any system to see its detail panel: faction, planets, connections
- Hover for quick tooltips
- Touch support for mobile devices

### Admin Mode
- Password-protected access (default code: `admin`)
- **Select & Move** — drag systems to reposition them
- **Add System** — click anywhere to place a new system
- **Add Connection** — click two systems to link them (validates max connections, chokepoint rules)
- **Remove** — click systems or connections to delete them
- **System Editor** — rename, recolor, assign factions, toggle chokepoint, add/remove planets
- **Faction Manager** — create/remove factions with custom colors
- **Import/Export** — save and load maps as JSON
- **Validation** — real-time checks for connectivity, chokepoint rules, and connection limits

### Theme
- Deep-space background with parallax stars and nebulae
- CRT scanline and vignette overlay for a "looking at a display" feel
- Radial glow effects on systems for depth
- Animated travel dots along connections
- Holographic UI panels with blur and glow effects

## Usage

Open `index.html` in any modern browser. No build step or server required.

```bash
# Or serve locally:
python3 -m http.server 8080
# Then visit http://localhost:8080
```

### Quick Start
1. The sample map loads automatically with 3 factions and 18 systems
2. Click any system to inspect it
3. Click **ADMIN** → enter code `admin` → use the admin tools to modify the map
4. All changes persist in localStorage

## Tech Stack
- Vanilla HTML5, CSS3, JavaScript (no frameworks or dependencies)
- HTML5 Canvas for map rendering
- localStorage for persistence
