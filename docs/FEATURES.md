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

### Lo que viene después (Paso 2 — pendiente de OK)

- HDRI como `scene.environment` para reflejos PBR reales. Requiere añadir
  `RGBELoader.js` a `js/lib/` y una ruta de servidor para servir los `.hdr`
  de `ComfyUI/input/3d/hdris/`. Hay que tocar Python — pedir confirmación antes.

---
