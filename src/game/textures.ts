import * as THREE from 'three';

/**
 * High-resolution procedural asphalt texture (1024x1024) with multi-scale mineral grain,
 * rubberized racing line groove, white edge lines, and dashed center stripe.
 */
export function createAsphaltTexture(isWet = false): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isWet ? '#14171c' : '#25282e';
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, isWet ? '#171a20' : '#2a2d34');
  grad.addColorStop(0.24, isWet ? '#0f1216' : '#1c1f24');
  grad.addColorStop(0.5, isWet ? '#181c22' : '#2b2e36');
  grad.addColorStop(0.76, isWet ? '#0f1216' : '#1c1f24');
  grad.addColorStop(1, isWet ? '#171a20' : '#2a2d34');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  let seed = 1337;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const fine = ((seed & 0xff) / 255 - 0.5) * (isWet ? 14 : 24);
    const coarse = (((seed >>> 16) & 0xff) / 255 - 0.5) * 10;
    const n = fine + coarse;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  // Crisp outer white racing boundary lines
  ctx.fillStyle = isWet ? '#cbd5e1' : '#f8fafc';
  ctx.fillRect(16, 0, 22, size);
  ctx.fillRect(size - 38, 0, 22, size);

  // Subtle dashed center divider
  ctx.fillStyle = isWet ? 'rgba(203, 213, 225, 0.28)' : 'rgba(241, 245, 249, 0.34)';
  for (let y = 32; y < size; y += 256) {
    ctx.fillRect(size / 2 - 6, y, 12, 112);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAsphaltDetailMaps(isWet = false): {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const grad = rCtx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, isWet ? '#585858' : '#dedede');
  grad.addColorStop(0.24, isWet ? '#262626' : '#7a7a7a');
  grad.addColorStop(0.5, isWet ? '#424242' : '#b8b8b8');
  grad.addColorStop(0.76, isWet ? '#262626' : '#7a7a7a');
  grad.addColorStop(1, isWet ? '#585858' : '#dedede');
  rCtx.fillStyle = grad;
  rCtx.fillRect(0, 0, size, size);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);
  const bd = bImg.data;

  const rImg = rCtx.getImageData(0, 0, size, size);
  const rd = rImg.data;

  let seed = 7331;
  for (let i = 0; i < bd.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = 80 + ((seed >>> 16) % 150);
    bd[i] = v;
    bd[i + 1] = v;
    bd[i + 2] = v;
    bd[i + 3] = 255;

    const rNoise = ((seed & 0xff) / 255 - 0.5) * 32;
    rd[i] = Math.max(55, Math.min(245, rd[i] + rNoise));
    rd[i + 1] = rd[i];
    rd[i + 2] = rd[i];
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 4;

  return { roughnessMap, bumpMap };
}

/**
 * Smooth multi-octave organic terrain texture (grass, canyon rock, alpine turf, night tarmac).
 */
export function createTerrainTexture(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const c1 = new THREE.Color(primaryHex);
  const c2 = new THREE.Color(secondaryHex);

  // Smooth multi-frequency value noise
  const gridSize = 16;
  const grid = new Float32Array(gridSize * gridSize);
  let seed = 9001;
  for (let i = 0; i < grid.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    grid[i] = (seed & 0xffff) / 65535;
  }

  const sampleNoise = (x: number, y: number, freq: number) => {
    const fx = (x / size) * freq;
    const fy = (y / size) * freq;
    const x0 = Math.floor(fx) % gridSize;
    const y0 = Math.floor(fy) % gridSize;
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = grid[y0 * gridSize + x0];
    const b = grid[y0 * gridSize + x1];
    const c = grid[y1 * gridSize + x0];
    const d = grid[y1 * gridSize + x1];
    return a * (1 - sx) * (1 - sy) + b * sx * (1 - sy) + c * (1 - sx) * sy + d * sx * sy;
  };

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const mixCol = new THREE.Color();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = sampleNoise(x, y, 4);
      const n2 = sampleNoise(x, y, 12) * 0.45;
      const n3 = sampleNoise(x, y, 32) * 0.2;
      const blend = Math.max(0, Math.min(1, n1 * 0.6 + n2 + n3 - 0.15));

      seed = (seed * 1664525 + 1013904223) >>> 0;
      const micro = ((seed & 0xff) / 255 - 0.5) * 0.04;

      mixCol.copy(c1).lerp(c2, blend);
      const idx = (y * size + x) * 4;
      d[idx] = Math.max(0, Math.min(255, (mixCol.r + micro) * 255));
      d[idx + 1] = Math.max(0, Math.min(255, (mixCol.g + micro) * 255));
      d[idx + 2] = Math.max(0, Math.min(255, (mixCol.b + micro) * 255));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  const size = 16;
  for (let y = 0; y < 64; y += size) {
    for (let x = 0; x < 256; x += size) {
      const white = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = white ? '#f8fafc' : '#0f172a';
      ctx.fillRect(x, y, size, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFlagTexture(isCheckered: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  if (isCheckered) {
    const s = 16;
    for (let y = 0; y < 64; y += s) {
      for (let x = 0; x < 128; x += s) {
        ctx.fillStyle = (x / s + y / s) % 2 === 0 ? '#ffffff' : '#0f172a';
        ctx.fillRect(x, y, s, s);
      }
    }
  } else {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 22, 128, 20);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 29, 128, 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGantryBannerTexture(title = 'APEX CIRCUIT // GP'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1e293b');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 192);

  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillRect(0, 180, 1024, 12);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 58px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), 512, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBillboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = '#ef4444';
  for (let x = -64; x < 576; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.lineTo(x + 28, 0);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 20, 128);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 6, 512, 6);
  ctx.fillRect(0, 116, 512, 6);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 44px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX GP  //  LIVE', 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
