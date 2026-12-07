# ⚔ Pueblo Medieval 3D — Babylon.js

Juego 3D medieval en el navegador, hecho con **Babylon.js 9** (versión en migración, en desarrollo activo). Explora un pueblo medieval en primera persona con ciclo día/noche, soporte **PC y móvil**.

## 🚀 Jugar en línea (directo, sin instalar nada)

**👉 https://joseherreraibagos.github.io/pueblo-medieval-3d/**

- En **PC**: clic para capturar el ratón.
- En **móvil**: detecta el dispositivo y activa joystick virtual + botones táctiles automáticamente.

## 🎮 Controles

| PC | Acción |
|---|---|
| `W A S D` | Mover |
| Ratón | Mirar (clic para bloquear el ratón) |
| `Shift` | Correr |
| `Espacio` | Saltar |
| `F` | Volar |
| `N` | Día / noche |
| `O` | Cámara de órbita |
| `1`–`5` | Teleporte a puntos de interés |
| `H` | Ayuda · `J` panel de diagnóstico |

| Móvil | Acción |
|---|---|
| Joystick (izquierda) | Mover |
| Arrastrar (derecha) | Mirar |
| Botones | Saltar · Volar · 🌙 Noche · 🎥 Cámara |

## 📁 Estructura

```
index.html          — página de entrada
src_babylon/        — código del juego (módulos ES: main, config, terrain)
assets/textures/    — texturas JPG (CC0, Poly Haven)
assets/vendor/      — babylon.js 9.21.2 (versión fija)
```

> ⚠️ No funciona abriendo `index.html` con doble clic: los navegadores bloquean los módulos ES y las texturas bajo el protocolo `file://`. Usa el enlace de GitHub Pages o un servidor local (`node tools/server.js` + `http://localhost:8123`).
