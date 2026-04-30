# Features — comfyui-3d-viewer-pro

Documentación incremental de features añadidas al fork.
Cada sección describe qué hace la feature, cómo se activa desde la UI, y qué archivos toca.

---

## Preset Studio de Producto (`_applyProductStudioPreset`)

**Añadido en:** Sesión inicial  
**Archivo principal:** `js/viewer3d.js`

### Qué hace

Al abrir el nodo, el viewer arranca con una configuración de estudio fotográfico
de producto lista para usar, en lugar del fondo azul oscuro genérico.
Específicamente configura tres cosas a la vez:

1. **Iluminación 3-point** — tres luces direccionales calibradas como un estudio de producto real:
   - **Key Light** (`psKey`): luz principal, cálida (`#fff8f0`), colocada arriba a la
     derecha del sujeto (`5, 8, 4`). Intensidad 2.0. Genera sombras con shadow map 2048×2048.
   - **Fill Light** (`psFill`): luz de relleno, fría (`#e8f0ff`), a la izquierda y enfrente (`-5, 3, 4`).
     Intensidad 0.7 (relación key:fill ≈ 3:1). Sin sombras.
   - **Rim Light** (`psRim`): luz de contorno, neutra fría (`#f0f4ff`), directamente
     detrás y arriba (`0, 5, -6`). Intensidad 1.0. Separa el objeto del fondo.
   - **Ambient** mínimo (`0xfff0e8`, intensidad 0.08): evita que las sombras queden
     completamente negras.

2. **Fondo gris neutro** — `scene.background = #e8e8e8`, clásico en fotografía de producto.

3. **Exposición 1.2** — `renderer.toneMappingExposure = 1.2` con ACESFilmic ya activo
   por defecto. Da ese look "limpio comercial" ligeramente sobreexpuesto.

Además, al cargar cualquier modelo, la cámara se posiciona automáticamente
en **ángulo ¾** (preset `three_quarter`), que es el ángulo de producto más natural.

### Cómo se activa

- **Automáticamente** al inicializar el viewer (se llama en `init()`).
- **Desde el dropdown "Light"** en la toolbar: opción `📦 Product Studio` (seleccionada por defecto).
  Al seleccionarla, actualiza luces + fondo + exposición simultáneamente.
- Si seleccionas otro preset de luz (Studio, Outdoor...) desde el dropdown, solo cambian
  las luces. El fondo y la exposición no se revierten automáticamente (comportamiento
  previsto para esta versión).

### Archivos que toca

| Archivo | Cambio |
|---|---|
| `js/viewer3d.js` | Nuevo método `_applyProductStudioPreset()` en clase `Viewer3D` |
| `js/viewer3d.js` | Nuevo case `'product_studio'` en `_setupLighting()` |
| `js/viewer3d.js` | `init()` llama `_applyProductStudioPreset()` en lugar de `_setupLighting('studio')` |
| `js/viewer3d.js` | `loadModel()` llama `setCameraPreset('three_quarter')` tras `_zoomToFit()` |
| `js/viewer3d.js` | Dropdown Light tiene opción `📦 Product Studio` seleccionada por defecto |
| `js/viewer3d.js` | Handler del dropdown diferencia `product_studio` de otros presets |

---

## Panel de Controles Lateral (Side Panel)

**Añadido en:** Sesión 2  
**Archivos:** `js/viewer3d.js`, `js/lib/RGBELoader.js`, `server/routes.py`

### Qué hace

Panel desplegable (botón ⚙ en la toolbar) con 4 secciones colapsables:

#### 1. Color Grading
- **Tone Mapping**: selector entre ACES Filmic, AgX, Neutral, Reinhard, Cineon, Linear, None
- **Exposure**: slider 0.1–4.0 (controla `renderer.toneMappingExposure`)
- **Brightness / Contrast / Saturation**: sliders que aplican CSS filter al canvas
  - Crucialmente: el fondo NO se ve afectado porque es un div CSS separado, no parte del render 3D
  - `scene.background = null` → canvas transparente → CSS filter solo toca el contenido 3D

#### 2. Lighting
- **Lista de luces**: muestra todas las luces activas con su nombre, color picker, slider de intensidad
- **Selección con gizmo**: click en el nombre de una luz para moverla con TransformControls
- **Add Light**: botón + selector de tipo (Point, Directional, Spot, Hemisphere, Ambient)
- **Remove**: botón ✕ por luz individual
- **_syncLightMeta()**: cuando se cambia preset de luz, la lista se reconstruye automáticamente

#### 3. Scene
- **BG Color**: color picker nativo HTML — cambia la CSS background del canvas-wrap
- **HDRI Env**: dropdown que lista los .hdr de `ComfyUI/input/3d/hdris/`
  - Se cargan como `scene.environment` via PMREMGenerator para reflejos PBR
  - Checkbox "HDRI as BG" para mostrar el HDRI también como fondo de escena

#### 4. Camera
- **Focal (mm)**: slider 10–200mm — llama `camera.setFocalLength()` (equivalente FOV)
- **Zoom (dolly)**: slider 0.5–30 — mueve la cámara hacia/desde el target sin cambiar FOV
  - Se sincroniza con el scroll del ratón

### Arquitectura de background separado

El fondo se maneja con CSS (`div.v3d-canvas-wrap { background: #e8e8e8 }`), no con
`scene.background`. Esto permite que tone mapping, exposure y CSS filters solo afecten
al contenido 3D renderizado en el canvas (que tiene `alpha: true`).

Para el render pipeline de passes, se pone temporalmente `scene.background` con el color
CSS guardado en `viewer._bgColor`, y se quita al terminar.

### Archivos que toca

| Archivo | Cambio |
|---|---|
| `js/viewer3d.js` | CSS del panel (~80 reglas), panel HTML, event bindings |
| `js/viewer3d.js` | Métodos: `_setBgColor()`, `getZoom()`, `setZoom()`, `setColorGrading()`, `loadHDRI()`, `clearHDRI()`, `addSceneLight()`, `removeSceneLight()`, `selectLight()`, `updateLightProperty()`, `_syncLightMeta()`, `kelvinToColor()` |
| `js/lib/RGBELoader.js` | Nuevo archivo — loader de HDR de Three.js r170 adaptado |
| `server/routes.py` | Nueva ruta `GET /viewer3d/hdri/{filename}` para servir .hdr files |
| `server/routes.py` | HDRI_DIR corregido a `ComfyUI/input/3d/hdris/` |

---
