# ⚔ Pueblo Medieval 3D

Juego 3D en el navegador hecho con [Three.js](https://threejs.org) (r160). Explora un pueblo medieval con ciclo día/noche, NPCs, iluminación y benchmark de rendimiento.

## 🎮 Controles

| Tecla | Acción |
|---|---|
| `W A S D` | Mover |
| Ratón | Mirar (clic para bloquear el ratón) |
| `Shift` | Correr |
| `Espacio` | Saltar |
| `F` | Volar |
| `N` | Día / noche |
| `O` | Cámara de órbita |
| `1`–`5` | Teleporte a puntos de interés |
| `B` | Benchmark de rendimiento |
| `K` | Cambiar calidad gráfica |
| `M` | Sonido on/off |
| `P` | Captura PNG |
| `H` | Mostrar/ocultar ayuda |
| `J` | Modo QA |
| `Esc` | Cerrar paneles |

## 🚀 Jugar en línea

El juego está publicado con GitHub Pages (esta carpeta se sirve tal cual).

## 💻 Ejecutar en local

Con Node.js instalado, desde la carpeta del proyecto:

```bash
node tools/server.js
```

Luego abre `http://localhost:8123`.

> ⚠️ No funciona abriendo `index.html` con doble clic: los navegadores bloquean los módulos ES y las texturas bajo el protocolo `file://`. Siempre hace falta un servidor HTTP (el incluido, `start.bat`, o cualquier hosting estático como este).

## 📁 Estructura

```
index.html        — página de entrada (pequeña)
src/              — código del juego (módulos ES)
assets/textures/  — texturas JPG
assets/vendor/    — Three.js r160 y addons (EffectComposer, bloom…)
tools/server.js   — servidor de desarrollo local
```
