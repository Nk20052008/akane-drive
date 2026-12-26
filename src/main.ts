import './styles/main.css';
import { AkaneDriveEngine } from './game/engine';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root');

if (!hasWebGL()) {
  if (uiRoot) {
    uiRoot.innerHTML = `
      <div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#0a0c12;color:#f4efe6;padding:24px;text-align:center;font-family:system-ui,sans-serif;">
        <div style="max-width:440px;">
          <h1 style="margin-bottom:10px;letter-spacing:0.12em;">AKANE DRIVE</h1>
          <p style="opacity:0.75;line-height:1.6;">WebGL is required to run this 3D driving simulator. Please enable hardware acceleration or open in a modern browser (Chrome, Edge, or Firefox).</p>
        </div>
      </div>
    `;
  }
} else if (canvas && uiRoot) {
  const engine = new AkaneDriveEngine(canvas, uiRoot);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });
  window.addEventListener('beforeunload', () => engine.dispose());
}
