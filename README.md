# ⚔ Pueblo Medieval 3D — Babylon.js

Juego 3D medieval en el navegador, hecho con **Babylon.js 9** (versión en migración, en desarrollo activo). Explora un pueblo medieval en primera persona con ciclo día/noche, soporte **PC y móvil**.

## 🚀 Jugar en línea (directo, sin instalar nada)

**👉 https://joseherreraibagos.github.io/pueblo-medieval-3d/**

- En **PC**: clic para capturar el ratón.
- En **móvil**: detecta el dispositivo y activa joystick virtual + botones táctiles automáticamente.

## 🏘️ Contenido (Fase 2)

- Terreno con colinas, río y agua, senderos y aldea central.
- 12 casas con puerta y tejado a dos aguas, castillo, iglesia con campanario, molino de viento y fuente.
- 2 potreros con vallas y puerta (dintel bajo para agacharse y entrar).
- Árboles, rocas y arbustos repartidos por el mapa (thin instances).
- Agacharse con `C` (PC) o el botón AGACHAR (móvil) para pasar por accesos bajos.

## 🎮 Controles

| PC | Acción |
|---|---|
| `W A S D` | Mover |
| Ratón | Mirar (clic para bloquear el ratón) |
| `Shift` | Correr |
| `Espacio` | Saltar |
| `C` | Agacharse |
| `F` | Volar |
| `N` | Día / noche |
| `O` | Cámara de órbita |
| `1`–`5` | Teleporte a puntos de interés |
| `H` | Ayuda · `J` panel de diagnóstico |

| Móvil | Acción |
|---|---|
| Joystick (izquierda) | Mover |
| Arrastrar (derecha) | Mirar |
| Botones | Saltar · Agachar · Volar · 🌙 Noche · 🎥 Cámara |

## 📁 Estructura

```
index.html          — página de entrada
src_babylon/        — código del juego (módulos ES: main, config, terrain, buildings, nature)
assets/textures/    — texturas JPG (CC0, Poly Haven)
assets/vendor/      — babylon.js 9.21.2 (versión fija)
```

> ⚠️ No funciona abriendo `index.html` con doble clic: los navegadores bloquean los módulos ES y las texturas bajo el protocolo `file://`. Usa el enlace de GitHub Pages o un servidor local (`node tools/server.js` + `http://localhost:8123`).
