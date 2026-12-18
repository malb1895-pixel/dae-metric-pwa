# DAE Metric Viewer — Visor y Medición 3D Offline (PWA)

Aplicación Web Progresiva (PWA) **100 % offline desde el primer uso**, diseñada exclusivamente para **visualizar, inspeccionar y medir** modelos 3D en formato **DAE (COLLADA)** exportados desde **SketchUp**, con bloqueo estricto de edición geométrica (modo solo lectura).

---

## Características principales

- **100 % Offline / Sin CDNs:** Todos los módulos, motores Three.js, iconos y el modelo de demostración se empaquetan localmente mediante Vite + `vite-plugin-pwa` (Workbox `precacheAndRoute`). No realiza llamadas de red ni depende de fuentes o librerías externas en tiempo de ejecución.
- **Importación local con texturas:** Permite arrastrar o seleccionar archivos `.dae` junto con sus texturas o carpetas completas (`webkitdirectory` / Drag & Drop recursivo), resolviendo rutas relativas y mostrando progreso paso a paso.
- **Validación de escala y unidades COLLADA:** Lee `<asset><unit name="..." meter="..."/>` y `<up_axis>`, valida el factor métrico y convierte en tiempo real las lecturas a **metros (`m`)**, **centímetros (`cm`)** o **milímetros (`mm`)**.
- **Visor 3D de alta claridad (solo lectura):** Iluminación arquitectónica equilibrada (`RoomEnvironment` procedural + `HemisphereLight` + luces direccionales), sombras suaves (`PCFSoftShadowMap`), cuadrícula de referencia opcional y cámara orbital compatible con ratón y gestos táctiles (rotación con un dedo, desplazamiento y zoom por pellizco).
- **Inspección de objetos y grupos:** Selección mediante toque, clic o árbol jerárquico con resaltado visual por superposición no destructiva. Calcula:
  - Nombre/identificador y nivel jerárquico (malla o grupo).
  - Dimensiones globales: **Ancho (X)**, **Alto (Y)** y **Fondo (Z)**.
  - **Área superficial aproximada**.
  - **Volumen calculado**, diferenciando explícitamente entre **Geometría cerrada (malla hermética)** mediante integración tetraédrica exacta y **Caja envolvente (AABB)** cuando la malla presenta aristas abiertas o no es hermética.
- **Medición precisa punto a punto:** Raycasting sobre el modelo con **imán inteligente** (`Vértice` → `Arista` → `Superficie`), marcadores 3D escalados dinámicamente, línea de medición y etiquetas flotantes en pantalla, con soporte para **acumular o limpiar lecturas**.

---

## Ejecutar y probar en local

> **Importante:** No abras `index.html` directamente con doble clic (`file://`), ya que los navegadores bloquean los módulos ES y el Service Worker offline sobre `file://`.

### Opción rápida (1 clic en Windows)
Haz doble clic en **`abrir-en-local.bat`** (o ejecuta `npm.cmd run start:local`). Compila si es necesario, inicia el servidor local en `http://127.0.0.1:4173/` y abre la app en tu navegador.

### Comandos manuales
```bash
npm install
npm run dev
```

### Verificar tipado, pruebas unitarias y compilación PWA

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

> Nota: Para probar el comportamiento 100 % offline en local, ejecuta `npm run build` y `npm run preview`, abre la URL en el navegador para que se registre el Service Worker (`Offline listo`), y luego activa **Offline** en las DevTools (pestaña *Network* o *Application → Service Workers*) y recarga la página.

---

## Despliegue en GitHub y Vercel

1. **Sube el proyecto a GitHub:**
   ```bash
   git init
   git add .
   git commit -m "feat: DAE Metric Viewer PWA offline"
   git branch -M main
   git remote add origin https://github.com/<tu-usuario>/<tu-repo>.git
   git push -u origin main
   ```

2. **Conecta con Vercel:**
   - Importa el repositorio en [vercel.com/new](https://vercel.com/new).
   - Vercel detectará `vercel.json` (`buildCommand: "npm run build"`, `outputDirectory: "dist"`) y aplicará las cabeceras de caché recomendadas para `sw.js`, `manifest.webmanifest` y `/assets/*`.
   - También puedes desplegar desde CLI con `vercel --prod`.
