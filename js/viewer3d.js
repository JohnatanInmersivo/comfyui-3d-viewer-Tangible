/**
 * viewer3d.js — ComfyUI 3D Viewer Pro Extension
 * 
 * SINGLE-FILE, SELF-CONTAINED extension.
 * All viewer code is inline — no fragile import chains.
 * Three.js and loaders are loaded dynamically with error handling.
 */
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

// ── GLOBAL BROADCAST HELPERS ────────────────────────────────────────────────
function broadcastResolutionSync(w, h) {
    if (typeof app === "undefined" || !app.graph) return;
    
    // Find all nodes on the canvas of type "Turntable3DPro"
    const turntableNodes = app.graph._nodes.filter(n => n.type === "Turntable3DPro");
    if (turntableNodes.length > 0) {
        console.log(`[3D Viewer Pro] Broadcasting resolution sync (${w}x${h}) to ${turntableNodes.length} turntable nodes...`);
        for (const tn of turntableNodes) {
            const wConfig = tn.widgets.find(wg => wg.name === "width" || wg.name === "width (INT)");
            const hConfig = tn.widgets.find(wg => wg.name === "height" || wg.name === "height (INT)");
            if (wConfig) { wConfig.value = w; if (wConfig.callback) wConfig.callback(w); }
            if (hConfig) { hConfig.value = h; if (hConfig.callback) hConfig.callback(h); }
            if (tn.setDirtyCanvas) tn.setDirtyCanvas(true, true);
        }
    }
}
// ─────────────────────────────────────────────────────────────────────────────

// ═══════════════════════════════════════════════════════════════════════════
//  CSS — injected inline to avoid file-serving issues
// ═══════════════════════════════════════════════════════════════════════════
const VIEWER_CSS = `
.v3d-container {
    position: relative;
    width: calc(100% - 20px);
    margin: 5px auto 15px auto;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    background: #0d1117;
    border-radius: 8px;
    overflow: hidden;
    box-sizing: border-box;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    border: 1px solid rgba(88,166,255,0.1);
}
.v3d-canvas-wrap {
    position: relative;
    width: 100%;
    cursor: grab;
    background: #1a1a2e;
}
.v3d-canvas-wrap:active { cursor: grabbing; }
.v3d-canvas-wrap canvas { display: block; width: 100% !important; height: 100% !important; }
.v3d-toolbar {
    position: absolute; top: 10px; left: 10px; right: 10px; z-index: 10;
    display: flex; align-items: center; gap: 8px; padding: 6px 12px;
    background: rgba(13,17,23,0.75); backdrop-filter: blur(8px);
    border: 1px solid rgba(88,166,255,0.15); border-radius: 8px;
    flex-wrap: wrap; pointer-events: auto;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
}
.v3d-toolbar-group {
    display: flex; align-items: center; gap: 4px;
    background: rgba(255,255,255,0.03); padding: 4px 8px;
    border-radius: 6px; border: 1px solid rgba(255,255,255,0.05);
}
.v3d-toolbar label, .v3d-toolbar span {
    font-size: 10px; font-weight: 600; color: #c9d1d9;
    user-select: none; margin: 0;
}
.v3d-toolbar select {
    appearance: none; background: #21262d; border: 1px solid rgba(139,148,158,0.3);
    border-radius: 6px; color: #e6edf3; font-size: 11px; padding: 4px 20px 4px 8px;
    cursor: pointer; outline: none; transition: border 0.2s ease;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'%3E%3Cpath fill='%238b949e' d='M2.5 3.5l2.5 2.5 2.5-2.5'/%3E%3C/svg%3E");
    background-repeat: no-repeat; background-position: right 6px center;
}
.v3d-toolbar select:hover { border-color: #58a6ff; }
.v3d-toolbar button {
    background: #21262d; border: 1px solid rgba(139,148,158,0.3); border-radius: 6px;
    color: #e6edf3; font-size: 11px; min-width: 28px; height: 26px; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; padding: 0 6px;
    transition: all 0.15s ease; white-space: nowrap; gap: 5px; font-weight: 500;
}
.v3d-toolbar button.icon-only { padding: 0; width: 28px; }
.v3d-toolbar button:hover {
    background: #58a6ff; border-color: #58a6ff; color: #0d1117;
    transform: translateY(-1px); box-shadow: 0 2px 5px rgba(88,166,255,0.3);
}
.v3d-toolbar input[type="range"] {
    -webkit-appearance: none; background: rgba(0,0,0,0.4); height: 4px; border-radius: 2px;
    border: 1px solid rgba(255,255,255,0.1); cursor: pointer;
}
.v3d-toolbar input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none; height: 12px; width: 12px; border-radius: 50%;
    background: #58a6ff; box-shadow: 0 0 4px rgba(88,166,255,0.6); margin-top: -1px;
}
.v3d-toolbar .v3d-spacer { flex: 1; }
.v3d-status {
    position: absolute; bottom: 10px; left: 10px; right: 10px; z-index: 10;
    display: flex; gap: 10px; padding: 4px 10px;
    background: rgba(13,17,23,0.7); backdrop-filter: blur(4px);
    border: 1px solid rgba(48,54,61,0.5); border-radius: 6px;
    font-size: 10px; color: #8b949e;
    font-family: 'SF Mono','Cascadia Code',monospace; user-select: none; pointer-events: none;
}
.v3d-status .v3d-fps { margin-left: auto; color: #3fb950; }
.v3d-loading {
    position: absolute; top: 0; left: 0; right: 0; bottom: 0;
    display: flex; align-items: center; justify-content: center;
    background: rgba(13,17,23,0.92); backdrop-filter: blur(8px); z-index: 50;
    flex-direction: column; gap: 10px; color: #e6edf3; font-size: 12px;
}
.v3d-spinner {
    width: 28px; height: 28px; border: 3px solid #21262d;
    border-top-color: #58a6ff; border-radius: 50%;
    animation: v3dspin 0.7s linear infinite;
}
@keyframes v3dspin { to { transform: rotate(360deg); } }
.v3d-error {
    position: absolute; top: 0; left: 0; right: 0; bottom: 0;
    display: flex; align-items: center; justify-content: center;
    background: rgba(13,17,23,0.95); color: #f85149; font-size: 11px;
    padding: 20px; text-align: center; flex-direction: column; gap: 8px;
}
/* ── Side Panel ────────────────────────────────────────────── */
.v3d-panel {
    position: absolute; top: 44px; right: 10px; bottom: 36px; width: 240px; z-index: 15;
    background: rgba(13,17,23,0.92); backdrop-filter: blur(12px);
    border: 1px solid rgba(88,166,255,0.15); border-radius: 8px;
    display: flex; flex-direction: column; overflow: hidden;
    box-shadow: 0 8px 24px rgba(0,0,0,0.5); pointer-events: auto;
}
.v3d-panel-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 6px 10px; border-bottom: 1px solid rgba(48,54,61,0.5);
    font-size: 11px; font-weight: 600; color: #e6edf3; user-select: none;
}
.v3d-panel-header button {
    background: none; border: none; color: #8b949e; cursor: pointer;
    font-size: 14px; padding: 0; line-height: 1;
}
.v3d-panel-header button:hover { color: #f85149; }
.v3d-panel-body {
    flex: 1; overflow-y: auto; padding: 4px 0;
    scrollbar-width: thin; scrollbar-color: #30363d transparent;
}
.v3d-panel-body::-webkit-scrollbar { width: 4px; }
.v3d-panel-body::-webkit-scrollbar-thumb { background: #30363d; border-radius: 2px; }
.v3d-section-header {
    padding: 6px 10px; cursor: pointer; user-select: none;
    font-size: 10px; font-weight: 700; color: #8b949e; text-transform: uppercase;
    letter-spacing: 0.5px; border-bottom: 1px solid rgba(48,54,61,0.3);
    transition: color 0.2s;
}
.v3d-section-header:hover { color: #58a6ff; }
.v3d-section-header.open { color: #e6edf3; }
.v3d-section-body { display: none; padding: 6px 10px 10px; }
.v3d-section-body.open { display: block; }
.v3d-ctrl {
    display: flex; align-items: center; gap: 6px; margin-bottom: 6px;
    font-size: 10px; color: #c9d1d9;
}
.v3d-ctrl label { min-width: 62px; user-select: none; flex-shrink: 0; }
.v3d-ctrl input[type="range"] {
    flex: 1; -webkit-appearance: none; background: rgba(0,0,0,0.4); height: 3px;
    border-radius: 2px; border: 1px solid rgba(255,255,255,0.08); outline: none;
}
.v3d-ctrl input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none; height: 10px; width: 10px; border-radius: 50%;
    background: #58a6ff; cursor: pointer;
}
.v3d-ctrl select {
    flex: 1; appearance: none; background: #161b22; border: 1px solid rgba(139,148,158,0.2);
    border-radius: 4px; color: #e6edf3; font-size: 10px; padding: 3px 6px; outline: none;
}
.v3d-ctrl input[type="color"] {
    width: 28px; height: 22px; border: 1px solid rgba(139,148,158,0.3);
    border-radius: 4px; background: none; cursor: pointer; padding: 0;
}
.v3d-ctrl .v3d-val {
    min-width: 28px; text-align: right; font-family: 'SF Mono',monospace;
    font-size: 9px; color: #8b949e;
}
.v3d-ctrl input[type="checkbox"] {
    width: 14px; height: 14px; accent-color: #58a6ff; cursor: pointer;
}
/* Light list */
.v3d-light-item {
    display: flex; align-items: center; gap: 4px; padding: 4px 6px; margin-bottom: 3px;
    background: rgba(255,255,255,0.03); border-radius: 4px;
    border: 1px solid rgba(255,255,255,0.04); font-size: 10px; color: #c9d1d9;
}
.v3d-light-item.selected { border-color: #58a6ff; background: rgba(88,166,255,0.1); }
.v3d-light-item .li-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.v3d-light-item input[type="color"] { width: 20px; height: 16px; border: none; padding: 0; background: none; cursor: pointer; }
.v3d-light-item input[type="range"] { width: 50px; -webkit-appearance: none; height: 3px; background: rgba(255,255,255,0.15); border-radius: 2px; }
.v3d-light-item input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; height: 8px; width: 8px; border-radius: 50%; background: #58a6ff; }
.v3d-light-item button { background: none; border: none; color: #8b949e; cursor: pointer; font-size: 12px; padding: 0 2px; }
.v3d-light-item button:hover { color: #f85149; }
.v3d-light-add { display: flex; gap: 4px; margin-top: 6px; }
.v3d-light-add button {
    flex: 1; background: #21262d; border: 1px solid rgba(139,148,158,0.2); border-radius: 4px;
    color: #58a6ff; font-size: 10px; padding: 4px; cursor: pointer;
}
.v3d-light-add button:hover { background: #58a6ff; color: #0d1117; }
.v3d-light-add select {
    flex: 1; appearance: none; background: #161b22; border: 1px solid rgba(139,148,158,0.2);
    border-radius: 4px; color: #e6edf3; font-size: 10px; padding: 3px 6px;
}
.v3d-panel-btn {
    background: rgba(88,166,255,0.15) !important; border-color: rgba(88,166,255,0.3) !important;
    color: #58a6ff !important;
}
.v3d-panel-btn.active {
    background: #58a6ff !important; color: #0d1117 !important;
}
`;

function injectCSS() {
    if (document.getElementById('v3d-pro-css')) return;
    const style = document.createElement('style');
    style.id = 'v3d-pro-css';
    style.textContent = VIEWER_CSS;
    document.head.appendChild(style);
}

// ═══════════════════════════════════════════════════════════════════════════
//  THREE.JS LOADER — dynamic import with fallback
// ═══════════════════════════════════════════════════════════════════════════
let THREE = null;
let OrbitControls = null;
let GLTFLoader = null;
let OBJLoader = null;
let STLLoader = null;
let FBXLoader = null;
let TransformControls = null;
let RGBELoader = null;
let threeReady = false;
let threeError = null;

// Resolve the base path for our extension's files
function getExtensionPath() {
    // The current script URL tells us where our extension lives
    try {
        const url = new URL(import.meta.url);
        return url.pathname.substring(0, url.pathname.lastIndexOf('/'));
    } catch {
        // Fallback: find our extension by searching for it
        const scripts = document.querySelectorAll('script[src*="viewer3d"]');
        if (scripts.length > 0) {
            const src = scripts[0].src;
            return src.substring(0, src.lastIndexOf('/'));
        }
        return '/extensions/comfyui-3d-viewer-pro';
    }
}

async function loadThreeJS() {
    if (threeReady) return true;
    if (threeError) return false;

    const basePath = getExtensionPath();
    try {
        console.log('[3D Viewer Pro] Loading Three.js from:', basePath);

        THREE = await import(`${basePath}/lib/three.module.min.js`);
        console.log('[3D Viewer Pro] Three.js core loaded');

        const orbitMod = await import(`${basePath}/lib/OrbitControls.js`);
        OrbitControls = orbitMod.OrbitControls;
        console.log('[3D Viewer Pro] OrbitControls loaded');

        const gltfMod = await import(`${basePath}/lib/GLTFLoader.js`);
        GLTFLoader = gltfMod.GLTFLoader;
        console.log('[3D Viewer Pro] GLTFLoader loaded');

        try {
            const objMod = await import(`${basePath}/lib/OBJLoader.js`);
            OBJLoader = objMod.OBJLoader;
            console.log('[3D Viewer Pro] OBJLoader loaded');
        } catch (e) { console.warn('[3D Viewer Pro] OBJLoader failed:', e.message); }

        try {
            const stlMod = await import(`${basePath}/lib/STLLoader.js`);
            STLLoader = stlMod.STLLoader;
            console.log('[3D Viewer Pro] STLLoader loaded');
        } catch (e) { console.warn('[3D Viewer Pro] STLLoader failed:', e.message); }

        try {
            const fbxMod = await import(`${basePath}/lib/FBXLoader.js`);
            FBXLoader = fbxMod.FBXLoader;
            console.log('[3D Viewer Pro] FBXLoader loaded');
        } catch (e) { console.warn('[3D Viewer Pro] FBXLoader failed:', e.message); }

        try {
            const tcMod = await import(`${basePath}/lib/TransformControls.js`);
            TransformControls = tcMod.TransformControls;
            console.log('[3D Viewer Pro] TransformControls loaded');
        } catch (e) { console.warn('[3D Viewer Pro] TransformControls failed:', e.message); }

        try {
            const rgbeMod = await import(`${basePath}/lib/RGBELoader.js`);
            RGBELoader = rgbeMod.RGBELoader;
            console.log('[3D Viewer Pro] RGBELoader loaded');
        } catch (e) { console.warn('[3D Viewer Pro] RGBELoader failed:', e.message); }

        threeReady = true;
        console.log('[3D Viewer Pro] All libraries loaded successfully');
        return true;
    } catch (err) {
        threeError = err;
        console.error('[3D Viewer Pro] Failed to load Three.js:', err);
        return false;
    }
}

// ═══════════════════════════════════════════════════════════════════════════
//  3D VIEWER CLASS — self-contained viewer
// ═══════════════════════════════════════════════════════════════════════════
class Viewer3D {
    constructor(container, width, height) {
        this.container = container;
        this.width = width;
        this.height = height;
        this.model = null;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.mixer = null;
        this.clock = null;
        this.lights = [];
        this.gridHelper = null;
        this.axesHelper = null;
        this.animId = null;
        this.showGrid = true;
        this.showAxes = true;
        this.renderMode = 'color';
        this.savedMaterials = new Map();
        this.transformControls = null;
        this.modelInfo = null;
        this.fpsFrames = 0;
        this.fpsTime = performance.now();
        this.fps = 0;

        // ── Extended state (Preset Studio features) ──
        this.lightMeta = [];          // [{name, type, light, helper}] — trackable light list
        this.selectedLightIdx = -1;   // index into lightMeta for gizmo selection
        this._bgColor = '#e8e8e8';    // CSS background (separated from scene.background)
        this.hdriEnvMap = null;        // PMREMGenerator result for PBR reflections
        this.hdriTexture = null;       // raw HDRI texture
        this.colorGrading = {
            brightness: 1, contrast: 1, saturation: 1,
            sharpenIntensity: 0, chromaticAberration: 0,
            toneMappingType: 4, exposure: 1.2,
        };
        this.composer = null;
        this.colorGradingPass = null;
    }

    async init() {
        if (!THREE) return false;

        // Renderer
        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            preserveDrawingBuffer: true,
        });
        this.renderer.setSize(this.width, this.height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.0;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;

        // Scene — background is handled by CSS on the canvas wrapper so that
        // tone mapping and color grading do NOT affect the background color.
        this.scene = new THREE.Scene();
        this.scene.background = null;

        // Camera
        this.camera = new THREE.PerspectiveCamera(50, this.width / this.height, 0.01, 1000);
        this.camera.position.set(2.5, 1.8, 2.5);

        // Controls
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.08;
        this.controls.rotateSpeed = 0.8;
        this.controls.enablePan = true;
        this.controls.screenSpacePanning = true;

        // Transform Gizmo
        if (TransformControls) {
            this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
            this.transformControls.addEventListener('dragging-changed', (event) => {
                this.controls.enabled = !event.value;
            });
            this.scene.add(this.transformControls.getHelper());
        }

        // Clock for animations
        this.clock = new THREE.Clock();

        // Setup scene
        this._setupGrid();
        this._setupAxes();
        this._applyProductStudioPreset();
        this._setupGroundPlane();

        // Add canvas
        this.canvasWrap = this.container.querySelector('.v3d-canvas-wrap');
        if (this.canvasWrap) {
            this.canvasWrap.appendChild(this.renderer.domElement);
        }

        // Post-processing composer
        await this._initComposer();

        // Start render loop
        this._animate();
        return true;
    }

    _setupGrid() {
        if (this.gridHelper) this.scene.remove(this.gridHelper);
        if (!this.showGrid) return;
        this.gridHelper = new THREE.GridHelper(10, 20, 0x444466, 0x333355);
        this.gridHelper.material.opacity = 0.3;
        this.gridHelper.material.transparent = true;
        this.gridHelper.material.depthWrite = false;
        this.scene.add(this.gridHelper);
    }

    _setupAxes() {
        if (this.axesHelper) this.scene.remove(this.axesHelper);
        if (!this.showAxes) return;
        this.axesHelper = new THREE.AxesHelper(1.5);
        this.axesHelper.material.depthTest = false;
        this.axesHelper.renderOrder = 999;
        this.scene.add(this.axesHelper);
    }

    async _initComposer() {
        try {
            // Dynamic import of post-processing modules (relative to extensions dir)
            const extBase = import.meta.url.replace(/\/[^/]+$/, '');
            const { EffectComposer, RenderPass, ShaderPass, OutputPass } =
                await import(extBase + '/lib/EffectComposer.js');
            const { ColorGradingShader } =
                await import(extBase + '/lib/ColorGradingShader.js');

            // Disable renderer's built-in tone mapping — the shader handles it now
            this._origToneMapping = this.renderer.toneMapping;
            this._origExposure = this.renderer.toneMappingExposure;
            this.renderer.toneMapping = THREE.NoToneMapping;
            this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

            this.composer = new EffectComposer(this.renderer);

            // Pass 1: Render the scene (linear, no tone mapping)
            const renderPass = new RenderPass(this.scene, this.camera);
            renderPass.clearAlpha = 0; // preserve alpha for CSS background
            this.composer.addPass(renderPass);

            // Pass 2: Color grading uber-shader (tone mapping + all effects)
            const cgPass = new ShaderPass(ColorGradingShader);
            cgPass.uniforms['resolution'].value = new THREE.Vector2(this.width, this.height);
            cgPass.uniforms['toneMappingType'].value = 4; // ACES Filmic
            cgPass.uniforms['exposure'].value = 1.2;
            cgPass.uniforms['shadowsBalance'].value = new THREE.Vector3(0, 0, 0);
            cgPass.uniforms['midtonesBalance'].value = new THREE.Vector3(0, 0, 0);
            cgPass.uniforms['highlightsBalance'].value = new THREE.Vector3(0, 0, 0);
            cgPass.uniforms['lift'].value = new THREE.Vector3(0, 0, 0);
            cgPass.uniforms['gamma'].value = new THREE.Vector3(1, 1, 1);
            cgPass.uniforms['gain'].value = new THREE.Vector3(1, 1, 1);
            this.colorGradingPass = cgPass;
            this.composer.addPass(cgPass);

            // Pass 3: Output to screen
            const outPass = new OutputPass();
            this.composer.addPass(outPass);

            console.log('[3D Viewer Pro] EffectComposer initialized with color grading pipeline');
        } catch (err) {
            console.error('[3D Viewer Pro] EffectComposer init failed, falling back to direct render:', err);
            this.composer = null;
            this.colorGradingPass = null;
        }
    }

    _setupGroundPlane() {
        const geo = new THREE.PlaneGeometry(20, 20);
        const mat = new THREE.ShadowMaterial({ opacity: 0.25 });
        const plane = new THREE.Mesh(geo, mat);
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = -0.001;
        plane.receiveShadow = true;
        this.scene.add(plane);
    }

    _setupLighting(preset) {
        this.currentLightRig = preset;
        // Remove old lights
        this.lights.forEach(l => { this.scene.remove(l); if (l.dispose) l.dispose(); });
        this.lights = [];

        const addLight = (light) => { this.scene.add(light); this.lights.push(light); };

        switch (preset) {
            case 'studio':
                addLight(new THREE.AmbientLight(0x404060, 0.4));
                const key = new THREE.DirectionalLight(0xfff0e0, 1.2);
                key.position.set(3, 5, 4);
                key.castShadow = true;
                key.shadow.mapSize.set(2048, 2048);
                key.shadow.camera.near = 0.1; key.shadow.camera.far = 30;
                key.shadow.camera.left = -5; key.shadow.camera.right = 5;
                key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
                key.shadow.bias = -0.0005;
                addLight(key);
                const fill = new THREE.DirectionalLight(0xc0d0ff, 0.5);
                fill.position.set(-3, 2, 2);
                addLight(fill);
                const rim = new THREE.DirectionalLight(0xffffff, 0.3);
                rim.position.set(0, 3, -4);
                addLight(rim);
                addLight(new THREE.HemisphereLight(0x8899bb, 0x445566, 0.3));
                break;
            case 'outdoor':
                addLight(new THREE.AmbientLight(0x6688cc, 0.3));
                const sun = new THREE.DirectionalLight(0xffeedd, 1.5);
                sun.position.set(5, 8, 3); sun.castShadow = true;
                sun.shadow.mapSize.set(2048, 2048);
                addLight(sun);
                addLight(new THREE.HemisphereLight(0x87ceeb, 0x362d1b, 0.6));
                break;
            case 'dramatic':
                addLight(new THREE.AmbientLight(0x111122, 0.15));
                const spot = new THREE.SpotLight(0xff9944, 2.0, 20, Math.PI/6, 0.5, 1);
                spot.position.set(4, 4, 2); spot.castShadow = true;
                addLight(spot);
                const dRim = new THREE.DirectionalLight(0x4466ff, 0.8);
                dRim.position.set(-3, 2, -3);
                addLight(dRim);
                break;
            case 'flat':
                addLight(new THREE.AmbientLight(0xffffff, 0.8));
                addLight(new THREE.HemisphereLight(0xffffff, 0xcccccc, 0.5));
                const front = new THREE.DirectionalLight(0xffffff, 0.3);
                front.position.set(0, 2, 5);
                addLight(front);
                break;
            case 'rim':
                addLight(new THREE.AmbientLight(0x111133, 0.2));
                [[0xff6644,-3,3,-3],[0x4488ff,3,3,-3],[0x44ff88,0,4,-2]].forEach(([c,x,y,z]) => {
                    const l = new THREE.DirectionalLight(c, 0.9);
                    l.position.set(x,y,z); addLight(l);
                });
                const fRim = new THREE.DirectionalLight(0x333344, 0.3);
                fRim.position.set(0, 1, 4); addLight(fRim);
                break;
            case 'product_studio': {
                // Key light: warm, upper-right-front — iluminación principal del sujeto
                const psKey = new THREE.DirectionalLight(0xfff8f0, 2.0);
                psKey.position.set(5, 8, 4);
                psKey.castShadow = true;
                psKey.shadow.mapSize.set(2048, 2048);
                psKey.shadow.camera.near = 0.1;
                psKey.shadow.camera.far = 40;
                psKey.shadow.camera.left = -6;
                psKey.shadow.camera.right = 6;
                psKey.shadow.camera.top = 6;
                psKey.shadow.camera.bottom = -6;
                psKey.shadow.bias = -0.0005;
                addLight(psKey);

                // Fill light: cool, left-front — rellena sombras sin crear las propias
                const psFill = new THREE.DirectionalLight(0xe8f0ff, 0.7);
                psFill.position.set(-5, 3, 4);
                addLight(psFill);

                // Rim light: behind + above — separa el sujeto del fondo
                const psRim = new THREE.DirectionalLight(0xf0f4ff, 1.0);
                psRim.position.set(0, 5, -6);
                addLight(psRim);

                // Ambient mínimo para que ninguna sombra quede completamente negra
                addLight(new THREE.AmbientLight(0xfff0e8, 0.08));
                break;
            }
        }
        this._syncLightMeta();
    }

    /**
     * Aplica el Preset Studio de producto automáticamente al iniciar el viewer.
     * Establece: iluminación 3-point calibrada, fondo gris neutro #e8e8e8,
     * y exposición 1.2 para un look comercial limpio.
     * No recibe parámetros. Modifica scene.background, renderer.toneMappingExposure,
     * y la rig de luces.
     */
    _applyProductStudioPreset() {
        this._setBgColor('#e8e8e8');
        this.renderer.toneMappingExposure = 1.2;
        this._setupLighting('product_studio');
    }

    // ═══════════════════════════════════════════════════════════════════
    //  BACKGROUND — CSS-based so color grading doesn't affect it
    // ═══════════════════════════════════════════════════════════════════

    /**
     * Set viewport background via CSS. scene.background stays null so the
     * canvas is transparent and only 3D content gets tone-mapped / graded.
     * @param {string} color - hex color string e.g. '#e8e8e8'
     */
    _setBgColor(color) {
        this._bgColor = color;
        const wrap = this.container.querySelector('.v3d-canvas-wrap');
        if (wrap) wrap.style.background = color;
    }

    // ═══════════════════════════════════════════════════════════════════
    //  ZOOM (dolly) — moves camera along look-at axis without changing FOV
    // ═══════════════════════════════════════════════════════════════════

    /** @returns {number} distance from camera to orbit target */
    getZoom() {
        return this.camera.position.distanceTo(this.controls.target);
    }

    /**
     * Dolly camera to a specific distance from the orbit target.
     * @param {number} distance - desired distance (positive)
     */
    setZoom(distance) {
        const dir = this.camera.position.clone().sub(this.controls.target).normalize();
        this.camera.position.copy(this.controls.target).add(dir.multiplyScalar(Math.max(0.1, distance)));
        this.controls.update();
    }

    // ═══════════════════════════════════════════════════════════════════
    //  COLOR GRADING — GPU post-processing via EffectComposer
    // ═══════════════════════════════════════════════════════════════════

    /**
     * Apply color grading via GPU shader uniforms.
     * Falls back to CSS filters if composer is not available.
     * @param {Object} opts — any subset of colorGrading properties
     */
    setColorGrading(opts) {
        Object.assign(this.colorGrading, opts);

        if (this.colorGradingPass) {
            const u = this.colorGradingPass.uniforms;
            // Map simple float/int uniforms directly
            const directKeys = [
                'brightness', 'contrast', 'saturation',
                'sharpenIntensity', 'chromaticAberration',
                'toneMappingType', 'exposure',
            ];
            for (const key of directKeys) {
                if (key in this.colorGrading && u[key]) {
                    u[key].value = this.colorGrading[key];
                }
            }
        } else {
            // Fallback: CSS filters (BCS only)
            const { brightness, contrast, saturation } = this.colorGrading;
            this.renderer.domElement.style.filter =
                `brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`;
        }
    }

    /**
     * Update the curves LUT texture from a 256-element array per channel.
     * @param {Uint8Array} lutData — 256×1 RGBA pixel data (1024 bytes)
     */
    setCurvesLUT(lutData) {
        if (!this.colorGradingPass) return;
        const u = this.colorGradingPass.uniforms;
        if (u['tCurvesLUT'].value) {
            u['tCurvesLUT'].value.dispose();
        }
        const tex = new THREE.DataTexture(lutData, 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        u['tCurvesLUT'].value = tex;
        u['curvesEnabled'].value = 1.0;
    }

    /**
     * Disable curves LUT (identity).
     */
    clearCurvesLUT() {
        if (!this.colorGradingPass) return;
        this.colorGradingPass.uniforms['curvesEnabled'].value = 0.0;
    }

    // ═══════════════════════════════════════════════════════════════════
    //  HDRI — load .hdr file into scene.environment for PBR reflections
    // ═══════════════════════════════════════════════════════════════════

    /**
     * Load an HDRI file and set it as scene.environment (PBR reflections).
     * Uses PMREMGenerator to prefilter the environment for roughness levels.
     * @param {string} url - URL to the .hdr file
     * @param {boolean} showAsBg - also set as scene.background
     * @returns {Promise<void>}
     */
    async loadHDRI(url, showAsBg = false) {
        if (!RGBELoader || !THREE) {
            console.warn('[3D Viewer Pro] RGBELoader not available');
            return;
        }
        return new Promise((resolve, reject) => {
            const loader = new RGBELoader();
            loader.load(url, (texture) => {
                const pmrem = new THREE.PMREMGenerator(this.renderer);
                pmrem.compileEquirectangularShader();
                const envMap = pmrem.fromEquirectangular(texture).texture;
                pmrem.dispose();
                texture.dispose();

                // Dispose previous
                if (this.hdriEnvMap) this.hdriEnvMap.dispose();

                this.hdriEnvMap = envMap;
                this.hdriTexture = texture;
                this.scene.environment = envMap;

                if (showAsBg) {
                    this.scene.background = envMap;
                } else {
                    this.scene.background = null;
                }

                console.log('[3D Viewer Pro] HDRI loaded:', url);
                resolve();
            }, undefined, (err) => {
                console.error('[3D Viewer Pro] HDRI load error:', err);
                reject(err);
            });
        });
    }

    /** Remove HDRI environment and revert to default */
    clearHDRI() {
        if (this.hdriEnvMap) { this.hdriEnvMap.dispose(); this.hdriEnvMap = null; }
        this.hdriTexture = null;
        this.scene.environment = null;
        this.scene.background = null;
    }

    // ═══════════════════════════════════════════════════════════════════
    //  LIGHT MANAGEMENT — add, remove, select, update individual lights
    // ═══════════════════════════════════════════════════════════════════

    /** Convert color temperature in Kelvin (1000-15000) to THREE.Color */
    static kelvinToColor(kelvin) {
        const t = kelvin / 100;
        let r, g, b;
        if (t <= 66) {
            r = 255;
            g = Math.max(0, Math.min(255, 99.47 * Math.log(t) - 161.12));
            b = t <= 19 ? 0 : Math.max(0, Math.min(255, 138.52 * Math.log(t - 10) - 305.04));
        } else {
            r = Math.max(0, Math.min(255, 329.70 * Math.pow(t - 60, -0.1332)));
            g = Math.max(0, Math.min(255, 288.12 * Math.pow(t - 60, -0.0755)));
            b = 255;
        }
        return new THREE.Color(r / 255, g / 255, b / 255);
    }

    /**
     * Add a new light to the scene with tracking metadata.
     * @param {string} type - 'PointLight'|'DirectionalLight'|'SpotLight'|'RectAreaLight'|'HemisphereLight'|'AmbientLight'
     * @param {object} config - {color, intensity, position, castShadow, temperature}
     * @returns {number} index in lightMeta
     */
    addSceneLight(type = 'PointLight', config = {}) {
        const color = config.color || 0xffffff;
        const intensity = config.intensity ?? 1.0;
        let light;

        switch (type) {
            case 'PointLight':
                light = new THREE.PointLight(color, intensity, config.distance || 0, config.decay ?? 2);
                light.position.set(2, 3, 2);
                break;
            case 'DirectionalLight':
                light = new THREE.DirectionalLight(color, intensity);
                light.position.set(3, 5, 3);
                break;
            case 'SpotLight':
                light = new THREE.SpotLight(color, intensity, config.distance || 15, config.angle || Math.PI / 6, config.penumbra || 0.3);
                light.position.set(2, 5, 2);
                break;
            case 'HemisphereLight':
                light = new THREE.HemisphereLight(color, config.groundColor || 0x444444, intensity);
                break;
            case 'AmbientLight':
                light = new THREE.AmbientLight(color, intensity);
                break;
            default:
                light = new THREE.PointLight(color, intensity);
                light.position.set(2, 3, 2);
        }

        if (config.castShadow && light.castShadow !== undefined) {
            light.castShadow = true;
            if (light.shadow) {
                light.shadow.mapSize.set(1024, 1024);
            }
        }

        if (config.position) light.position.set(...config.position);
        if (config.temperature) light.color.copy(Viewer3D.kelvinToColor(config.temperature));

        this.scene.add(light);

        const meta = {
            name: `${type.replace('Light', '')} ${this.lightMeta.length + 1}`,
            type,
            light,
            intensity,
            temperature: config.temperature || 6500,
        };
        this.lightMeta.push(meta);
        this.lights.push(light);
        return this.lightMeta.length - 1;
    }

    /** Remove a tracked light by index */
    removeSceneLight(index) {
        if (index < 0 || index >= this.lightMeta.length) return;
        const meta = this.lightMeta[index];
        this.scene.remove(meta.light);
        if (meta.light.dispose) meta.light.dispose();
        const li = this.lights.indexOf(meta.light);
        if (li !== -1) this.lights.splice(li, 1);
        this.lightMeta.splice(index, 1);
        if (this.selectedLightIdx === index) {
            this.selectedLightIdx = -1;
            if (this.transformControls) this.transformControls.detach();
        } else if (this.selectedLightIdx > index) {
            this.selectedLightIdx--;
        }
    }

    /** Attach the transform gizmo to a light by index (toggle off if same) */
    selectLight(index) {
        if (!this.transformControls) return;
        if (index === this.selectedLightIdx) {
            this.transformControls.detach();
            this.selectedLightIdx = -1;
            return;
        }
        if (index < 0 || index >= this.lightMeta.length) return;
        const meta = this.lightMeta[index];
        this.transformControls.attach(meta.light);
        this.transformControls.setMode('translate');
        this.transformControls.enabled = true;
        this.selectedLightIdx = index;
    }

    /**
     * Update a property of a tracked light.
     * @param {number} index
     * @param {'intensity'|'color'|'temperature'} prop
     * @param {*} value
     */
    updateLightProperty(index, prop, value) {
        if (index < 0 || index >= this.lightMeta.length) return;
        const meta = this.lightMeta[index];
        switch (prop) {
            case 'intensity':
                meta.light.intensity = value;
                meta.intensity = value;
                break;
            case 'color':
                meta.light.color.set(value);
                break;
            case 'temperature':
                meta.temperature = value;
                meta.light.color.copy(Viewer3D.kelvinToColor(value));
                break;
        }
    }

    /**
     * Rebuild lightMeta from the current lights added by a preset.
     * Called after _setupLighting so the panel can list/control them.
     */
    _syncLightMeta() {
        this.lightMeta = [];
        const typeNames = {
            AmbientLight: 'Ambient',
            DirectionalLight: 'Directional',
            HemisphereLight: 'Hemisphere',
            SpotLight: 'Spot',
            PointLight: 'Point',
            RectAreaLight: 'Area',
        };
        this.lights.forEach((l, i) => {
            const typeName = typeNames[l.type] || l.type;
            this.lightMeta.push({
                name: `${typeName} ${i + 1}`,
                type: l.type,
                light: l,
                intensity: l.intensity,
                temperature: 6500,
            });
        });
    }

    async loadModel(url, format, settings = {}) {
        // Remove previous model
        if (this.model) {
            this.scene.remove(this.model);
            this.model.traverse(child => {
                if (child.isMesh) {
                    child.geometry?.dispose();
                    const mats = Array.isArray(child.material) ? child.material : [child.material];
                    mats.forEach(m => { m.map?.dispose(); m.dispose(); });
                }
            });
            this.model = null;
        }
        if (this.mixer) { this.mixer.stopAllAction(); this.mixer = null; }

        let loaded;
        format = format.toLowerCase();

        if ((format === 'glb' || format === 'gltf') && GLTFLoader) {
            const loader = new GLTFLoader();
            loaded = await new Promise((resolve, reject) => {
                loader.load(url, gltf => resolve({ model: gltf.scene, animations: gltf.animations }),
                    undefined, reject);
            });
        } else if (format === 'obj' && OBJLoader) {
            const loader = new OBJLoader();
            loaded = await new Promise((resolve, reject) => {
                loader.load(url, obj => {
                    obj.traverse(c => {
                        if (c.isMesh && (!c.material || c.material.type === 'MeshBasicMaterial')) {
                            c.material = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.5 });
                        }
                    });
                    resolve({ model: obj, animations: [] });
                }, undefined, reject);
            });
        } else if (format === 'stl' && STLLoader) {
            const loader = new STLLoader();
            loaded = await new Promise((resolve, reject) => {
                loader.load(url, geo => {
                    geo.computeVertexNormals();
                    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x7799bb, roughness: 0.4 }));
                    mesh.castShadow = true; mesh.receiveShadow = true;
                    const group = new THREE.Group(); group.add(mesh);
                    resolve({ model: group, animations: [] });
                }, undefined, reject);
            });
        } else if (format === 'fbx' && FBXLoader) {
            const loader = new FBXLoader();
            loaded = await new Promise((resolve, reject) => {
                loader.load(url, fbx => resolve({ model: fbx, animations: fbx.animations || [] }),
                    undefined, reject);
            });
        } else {
            throw new Error(`Format '${format}' not supported or loader not available`);
        }

        this.model = loaded.model;

        // Enable shadows on all meshes
        this.model.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; }});

        // Apply up direction
        const up = settings.up_direction || 'Y';
        if (up === 'Z') this.model.rotation.x = -Math.PI / 2;
        else if (up === '-Y') this.model.rotation.z = Math.PI;
        else if (up === '-Z') this.model.rotation.x = Math.PI / 2;
        this.model.updateMatrixWorld(true);

        // Auto-scale
        const box = new THREE.Box3().setFromObject(this.model);
        const size = new THREE.Vector3(); box.getSize(size);
        const center = new THREE.Vector3(); box.getCenter(center);

        if (settings.auto_scale !== false) {
            const maxDim = Math.max(size.x, size.y, size.z);
            if (maxDim > 0) this.model.scale.multiplyScalar(2.0 / maxDim);
        }
        if (settings.scale && settings.scale !== 1.0) {
            this.model.scale.multiplyScalar(settings.scale);
        }

        // Center dynamically by bounding box offset translation
        if (settings.center_model !== false) {
            this.model.updateMatrixWorld(true);
            const box2 = new THREE.Box3().setFromObject(this.model);
            const center2 = new THREE.Vector3(); box2.getCenter(center2);
            this.model.position.sub(center2);
            
            // Wrap in an origin group to protect hierarchical transforms
            const wrapperGroup = new THREE.Group();
            wrapperGroup.add(this.model);
            this.model = wrapperGroup;
        }

        this.scene.add(this.model);

        if (this.transformControls) {
            this.transformControls.detach();
            this.transformControls.enabled = false;
        }

        // Fit camera and apply 3/4 angle default
        this._zoomToFit();
        this.setCameraPreset('three_quarter');

        // Setup animations
        if (loaded.animations && loaded.animations.length > 0) {
            this.mixer = new THREE.AnimationMixer(this.model);
            const action = this.mixer.clipAction(loaded.animations[0]);
            action.play();
        }

        // Extract info
        this._extractModelInfo();

        return loaded;
    }

    _zoomToFit() {
        if (!this.model) return;
        const box = new THREE.Box3().setFromObject(this.model);
        const center = new THREE.Vector3(); box.getCenter(center);
        const size = new THREE.Vector3(); box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z);
        const fov = this.camera.fov * (Math.PI / 180);
        const dist = (maxDim / 2) / Math.tan(fov / 2) * 1.4;

        this.controls.target.copy(center);
        this.camera.position.set(
            center.x + dist * 0.5,
            center.y + dist * 0.4,
            center.z + dist * 0.7
        );
        this.camera.lookAt(center);
        this.controls.update();
    }

    _extractModelInfo() {
        if (!this.model) { this.modelInfo = null; return; }
        let verts = 0, faces = 0, meshes = 0;
        this.model.traverse(c => {
            if (c.isMesh) {
                meshes++;
                const g = c.geometry;
                if (g) {
                    verts += g.attributes.position ? g.attributes.position.count : 0;
                    faces += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
                }
            }
        });
        const box = new THREE.Box3().setFromObject(this.model);
        const s = new THREE.Vector3(); box.getSize(s);
        this.modelInfo = { verts, faces: Math.round(faces), meshes,
            dims: `${s.x.toFixed(2)}×${s.y.toFixed(2)}×${s.z.toFixed(2)}` };
    }

    setRenderMode(mode) {
        // Restore originals first
        this._restoreMaterials();
        this.renderMode = mode;
        if (mode === 'color' || !this.model) return;

        this._saveMaterials();
        let mat;
        switch (mode) {
            case 'wireframe':
                mat = new THREE.MeshBasicMaterial({ color: 0x00ffaa, wireframe: true });
                break;
            case 'normal':
                mat = new THREE.MeshNormalMaterial();
                break;
            case 'depth':
                mat = new THREE.ShaderMaterial({
                    vertexShader: `varying float vD; void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);vD=-mv.z;gl_Position=projectionMatrix*mv;}`,
                    fragmentShader: `varying float vD;void main(){float d=clamp(1.0-(vD-0.1)/(20.0-0.1),0.0,1.0);gl_FragColor=vec4(vec3(d),1.0);}`,
                });
                break;
            case 'matcap':
                mat = new THREE.ShaderMaterial({
                    vertexShader: `varying vec3 vN,vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
                    fragmentShader: `varying vec3 vN,vV;void main(){vec3 n=normalize(vN);vec3 v=normalize(vV);float f=pow(1.0-max(dot(n,v),0.0),2.0);vec3 w=vec3(0.85,0.75,0.65),c=vec3(0.3,0.35,0.5);vec3 col=mix(w,c,f);float d=max(dot(n,normalize(vec3(0.5,1.0,0.3))),0.0);col*=0.5+0.5*d;gl_FragColor=vec4(col,1.0);}`,
                });
                break;
            case 'ao':
                mat = new THREE.ShaderMaterial({
                    vertexShader: `varying vec3 vN,vP;void main(){vN=normalize(normalMatrix*normal);vP=(modelViewMatrix*vec4(position,1.0)).xyz;gl_Position=projectionMatrix*vec4(vP,1.0);}`,
                    fragmentShader: `varying vec3 vN,vP;void main(){vec3 n=normalize(vN);float ao=0.5+0.5*n.y;float e=1.0-abs(dot(n,normalize(-vP)));ao*=1.0-0.3*e;gl_FragColor=vec4(vec3(ao),1.0);}`,
                });
                break;
            case 'uv':
                mat = new THREE.ShaderMaterial({
                    vertexShader: `varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
                    fragmentShader: `varying vec2 vU;void main(){gl_FragColor=vec4(vU.x,vU.y,0.0,1.0);}`,
                });
                break;
            case 'silhouette':
                mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
                break;
            case 'mask':
                mat = new THREE.MeshBasicMaterial({ color: 0x000000 });
                break;
        }
        if (mat) {
            this.model.traverse(c => { if (c.isMesh) c.material = mat; });
        }
    }

    _saveMaterials() {
        this.savedMaterials.clear();
        if (this.model) {
            this.model.traverse(c => { if (c.isMesh) this.savedMaterials.set(c.uuid, c.material); });
        }
    }

    _restoreMaterials() {
        if (this.savedMaterials.size === 0) return;
        if (this.model) {
            this.model.traverse(c => {
                if (c.isMesh && this.savedMaterials.has(c.uuid)) c.material = this.savedMaterials.get(c.uuid);
            });
        }
        this.savedMaterials.clear();
    }

    setCameraPreset(name) {
        if (!this.model) return;
        const box = new THREE.Box3().setFromObject(this.model);
        const center = new THREE.Vector3(); box.getCenter(center);
        const size = new THREE.Vector3(); box.getSize(size);
        const d = Math.max(size.x, size.y, size.z) * 2.0;
        this.controls.target.copy(center);
        const p = {
            front: [center.x,center.y,center.z+d], back: [center.x,center.y,center.z-d],
            left: [center.x-d,center.y,center.z], right: [center.x+d,center.y,center.z],
            top: [center.x,center.y+d,center.z+0.001], bottom: [center.x,center.y-d,center.z+0.001],
            isometric: [center.x+d*0.577,center.y+d*0.577,center.z+d*0.577],
            three_quarter: [center.x+d*0.5,center.y+d*0.35,center.z+d*0.75],
        }[name];
        if (p) { this.camera.position.set(...p); this.camera.lookAt(center); this.controls.update(); }
    }

    setBackground(color) { this._setBgColor(color); }

    resize(w, h) {
        this.width = w; this.height = h;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
        if (this.composer) {
            this.composer.setSize(w, h);
            if (this.colorGradingPass) {
                this.colorGradingPass.uniforms['resolution'].value.set(w, h);
            }
        }
    }

    captureScreenshot() {
        if (this.composer) this.composer.render();
        else this.renderer.render(this.scene, this.camera);
        // Composite: CSS background + transparent canvas content
        const off = document.createElement('canvas');
        off.width = this.width; off.height = this.height;
        const ctx = off.getContext('2d');
        ctx.fillStyle = this._bgColor || '#e8e8e8';
        ctx.fillRect(0, 0, off.width, off.height);
        ctx.drawImage(this.renderer.domElement, 0, 0, off.width, off.height);
        const url = off.toDataURL('image/png');
        const a = document.createElement('a');
        a.download = `3dviewer_${Date.now()}.png`;
        a.href = url; a.click();
    }

    _animate() {
        this.animId = requestAnimationFrame(() => this._animate());
        if (this.mixer) this.mixer.update(this.clock.getDelta());
        this.controls.update();
        if (this.composer) this.composer.render();
        else this.renderer.render(this.scene, this.camera);

        // FPS
        this.fpsFrames++;
        const now = performance.now();
        if (now - this.fpsTime >= 1000) {
            this.fps = Math.round(this.fpsFrames * 1000 / (now - this.fpsTime));
            this.fpsFrames = 0;
            this.fpsTime = now;
        }
    }

    dispose() {
        if (this.animId) cancelAnimationFrame(this.animId);
        this.composer?.dispose();
        this.controls?.dispose();
        this.renderer?.dispose();
    }
}


// ═══════════════════════════════════════════════════════════════════════════
//  COMFYUI EXTENSION — node interception and widget creation
// ═══════════════════════════════════════════════════════════════════════════
const viewerInstances = new Map(); // nodeId -> Viewer3D

app.registerExtension({
    name: "comfy.viewer3dpro",

    async setup() {
        injectCSS();
        console.log('[3D Viewer Pro] Extension setup complete');
    },

    async beforeRegisterNodeDef(nodeType, nodeData, _app) {

        // ════════════════════════════════════════════════════════════
        //  LoadAndPreview3DModelPro — inject upload button & viewer
        // ════════════════════════════════════════════════════════════
        if (nodeData.name === "LoadAndPreview3DModelPro") {
            const origCreated = nodeType.prototype.onNodeCreated;
            nodeType.prototype.onNodeCreated = function() {
                if (origCreated) origCreated.apply(this, arguments);

                const node = this;
                
                // 1. Add Upload Button
                this.addWidget("button", "📂 Upload 3D Model", null, () => {
                    const inp = document.createElement('input');
                    inp.type = 'file';
                    inp.accept = '.glb,.gltf,.obj,.stl,.fbx';
                    inp.onchange = async (e) => {
                        const file = e.target.files[0];
                        if (!file) return;
                        const fd = new FormData();
                        fd.append('file', file);
                        try {
                            const resp = await fetch('/viewer3d/upload', { method: 'POST', body: fd });
                            const result = await resp.json();
                            if (result.status === 'ok') {
                                // Dynamically update the model dropdown list
                                const modelWidget = node.widgets.find(w => w.name === "model_file");
                                if (modelWidget) {
                                    if (!modelWidget.options.values.includes(result.filename)) {
                                        modelWidget.options.values.push(result.filename);
                                    }
                                    modelWidget.value = result.filename;
                                    if (modelWidget.callback) modelWidget.callback(result.filename);
                                }
                                alert(`✅ Uploaded: ${result.filename}\nIt has been automatically loaded!`);
                            } else {
                                alert(`❌ Upload failed: ${result.message}`);
                            }
                        } catch (err) {
                            alert(`❌ Error: ${err.message}`);
                        }
                    };
                    inp.click();
                });

                // 2. Add Viewer DOM widget
                createViewerWidget(this);
            };

            const origExecuted = nodeType.prototype.onExecuted;
            nodeType.prototype.onExecuted = function(output) {
                if (origExecuted) origExecuted.apply(this, arguments);
                if (output?.viewer_data?.[0]) {
                    handleViewerOutput(this, output.viewer_data[0]);
                }
            };
        }


    }
});


// ═══════════════════════════════════════════════════════════════════════════
//  Widget creation and model loading
// ═══════════════════════════════════════════════════════════════════════════
function createViewerWidget(node) {
    const container = document.createElement('div');
    container.className = 'v3d-container';

    // Build HTML structure
    container.innerHTML = `
        <div class="v3d-toolbar">
            <div class="v3d-toolbar-group">
                <button data-action="bg" title="Upload Background Image">
                    🖼️ BG
                </button>
                <button data-action="clear-bg" class="icon-only" title="Remove Background" style="color:#f85149;">
                    ✕
                </button>
            </div>
            
            <div class="v3d-toolbar-group" style="padding-left:12px; padding-right:12px;" title="Field of View (Lens mm)">
                <span>🎥</span>
                <input type="number" data-id="fov-val" value="50" style="width:44px;text-align:center;background:rgba(0,0,0,0.4);border:1px solid rgba(139,148,158,0.3);color:#e6edf3;border-radius:4px;padding:2px;font-family:monospace;font-size:11px;outline:none;" min="10" max="150"><span style="color:#8b949e;margin-left:2px;margin-right:4px;">mm</span>
                <input type="range" data-action="fov" min="10" max="150" value="50" style="width:75px;margin-left:2px;">
            </div>

            <select data-action="mode" title="Render Material Pass">
                <option value="color">Color</option>
                <option value="wireframe">Wireframe</option>
                <option value="normal">Normal</option>
                <option value="depth">Depth</option>
                <option value="matcap">Matcap</option>
                <option value="ao">AO</option>
                <option value="uv">UV</option>
                <option value="silhouette">Silhouette</option>
            </select>

            <select data-action="camera" title="Camera Perspective">
                <option value="">Free Cam</option>
                <option value="front">Front</option>
                <option value="back">Back</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
                <option value="isometric">Isometric</option>
                <option value="three_quarter">¾ View</option>
            </select>

            <select data-action="light" title="Lighting Rig">
                <option value="product_studio" selected>📦 Product Studio</option>
                <option value="studio">Studio Light</option>
                <option value="outdoor">Outdoor</option>
                <option value="dramatic">Dramatic</option>
                <option value="flat">Flat Base</option>
                <option value="rim">Rim Peak</option>
            </select>

            <button data-action="reset-view" title="Reset Transforms & Viewport" style="margin-left:5px;">
                🔄 Reset
            </button>

            <div class="v3d-spacer"></div>

            <div class="v3d-toolbar-group">
                <button data-action="translate" title="Move Model (W)" class="gizmo-btn">⬌</button>
                <button data-action="rotate" title="Rotate Model (E)" class="gizmo-btn">↻</button>
                <button data-action="scale" title="Scale Model (R)" class="gizmo-btn">⤡</button>
                <button data-action="space" title="Toggle Local/World Space" style="color:#4db8ff;font-weight:bold;">🌍</button>
            </div>

            <div class="v3d-toolbar-group">
                <button data-action="grid" title="Toggle Floor Grid">⊞</button>
                <button data-action="axes" title="Toggle World Axes">⊹</button>
                <button data-action="fit" title="Recenter Camera (Fit)">🄵</button>
            </div>

            <button data-action="toggle-panel" class="v3d-panel-btn" title="Toggle Controls Panel">⚙</button>
        </div>

        <!-- ═══ Side Panel ═══ -->
        <div class="v3d-panel" style="display:none;" data-id="side-panel">
            <div class="v3d-panel-header"><span>⚙ Controls</span><button data-action="close-panel">✕</button></div>
            <div class="v3d-panel-body">
                <!-- Color Grading -->
                <div class="v3d-section-header open" data-section="color">🎨 Color Grading</div>
                <div class="v3d-section-body open" data-section-body="color">
                    <div class="v3d-ctrl"><label>Tone Map</label>
                        <select data-panel="tonemapping">
                            <option value="ACESFilmic" selected>ACES Filmic</option>
                            <option value="AgX">AgX</option>
                            <option value="Neutral">Neutral</option>
                            <option value="Reinhard">Reinhard</option>
                            <option value="Cineon">Cineon</option>
                            <option value="Linear">Linear</option>
                            <option value="None">None</option>
                        </select>
                    </div>
                    <div class="v3d-ctrl"><label>Exposure</label>
                        <input type="range" data-panel="exposure" min="0.1" max="4" step="0.05" value="1.2">
                        <span class="v3d-val" data-val="exposure">1.20</span>
                    </div>
                    <div class="v3d-ctrl"><label>Brightness</label>
                        <input type="range" data-panel="brightness" min="0.3" max="2.5" step="0.05" value="1">
                        <span class="v3d-val" data-val="brightness">1.00</span>
                    </div>
                    <div class="v3d-ctrl"><label>Contrast</label>
                        <input type="range" data-panel="contrast" min="0.3" max="2.5" step="0.05" value="1">
                        <span class="v3d-val" data-val="contrast">1.00</span>
                    </div>
                    <div class="v3d-ctrl"><label>Saturation</label>
                        <input type="range" data-panel="saturation" min="0" max="3" step="0.05" value="1">
                        <span class="v3d-val" data-val="saturation">1.00</span>
                    </div>
                    <div class="v3d-ctrl"><label>Sharpen</label>
                        <input type="range" data-panel="sharpenIntensity" min="0" max="2" step="0.05" value="0">
                        <span class="v3d-val" data-val="sharpenIntensity">0.00</span>
                    </div>
                    <div class="v3d-ctrl"><label>Chromatic Ab.</label>
                        <input type="range" data-panel="chromaticAberration" min="0" max="0.05" step="0.001" value="0">
                        <span class="v3d-val" data-val="chromaticAberration">0.000</span>
                    </div>
                    <div class="v3d-ctrl" style="flex-direction:column;align-items:stretch;">
                        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
                            <label>Curves</label>
                            <select data-panel="curves-channel" style="font-size:10px;padding:1px 4px;background:#21262d;color:#e6edf3;border:1px solid rgba(139,148,158,0.3);border-radius:4px;">
                                <option value="master">Master</option>
                                <option value="red">Red</option>
                                <option value="green">Green</option>
                                <option value="blue">Blue</option>
                            </select>
                            <button data-panel="curves-reset" style="font-size:9px;padding:1px 6px;background:#21262d;color:#8b949e;border:1px solid rgba(139,148,158,0.3);border-radius:4px;cursor:pointer;">Reset</button>
                        </div>
                        <canvas data-panel="curves-canvas" width="200" height="200" style="width:100%;aspect-ratio:1;background:#0d1117;border:1px solid rgba(88,166,255,0.15);border-radius:4px;cursor:crosshair;"></canvas>
                    </div>
                </div>

                <!-- Lighting -->
                <div class="v3d-section-header" data-section="lights">💡 Lighting</div>
                <div class="v3d-section-body" data-section-body="lights">
                    <div data-panel="light-list"></div>
                    <div class="v3d-light-add">
                        <select data-panel="light-type">
                            <option value="PointLight">Point</option>
                            <option value="DirectionalLight">Directional</option>
                            <option value="SpotLight">Spot</option>
                            <option value="HemisphereLight">Hemisphere</option>
                            <option value="AmbientLight">Ambient</option>
                        </select>
                        <button data-panel="add-light">+ Add</button>
                    </div>
                </div>

                <!-- Scene -->
                <div class="v3d-section-header" data-section="scene">🌍 Scene</div>
                <div class="v3d-section-body" data-section-body="scene">
                    <div class="v3d-ctrl"><label>BG Color</label>
                        <input type="color" data-panel="bg-color" value="#e8e8e8">
                        <span class="v3d-val" data-val="bg-color">#e8e8e8</span>
                    </div>
                    <div class="v3d-ctrl"><label>HDRI Env</label>
                        <select data-panel="hdri-select"><option value="">None</option></select>
                    </div>
                    <div class="v3d-ctrl"><label>HDRI as BG</label>
                        <input type="checkbox" data-panel="hdri-bg">
                    </div>
                </div>

                <!-- Camera -->
                <div class="v3d-section-header" data-section="camera">📷 Camera</div>
                <div class="v3d-section-body" data-section-body="camera">
                    <div class="v3d-ctrl"><label>Focal (mm)</label>
                        <input type="range" data-panel="focal" min="10" max="200" step="1" value="50">
                        <span class="v3d-val" data-val="focal">50</span>
                    </div>
                    <div class="v3d-ctrl"><label>Zoom</label>
                        <input type="range" data-panel="zoom" min="0.5" max="30" step="0.1" value="5">
                        <span class="v3d-val" data-val="zoom">5.0</span>
                    </div>
                </div>
            </div>
        </div>

        <div class="v3d-canvas-wrap" style="width:100%;height:400px;background:#e8e8e8;"></div>
        <div class="v3d-status">
            <span data-info="verts">Verts: —</span>
            <span data-info="faces">Faces: —</span>
            <span data-info="dims">Size: —</span>
            <span class="v3d-fps" data-info="fps">FPS: —</span>
        </div>
        <div class="v3d-loading" style="display:none;">
            <div class="v3d-spinner"></div>
            <span>Loading...</span>
        </div>
    `;

    // Add as DOM widget
    const widget = node.addDOMWidget('v3d_viewer', 'customWidget', container, {
        serialize: false,
        hideOnZoom: false,
    });

    // Size the node to fit
    node.setSize([560, 600]);

    // Store references
    node._v3dContainer = container;
    node._v3dViewer = null;
    node._v3dLoaded = false;
    viewerInstances.set(node.id, node);

    // Bind instant model loading when 'model_file' changes & reactive letterboxing
    let lastModel = null;
    let lastW = -1, lastH = -1, lastNodeW = -1, lastNodeH = -1;
    setInterval(() => {
        if (!node._v3dViewer) return;
        
        // 1. Reactive Letterboxing logic (decouples visual size from output size without squashing)
        const wConfig = node.widgets.find(w => w.name === "width" || w.name === "width (INT)");
        const hConfig = node.widgets.find(w => w.name === "height" || w.name === "height (INT)");
        
        // ComfyUI fails natively if widget values are somehow nullified, so we intercept and sanitize them
        if (wConfig && (wConfig.value == null || isNaN(wConfig.value) || wConfig.value === 0)) wConfig.value = 1024;
        if (hConfig && (hConfig.value == null || isNaN(hConfig.value) || hConfig.value === 0)) hConfig.value = 1024;

        const outW = parseInt(wConfig ? wConfig.value : 512) || 512;
        const outH = parseInt(hConfig ? hConfig.value : 512) || 512;

        // 2. Dynamic Layout Logic: Find where the last widget ends to calculate available "air"
        let widgetsHeight = 50; 
        if (node.widgets) {
            for (const w of node.widgets) {
                if (w.type === "customWidget") continue;
                const y = w.last_y || 0;
                const h = (w.computeSize ? w.computeSize()[1] : 28) || 28;
                widgetsHeight = Math.max(widgetsHeight, y + h + 15);
            }
        }

        const nodeW = Math.max(200, node.size[0] - 40);
        const nodeH = Math.max(200, node.size[1] - widgetsHeight - 35); 
        
        // Sync container height to fill the available node space for flex centering
        if (node._v3dContainer) {
            node._v3dContainer.style.height = nodeH + 'px';
            node._v3dContainer.style.marginTop = '10px';
        }

        if (outW !== lastW || outH !== lastH || nodeW !== lastNodeW || nodeH !== lastNodeH) {
            lastW = outW; lastH = outH; lastNodeW = nodeW; lastNodeH = nodeH;
            
            const targetAspect = outW / outH;
            let visualW = nodeW;
            let visualH = nodeW / targetAspect;
            
            // If the calculated height is too tall for the node space, shrink both dimensions
            if (visualH > nodeH) {
                visualH = nodeH;
                visualW = nodeH * targetAspect;
            }
            
            const wrap = node._v3dContainer.querySelector('.v3d-canvas-wrap');
            if (wrap) {
                wrap.style.width = Math.floor(visualW) + 'px';
                wrap.style.height = Math.floor(visualH) + 'px';
                // wrap.style.margin = "0 auto"; // Handled by Flexbox centering now
                node._v3dViewer.resize(visualW, visualH);
            }
        }
        
        // 2. Auto-load model when selection changes (bypass manual queue prompt)
        const modelWidget = node.widgets.find(w => w.name === "model_file");
        if (modelWidget && modelWidget.value) {
            if (lastModel === null) {
                lastModel = modelWidget.value;
            } else if (lastModel !== modelWidget.value) {
                lastModel = modelWidget.value;
                const ext = modelWidget.value.split('.').pop().toLowerCase();
                const basePath = node.widgets.find(w => w.name === "custom_path")?.value || "";
                let fullPath = modelWidget.value;
                if (basePath) fullPath = basePath.replace(/\/$/, '') + '/' + fullPath;
                
                const url = `/viewer3d/model/${fullPath}`;
                const overlay = node._v3dContainer.querySelector('.v3d-loading-overlay');
                if (overlay) {
                    overlay.style.display = 'flex';
                    overlay.querySelector('span').textContent = `Loading ${ext.toUpperCase()}...`;
                }
                
                node._v3dViewer.loadModel(url, ext, {}).then(() => {
                    if (overlay) overlay.style.display = 'none';
                    node._v3dViewer.currentModelPath = fullPath;
                    node._v3dLoaded = true;
                }).catch(err => {
                    console.error('[3D Viewer Pro] Auto-load error:', err);
                    if (overlay) overlay.innerHTML = `<div style="color:#f85149;text-align:center;padding:20px;">❌ Auto-load failed</div>`;
                });
            }
        }
    }, 100);

    // Bind toolbar events
    container.querySelector('[data-action="mode"]').onchange = (e) => {
        if (node._v3dViewer) node._v3dViewer.setRenderMode(e.target.value);
    };
    const fovNumber = container.querySelector('[data-id="fov-val"]');
    const fovRange = container.querySelector('[data-action="fov"]');

    const updateFov = (val) => {
        val = Math.max(10, Math.min(150, parseFloat(val) || 50));
        fovNumber.value = val;
        fovRange.value = val;
        if (node._v3dViewer) {
            node._v3dViewer.camera.setFocalLength(val);
            node._v3dViewer.camera.updateProjectionMatrix();
            if (node.setDirtyCanvas) node.setDirtyCanvas(true);
        }
    };

    fovRange.addEventListener('input', (e) => updateFov(e.target.value));
    fovNumber.addEventListener('change', (e) => updateFov(e.target.value));
    fovNumber.addEventListener('input', (e) => {
        // Only update camera if valid number while typing to prevent stuttering
        const val = parseFloat(e.target.value);
        if (!isNaN(val) && val >= 10 && val <= 150) updateFov(val);
    });
    container.querySelector('[data-action="clear-bg"]').onclick = () => {
        if (node._v3dViewer) {
            node._v3dViewer._setBgColor('#e8e8e8');
            node._v3dViewer.scene.background = null;
            node._v3dViewer.bgTexture = null;
            
            // Reset resolution widgets to default 1024
            const wConfig = node.widgets.find(wg => wg.name === "width" || wg.name === "width (INT)");
            const hConfig = node.widgets.find(wg => wg.name === "height" || wg.name === "height (INT)");
            if (wConfig) { wConfig.value = 1024; if (wConfig.callback) wConfig.callback(1024); }
            if (hConfig) { hConfig.value = 1024; if (hConfig.callback) hConfig.callback(1024); }
            
            // --- Broadcast to all Turntable nodes ---
            broadcastResolutionSync(1024, 1024);
            // ----------------------------------------
        }
    };
    container.querySelector('[data-action="camera"]').onchange = (e) => {
        if (node._v3dViewer && e.target.value) node._v3dViewer.setCameraPreset(e.target.value);
        e.target.value = '';
    };
    container.querySelector('[data-action="light"]').onchange = (e) => {
        if (!node._v3dViewer) return;
        if (e.target.value === 'product_studio') {
            node._v3dViewer._applyProductStudioPreset();
        } else {
            node._v3dViewer._setupLighting(e.target.value);
        }
    };
    container.querySelector('[data-action="grid"]').onclick = () => {
        if (node._v3dViewer) { node._v3dViewer.showGrid = !node._v3dViewer.showGrid; node._v3dViewer._setupGrid(); }
    };
    container.querySelector('[data-action="axes"]').onclick = () => {
        if (node._v3dViewer) { node._v3dViewer.showAxes = !node._v3dViewer.showAxes; node._v3dViewer._setupAxes(); }
    };
    
    // Transform controls bindings
    let currentGizmoAction = null;
    const updateGizmoBtns = () => {
        container.querySelectorAll('.gizmo-btn').forEach(b => {
            b.style.background = (b.dataset.action === currentGizmoAction) ? 'rgba(77,184,255,0.4)' : '';
        });
    };
    
    const toggleGizmo = (mode, actionName) => {
        const viewer = node._v3dViewer;
        if (viewer && viewer.transformControls && viewer.model) {
            const tc = viewer.transformControls;
            if (currentGizmoAction === actionName && tc.object === viewer.model) {
                // If same mode and active, detach to hide it entirely
                tc.detach();
                tc.enabled = false;
                currentGizmoAction = null;
            } else {
                tc.attach(viewer.model);
                tc.setMode(mode);
                tc.enabled = true;
                currentGizmoAction = actionName;
            }
            updateGizmoBtns();
        }
    };
    
    container.querySelector('[data-action="translate"]').onclick = () => toggleGizmo('translate', 'translate');
    container.querySelector('[data-action="rotate"]').onclick = () => toggleGizmo('rotate', 'rotate');
    container.querySelector('[data-action="scale"]').onclick = () => toggleGizmo('scale', 'scale');

    container.querySelector('[data-action="space"]').onclick = (e) => {
        const viewer = node._v3dViewer;
        if (viewer && viewer.transformControls) {
            const tc = viewer.transformControls;
            const newSpace = tc.space === 'local' ? 'world' : 'local';
            tc.setSpace(newSpace);
            e.target.title = `Space: ${newSpace.toUpperCase()}`;
            e.target.innerHTML = newSpace === 'local' ? '📦' : '🌍';
        }
    };

    container.querySelector('[data-action="fit"]').onclick = () => {
        if (node._v3dViewer) node._v3dViewer._zoomToFit();
    };

    container.querySelector('[data-action="reset-view"]').onclick = () => {
        const viewer = node._v3dViewer;
        if (viewer) {
            if (viewer.model) {
                viewer.model.position.set(0, 0, 0);
                viewer.model.rotation.set(0, 0, 0);
                viewer.model.scale.set(1, 1, 1);
                viewer.model.updateMatrixWorld(true);
            }
            if (viewer.transformControls) {
                viewer.transformControls.detach();
                currentGizmoAction = null;
                updateGizmoBtns();
            }
            if (typeof updateFov === 'function') updateFov(50);
            viewer._zoomToFit();
            if (node.setDirtyCanvas) node.setDirtyCanvas(true);
        }
    };
    container.querySelector('[data-action="bg"]').onclick = () => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                const w = img.naturalWidth; const h = img.naturalHeight;
                // Auto-configure node widget dimensions (sync to image aspect ratio)
                const wConfig = node.widgets.find(wg => wg.name === "width" || wg.name === "width (INT)");
                const hConfig = node.widgets.find(wg => wg.name === "height" || wg.name === "height (INT)");
                
                if (wConfig) { 
                    wConfig.value = w; 
                    if (wConfig.callback) wConfig.callback(w); 
                }
                if (hConfig) { 
                    hConfig.value = h; 
                    if (hConfig.callback) hConfig.callback(h); 
                }
                
                // --- Broadcast to all Turntable nodes ---
                broadcastResolutionSync(w, h);
                // ----------------------------------------
                
                if (node._v3dViewer) {
                    const texLoader = new THREE.TextureLoader();
                    texLoader.load(url, (texture) => {
                        texture.colorSpace = THREE.SRGBColorSpace;
                        node._v3dViewer.bgTexture = texture;
                        node._v3dViewer.scene.background = texture;
                        node._v3dViewer.setBackground = function(color) { /* override */ };
                    });
                }
            };
            img.src = url;
        };
        inp.click();
    };

    // ═══════════════════════════════════════════════════════════════════
    //  SIDE PANEL — event bindings for Color Grading, Lights, Scene, Camera
    // ═══════════════════════════════════════════════════════════════════
    const panel = container.querySelector('[data-id="side-panel"]');
    const pq = (sel) => panel.querySelector(sel);

    // Toggle panel open/close
    container.querySelector('[data-action="toggle-panel"]').onclick = () => {
        const visible = panel.style.display !== 'none';
        panel.style.display = visible ? 'none' : 'flex';
        container.querySelector('[data-action="toggle-panel"]').classList.toggle('active', !visible);
    };
    panel.querySelector('[data-action="close-panel"]').onclick = () => {
        panel.style.display = 'none';
        container.querySelector('[data-action="toggle-panel"]').classList.remove('active');
    };

    // Collapsible sections
    panel.querySelectorAll('.v3d-section-header').forEach(header => {
        header.addEventListener('click', () => {
            header.classList.toggle('open');
            const body = panel.querySelector(`[data-section-body="${header.dataset.section}"]`);
            if (body) body.classList.toggle('open');
        });
    });

    // ── Color Grading bindings ──
    // Maps dropdown values to shader toneMappingType int
    // 0=None, 1=Linear, 2=Reinhard, 3=Cineon, 4=ACES, 5=AgX
    const TONE_MAP = {
        'ACESFilmic': 4, 'AgX': 5, 'Neutral': 1, 'Reinhard': 2,
        'Cineon': 3, 'Linear': 1, 'None': 0,
    };

    pq('[data-panel="tonemapping"]').onchange = (e) => {
        if (!node._v3dViewer) return;
        node._v3dViewer.setColorGrading({ toneMappingType: TONE_MAP[e.target.value] ?? 4 });
    };

    pq('[data-panel="exposure"]').oninput = (e) => {
        if (!node._v3dViewer) return;
        const val = parseFloat(e.target.value);
        pq('[data-val="exposure"]').textContent = val.toFixed(2);
        node._v3dViewer.setColorGrading({ exposure: val });
    };

    ['brightness', 'contrast', 'saturation', 'sharpenIntensity'].forEach(prop => {
        const el = pq(`[data-panel="${prop}"]`);
        if (!el) return;
        el.oninput = (e) => {
            if (!node._v3dViewer) return;
            const val = parseFloat(e.target.value);
            pq(`[data-val="${prop}"]`).textContent = val.toFixed(2);
            node._v3dViewer.setColorGrading({ [prop]: val });
        };
    });

    // Chromatic aberration needs 3 decimal places
    const caEl = pq('[data-panel="chromaticAberration"]');
    if (caEl) {
        caEl.oninput = (e) => {
            if (!node._v3dViewer) return;
            const val = parseFloat(e.target.value);
            pq('[data-val="chromaticAberration"]').textContent = val.toFixed(3);
            node._v3dViewer.setColorGrading({ chromaticAberration: val });
        };
    }

    // ── Curves Editor ──
    {
        const cvs = pq('[data-panel="curves-canvas"]');
        const ctx = cvs.getContext('2d');
        const W = 200, H = 200;

        // Per-channel control points — { master, red, green, blue }
        // Each is an array of {x, y} in [0,1] space, sorted by x
        const curvePoints = {
            master: [{x:0,y:0}, {x:1,y:1}],
            red:    [{x:0,y:0}, {x:1,y:1}],
            green:  [{x:0,y:0}, {x:1,y:1}],
            blue:   [{x:0,y:0}, {x:1,y:1}],
        };
        let activeChannel = 'master';
        let dragIdx = -1;

        const channelColors = { master: '#e6edf3', red: '#ff6b6b', green: '#69db7c', blue: '#74c0fc' };

        function getPoints() { return curvePoints[activeChannel]; }

        // Monotone cubic spline interpolation (Fritsch-Carlson)
        function evalSpline(pts, t) {
            if (pts.length < 2) return t;
            if (t <= pts[0].x) return pts[0].y;
            if (t >= pts[pts.length-1].x) return pts[pts.length-1].y;

            // Find segment
            let i = 0;
            while (i < pts.length - 1 && pts[i+1].x < t) i++;
            if (i >= pts.length - 1) return pts[pts.length-1].y;

            const n = pts.length;
            // Compute slopes
            const d = [];
            for (let k = 0; k < n-1; k++) {
                d[k] = (pts[k+1].y - pts[k].y) / Math.max(pts[k+1].x - pts[k].x, 1e-6);
            }
            // Compute tangents (monotone)
            const m = [];
            m[0] = d[0];
            for (let k = 1; k < n-1; k++) {
                if (d[k-1] * d[k] <= 0) m[k] = 0;
                else m[k] = (d[k-1] + d[k]) / 2;
            }
            m[n-1] = d[n-2];
            // Monotonicity constraints
            for (let k = 0; k < n-1; k++) {
                if (Math.abs(d[k]) < 1e-6) { m[k] = 0; m[k+1] = 0; continue; }
                const a = m[k] / d[k], b = m[k+1] / d[k];
                const s = a*a + b*b;
                if (s > 9) { const tau = 3/Math.sqrt(s); m[k] = tau*a*d[k]; m[k+1] = tau*b*d[k]; }
            }
            // Hermite interpolation on segment i
            const h = pts[i+1].x - pts[i].x;
            const tt = (t - pts[i].x) / h;
            const h00 = (1+2*tt)*(1-tt)*(1-tt);
            const h10 = tt*(1-tt)*(1-tt);
            const h01 = tt*tt*(3-2*tt);
            const h11 = tt*tt*(tt-1);
            return h00*pts[i].y + h10*h*m[i] + h01*pts[i+1].y + h11*h*m[i+1];
        }

        function drawCurve() {
            ctx.clearRect(0, 0, W, H);
            // Grid
            ctx.strokeStyle = 'rgba(88,166,255,0.08)';
            ctx.lineWidth = 1;
            for (let i = 1; i < 4; i++) {
                const p = (i/4) * W;
                ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, H); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(W, p); ctx.stroke();
            }
            // Diagonal reference
            ctx.strokeStyle = 'rgba(255,255,255,0.12)';
            ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(W, 0); ctx.stroke();

            // Draw inactive channels faintly
            for (const ch of ['red','green','blue']) {
                if (ch === activeChannel || activeChannel === 'master') continue;
                const pts = curvePoints[ch];
                ctx.strokeStyle = channelColors[ch].replace(')', ',0.2)').replace('rgb','rgba');
                ctx.lineWidth = 1;
                ctx.beginPath();
                for (let px = 0; px < W; px++) {
                    const t = px / (W-1);
                    const v = evalSpline(pts, t);
                    const py = H - v * H;
                    px === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
                }
                ctx.stroke();
            }

            // Active channel curve
            const pts = getPoints();
            ctx.strokeStyle = channelColors[activeChannel];
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let px = 0; px < W; px++) {
                const t = px / (W-1);
                const v = evalSpline(pts, t);
                const py = H - v * H;
                px === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
            }
            ctx.stroke();

            // Control points
            for (let i = 0; i < pts.length; i++) {
                const px = pts[i].x * W, py = H - pts[i].y * H;
                ctx.fillStyle = channelColors[activeChannel];
                ctx.beginPath();
                ctx.arc(px, py, 5, 0, Math.PI*2);
                ctx.fill();
                ctx.strokeStyle = '#0d1117';
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
        }

        function buildLUT() {
            // Generate 256×1 RGBA LUT from all 4 channels
            const data = new Uint8Array(256 * 4);
            let isIdentity = true;
            for (let i = 0; i < 256; i++) {
                const t = i / 255;
                // Master curve applies to all channels, then per-channel on top
                const mv = evalSpline(curvePoints.master, t);
                const rv = evalSpline(curvePoints.red, mv);
                const gv = evalSpline(curvePoints.green, mv);
                const bv = evalSpline(curvePoints.blue, mv);
                const ri = Math.round(Math.max(0, Math.min(1, rv)) * 255);
                const gi = Math.round(Math.max(0, Math.min(1, gv)) * 255);
                const bi = Math.round(Math.max(0, Math.min(1, bv)) * 255);
                data[i*4]   = ri;
                data[i*4+1] = gi;
                data[i*4+2] = bi;
                data[i*4+3] = 255;
                if (ri !== i || gi !== i || bi !== i) isIdentity = false;
            }
            if (!node._v3dViewer) return;
            if (isIdentity) {
                node._v3dViewer.clearCurvesLUT();
            } else {
                node._v3dViewer.setCurvesLUT(data);
            }
        }

        function canvasToNorm(e) {
            const r = cvs.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width;
            const y = 1 - (e.clientY - r.top) / r.height;
            return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
        }

        function findNearPoint(nx, ny, threshold) {
            const pts = getPoints();
            const thr = threshold || 0.06;
            for (let i = 0; i < pts.length; i++) {
                const dx = pts[i].x - nx, dy = pts[i].y - ny;
                if (Math.sqrt(dx*dx + dy*dy) < thr) return i;
            }
            return -1;
        }

        cvs.onmousedown = (e) => {
            e.preventDefault(); e.stopPropagation();
            const {x, y} = canvasToNorm(e);
            const pts = getPoints();
            const idx = findNearPoint(x, y);
            if (idx >= 0) {
                dragIdx = idx;
            } else {
                // Add new point
                pts.push({x, y});
                pts.sort((a,b) => a.x - b.x);
                dragIdx = pts.findIndex(p => p.x === x && p.y === y);
                drawCurve();
                buildLUT();
            }
        };

        cvs.onmousemove = (e) => {
            if (dragIdx < 0) return;
            e.preventDefault(); e.stopPropagation();
            const {x, y} = canvasToNorm(e);
            const pts = getPoints();
            // Don't allow moving first/last point's X past boundaries
            if (dragIdx === 0) { pts[0].y = y; }
            else if (dragIdx === pts.length - 1) { pts[dragIdx].y = y; }
            else {
                // Constrain X between neighbors
                const minX = pts[dragIdx-1].x + 0.005;
                const maxX = pts[dragIdx+1].x - 0.005;
                pts[dragIdx].x = Math.max(minX, Math.min(maxX, x));
                pts[dragIdx].y = y;
            }
            drawCurve();
            buildLUT();
        };

        cvs.onmouseup = () => { dragIdx = -1; };
        cvs.onmouseleave = () => { dragIdx = -1; };

        // Right-click to delete a point (but not first/last)
        cvs.oncontextmenu = (e) => {
            e.preventDefault(); e.stopPropagation();
            const {x, y} = canvasToNorm(e);
            const pts = getPoints();
            const idx = findNearPoint(x, y);
            if (idx > 0 && idx < pts.length - 1) {
                pts.splice(idx, 1);
                drawCurve();
                buildLUT();
            }
        };

        // Channel switcher
        pq('[data-panel="curves-channel"]').onchange = (e) => {
            activeChannel = e.target.value;
            drawCurve();
        };

        // Reset button
        pq('[data-panel="curves-reset"]').onclick = () => {
            curvePoints[activeChannel] = [{x:0,y:0}, {x:1,y:1}];
            drawCurve();
            buildLUT();
        };

        // Initial draw
        drawCurve();
    }

    // ── Camera: Focal length (panel version — syncs with toolbar) ──
    pq('[data-panel="focal"]').oninput = (e) => {
        if (!node._v3dViewer) return;
        const val = parseFloat(e.target.value);
        node._v3dViewer.camera.setFocalLength(val);
        node._v3dViewer.camera.updateProjectionMatrix();
        pq('[data-val="focal"]').textContent = val;
        // Sync toolbar FOV controls
        const tbFovNum = container.querySelector('[data-id="fov-val"]');
        const tbFovRange = container.querySelector('[data-action="fov"]');
        if (tbFovNum) tbFovNum.value = val;
        if (tbFovRange) tbFovRange.value = Math.min(val, 150);
    };

    // ── Camera: Zoom (dolly) ──
    pq('[data-panel="zoom"]').oninput = (e) => {
        if (!node._v3dViewer) return;
        const val = parseFloat(e.target.value);
        node._v3dViewer.setZoom(val);
        pq('[data-val="zoom"]').textContent = val.toFixed(1);
    };

    // Sync zoom slider when user scrolls with mouse wheel
    const syncZoomSlider = () => {
        if (!node._v3dViewer) return;
        const dist = node._v3dViewer.getZoom();
        const slider = pq('[data-panel="zoom"]');
        if (slider) { slider.value = Math.min(dist, 30); pq('[data-val="zoom"]').textContent = dist.toFixed(1); }
    };

    // ── Scene: Background color picker ──
    pq('[data-panel="bg-color"]').oninput = (e) => {
        if (!node._v3dViewer) return;
        node._v3dViewer._setBgColor(e.target.value);
        pq('[data-val="bg-color"]').textContent = e.target.value;
    };

    // ── Scene: HDRI ──
    // Fetch available HDRIs from server
    fetch('/viewer3d/hdri').then(r => r.json()).then(data => {
        if (data.status === 'ok' && data.hdris) {
            const sel = pq('[data-panel="hdri-select"]');
            data.hdris.forEach(h => {
                const opt = document.createElement('option');
                opt.value = h.path; opt.textContent = h.name;
                sel.appendChild(opt);
            });
        }
    }).catch(() => {});

    pq('[data-panel="hdri-select"]').onchange = (e) => {
        if (!node._v3dViewer) return;
        const val = e.target.value;
        if (!val) { node._v3dViewer.clearHDRI(); return; }
        const showAsBg = pq('[data-panel="hdri-bg"]').checked;
        node._v3dViewer.loadHDRI(`/viewer3d/hdri/${val}`, showAsBg);
    };

    pq('[data-panel="hdri-bg"]').onchange = (e) => {
        if (!node._v3dViewer || !node._v3dViewer.hdriEnvMap) return;
        if (e.target.checked) {
            node._v3dViewer.scene.background = node._v3dViewer.hdriEnvMap;
        } else {
            node._v3dViewer.scene.background = null;
        }
    };

    // ── Lighting panel: render light list & add/remove/select ──
    function renderLightList() {
        const viewer = node._v3dViewer;
        if (!viewer) return;
        const listEl = pq('[data-panel="light-list"]');
        if (!listEl) return;
        listEl.innerHTML = '';
        viewer.lightMeta.forEach((meta, i) => {
            const item = document.createElement('div');
            item.className = 'v3d-light-item' + (viewer.selectedLightIdx === i ? ' selected' : '');
            const hex = '#' + (meta.light.color ? meta.light.color.getHexString() : 'ffffff');
            item.innerHTML = `
                <span class="li-name" data-li-select="${i}" title="Click to select with gizmo">${meta.name}</span>
                <input type="color" value="${hex}" data-li-color="${i}" title="Light color">
                <input type="range" min="0" max="5" step="0.1" value="${meta.light.intensity}" data-li-intensity="${i}" title="Intensity">
                <button data-li-remove="${i}" title="Remove light">✕</button>
            `;
            listEl.appendChild(item);
        });

        // Bind per-light events
        listEl.querySelectorAll('[data-li-select]').forEach(el => {
            el.onclick = () => {
                viewer.selectLight(parseInt(el.dataset.liSelect));
                renderLightList();
            };
        });
        listEl.querySelectorAll('[data-li-color]').forEach(el => {
            el.oninput = (e) => viewer.updateLightProperty(parseInt(el.dataset.liColor), 'color', e.target.value);
        });
        listEl.querySelectorAll('[data-li-intensity]').forEach(el => {
            el.oninput = (e) => viewer.updateLightProperty(parseInt(el.dataset.liIntensity), 'intensity', parseFloat(e.target.value));
        });
        listEl.querySelectorAll('[data-li-remove]').forEach(el => {
            el.onclick = () => { viewer.removeSceneLight(parseInt(el.dataset.liRemove)); renderLightList(); };
        });
    }

    pq('[data-panel="add-light"]').onclick = () => {
        if (!node._v3dViewer) return;
        const type = pq('[data-panel="light-type"]').value;
        node._v3dViewer.addSceneLight(type, { intensity: 1.0 });
        renderLightList();
    };

    // Refresh light list when lighting preset changes
    const origLightHandler = container.querySelector('[data-action="light"]').onchange;
    container.querySelector('[data-action="light"]').onchange = (e) => {
        if (!node._v3dViewer) return;
        if (e.target.value === 'product_studio') {
            node._v3dViewer._applyProductStudioPreset();
        } else {
            node._v3dViewer._setupLighting(e.target.value);
        }
        renderLightList();
    };

    // Periodically sync zoom slider + refresh light list
    setInterval(() => {
        syncZoomSlider();
        if (panel.style.display !== 'none' && node._v3dViewer) {
            // Only re-render light list if the panel is visible and lights section is open
            const lightsBody = pq('[data-section-body="lights"]');
            if (lightsBody && lightsBody.classList.contains('open')) {
                // Light-weight check: only rebuild if count changed
                const listEl = pq('[data-panel="light-list"]');
                if (listEl && listEl.children.length !== node._v3dViewer.lightMeta.length) {
                    renderLightList();
                }
            }
        }
    }, 500);

    // Initial render of light list after viewer is ready
    const waitForViewer = setInterval(() => {
        if (node._v3dViewer && node._v3dViewer.lightMeta.length > 0) {
            renderLightList();
            clearInterval(waitForViewer);
        }
    }, 300);

    // Update status periodically
    setInterval(() => {
        if (node._v3dViewer?.modelInfo) {
            const info = node._v3dViewer.modelInfo;
            container.querySelector('[data-info="verts"]').textContent = `Verts: ${info.verts.toLocaleString()}`;
            container.querySelector('[data-info="faces"]').textContent = `Faces: ${info.faces.toLocaleString()}`;
            container.querySelector('[data-info="dims"]').textContent = `Size: ${info.dims}`;
            container.querySelector('[data-info="fps"]').textContent = `FPS: ${node._v3dViewer.fps}`;
        }
    }, 1000);
}


async function handleViewerOutput(node, data) {
    const container = node._v3dContainer;
    if (!container) return;

    const loadingEl = container.querySelector('.v3d-loading');
    const canvasWrap = container.querySelector('.v3d-canvas-wrap');

    // Show loading
    loadingEl.style.display = 'flex';
    loadingEl.querySelector('span').textContent = 'Loading Three.js...';

    // Load Three.js if needed
    const ok = await loadThreeJS();
    if (!ok) {
        loadingEl.innerHTML = `<div style="color:#f85149;text-align:center;padding:20px;">
            ❌ Failed to load Three.js<br><small>${threeError?.message || 'Unknown error'}</small>
            <br><br><small>Check browser console (F12) for details</small></div>`;
        return;
    }

    // Create viewer if not exists
    if (!node._v3dViewer) {
        const rect = canvasWrap.getBoundingClientRect();
        const w = Math.max(rect.width || 500, 300);
        const h = Math.max(rect.height || 400, 300);

        node._v3dViewer = new Viewer3D(container, w, h);
        await node._v3dViewer.init();
    }

    const viewer = node._v3dViewer;

    // Apply settings
    if (data.viewer) {
        if (data.viewer.bg_color) viewer.setBackground(data.viewer.bg_color);
        if (data.viewer.lighting_preset) viewer._setupLighting(data.viewer.lighting_preset);
        if (data.viewer.render_mode) viewer.setRenderMode(data.viewer.render_mode);
        if (data.viewer.show_grid !== undefined) { viewer.showGrid = data.viewer.show_grid; viewer._setupGrid(); }
        if (data.viewer.show_axes !== undefined) { viewer.showAxes = data.viewer.show_axes; viewer._setupAxes(); }
    }

    // Load model
    if (data.model) {
        if (viewer.currentModelPath === data.model.path && viewer._v3dLoaded) {
            // Already loaded! Ignore to preserve gizmo transforms and camera angles.
            loadingEl.style.display = 'none';
        } else {
            loadingEl.querySelector('span').textContent = `Loading ${data.model.format.toUpperCase()} model...`;
            try {
                const url = `/viewer3d/model/${data.model.path}`;
                await viewer.loadModel(url, data.model.format, data.model.settings || {});
                
                viewer.currentModelPath = data.model.path;
                viewer._v3dLoaded = true;
                
            } catch (err) {
                console.error('[3D Viewer Pro] Model load error:', err);
                loadingEl.innerHTML = `<div style="color:#f85149;text-align:center;padding:20px;">
                    ❌ Failed to load model<br><small>${err.message}</small></div>`;
                return;
            }
        }
        
        // Always apply camera preset if asked, but default usually doesn't force override
        if (data.viewer?.camera_preset && data.viewer.camera_preset !== 'default') {
            viewer.setCameraPreset(data.viewer.camera_preset);
        }
    }

    // Hide loading
    loadingEl.style.display = 'none';
}

// ═══════════════════════════════════════════════════════════════════════════
//  MULTI-PASS RENDER PIPELINE — Responds to PromptServer rendering sync
// ═══════════════════════════════════════════════════════════════════════════
api.addEventListener("viewer3d.render_request", async (event) => {
    const request = event.detail;
    console.log('[3D Viewer Pro] Render request received:', request);
    if (!request || !request.unique_id) {
        console.error('[3D Viewer Pro] Invalid render request - missing unique_id');
        return;
    }
    
    let targetNode = null;
    for (const [nodeId, node] of viewerInstances.entries()) {
        console.log(`[3D Viewer Pro] Checking node ${nodeId} vs unique_id ${request.unique_id}`);
        if (nodeId.toString() === request.unique_id.toString() || request.unique_id.toString().endsWith(`:${nodeId}`)) {
            targetNode = node;
            break;
        }
    }
    
    // Aggressive Fallback: Due to ComfyUI Sub-Graphs / Group Nodes, ID mapping can sometimes break visually vs physically.
    if (!targetNode && viewerInstances.size > 0) {
        console.warn(`[3D Viewer Pro] ID Exact Match Failed. Falling back to first available 3D node!`);
        targetNode = viewerInstances.values().next().value;
    }
    
    if (!targetNode) {
        console.error('[3D Viewer Pro] No nodes completely initialized to handle unique_id:', request.unique_id);
        // Signal completion anyway so Python doesn't hang for 30 seconds
        await fetch('/viewer3d/render_complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ unique_id: request.unique_id })
        });
        return;
    }

    await performRenderSequence(request, targetNode);
});

async function performRenderSequence(request, node) {
    const viewer = node._v3dViewer;
    if (!viewer || !viewer.model) {
        console.error('[3D Viewer Pro] No viewer or model available for render');
        await fetch('/viewer3d/render_complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ unique_id: request.unique_id })
        });
        return;
    }

    console.log('[3D Viewer Pro] Starting render sequence...');

    const config = request.config.render;
    const passes = ["color", "depth", "normal", "wireframe", "ao_silhouette", "mask"];
    const originalMode = viewer.renderMode;
    const origBackground = viewer.scene.background ? viewer.scene.background.clone() : null;

    // Color pass preserves user lighting + post-processing; technical passes use flat lighting + direct render
    const origLightRig = viewer.currentLightRig || 'studio';

    // Apply config settings to viewport for rendering
    if (!config.is_advanced) {
        if (config.bg_transparent) {
             viewer.scene.background = null;
             viewer.renderer.setClearColor(0x000000, 0); // Transparent RGBA buffer
        } else if (viewer.bgTexture) {
             viewer.scene.background = viewer.bgTexture;
        } else {
             // Use the CSS background color as scene.background for render output
             viewer.scene.background = new THREE.Color(viewer._bgColor || '#e8e8e8');
        }
    }

    // CSS filter fallback: remove during clean pass capture
    viewer.renderer.domElement.style.filter = '';

    // Temporarily hide UI helpers and Gizmos during render
    const showG = viewer.showGrid; const showA = viewer.showAxes;
    let gizmoState = false;
    let gizmoAttached = null;
    viewer.showGrid = false; viewer.showAxes = false;
    if (viewer.transformControls) {
        gizmoState = viewer.transformControls.enabled;
        gizmoAttached = viewer.transformControls.object;
        viewer.transformControls.enabled = false;
        viewer.transformControls.visible = false;
        viewer.transformControls.detach(); // Completely remove from rendering buffer boundary
    }
    if (viewer.gridHelper) viewer.gridHelper.visible = false;
    if (viewer.axesHelper) viewer.axesHelper.visible = false;

    // Temporarily up-scale the renderer to match output resolution natively
    const wrap = node._v3dContainer.querySelector('.v3d-canvas-wrap');
    const wConfig = node.widgets.find(w => w.name === "width" || w.name === "width (INT)");
    const hConfig = node.widgets.find(w => w.name === "height" || w.name === "height (INT)");
    const outW = parseInt(wConfig ? wConfig.value : 512) || 512;
    const outH = parseInt(hConfig ? hConfig.value : 512) || 512;
    
    // Bypass Windows OS / Browser DPI scaling factors to produce PERFECT pixel resolution internally
    const origPixelRatio = viewer.renderer.getPixelRatio();
    viewer.renderer.setPixelRatio(1.0);
    
    const origVisualW = wrap ? wrap.clientWidth : outW;
    const origVisualH = wrap ? wrap.clientHeight : outH;
    viewer.resize(outW, outH);
    console.log(`[3D Viewer Pro] Render resolution: ${outW}x${outH} at 1.0 Pixel Ratio`);

    for (const passName of passes) {
        try {
            // Color pass: preserve user lighting + post-processing
            // Technical passes: flat lighting + direct render (no post-processing)
            const isColorPass = (passName === "color");
            if (!isColorPass) {
                viewer._setupLighting('flat');
            } else {
                viewer._setupLighting(origLightRig);
            }

            // Set material for this pass
            if (passName === "color") viewer.setRenderMode("color");
            else if (passName === "depth") viewer.setRenderMode("depth");
            else if (passName === "normal") viewer.setRenderMode("normal");
            else if (passName === "wireframe") viewer.setRenderMode("wireframe");
            else if (passName === "ao_silhouette") viewer.setRenderMode("ao");
            else if (passName === "mask") {
                viewer.setRenderMode("mask");
            }
            
            // Advance Render Pro: Apply specific background settings per pass
            let isPassTransparent = false;
            if (config.is_advanced) {
                const passConfig = config.pass_configs && config.pass_configs[passName];
                if (passName === "mask") {
                    viewer.scene.background = new THREE.Color("#ffffff");
                    viewer.renderer.setClearColor(0x000000, 1);
                } else if (passConfig) {
                    if (passConfig.bg === "Transparent") {
                        viewer.scene.background = null;
                        viewer.renderer.setClearColor(0x000000, 0);
                        isPassTransparent = true;
                    } else if (passConfig.bg === "Black") {
                        viewer.scene.background = new THREE.Color("#000000");
                        viewer.renderer.setClearColor(0x000000, 1);
                    } else {
                        // Original
                        if (viewer.bgTexture) {
                            viewer.scene.background = viewer.bgTexture;
                            viewer.renderer.setClearColor(0x000000, 1);
                        } else if (origBackground) {
                            viewer.scene.background = origBackground;
                            viewer.renderer.setClearColor(0x000000, 1);
                        } else {
                             viewer.scene.background = new THREE.Color("#1a1a2e"); // Node default background
                             viewer.renderer.setClearColor(0x000000, 1);
                        }
                    }
                }
            } else {
                // Classic mode logic for mask pass
                if (passName === "mask") {
                    if (!config.bg_transparent) {
                        viewer.scene.background = new THREE.Color("#ffffff");
                    }
                }
            }
            
            // CRITICAL: WebGL shaders take physical MS to swap materials. If you render synchronously before the GPU catches up, it dumps an empty or pure black frame buffer to dataURL!
            await new Promise(r => setTimeout(r, 60));
            
            // Force a clean render — color pass uses composer for post-processing
            viewer.renderer.clear();
            if (isColorPass && viewer.composer) {
                viewer.composer.render();
            } else {
                viewer.renderer.render(viewer.scene, viewer.camera);
            }
            
            const dataUrl = viewer.renderer.domElement.toDataURL("image/png");
            console.log(`[3D Viewer Pro] Pass "${passName}" rendered, data length: ${dataUrl.length}`);

            const resp = await fetch('/viewer3d/upload_render', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    unique_id: request.unique_id,
                    pass_name: passName,
                    image: dataUrl
                })
            });
            const result = await resp.json();
            console.log(`[3D Viewer Pro] Pass "${passName}" upload result:`, result);
            
            // Restore background after pass (primarily needed for classic mode mask logic, but doesn't hurt)
            if (!config.is_advanced && passName === "mask") {
                if (config.bg_transparent) {
                    viewer.scene.background = null;
                } else if (viewer.bgTexture) {
                    viewer.scene.background = viewer.bgTexture;
                } else if (origBackground) {
                    viewer.scene.background = origBackground;
                }
            }
        } catch (err) {
            console.error(`[3D Viewer Pro] Error in pass "${passName}":`, err);
        }
    }

    // Restore viewport
    viewer._setupLighting(origLightRig);
    viewer.setRenderMode(originalMode);
    viewer.showGrid = showG; viewer.showAxes = showA;
    if (viewer.transformControls) {
        if (gizmoAttached) viewer.transformControls.attach(gizmoAttached);
        viewer.transformControls.enabled = gizmoState;
        viewer.transformControls.visible = gizmoState;
    }
    viewer._setupGrid(); viewer._setupAxes();
    viewer.scene.background = null; // Viewport uses CSS background, not scene.background

    // Restore CSS filter fallback (only if composer is not available)
    if (!viewer.composer) {
        const { brightness: br, contrast: cr, saturation: sr } = viewer.colorGrading;
        viewer.renderer.domElement.style.filter = `brightness(${br}) contrast(${cr}) saturate(${sr})`;
    }

    // Restore OS Scaling and layout visually
    viewer.renderer.setPixelRatio(origPixelRatio);
    viewer.resize(origVisualW, origVisualH);

    // Signal complete
    console.log('[3D Viewer Pro] Render sequence complete, signaling Python...');
    await fetch('/viewer3d/render_complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unique_id: request.unique_id })
    });
    console.log('[3D Viewer Pro] Render complete signal sent.');
}


// ═══════════════════════════════════════════════════════════════════════════
//  TURNTABLE RENDER PIPELINE — Offscreen 360° orbit rendering
// ═══════════════════════════════════════════════════════════════════════════
api.addEventListener("viewer3d.turntable_request", async (event) => {
    const request = event.detail;
    console.log('[3D Viewer Pro] Turntable request received:', request);
    if (!request || !request.unique_id) {
        console.error('[3D Viewer Pro] Invalid turntable request');
        return;
    }

    // Find the viewer instance that has the model loaded
    let targetNode = null;
    for (const [nodeId, node] of viewerInstances.entries()) {
        if (node._v3dViewer && node._v3dViewer.model) {
            targetNode = node;
            break;
        }
    }

    if (!targetNode || !targetNode._v3dViewer || !targetNode._v3dViewer.model) {
        console.error('[3D Viewer Pro] No viewer with model found for turntable');
        await fetch('/viewer3d/render_complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ unique_id: request.unique_id })
        });
        return;
    }

    await performTurntableSequence(request, targetNode);
});

async function performTurntableSequence(request, node) {
    const sourceViewer = node._v3dViewer;
    const config = request.config.turntable;
    const outW = config.width || 1024;
    const outH = config.height || 1024;
    const angleOffsets = config.angle_offsets || [];
    const pitch = (config.pitch !== undefined ? config.pitch : 20.0) * Math.PI / 180.0;
    const renderMode = config.render_mode || 'color';
    const bgMode = config.bg_mode || 'Original';
    const startFront = config.start_from_front_view || false;
    
    // We fetch fov securely since we stripped it from python payload
    const fov = sourceViewer.camera.getEffectiveFOV ? sourceViewer.camera.getEffectiveFOV() : sourceViewer.camera.fov;

    console.log(`[3D Viewer Pro] Turntable: ${angleOffsets.length} frames at ${outW}x${outH}`);

    // Create an offscreen renderer
    const offRenderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
    });
    offRenderer.setSize(outW, outH);
    offRenderer.setPixelRatio(1.0);
    offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    offRenderer.toneMappingExposure = 1.0;
    offRenderer.outputColorSpace = THREE.SRGBColorSpace;

    // Clone scene essentials into a separate scene
    const offScene = new THREE.Scene();

    if (bgMode === 'Transparent') {
        offScene.background = null;
        offRenderer.setClearColor(0x000000, 0);
    } else if (bgMode === 'Black') {
        offScene.background = new THREE.Color('#000000');
    } else if (bgMode === 'White') {
        offScene.background = new THREE.Color('#ffffff');
    } else {
        offScene.background = sourceViewer.scene.background;
        if (!sourceViewer.scene.background) offRenderer.setClearColor(0x000000, 0);
    }

    // Add the existing model directly (shared reference — do NOT dispose)
    offScene.add(sourceViewer.model);

    // Flat lighting for clean outputs
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
    offScene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
    dirLight.position.set(5, 10, 7);
    offScene.add(dirLight);

    // Camera
    const offCamera = new THREE.PerspectiveCamera(fov, outW / outH, 0.01, 1000);

    // Get model bounding box for orbit distance (Original auto-farming math!)
    const box = new THREE.Box3().setFromObject(sourceViewer.model);
    const center = new THREE.Vector3(); box.getCenter(center);
    const size = new THREE.Vector3(); box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    const camFov = fov * (Math.PI / 180);
    const dist = (maxDim / 2) / Math.tan(camFov / 2) * 1.6;

    let startYawRad = 0;
    if (!startFront) {
        const dx = sourceViewer.camera.position.x - sourceViewer.controls.target.x;
        const dz = sourceViewer.camera.position.z - sourceViewer.controls.target.z;
        startYawRad = Math.atan2(dx, dz);
    }

    // Apply material override if needed
    const savedMats = new Map();
    if (renderMode !== 'color') {
        sourceViewer.model.traverse(c => {
            if (c.isMesh) savedMats.set(c.uuid, c.material);
        });
        let mat;
        switch (renderMode) {
            case 'normal': mat = new THREE.MeshNormalMaterial(); break;
            case 'depth': mat = new THREE.ShaderMaterial({
                vertexShader: `varying float vD; void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);vD=-mv.z;gl_Position=projectionMatrix*mv;}`,
                fragmentShader: `varying float vD;void main(){float d=clamp(1.0-(vD-0.1)/(20.0-0.1),0.0,1.0);gl_FragColor=vec4(vec3(d),1.0);}`,
            }); break;
            case 'wireframe': mat = new THREE.MeshBasicMaterial({ color: 0x00ffaa, wireframe: true }); break;
            case 'matcap': mat = new THREE.ShaderMaterial({
                vertexShader: `varying vec3 vN,vV;void main(){vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
                fragmentShader: `varying vec3 vN,vV;void main(){vec3 n=normalize(vN);vec3 v=normalize(vV);float f=pow(1.0-max(dot(n,v),0.0),2.0);vec3 w=vec3(0.85,0.75,0.65),c=vec3(0.3,0.35,0.5);vec3 col=mix(w,c,f);float d=max(dot(n,normalize(vec3(0.5,1.0,0.3))),0.0);col*=0.5+0.5*d;gl_FragColor=vec4(col,1.0);}`,
            }); break;
            default: mat = null;
        }
        if (mat) {
            sourceViewer.model.traverse(c => { if (c.isMesh) c.material = mat; });
        }
    }

    // Render each angle
    for (let i = 0; i < angleOffsets.length; i++) {
        const offsetDeg = angleOffsets[i];
        const yawRad = startYawRad + (offsetDeg * Math.PI / 180.0);

        offCamera.position.set(
            center.x + dist * Math.sin(yawRad) * Math.cos(pitch),
            center.y + dist * Math.sin(pitch),
            center.z + dist * Math.cos(yawRad) * Math.cos(pitch)
        );
        offCamera.lookAt(center);

        await new Promise(r => setTimeout(r, 30));

        offRenderer.clear();
        offRenderer.render(offScene, offCamera);

        const dataUrl = offRenderer.domElement.toDataURL("image/png");
        const paddedIdx = String(i).padStart(4, '0');

        try {
            await fetch('/viewer3d/upload_render', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    unique_id: request.unique_id,
                    pass_name: `turntable_${paddedIdx}`,
                    image: dataUrl,
                })
            });
            console.log(`[3D Viewer Pro] Turntable frame ${i+1}/${angleOffsets.length} uploaded`);
        } catch (err) {
            console.error(`[3D Viewer Pro] Turntable frame ${i+1} upload failed:`, err);
        }
    }

    // Restore materials if overridden
    if (savedMats.size > 0) {
        sourceViewer.model.traverse(c => {
            if (c.isMesh && savedMats.has(c.uuid)) c.material = savedMats.get(c.uuid);
        });
    }

    // Put the model back in the original scene
    sourceViewer.scene.add(sourceViewer.model);

    // Cleanup offscreen renderer
    offRenderer.dispose();

    // Signal completion
    console.log('[3D Viewer Pro] Turntable sequence complete, signaling Python...');
    await fetch('/viewer3d/render_complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unique_id: request.unique_id })
    });
}
