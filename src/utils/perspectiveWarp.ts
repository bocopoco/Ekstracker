export interface NormalizedPoint {
  x: number; // 0..1
  y: number; // 0..1
}

export interface FourCorners {
  tl: NormalizedPoint;
  tr: NormalizedPoint;
  bl: NormalizedPoint;
  br: NormalizedPoint;
}

function solveLinear8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) {
        maxRow = r;
      }
    }
    const tmp = M[col];
    M[col] = M[maxRow];
    M[maxRow] = tmp;

    const pivot = M[col][col] || 1e-12;
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

function computeHomography(
  src: Array<{ x: number; y: number }>,
  dst: Array<{ x: number; y: number }>
): number[] {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;
    A.push([dx, dy, 1, 0, 0, 0, -dx * sx, -dy * sx]);
    b.push(sx);
    A.push([0, 0, 0, dx, dy, 1, -dx * sy, -dy * sy]);
    b.push(sy);
  }
  const h = solveLinear8(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export async function warpPerspectiveImage(
  imageDataUrl: string,
  corners: FourCorners,
  targetWidth = 1120,
  targetHeight = 1520
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar untuk pelurusan sudut.'));
    el.src = imageDataUrl;
  });

  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) throw new Error('Canvas context tidak tersedia.');
  srcCtx.drawImage(img, 0, 0, sw, sh);
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;

  // Estimate output aspect ratio from user's quad
  const topW = Math.hypot((corners.tr.x - corners.tl.x) * sw, (corners.tr.y - corners.tl.y) * sh);
  const botW = Math.hypot((corners.br.x - corners.bl.x) * sw, (corners.br.y - corners.bl.y) * sh);
  const leftH = Math.hypot((corners.bl.x - corners.tl.x) * sw, (corners.bl.y - corners.tl.y) * sh);
  const rightH = Math.hypot((corners.br.x - corners.tr.x) * sw, (corners.br.y - corners.tr.y) * sh);
  const avgW = Math.max(200, (topW + botW) / 2);
  const avgH = Math.max(200, (leftH + rightH) / 2);

  const isLandscapeQuad = avgW > avgH;
  const outW = isLandscapeQuad ? Math.max(targetWidth, targetHeight) : targetWidth;
  const outH = isLandscapeQuad
    ? Math.round(outW * (avgH / avgW))
    : Math.min(1800, Math.round(outW * (avgH / avgW)));

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dstCtx = dstCanvas.getContext('2d');
  if (!dstCtx) throw new Error('Canvas output context tidak tersedia.');
  const dstImgData = dstCtx.createImageData(outW, outH);
  const dstPixels = dstImgData.data;

  // Map destination (0..outW, 0..outH) -> source pixel coordinates
  const H = computeHomography(
    [
      { x: corners.tl.x * sw, y: corners.tl.y * sh },
      { x: corners.tr.x * sw, y: corners.tr.y * sh },
      { x: corners.bl.x * sw, y: corners.bl.y * sh },
      { x: corners.br.x * sw, y: corners.br.y * sh },
    ],
    [
      { x: 0, y: 0 },
      { x: outW - 1, y: 0 },
      { x: 0, y: outH - 1 },
      { x: outW - 1, y: outH - 1 },
    ]
  );

  for (let dy = 0; dy < outH; dy++) {
    for (let dx = 0; dx < outW; dx++) {
      const denom = H[6] * dx + H[7] * dy + H[8];
      const u = (H[0] * dx + H[1] * dy + H[2]) / denom;
      const v = (H[3] * dx + H[4] * dy + H[5]) / denom;

      const outIdx = (dy * outW + dx) * 4;
      if (u < 0 || u >= sw - 1 || v < 0 || v >= sh - 1) {
        dstPixels[outIdx] = 255;
        dstPixels[outIdx + 1] = 255;
        dstPixels[outIdx + 2] = 255;
        dstPixels[outIdx + 3] = 255;
        continue;
      }

      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;

      const idx00 = (y0 * sw + x0) * 4;
      const idx10 = (y0 * sw + x0 + 1) * 4;
      const idx01 = ((y0 + 1) * sw + x0) * 4;
      const idx11 = ((y0 + 1) * sw + x0 + 1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      dstPixels[outIdx] = Math.round(
        srcData[idx00] * w00 + srcData[idx10] * w10 + srcData[idx01] * w01 + srcData[idx11] * w11
      );
      dstPixels[outIdx + 1] = Math.round(
        srcData[idx00 + 1] * w00 +
          srcData[idx10 + 1] * w10 +
          srcData[idx01 + 1] * w01 +
          srcData[idx11 + 1] * w11
      );
      dstPixels[outIdx + 2] = Math.round(
        srcData[idx00 + 2] * w00 +
          srcData[idx10 + 2] * w10 +
          srcData[idx01 + 2] * w01 +
          srcData[idx11 + 2] * w11
      );
      dstPixels[outIdx + 3] = 255;
    }
  }

  dstCtx.putImageData(dstImgData, 0, 0);
  return dstCanvas.toDataURL('image/jpeg', 0.92);
}
