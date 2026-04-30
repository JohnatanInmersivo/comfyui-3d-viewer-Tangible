# NODE_API.md — Referencia de widgets del nodo

Documentación de widgets del nodo `Load & Preview 3D Model Pro`.
Actualizar aquí cada vez que se añade un widget nuevo.

---

## Load & Preview 3D Model Pro

### Widgets de entrada (Python / ComfyUI)

| Nombre | Tipo | Rango / Valores | Descripción |
|---|---|---|---|
| `model_file` | `COMBO` | Lista de archivos en `ComfyUI/input/3d/` | Archivo 3D a cargar |
| `custom_path` | `STRING` | Cualquier path absoluto | Ruta alternativa al modelo (opcional) |
| `width` | `INT` | 64 – 4096 | Resolución de salida horizontal (píxeles) |
| `height` | `INT` | 64 – 4096 | Resolución de salida vertical (píxeles) |
| `up_direction` | `COMBO` | `Y`, `Z`, `-Y`, `-Z` | Eje "arriba" del modelo importado |
| `auto_scale` | `BOOLEAN` | `true` / `false` | Escala el modelo para que quepa en la escena |
| `center_model` | `BOOLEAN` | `true` / `false` | Centra el modelo en el origen |
| `scale` | `FLOAT` | > 0 | Multiplicador de escala adicional |
| `bg_color` | `STRING` | Color hex (`#rrggbb`) | Color de fondo para el render de salida |
| `bg_transparent` | `BOOLEAN` | `true` / `false` | Fondo transparente (alpha) en el render |
| `lighting_preset` | `COMBO` | Ver tabla de presets | Preset de iluminación inicial |
| `render_mode` | `COMBO` | `color`, `depth`, `normal`, `wireframe`, `ao`, `silhouette` | Modo de visualización |
| `show_grid` | `BOOLEAN` | `true` / `false` | Mostrar/ocultar la cuadrícula |
| `show_axes` | `BOOLEAN` | `true` / `false` | Mostrar/ocultar los ejes XYZ |
| `camera_preset` | `COMBO` | `default`, `front`, `back`, `left`, `right`, `top`, `bottom`, `isometric`, `three_quarter` | Preset de cámara |

### Presets de iluminación disponibles

| Valor | Descripción |
|---|---|
| `product_studio` | **Default.** 3-point light calibrado para fotografía de producto. Fondo #e8e8e8, exposición 1.2. |
| `studio` | Rig de estudio genérico. Ambient + key cálida + fill fría + rim. |
| `outdoor` | Luz solar + hemisférica cielo/tierra. |
| `dramatic` | SpotLight lateral fuerte + rim azul. Alto contraste. |
| `flat` | Iluminación uniforme sin sombras. Útil para ControlNet normal/depth. |
| `rim` | Triple rim de colores (rojo, azul, verde). Cyberpunk. |

### Widgets de UI interna (no serializados)

Estos widgets viven en el viewer del nodo pero no forman parte del grafo de ComfyUI.
Solo afectan la visualización, no el output.

| Control | Tipo | Descripción |
|---|---|---|
| `📂 Upload 3D Model` | Botón | Sube un archivo 3D al servidor |
| FOV (mm) | Número + slider | Focal length de la cámara (10–150 mm) |
| Mode | Dropdown | Cambia el pass de render visual |
| Camera | Dropdown | Aplica un preset de cámara |
| Light | Dropdown | Cambia el preset de iluminación |
| 🔄 Reset | Botón | Resetea posición/rotación/escala del modelo y cámara |
| Gizmos (⬌ ↻ ⤡) | Botones | Activa mover/rotar/escalar con gizmo 3D |
| 🌍 / 📦 | Botón toggle | Alterna espacio Local vs. World para el gizmo |
| ⊞ ⊹ | Botones | Toggle cuadrícula / ejes |
| 🄵 | Botón | Recenter cámara al modelo (zoom-to-fit) |
| 🖼️ BG | Botón | Carga una imagen como fondo |
| ✕ | Botón | Elimina el fondo de imagen |

---
