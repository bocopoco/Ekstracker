import type {
  Extracurricular,
  FinalizedAttendanceSheet,
  FinalizedSheetPageSnapshot,
  Member,
  School,
} from '../types/ekskul';
import {
  BARCODE_TOTAL_SLOTS,
  computePageCellGridNormalized,
  encodeLeftBarcodeBits,
  encodeRightBarcodeBits,
  getBarcodeGeometryMm,
  getSheetDimensionsMm,
  verifyLeftBarcodeCrc,
  verifyRightBarcodeCrc,
  type NormalizedCellRect,
} from './attendanceSheetPdf';
import type { FourCorners } from './perspectiveWarp';

export type LocalMarkCode = 'H' | 'S' | 'I' | 'X' | '';

export interface LocalAnalyzedCell {
  code: LocalMarkCode;
  inkRatio: number;
  thumbUrl: string;
}

export interface LocalAnalyzedRow {
  rowNo: number;
  memberId: string;
  memberName: string;
  cellsByDate: Record<string, LocalAnalyzedCell>;
}

export interface LocalGridAnalysisResult {
  rows: LocalAnalyzedRow[];
  dateLabels: string[];
  tableHeaderRect: NormalizedCellRect;
  dateColRects: NormalizedCellRect[];
  detectedMarkedCount: number;
}

export async function detectCornersLocally(
  imageDataUrl: string
): Promise<{ corners: FourCorners; foundCount: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar.'));
    el.src = imageDataUrl;
  });

  const maxW = 360;
  const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth || img.width));
  const w = Math.max(40, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(40, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      corners: {
        tl: { x: 0.04, y: 0.04 },
        tr: { x: 0.96, y: 0.04 },
        bl: { x: 0.04, y: 0.96 },
        br: { x: 0.96, y: 0.96 },
      },
      foundCount: 0,
    };
  }
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  const findCornerInQuad = (
    x0Frac: number,
    x1Frac: number,
    y0Frac: number,
    y1Frac: number,
    preferCorner: 'tl' | 'tr' | 'bl' | 'br'
  ): { x: number; y: number; found: boolean } => {
    const x0 = Math.max(4, Math.floor(w * x0Frac));
    const x1 = Math.min(w - 5, Math.ceil(w * x1Frac));
    const y0 = Math.max(4, Math.floor(h * y0Frac));
    const y1 = Math.min(h - 5, Math.ceil(h * y1Frac));

    // Estimate bright paper tone inside this quadrant
    const samples: number[] = [];
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        samples.push(lum[y * w + x]);
      }
    }
    samples.sort((a, b) => a - b);
    const brightRef = samples[Math.floor(samples.length * 0.85)] ?? 220;
    const darkThresh = Math.max(45, brightRef - 75);

    // Search for small dark marker with bright ring around it (typical OCR square mark)
    let bestScore = -1;
    let bestX = preferCorner === 'tl' || preferCorner === 'bl' ? 0.04 : 0.96;
    let bestY = preferCorner === 'tl' || preferCorner === 'tr' ? 0.04 : 0.96;

    for (let y = y0 + 4; y < y1 - 4; y += 2) {
      for (let x = x0 + 4; x < x1 - 4; x += 2) {
        if (lum[y * w + x] > darkThresh) continue;

        let innerDark = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (lum[(y + dy) * w + (x + dx)] < darkThresh) innerDark++;
          }
        }
        if (innerDark < 6) continue;

        let ringBright = 0;
        for (const [rx, ry] of [
          [-5, 0],
          [5, 0],
          [0, -5],
          [0, 5],
          [-4, -4],
          [4, -4],
          [-4, 4],
          [4, 4],
        ]) {
          const nx = x + rx;
          const ny = y + ry;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            if (lum[ny * w + nx] > brightRef - 35) ringBright++;
          }
        }
        if (ringBright < 4) continue;

        // Slight bias toward outer corner of the page
        const cornerDist =
          (preferCorner === 'tl' || preferCorner === 'bl' ? x / w : 1 - x / w) +
          (preferCorner === 'tl' || preferCorner === 'tr' ? y / h : 1 - y / h);
        const score = innerDark * 2 + ringBright * 3 - cornerDist * 10;
        if (score > bestScore) {
          bestScore = score;
          bestX = x / w;
          bestY = y / h;
        }
      }
    }

    return {
      x: Number(bestX.toFixed(4)),
      y: Number(bestY.toFixed(4)),
      found: bestScore > 16,
    };
  };

  const tl = findCornerInQuad(0.01, 0.28, 0.01, 0.28, 'tl');
  const tr = findCornerInQuad(0.72, 0.99, 0.01, 0.28, 'tr');
  const bl = findCornerInQuad(0.01, 0.28, 0.72, 0.99, 'bl');
  const br = findCornerInQuad(0.72, 0.99, 0.72, 0.99, 'br');

  const foundCount = [tl, tr, bl, br].filter((c) => c.found).length;
  return {
    corners: {
      tl: { x: tl.x, y: tl.y },
      tr: { x: tr.x, y: tr.y },
      bl: { x: bl.x, y: bl.y },
      br: { x: br.x, y: br.y },
    },
    foundCount,
  };
}

export function buildFallbackPageSnapshot(
  sheet: FinalizedAttendanceSheet,
  ekskulMembers: Member[]
): FinalizedSheetPageSnapshot {
  const mapById = new Map(ekskulMembers.map((m) => [m.id, m]));
  const ordered = sheet.memberIds
    .map((id) => mapById.get(id))
    .filter((m): m is Member => Boolean(m))
    .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));

  const putra = ordered.filter((m) => m.gender === 'L');
  const putri = ordered.filter((m) => m.gender === 'P');
  const rows: FinalizedSheetPageSnapshot['rows'] = [];
  if (putra.length > 0) {
    rows.push({ type: 'group', label: 'Putra' });
    putra.forEach((m, i) =>
      rows.push({ type: 'member', rowNo: i + 1, memberId: m.id, memberName: m.name })
    );
  }
  if (putri.length > 0) {
    rows.push({ type: 'group', label: 'Putri' });
    putri.forEach((m, i) =>
      rows.push({ type: 'member', rowNo: i + 1, memberId: m.id, memberName: m.name })
    );
  }

  return {
    barcodeText: sheet.barcodes[0] ?? 'EXTRACKER',
    classLabel: sheet.classLabels[0] ?? '-',
    pageInClass: 1,
    totalPagesInClass: 1,
    isFirstPageOfClass: true,
    isLastPageOfClass: true,
    rows,
  };
}

export interface DecodedSheetMatch {
  matched: boolean;
  sheet: FinalizedAttendanceSheet;
  pageIndex: number;
  page: FinalizedSheetPageSnapshot;
  ekskul?: Extracurricular;
  school?: School;
  confidence: number;
  leftCrcOk: boolean;
  rightCrcOk: boolean;
  usedInsetMm: number;
  reason: string;
}

interface SampledStripResult {
  bits20: number;
  crcOk: boolean;
  guardScore: number;
  softDiffs: number[];
  insetMm: number;
}

function sampleBarcodeStripAt(
  lum: Float32Array,
  w: number,
  h: number,
  xCenterFrac: number,
  yTopFrac: number,
  yBotFrac: number,
  isLeft: boolean,
  insetMm: number
): SampledStripResult | null {
  if (xCenterFrac <= 0.005 || xCenterFrac >= 0.995) return null;
  if (yTopFrac < 0 || yBotFrac > 1 || yBotFrac <= yTopFrac + 0.1) return null;

  const cx = Math.round(xCenterFrac * w);
  const xStart = Math.max(0, cx - 2);
  const xEnd = Math.min(w - 1, cx + 2);
  const topPx = yTopFrac * h;
  const spanPx = (yBotFrac - yTopFrac) * h;
  const slotPx = spanPx / BARCODE_TOTAL_SLOTS;

  const slotLums = new Float32Array(BARCODE_TOTAL_SLOTS);
  for (let s = 0; s < BARCODE_TOTAL_SLOTS; s++) {
    const sy0 = Math.max(0, Math.floor(topPx + (s + 0.25) * slotPx));
    const sy1 = Math.min(h - 1, Math.ceil(topPx + (s + 0.75) * slotPx));
    let sum = 0;
    let cnt = 0;
    for (let y = sy0; y <= sy1; y++) {
      const rowOff = y * w;
      for (let x = xStart; x <= xEnd; x++) {
        sum += lum[rowOff + x];
        cnt++;
      }
    }
    slotLums[s] = cnt > 0 ? sum / cnt : 255;
  }

  // Top guard: [1, 0, 1, 0], Bottom guard: [0, 1, 0, 1]
  // High score when dark slots (1) have much lower luminance than white slots (0)
  const guardScore =
    (slotLums[1] -
      slotLums[0] +
      (slotLums[3] - slotLums[2]) +
      (slotLums[44] - slotLums[45]) +
      (slotLums[46] - slotLums[47])) /
    4;

  let bits20 = 0;
  const softDiffs: number[] = [];
  for (let i = 0; i < 20; i++) {
    const a = slotLums[4 + i * 2];
    const b = slotLums[4 + i * 2 + 1];
    // bit 1 => [1, 0] => b > a => (b - a) > 0
    const diff = b - a;
    softDiffs.push(diff);
    bits20 = ((bits20 << 1) | (diff > 0 ? 1 : 0)) >>> 0;
  }

  const crcOk = isLeft ? verifyLeftBarcodeCrc(bits20) : verifyRightBarcodeCrc(bits20);
  return { bits20, crcOk, guardScore, softDiffs, insetMm };
}

function countMatchingBits20(a: number, b: number): number {
  let xor = (a ^ b) & 0xfffff;
  let diff = 0;
  while (xor) {
    diff += xor & 1;
    xor >>>= 1;
  }
  return 20 - diff;
}

function computeSoftCorrelation(softDiffs: number[], expectedBits20: number): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < 20; i++) {
    const bit = (expectedBits20 >> (19 - i)) & 1;
    const sign = bit === 1 ? 1 : -1;
    const d = softDiffs[i] ?? 0;
    num += sign * d;
    den += Math.abs(d);
  }
  return den > 1 ? num / den : 0;
}

export async function detectAndDecodeSheetBarcodes(params: {
  warpedImageUrl: string;
  candidateSheets: FinalizedAttendanceSheet[];
  schools?: School[];
  extracurriculars?: Extracurricular[];
  preferredSheetId?: string;
  cornerMode?: 'marks' | 'paper';
}): Promise<DecodedSheetMatch | null> {
  const {
    warpedImageUrl,
    candidateSheets,
    schools = [],
    extracurriculars = [],
    preferredSheetId,
    cornerMode = 'marks',
  } = params;

  if (candidateSheets.length === 0) return null;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar untuk pembacaan barcode.'));
    el.src = warpedImageUrl;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    lum[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  }

  const schoolMap = new Map(schools.map((s) => [s.id, s]));
  const ekskulMap = new Map(extracurriculars.map((e) => [e.id, e]));
  const insetsToTry = cornerMode === 'paper' ? [0, 5.5, 4.5] : [5.5, 4.5, 6.4, 0];

  // Cache sampled best left/right strips per (paperSize|orientation|insetMm)
  const sampleCache = new Map<
    string,
    { left: SampledStripResult | null; right: SampledStripResult | null }
  >();

  const getSampledForFormat = (
    paperSize: 'A4' | 'F4',
    orientation: 'Portrait' | 'Landscape',
    insetMm: number
  ) => {
    const key = `${paperSize}|${orientation}|${insetMm}`;
    const cached = sampleCache.get(key);
    if (cached) return cached;

    const dims = getSheetDimensionsMm(paperSize, orientation);
    const geo = getBarcodeGeometryMm(dims);
    const refW = Math.max(50, dims.widthMm - insetMm * 2);
    const refH = Math.max(50, dims.heightMm - insetMm * 2);

    const baseLeftX = geo.leftBxMm + geo.bwMm / 2;
    const baseRightX = geo.rightBxMm + geo.bwMm / 2;
    const baseTop = geo.barTopMm;
    const baseBot = geo.barTopMm + geo.barZoneHMm;

    let bestLeft: SampledStripResult | null = null;
    let bestRight: SampledStripResult | null = null;

    for (const dxMm of [-2.8, -1.8, -0.9, 0, 0.9, 1.8, 2.8]) {
      for (const dyMm of [-2.4, -1.2, 0, 1.2, 2.4]) {
        const yTopFrac = (baseTop + dyMm - insetMm) / refH;
        const yBotFrac = (baseBot + dyMm - insetMm) / refH;

        const leftXFrac = (baseLeftX + dxMm - insetMm) / refW;
        const resL = sampleBarcodeStripAt(lum, w, h, leftXFrac, yTopFrac, yBotFrac, true, insetMm);
        if (
          resL &&
          (!bestLeft ||
            (resL.crcOk && !bestLeft.crcOk && resL.guardScore > 14) ||
            (resL.crcOk === bestLeft.crcOk && resL.guardScore > bestLeft.guardScore))
        ) {
          bestLeft = resL;
        }

        const rightXFrac = (baseRightX + dxMm - insetMm) / refW;
        const resR = sampleBarcodeStripAt(lum, w, h, rightXFrac, yTopFrac, yBotFrac, false, insetMm);
        if (
          resR &&
          (!bestRight ||
            (resR.crcOk && !bestRight.crcOk && resR.guardScore > 14) ||
            (resR.crcOk === bestRight.crcOk && resR.guardScore > bestRight.guardScore))
        ) {
          bestRight = resR;
        }
      }
    }

    const out = { left: bestLeft, right: bestRight };
    sampleCache.set(key, out);
    return out;
  };

  let bestCandidate: {
    sheet: FinalizedAttendanceSheet;
    pageIndex: number;
    page: FinalizedSheetPageSnapshot;
    score: number;
    confidence: number;
    leftExact: boolean;
    rightExact: boolean;
    leftCrcOk: boolean;
    rightCrcOk: boolean;
    usedInsetMm: number;
  } | null = null;

  for (const sheet of candidateSheets) {
    const ekskul = ekskulMap.get(sheet.ekskulId);
    const pages =
      sheet.pagesSnapshot && sheet.pagesSnapshot.length > 0
        ? sheet.pagesSnapshot
        : [
            {
              barcodeText: sheet.barcodes[0] ?? 'EXTRACKER',
              classLabel: sheet.classLabels[0] ?? '-',
              pageInClass: 1,
              totalPagesInClass: 1,
              isFirstPageOfClass: true,
              isLastPageOfClass: true,
              rows: [],
            } as FinalizedSheetPageSnapshot,
          ];

    const printKey = sheet.printCode || `${sheet.ekskulId}|${sheet.monthLabel}`;
    const schoolKey = sheet.schoolId || ekskul?.schoolId || sheet.schoolName;

    for (const insetMm of insetsToTry) {
      const { left: sampledLeft, right: sampledRight } = getSampledForFormat(
        sheet.paperSize,
        sheet.orientation,
        insetMm
      );

      for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
        const page = pages[pageIdx];
        const expectedLeftBits =
          typeof page.leftBits === 'number'
            ? page.leftBits
            : encodeLeftBarcodeBits({
                schoolKey,
                ekskulId: sheet.ekskulId,
                printKey,
              });
        const expectedRightBits =
          typeof page.rightBits === 'number'
            ? page.rightBits
            : encodeRightBarcodeBits({
                printKey,
                globalPageIndex: pageIdx,
                classLabel: page.classLabel,
              });

        let score = 0;
        let rightExact = false;
        let leftExact = false;
        let rightCrcOk = false;
        let leftCrcOk = false;

        if (sampledRight && sampledRight.guardScore > 10) {
          rightCrcOk = sampledRight.crcOk;
          if (sampledRight.crcOk && sampledRight.bits20 === expectedRightBits) {
            rightExact = true;
            score += 1000;
          } else {
            const bitMatch = countMatchingBits20(sampledRight.bits20, expectedRightBits);
            const corr = computeSoftCorrelation(sampledRight.softDiffs, expectedRightBits);
            score += (bitMatch / 20) * 140 + corr * 90;
          }
        }

        if (sampledLeft && sampledLeft.guardScore > 10 && sheet.showLeftBarcode !== false) {
          leftCrcOk = sampledLeft.crcOk;
          if (sampledLeft.crcOk && sampledLeft.bits20 === expectedLeftBits) {
            leftExact = true;
            score += 1000;
          } else {
            const bitMatch = countMatchingBits20(sampledLeft.bits20, expectedLeftBits);
            const corr = computeSoftCorrelation(sampledLeft.softDiffs, expectedLeftBits);
            score += (bitMatch / 20) * 120 + corr * 80;
          }
        }

        if (sheet.id === preferredSheetId) {
          score += 4;
        }

        const confidence = rightExact && leftExact
          ? 1
          : rightExact || leftExact
          ? 0.92
          : Math.min(0.89, Math.max(0, score / 420));

        if (!bestCandidate || score > bestCandidate.score) {
          bestCandidate = {
            sheet,
            pageIndex: pageIdx,
            page,
            score,
            confidence,
            leftExact,
            rightExact,
            leftCrcOk,
            rightCrcOk,
            usedInsetMm: insetMm,
          };
        }
      }
    }
  }

  if (!bestCandidate) return null;
  const matched =
    bestCandidate.rightExact ||
    bestCandidate.leftExact ||
    bestCandidate.score >= 210;

  const matchedEkskul = ekskulMap.get(bestCandidate.sheet.ekskulId);
  const matchedSchool =
    (bestCandidate.sheet.schoolId && schoolMap.get(bestCandidate.sheet.schoolId)) ||
    (matchedEkskul && schoolMap.get(matchedEkskul.schoolId));

  const reasonParts: string[] = [];
  if (bestCandidate.rightExact && bestCandidate.leftExact) {
    reasonParts.push('Barcode Kiri & Kanan tervalidasi CRC 100%');
  } else if (bestCandidate.rightExact) {
    reasonParts.push('Barcode Kanan (Versi & Kelas) tervalidasi CRC');
  } else if (bestCandidate.leftExact) {
    reasonParts.push('Barcode Kiri (Sekolah & Ekskul) tervalidasi CRC');
  } else if (matched) {
    reasonParts.push('Pola barcode dicocokkan dengan toleransi kamera');
  } else {
    reasonParts.push('Barcode tidak terbaca jelas — memakai pilihan riwayat cetak manual');
  }

  return {
    matched,
    sheet: bestCandidate.sheet,
    pageIndex: bestCandidate.pageIndex,
    page: bestCandidate.page,
    ekskul: matchedEkskul,
    school: matchedSchool,
    confidence: bestCandidate.confidence,
    leftCrcOk: bestCandidate.leftCrcOk,
    rightCrcOk: bestCandidate.rightCrcOk,
    usedInsetMm: bestCandidate.usedInsetMm,
    reason: reasonParts.join(' • '),
  };
}

export async function analyzeWarpedSheetLocally(params: {
  warpedImageUrl: string;
  sheet: FinalizedAttendanceSheet;
  page: FinalizedSheetPageSnapshot;
  cornerMode?: 'marks' | 'paper';
  overrideInsetMm?: number;
}): Promise<LocalGridAnalysisResult> {
  const { warpedImageUrl, sheet, page, cornerMode = 'marks', overrideInsetMm } = params;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar hasil pelurusan.'));
    el.src = warpedImageUrl;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context tidak tersedia.');
  ctx.drawImage(img, 0, 0, w, h);

  const totalDateCols = Math.max(1, sheet.dateColumns.length);
  const grid = computePageCellGridNormalized({
    paperSize: sheet.paperSize,
    orientation: sheet.orientation,
    isFirstPageOfClass: page.isFirstPageOfClass,
    showRightBarcode: sheet.showRightBarcode ?? true,
    showClassCol: sheet.showClassCol ?? false,
    includeNotesCol: sheet.includeNotesCol ?? false,
    totalDateCols,
    rowCount: page.rows.length,
    cornerInsetMm: overrideInsetMm ?? (cornerMode === 'paper' ? 0 : 5.5),
  });

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 44;
  thumbCanvas.height = 30;
  const thumbCtx = thumbCanvas.getContext('2d');

  // Inspect only columns that have a sessionId or real label
  const activeCols = sheet.dateColumns
    .map((dc, colIdx) => ({ ...dc, colIdx }))
    .filter((dc) => Boolean(dc.sessionId) || !dc.label.startsWith('Kolom Kosong'));

  const dateLabels = activeCols.map((c) => c.label);
  const analyzedRows: LocalAnalyzedRow[] = [];
  let detectedMarkedCount = 0;

  page.rows.forEach((row, rIdx) => {
    if (row.type !== 'member') return;
    const cellsByDate: Record<string, LocalAnalyzedCell> = {};

    activeCols.forEach(({ label, colIdx }) => {
      const rect = grid.cells[rIdx]?.[colIdx];
      if (!rect) return;

      const px = Math.max(0, Math.round(rect.x * w));
      const py = Math.max(0, Math.round(rect.y * h));
      const pw = Math.max(8, Math.min(w - px, Math.round(rect.w * w)));
      const ph = Math.max(8, Math.min(h - py, Math.round(rect.h * h)));

      let thumbUrl = '';
      if (thumbCtx) {
        thumbCtx.fillStyle = '#ffffff';
        thumbCtx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
        thumbCtx.drawImage(canvas, px, py, pw, ph, 0, 0, thumbCanvas.width, thumbCanvas.height);
        thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.78);
      }

      // Inner 66% box to ignore cell border lines
      const ix = px + Math.round(pw * 0.17);
      const iy = py + Math.round(ph * 0.17);
      const iw = Math.max(4, Math.round(pw * 0.66));
      const ih = Math.max(4, Math.round(ph * 0.66));

      const cellData = ctx.getImageData(ix, iy, iw, ih).data;
      const lumList: number[] = [];
      for (let i = 0; i < iw * ih; i++) {
        const p = i * 4;
        lumList.push(0.299 * cellData[p] + 0.587 * cellData[p + 1] + 0.114 * cellData[p + 2]);
      }
      const sorted = [...lumList].sort((a, b) => a - b);
      const paperLum = sorted[Math.floor(sorted.length * 0.85)] ?? 230;
      const inkThresh = Math.max(40, paperLum - 42);

      let darkTotal = 0;
      // 3x3 quadrant dark counts to help differentiate X vs check/H
      const qCounts = new Array<number>(9).fill(0);
      const qTotals = new Array<number>(9).fill(0);
      for (let y = 0; y < ih; y++) {
        const gy = Math.min(2, Math.floor((y * 3) / ih));
        for (let x = 0; x < iw; x++) {
          const gx = Math.min(2, Math.floor((x * 3) / iw));
          const qIdx = gy * 3 + gx;
          qTotals[qIdx]++;
          if (lumList[y * iw + x] < inkThresh) {
            darkTotal++;
            qCounts[qIdx]++;
          }
        }
      }

      const inkRatio = darkTotal / Math.max(1, iw * ih);
      let code: LocalMarkCode = '';
      if (inkRatio >= 0.022) {
        detectedMarkedCount++;
        const qRatio = qCounts.map((c, idx) => c / Math.max(1, qTotals[idx]));
        // X/cross tends to put strokes across all 4 corners (TL=0, TR=2, BL=6, BR=8) + center (4)
        const minCorner = Math.min(qRatio[0], qRatio[2], qRatio[6], qRatio[8]);
        const diag1 = qRatio[0] + qRatio[8];
        const diag2 = qRatio[2] + qRatio[6];
        const isBalancedCross =
          minCorner > 0.035 && qRatio[4] > 0.045 && Math.min(diag1, diag2) / Math.max(diag1, diag2, 0.01) > 0.55;
        code = isBalancedCross ? 'X' : 'H';
      }

      cellsByDate[label] = {
        code,
        inkRatio: Number(inkRatio.toFixed(4)),
        thumbUrl,
      };
    });

    analyzedRows.push({
      rowNo: row.rowNo,
      memberId: row.memberId,
      memberName: row.memberName,
      cellsByDate,
    });
  });

  return {
    rows: analyzedRows,
    dateLabels,
    tableHeaderRect: grid.tableHeaderRect,
    dateColRects: grid.dateColRects,
    detectedMarkedCount,
  };
}
