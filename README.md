# ComfyUI-3D-Viewer-Pro (Tangible Edition)

A professional-grade, high-performance 3D model viewer and multi-pass rendering engine for **ComfyUI**. Built with **Three.js r170**, this fork extends the original with a full **GPU post-processing pipeline**, **interactive curves editor**, **HDRI environment lighting**, and a **Side Panel** control center for real-time adjustments.

> **Fork of** [brandondunwell/comfyui-3d-viewer-pro](https://github.com/brandondunwell/comfyui-3d-viewer-pro)
> **Branch:** `feature/preset-studio`

---

## What's New in This Version

### GPU Post-Processing Pipeline (EffectComposer)

The render loop has been migrated from direct `renderer.render()` to a full **Three.js EffectComposer** pipeline. All color grading effects run on the GPU in a single uber-shader pass, eliminating the old CSS filter approach.

**Pipeline architecture:**
```
RenderPass (scene, linear) --> ColorGradingShader (tone map + all effects) --> OutputPass (screen)
```

Key benefits:
- **Tone mapping now works correctly** — moved into the shader since Three.js skips tone mapping on render targets
- **All effects are GPU-accelerated** — no more CSS `filter` hacks
- **Linear workflow** — scene renders in linear space, tone mapping + sRGB conversion happen in the shader
- **Alpha transparency preserved** — CSS background shows through correctly
- **Graceful fallback** — if EffectComposer fails to load, the viewer falls back to direct rendering

### Side Panel Control Center

Click the **gear icon** in the viewer toolbar to open the Side Panel with four collapsible sections:

#### Color Grading

| Control | Range | Description |
|---------|-------|-------------|
| **Tone Map** | ACES Filmic, AgX, Reinhard, Cineon, Linear, None | GPU tone mapping operator applied in the post-processing shader |
| **Exposure** | 0.1 - 4.0 | Scene exposure multiplier, applied before tone mapping in linear space |
| **Brightness** | 0.3 - 2.5 | Post-tonemap brightness multiplier |
| **Contrast** | 0.3 - 2.5 | Contrast adjustment around midpoint |
| **Saturation** | 0.0 - 3.0 | Color saturation (0 = greyscale) |
| **Sharpen** | 0.0 - 2.0 | Unsharp mask sharpening filter |
| **Chromatic Ab.** | 0.000 - 0.050 | Chromatic aberration (lens fringe effect) |

All controls update in real-time at full framerate (no re-render needed).

#### Interactive Curves Editor

A full graphical curve editor built into the Side Panel:

- **Canvas-based UI** — 200x200px interactive curve display with grid overlay
- **Click to add points** — click anywhere on the canvas to add a new control point
- **Drag to adjust** — drag any control point to reshape the curve
- **Right-click to delete** — remove intermediate points (endpoints are fixed)
- **Per-channel editing** — switch between Master, Red, Green, Blue channels
- **Monotone cubic spline** — Fritsch-Carlson interpolation for smooth, artifact-free curves
- **LUT-based processing** — generates a 256x1 RGBA DataTexture passed to the GPU shader
- **Reset button** — instantly restore the identity curve

The curves are applied after all other color grading effects. The Master channel feeds into per-channel curves, allowing complex color manipulations.

#### Lighting

- View and edit all lights in the scene (type, color, intensity)
- Add new lights: Point, Directional, Spot, Hemisphere, Ambient
- Delete individual lights
- Select lights to attach transform gizmos for positioning

#### Scene

- **Background Color** — change the viewport background
- **HDRI Environment** — load `.hdr` files for PBR reflections
- **HDRI as Background** — optionally show the HDRI as scene background

#### Camera

- **Focal Length** — adjust lens focal length (synced with toolbar)
- **Zoom** — dolly distance control (synced with mouse wheel)

### Product Studio Preset

The viewer initializes with a calibrated **Product Studio** lighting rig:
- 3-point directional lighting with soft shadows
- Neutral grey background (`#e8e8e8`)
- ACES Filmic tone mapping at 1.2 exposure
- Optimized for product photography and e-commerce renders

### Render Pipeline Intelligence

The render pipeline now differentiates between pass types:

| Pass | Lighting | Renderer | Post-Processing |
|------|----------|----------|-----------------|
| **Color** | User's lighting rig | EffectComposer | Full color grading applied |
| **Depth** | Flat | Direct render | None (clean data) |
| **Normal** | Flat | Direct render | None (clean data) |
| **Wireframe** | Flat | Direct render | None (clean data) |
| **AO/Silhouette** | Flat | Direct render | None (clean data) |
| **Mask** | Flat | Direct render | None (clean data) |

This means:
- Color renders include your creative adjustments (tone mapping, exposure, curves, etc.)
- Technical passes output clean, unprocessed data for ControlNet/IP-Adapter

### HDRI Environment Maps

Load `.hdr` environment maps for physically-based reflections:
- Place HDRI files in `ComfyUI/input/HDRI/`
- Select from the dropdown in the Side Panel
- Toggle between reflection-only or full background display
- PMREMGenerator prefilters for accurate roughness response

---

## Supported Formats

| Format | Extension | Notes |
|--------|-----------|-------|
| **glTF Binary** | `.glb` | Recommended for performance and PBR shading |
| **glTF** | `.gltf` | JSON-based with external assets |
| **OBJ** | `.obj` | Standard geometry (with `.mtl` support) |
| **FBX** | `.fbx` | Complex scenes and animations |
| **STL** | `.stl` | 3D printing and sculpting |
| **PLY** | `.ply` | Point cloud and scan data |

---

## Original Features (from upstream)

### Zero-Latency Auto-Load
Upload a model or run the node once, and it loads instantly. Switch between models using the dropdown for immediate previews.

### Transform Gizmos
Move, rotate, and scale models directly in the viewport with Local/World Space toggling.

### Dynamic FOV & Camera Controls
Adjust focal length and watch lens compression update in real-time with smooth damping.

### Professional Multi-Pass Rendering
Generate up to 6 distinct feature maps in a single execution:
1. **Color** — Full PBR render with your lighting and color grading
2. **Depth Map** — High-precision Z-depth for ControlNet
3. **Normal Map** — View-space surface normals
4. **Wireframe** — Clean technical wireframe overlay
5. **AO / Silhouette** — Ambient occlusion and contrasty silhouette
6. **Native MASK** — True black/white MASK tensor for ComfyUI

### Advanced Render Pro
Mix and match background treatments across passes in a single run.

### Turntable 3D Pro
Render full 360-degree spinning image batches automatically synced to your viewer's resolution.

---

## Technical Details

- **Pure Output Renders** — Technical passes use flat lighting for clean, shadow-free feature maps
- **RGBA Transparency** — Full alpha channel support for transparent background renders
- **OS Scaling Fix** — Bypasses Windows DPI scaling for pixel-perfect output resolution
- **Studio Sync** — Background uploads automatically broadcast resolution to all Turntable nodes
- **No Internet Required** — All Three.js r170 libraries are fully bundled locally
- **EffectComposer Architecture** — Self-contained `EffectComposer.js` + `ColorGradingShader.js` with proper class ordering, per-quad scenes, and `cgLuma()` to avoid Three.js built-in name collisions

---

## Installation

### Fresh Install (New Users)

#### Method 1: Git Clone (Recommended)

```bash
cd ComfyUI/custom_nodes/
git clone https://github.com/JohnatanInmersivo/comfyui-3d-viewer-Tangible.git comfyui-3d-viewer-pro
cd comfyui-3d-viewer-pro
git checkout feature/preset-studio
pip install -r requirements.txt
```

#### Method 2: Manual Download

1. Go to [this repository](https://github.com/JohnatanInmersivo/comfyui-3d-viewer-Tangible)
2. Switch to the **`feature/preset-studio`** branch
3. Click **Code > Download ZIP**
4. Extract into `ComfyUI/custom_nodes/comfyui-3d-viewer-pro/`
5. Run `pip install -r requirements.txt` from that folder

### Upgrading from the Original Version

If you have the original `brandondunwell/comfyui-3d-viewer-pro` installed:

#### Option A: Replace (Clean Install)

```bash
cd ComfyUI/custom_nodes/

# 1. Back up your original (optional but recommended)
ren comfyui-3d-viewer-pro comfyui-3d-viewer-pro-backup

# 2. Clone the Tangible edition
git clone https://github.com/JohnatanInmersivo/comfyui-3d-viewer-Tangible.git comfyui-3d-viewer-pro
cd comfyui-3d-viewer-pro
git checkout feature/preset-studio
pip install -r requirements.txt

# 3. Copy your 3D models (if any were in the old folder)
# Your models in ComfyUI/input/3d/ are NOT affected by this change
```

#### Option B: Change Remote (Keep Git History)

```bash
cd ComfyUI/custom_nodes/comfyui-3d-viewer-pro/

# 1. Add Tangible remote
git remote add tangible https://github.com/JohnatanInmersivo/comfyui-3d-viewer-Tangible.git

# 2. Fetch and switch to the new branch
git fetch tangible
git checkout -b feature/preset-studio tangible/feature/preset-studio

# 3. Install any new dependencies
pip install -r requirements.txt
```

### After Installation

1. **Restart ComfyUI** completely (the server must restart to load new routes)
2. **Hard-refresh your browser** (Ctrl+Shift+R) to clear cached JavaScript
3. Find the nodes under the **"3D Viewer Pro"** category

### Directory Structure

```
ComfyUI/
  input/
    3d/              <-- Place 3D models here (.glb, .gltf, .obj, .fbx, .stl, .ply)
    HDRI/            <-- Place HDRI environment maps here (.hdr, .exr)
  custom_nodes/
    comfyui-3d-viewer-pro/
      js/
        viewer3d.js           <-- Main viewer (EffectComposer integrated)
        lib/
          three.module.min.js <-- Three.js r170 (bundled)
          EffectComposer.js   <-- Post-processing pipeline
          ColorGradingShader.js <-- GPU color grading uber-shader
          ...loaders
      server/
        routes.py             <-- API routes for model/HDRI serving
      nodes/                  <-- ComfyUI node definitions
      docs/                   <-- Technical documentation
```

---

## Requirements & Dependencies

- **ComfyUI** (any recent version)
- **Python**: Standard ComfyUI dependencies (`torch`, `numpy`, `Pillow`). No specialized 3D libraries needed.
- **No Internet Required**: All Three.js libraries are fully bundled locally.
- **Browser**: Any modern browser with WebGL 2.0 support (Chrome, Edge, Firefox).

---

## Known Issues & Troubleshooting

| Issue | Solution |
|-------|----------|
| Side Panel controls don't appear | Restart ComfyUI and hard-refresh (Ctrl+Shift+R) |
| Tone Map / Exposure have no effect | Make sure you're on this branch — the original uses CSS filters |
| HDRI files not showing in dropdown | Place `.hdr` files in `ComfyUI/input/HDRI/` (not `input/3d/hdris/`) |
| Blank viewport after update | Clear browser cache completely, or open in Incognito/InPrivate mode |
| FPS drops with effects | Chromatic Aberration and Sharpen are the most expensive — reduce or disable them |

---

## Credits & License

- Built with [Three.js](https://threejs.org/) r170
- Original node by [Brandon Dunwell](https://github.com/brandondunwell/comfyui-3d-viewer-pro)
- Tangible Edition by [Johnatan Inmersivo](https://github.com/JohnatanInmersivo)
- Licensed under the **MIT License**
