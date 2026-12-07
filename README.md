# ⚔ Pueblo Medieval 3D

Explora un pueblo medieval 3D directamente en el navegador. **Dos versiones conviven**:

- **🆕 Babylon.js 9** (en desarrollo, migración activa): `/index_babylon.html` — versión nueva con soporte PC y **móvil** (joystick táctil).
- **Three.js r160** (estable, completa): `/index.html` — pueblo completo con NPCs, ciclo día/noche, benchmark.

## 🚀 Jugar en línea

- **Versión Babylon (nueva):** https://joseherreraibagos.github.io/pueblo-medieval-3d/index_babylon.html
- **Versión Three.js (estable):** https://joseherreraibagos.github.io/pueblo-medieval-3d/index.html

En **móvil** la versión Babylon detecta el dispositivo automáticamente y activa joystick virtual + botones táctiles.

## 🎮 Controles — versión Babylon (nueva)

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

## 🎮 Controles — versión Three.js (estable)

| Tecla | Acción |
|---|---|
| `W A S D` | Mover · Ratón mirar |
| `Shift` | Correr · `Espacio` Saltar · `F` Volar |
| `N` | Día/noche · `O` Órbita · `1`–`5` Teleporte |
| `B` | Benchmark · `K` Calidad · `M` Sonido |
| `P` | Captura PNG · `H` Ayuda · `J` QA · `Esc` Cerrar |

## 💻 Ejecutar en local

Con Node.js instalado, desde la carpeta del proyecto:

```bash
node tools/server.js
```

Luego abre `http://localhost:8123` (o `http://localhost:8123/index_babylon.html` para la nueva).

> ⚠️ No funciona abriendo los HTML con doble clic: los navegadores bloquean los módulos ES y las texturas bajo el protocolo `file://`. Siempre hace falta un servidor HTTP.

## 📁 Estructura

```
index.html          — versión estable (Three.js r160)
index_babylon.html  — versión nueva (Babylon.js 9, en migración)
src/                — código del juego Three.js (módulos ES)
src_babylon/        — código del juego Babylon (módulos ES)
assets/textures/    — texturas JPG (CC0, Poly Haven)
assets/vendor/      — three.module.js + babylon.js (versiones fijas)
tools/server.js     — servidor de desarrollo local
```
