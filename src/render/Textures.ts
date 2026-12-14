import * as THREE from 'three';

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Architectural panel: bevelled border, inset groove, subtle grain. Tinted by vertex colour. */
export function panelTexture(): THREE.CanvasTexture {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#e9edf2'; g.fillRect(0, 0, s, s);
    // grain
    for (let i = 0; i < 2200; i++) {
      const v = 220 + Math.random() * 30;
      g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
      g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
    // bevel: light top-left, dark bottom-right
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.moveTo(5, s - 5); g.lineTo(5, 5); g.lineTo(s - 5, 5); g.stroke();
    g.strokeStyle = 'rgba(70,80,95,0.85)';
    g.beginPath(); g.moveTo(s - 5, 5); g.lineTo(s - 5, s - 5); g.lineTo(5, s - 5); g.stroke();
    // seam
    g.strokeStyle = 'rgba(30,36,46,0.9)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, s - 3, s - 3);
    // inset groove panel lines
    g.strokeStyle = 'rgba(60,70,85,0.35)'; g.lineWidth = 2;
    g.strokeRect(s * 0.18, s * 0.18, s * 0.64, s * 0.64);
    g.beginPath(); g.moveTo(s * 0.18, s * 0.5); g.lineTo(s * 0.32, s * 0.5); g.moveTo(s * 0.68, s * 0.5); g.lineTo(s * 0.82, s * 0.5); g.stroke();
  });
}

/** Crate: dark frame with glowing cyan bands (used as map and emissive map). */
export function crateTextures(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const map = canvasTex(128, (g, s) => {
    g.fillStyle = '#2a3446'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#3c4a62'; g.fillRect(12, 12, s - 24, s - 24);
    g.strokeStyle = '#1a202c'; g.lineWidth = 4; g.strokeRect(12, 12, s - 24, s - 24);
    g.fillStyle = '#4f5f7a';
    g.fillRect(s / 2 - 6, 16, 12, s - 32); g.fillRect(16, s / 2 - 6, s - 32, 12);
    g.fillStyle = '#9fe9ff'; g.fillRect(4, 4, s - 8, 3); g.fillRect(4, s - 7, s - 8, 3);
  });
  const emissive = canvasTex(128, (g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#38e1ff';
    g.fillRect(4, 4, s - 8, 3); g.fillRect(4, s - 7, s - 8, 3);
    g.fillRect(s / 2 - 2, 26, 4, s - 52); g.fillRect(26, s / 2 - 2, s - 52, 4);
  });
  return { map, emissive };
}

/** Soft radial glow sprite. */
export function glowTexture(): THREE.CanvasTexture {
  return canvasTex(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
}

/** Scanline grid for energy doors and fields. */
export function gridTexture(): THREE.CanvasTexture {
  return canvasTex(128, (g, s) => {
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2;
    for (let i = 0; i <= s; i += s / 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.moveTo(0, i); g.lineTo(s, i); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    for (let i = 0; i <= s; i += s / 16) { g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke(); }
  });
}

/** Arrow glyph used on plates and gravity devices. */
export function arrowTexture(): THREE.CanvasTexture {
  return canvasTex(128, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(s / 2, s * 0.15); g.lineTo(s * 0.82, s * 0.5); g.lineTo(s * 0.62, s * 0.5);
    g.lineTo(s * 0.62, s * 0.85); g.lineTo(s * 0.38, s * 0.85); g.lineTo(s * 0.38, s * 0.5); g.lineTo(s * 0.18, s * 0.5);
    g.closePath(); g.fill();
  });
}

/** Text label sprite texture (for the gravity gizmo). */
export function labelTexture(text: string, color = '#ffffff'): THREE.CanvasTexture {
  return canvasTex(64, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.font = 'bold 40px Inter, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color; g.fillText(text, s / 2, s / 2 + 2);
  });
}
