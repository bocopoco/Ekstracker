import { jsPDF } from 'jspdf';
import type { Member, SheetSignatory, TrainingSession } from '../types/ekskul';
import {
  compareClassNamesDescGradeAscSection,
  compareMemberNameAZ,
  type MemberGroupingMode,
} from './memberSortAndGroup';

export type PaperSize = 'A4' | 'F4';
export type SheetOrientation = 'Portrait' | 'Landscape';

export type { SheetSignatory };

export interface SheetPrintConfig {
  ekskulId: string;
  schoolId?: string;
  ekskulName: string;
  printCode?: string;
  title: string;
  schoolName: string;
  yearLabel: string;
  monthLabel: string;
  paperSize: PaperSize;
  orientation: SheetOrientation;
  classScope: string; // 'all' or specific className
  splitByClass: boolean;
  groupByGender: boolean;
  groupingMode?: MemberGroupingMode;
  showClassCol: boolean;
  includeNotesCol: boolean;
  extraBlankCols: number;
  fillAttendanceCodes: boolean;
  showLeftBarcode?: boolean;
  showRightBarcode: boolean;
  showCornerMarks: boolean;
  signatories: SheetSignatory[];
}

export type SheetRowItem =
  | { type: 'group'; label: string }
  | { type: 'member'; rowNo: number; member: Member };

export interface SheetPageModel {
  globalPageIndex: number;
  classLabel: string;
  pageInClass: number;
  totalPagesInClass: number;
  isFirstPageOfClass: boolean;
  isLastPageOfClass: boolean;
  rows: SheetRowItem[];
  barcodeText: string;
  leftBits: number;
  rightBits: number;
}

export interface SheetDimensionsMm {
  widthMm: number;
  heightMm: number;
  marginXMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  firstPageHeaderMm: number;
  contPageHeaderMm: number;
  tableHeaderMm: number;
  rowHeightMm: number;
  footerSignatoryMm: number;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatShortPrintDate(sess: TrainingSession): string {
  const match = sess.dateLabel.trim().match(/^(\d{1,2})\s+([A-Za-z]+)/);
  if (match && sess.monthKey && /^\d{4}-\d{2}$/.test(sess.monthKey)) {
    const dd = match[1].padStart(2, '0');
    const yy = sess.monthKey.slice(2, 4);
    const mIdx = Number(sess.monthKey.slice(5, 7)) - 1;
    const mmm = MONTH_SHORT[mIdx] ?? match[2].slice(0, 3);
    return `${dd}-${mmm}-${yy}`;
  }
  return sess.dateLabel;
}

export const BARCODE_TOTAL_SLOTS = 48;

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeCrc3(val17: number): number {
  let v = val17 & 0x1ffff;
  let crc = 0b101;
  for (let i = 16; i >= 0; i--) {
    const bit = (v >> i) & 1;
    const msb = (crc >> 2) & 1;
    crc = ((crc << 1) | bit) & 0x7;
    if (msb) crc ^= 0b011;
  }
  return crc & 0x7;
}

export function computeCrc2(val18: number): number {
  let v = val18 & 0x3ffff;
  let crc = 0b11;
  for (let i = 17; i >= 0; i--) {
    const bit = (v >> i) & 1;
    const msb = (crc >> 1) & 1;
    crc = ((crc << 1) | bit) & 0x3;
    if (msb) crc ^= 0b01;
  }
  return crc & 0x3;
}

export function encodeLeftBarcodeBits(params: {
  schoolKey: string;
  ekskulId: string;
  printKey: string;
}): number {
  const schoolHash5 = fnv1a32(params.schoolKey.trim().toUpperCase()) & 0x1f;
  const ekskulHash7 = fnv1a32(params.ekskulId.trim()) & 0x7f;
  const printHash5 = fnv1a32(params.printKey.trim().toUpperCase()) & 0x1f;
  const payload17 = (schoolHash5 << 12) | (ekskulHash7 << 5) | printHash5;
  const crc = computeCrc3(payload17);
  return ((payload17 << 3) | crc) >>> 0;
}

export function encodeRightBarcodeBits(params: {
  printKey: string;
  globalPageIndex: number;
  classLabel: string;
}): number {
  const printHash9 = fnv1a32(params.printKey.trim().toUpperCase()) & 0x1ff;
  const pageIdx7 = params.globalPageIndex & 0x7f;
  const classHash2 = fnv1a32(params.classLabel.trim().toUpperCase()) & 0x3;
  const payload18 = (printHash9 << 9) | (pageIdx7 << 2) | classHash2;
  const crc = computeCrc2(payload18);
  return ((payload18 << 2) | crc) >>> 0;
}

export function verifyLeftBarcodeCrc(bits20: number): boolean {
  const payload17 = (bits20 >> 3) & 0x1ffff;
  const crc = bits20 & 0x7;
  return computeCrc3(payload17) === crc;
}

export function verifyRightBarcodeCrc(bits20: number): boolean {
  const payload18 = (bits20 >> 2) & 0x3ffff;
  const crc = bits20 & 0x3;
  return computeCrc2(payload18) === crc;
}

export function buildBarcodeSlotPatternFromBits(bits20: number): number[] {
  // 48 slots total:
  // [0..3] Top sync guard: 1, 0, 1, 0
  // [4..43] 20 Manchester data bits (MSB first): bit 1 => [1, 0], bit 0 => [0, 1]
  // [44..47] Bottom sync guard: 0, 1, 0, 1
  const slots = new Array<number>(BARCODE_TOTAL_SLOTS).fill(0);
  slots[0] = 1;
  slots[1] = 0;
  slots[2] = 1;
  slots[3] = 0;
  for (let i = 0; i < 20; i++) {
    const bit = (bits20 >> (19 - i)) & 1;
    slots[4 + i * 2] = bit === 1 ? 1 : 0;
    slots[4 + i * 2 + 1] = bit === 1 ? 0 : 1;
  }
  slots[44] = 0;
  slots[45] = 1;
  slots[46] = 0;
  slots[47] = 1;
  return slots;
}

export function buildVerticalBarcodeBarsFromBits(
  bits20: number
): Array<{ y: number; h: number }> {
  const slots = buildBarcodeSlotPatternFromBits(bits20);
  const bars: Array<{ y: number; h: number }> = [];
  let i = 0;
  while (i < slots.length) {
    if (slots[i] === 1) {
      const start = i;
      while (i < slots.length && slots[i] === 1) i++;
      bars.push({ y: start, h: i - start });
    } else {
      i++;
    }
  }
  return bars;
}

export function buildVerticalBarcodeBars(seedText: string): Array<{ y: number; h: number }> {
  const bits = fnv1a32(seedText || 'EKSKULPRO-2026') & 0xfffff;
  return buildVerticalBarcodeBarsFromBits(bits);
}

export function getBarcodeGeometryMm(dims: SheetDimensionsMm): {
  leftBxMm: number;
  rightBxMm: number;
  bwMm: number;
  barTopMm: number;
  barZoneHMm: number;
} {
  const availableSpan = Math.max(40, dims.heightMm - 21);
  const barZoneHMm = Math.min(150, availableSpan);
  const barTopMm = (dims.heightMm - barZoneHMm) / 2;
  return {
    leftBxMm: 5.2,
    rightBxMm: dims.widthMm - 7.8,
    bwMm: 2.6,
    barTopMm,
    barZoneHMm,
  };
}

export function getSheetDimensionsMm(
  paperSize: PaperSize,
  orientation: SheetOrientation
): SheetDimensionsMm {
  const baseW = paperSize === 'F4' ? 215 : 210;
  const baseH = paperSize === 'F4' ? 330 : 297;
  const widthMm = orientation === 'Landscape' ? baseH : baseW;
  const heightMm = orientation === 'Landscape' ? baseW : baseH;
  return {
    widthMm,
    heightMm,
    marginXMm: 11.5,
    marginTopMm: 12,
    marginBottomMm: 12,
    firstPageHeaderMm: 22,
    contPageHeaderMm: 8,
    tableHeaderMm: 24,
    rowHeightMm: 6.1,
    footerSignatoryMm: 29,
  };
}

function sortByClassAndNameAZ(list: Member[]): Member[] {
  return [...list].sort((a, b) => {
    const clsCmp = compareClassNamesDescGradeAscSection(a.className, b.className);
    if (clsCmp !== 0) return clsCmp;
    return compareMemberNameAZ(a, b);
  });
}

function sortByNameAZ(list: Member[]): Member[] {
  return [...list].sort(compareMemberNameAZ);
}

export function buildPaginatedSheetPages(
  config: SheetPrintConfig,
  members: Member[]
): SheetPageModel[] {
  const dims = getSheetDimensionsMm(config.paperSize, config.orientation);
  const filtered =
    config.classScope === 'all'
      ? members
      : members.filter((m) => m.className === config.classScope);

  const classGroups: Array<{ classLabel: string; members: Member[] }> = [];
  if (!config.splitByClass) {
    const label =
      config.classScope === 'all'
        ? members.length > 0
          ? 'Semua Kelas'
          : '-'
        : config.classScope;
    classGroups.push({ classLabel: label, members: sortByClassAndNameAZ(filtered) });
  } else {
    const map = new Map<string, Member[]>();
    filtered.forEach((m) => {
      const key = m.className.trim() || 'Umum';
      const arr = map.get(key) ?? [];
      arr.push(m);
      map.set(key, arr);
    });
    Array.from(map.entries())
      .sort(([a], [b]) => compareClassNamesDescGradeAscSection(a, b))
      .forEach(([classLabel, list]) => {
        classGroups.push({ classLabel, members: sortByNameAZ(list) });
      });
  }

  const printableHeight = dims.heightMm - dims.marginTopMm - dims.marginBottomMm;
  const pages: SheetPageModel[] = [];
  let globalIdx = 0;
  const effectiveGrouping: MemberGroupingMode =
    config.groupingMode ?? (config.groupByGender ? 'gender' : 'none');

  for (const grp of classGroups) {
    const allRows: SheetRowItem[] = [];

    if (config.splitByClass) {
      if (config.groupByGender) {
        const putra = sortByNameAZ(grp.members.filter((m) => m.gender === 'L'));
        const putri = sortByNameAZ(grp.members.filter((m) => m.gender === 'P'));
        if (putra.length > 0) {
          allRows.push({ type: 'group', label: 'Putra' });
          putra.forEach((m, idx) => allRows.push({ type: 'member', rowNo: idx + 1, member: m }));
        }
        if (putri.length > 0) {
          allRows.push({ type: 'group', label: 'Putri' });
          putri.forEach((m, idx) => allRows.push({ type: 'member', rowNo: idx + 1, member: m }));
        }
      } else {
        sortByNameAZ(grp.members).forEach((m, idx) =>
          allRows.push({ type: 'member', rowNo: idx + 1, member: m })
        );
      }
    } else if (effectiveGrouping === 'class' || effectiveGrouping === 'class-gender') {
      const byClass = new Map<string, Member[]>();
      grp.members.forEach((m) => {
        const cls = m.className.trim() || 'Umum';
        const arr = byClass.get(cls) ?? [];
        arr.push(m);
        byClass.set(cls, arr);
      });
      Array.from(byClass.keys())
        .sort(compareClassNamesDescGradeAscSection)
        .forEach((cls) => {
          const list = byClass.get(cls) ?? [];
          if (effectiveGrouping === 'class') {
            allRows.push({ type: 'group', label: `Kelas ${cls}` });
            sortByNameAZ(list).forEach((m, idx) =>
              allRows.push({ type: 'member', rowNo: idx + 1, member: m })
            );
          } else {
            const putra = sortByNameAZ(list.filter((m) => m.gender === 'L'));
            const putri = sortByNameAZ(list.filter((m) => m.gender === 'P'));
            if (putra.length > 0) {
              allRows.push({ type: 'group', label: `Kelas ${cls} — Putra` });
              putra.forEach((m, idx) =>
                allRows.push({ type: 'member', rowNo: idx + 1, member: m })
              );
            }
            if (putri.length > 0) {
              allRows.push({ type: 'group', label: `Kelas ${cls} — Putri` });
              putri.forEach((m, idx) =>
                allRows.push({ type: 'member', rowNo: idx + 1, member: m })
              );
            }
          }
        });
    } else if (effectiveGrouping === 'gender' || config.groupByGender) {
      const putra = sortByClassAndNameAZ(grp.members.filter((m) => m.gender === 'L'));
      const putri = sortByClassAndNameAZ(grp.members.filter((m) => m.gender === 'P'));
      if (putra.length > 0) {
        allRows.push({ type: 'group', label: 'Putra' });
        putra.forEach((m, idx) => allRows.push({ type: 'member', rowNo: idx + 1, member: m }));
      }
      if (putri.length > 0) {
        allRows.push({ type: 'group', label: 'Putri' });
        putri.forEach((m, idx) => allRows.push({ type: 'member', rowNo: idx + 1, member: m }));
      }
    } else {
      sortByClassAndNameAZ(grp.members).forEach((m, idx) =>
        allRows.push({ type: 'member', rowNo: idx + 1, member: m })
      );
    }

    if (allRows.length === 0) continue;

    const firstMaxWithFooter = Math.max(
      4,
      Math.floor(
        (printableHeight - dims.firstPageHeaderMm - dims.tableHeaderMm - dims.footerSignatoryMm) /
          dims.rowHeightMm
      )
    );
    const firstMaxNoFooter = Math.max(
      6,
      Math.floor((printableHeight - dims.firstPageHeaderMm - dims.tableHeaderMm) / dims.rowHeightMm)
    );
    const contMaxWithFooter = Math.max(
      4,
      Math.floor(
        (printableHeight - dims.contPageHeaderMm - dims.tableHeaderMm - dims.footerSignatoryMm) /
          dims.rowHeightMm
      )
    );
    const contMaxNoFooter = Math.max(
      6,
      Math.floor((printableHeight - dims.contPageHeaderMm - dims.tableHeaderMm) / dims.rowHeightMm)
    );

    const chunks: SheetRowItem[][] = [];
    let cursor = 0;

    if (allRows.length <= firstMaxWithFooter) {
      chunks.push(allRows);
    } else {
      const firstSlice = allRows.slice(0, firstMaxNoFooter);
      if (firstSlice.length > 1 && firstSlice[firstSlice.length - 1].type === 'group') {
        firstSlice.pop();
      }
      chunks.push(firstSlice);
      cursor = firstSlice.length;

      while (cursor < allRows.length) {
        const remaining = allRows.length - cursor;
        if (remaining <= contMaxWithFooter) {
          chunks.push(allRows.slice(cursor));
          cursor = allRows.length;
        } else {
          const slice = allRows.slice(cursor, cursor + contMaxNoFooter);
          if (slice.length > 1 && slice[slice.length - 1].type === 'group') {
            slice.pop();
          }
          chunks.push(slice);
          cursor += slice.length;
        }
      }
    }

    const shortCode = config.ekskulId
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 6)
      .toUpperCase();
    const clsToken = grp.classLabel.replace(/\s+/g, '').toUpperCase();
    const printPrefix = config.printCode ? `${config.printCode}-` : '';

    const printKey = config.printCode || `${config.ekskulId}|${config.monthLabel}`;
    const schoolKey = config.schoolId || config.schoolName;

    chunks.forEach((chunkRows, pIdx) => {
      const pageNum = pIdx + 1;
      const totalPages = chunks.length;
      const currentGlobalIdx = globalIdx++;
      pages.push({
        globalPageIndex: currentGlobalIdx,
        classLabel: grp.classLabel,
        pageInClass: pageNum,
        totalPagesInClass: totalPages,
        isFirstPageOfClass: pIdx === 0,
        isLastPageOfClass: pIdx === totalPages - 1,
        rows: chunkRows,
        barcodeText: `${printPrefix}${shortCode}-${clsToken}-P${pageNum}`,
        leftBits: encodeLeftBarcodeBits({
          schoolKey,
          ekskulId: config.ekskulId,
          printKey,
        }),
        rightBits: encodeRightBarcodeBits({
          printKey,
          globalPageIndex: currentGlobalIdx,
          classLabel: grp.classLabel,
        }),
      });
    });
  }

  return pages;
}

export function generateAttendancePdfDoc(
  config: SheetPrintConfig,
  pages: SheetPageModel[],
  printSessions: TrainingSession[]
): jsPDF {
  const dims = getSheetDimensionsMm(config.paperSize, config.orientation);
  const doc = new jsPDF({
    orientation: config.orientation === 'Landscape' ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [dims.widthMm, dims.heightMm],
  });

  const totalDateCols = Math.max(1, printSessions.length + config.extraBlankCols);
  const dateColLabels = [
    ...printSessions.map((ps) => formatShortPrintDate(ps)),
    ...Array.from({ length: config.extraBlankCols }).map(() => ''),
  ];
  const geo = getBarcodeGeometryMm(dims);
  const slotHMm = geo.barZoneHMm / BARCODE_TOTAL_SLOTS;

  pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) {
      doc.addPage(
        [dims.widthMm, dims.heightMm],
        config.orientation === 'Landscape' ? 'landscape' : 'portrait'
      );
    }

    // 1. 4 OCR Corner Marks
    if (config.showCornerMarks) {
      const m = 4.5;
      const arm = 4.5;
      const sq = 2.1;
      doc.setDrawColor(0, 0, 0);
      doc.setFillColor(0, 0, 0);
      doc.setLineWidth(0.65);

      // Top-Left
      doc.line(m, m, m + arm, m);
      doc.line(m, m, m, m + arm);
      doc.rect(m + 0.9, m + 0.9, sq, sq, 'F');

      // Top-Right
      doc.line(dims.widthMm - m, m, dims.widthMm - m - arm, m);
      doc.line(dims.widthMm - m, m, dims.widthMm - m, m + arm);
      doc.rect(dims.widthMm - m - 0.9 - sq, m + 0.9, sq, sq, 'F');

      // Bottom-Left
      doc.line(m, dims.heightMm - m, m + arm, dims.heightMm - m);
      doc.line(m, dims.heightMm - m, m, dims.heightMm - m - arm);
      doc.rect(m + 0.9, dims.heightMm - m - 0.9 - sq, sq, sq, 'F');

      // Bottom-Right
      doc.line(dims.widthMm - m, dims.heightMm - m, dims.widthMm - m - arm, dims.heightMm - m);
      doc.line(dims.widthMm - m, dims.heightMm - m, dims.widthMm - m, dims.heightMm - m - arm);
      doc.rect(dims.widthMm - m - 0.9 - sq, dims.heightMm - m - 0.9 - sq, sq, sq, 'F');
    }

    // Barcode vertikal kiri (Sekolah + Ekskul + Versi Cetak) — Maks 15 cm, Tanpa text, Tanpa border
    if (config.showLeftBarcode !== false) {
      const leftBars = buildVerticalBarcodeBarsFromBits(page.leftBits);
      doc.setFillColor(0, 0, 0);
      leftBars.forEach((b) => {
        const ry = geo.barTopMm + b.y * slotHMm;
        const rh = Math.max(0.35, b.h * slotHMm);
        doc.rect(geo.leftBxMm, ry, geo.bwMm, rh, 'F');
      });
    }

    // Barcode vertikal kanan (Versi Cetak + Kelas + Halaman) — Maks 15 cm, Tanpa text, Tanpa border
    if (config.showRightBarcode) {
      const rightBars = buildVerticalBarcodeBarsFromBits(page.rightBits);
      doc.setFillColor(0, 0, 0);
      rightBars.forEach((b) => {
        const ry = geo.barTopMm + b.y * slotHMm;
        const rh = Math.max(0.35, b.h * slotHMm);
        doc.rect(geo.rightBxMm, ry, geo.bwMm, rh, 'F');
      });
    }

    const contentX = dims.marginXMm;
    const tableW = dims.widthMm - dims.marginXMm * 2;
    let y = dims.marginTopMm;

    // 2. Document Header
    if (page.isFirstPageOfClass) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(0, 0, 0);
      doc.text(config.title, dims.widthMm / 2, y + 3.5, { align: 'center' });
      doc.text(config.schoolName, dims.widthMm / 2, y + 8.5, { align: 'center' });
      doc.text(config.yearLabel, dims.widthMm / 2, y + 13.5, { align: 'center' });

      doc.setFontSize(8.5);
      doc.text(`Bulan : ${config.monthLabel}`, contentX, y + 20);
      const pageSuffix =
        page.totalPagesInClass > 1 ? ` (Hal. ${page.pageInClass}/${page.totalPagesInClass})` : '';
      doc.text(`Kelas: ${page.classLabel}${pageSuffix}`, contentX + tableW, y + 20, {
        align: 'right',
      });
      y += dims.firstPageHeaderMm;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);
      doc.text(`${config.title} — Lanjutan`, contentX, y + 4.5);
      doc.text(
        `Kelas: ${page.classLabel} (Hal. ${page.pageInClass}/${page.totalPagesInClass})`,
        contentX + tableW,
        y + 4.5,
        { align: 'right' }
      );
      y += dims.contPageHeaderMm;
    }

    // 3. Table Column Widths (table uses full contentW without shrinking for barcode)
    const noW = 8.5;
    const classW = config.showClassCol ? 15 : 0;
    const notesW = config.includeNotesCol ? 20 : 0;
    const dateColW = Math.min(8.5, Math.max(5.5, (tableW * 0.45) / totalDateCols));
    const totalDateBlockW = dateColW * totalDateCols;
    const namaW = Math.max(36, tableW - noW - classW - notesW - totalDateBlockW);

    const topHeadH = 5.5;
    const subHeadH = dims.tableHeaderMm - topHeadH;

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);

    // Table Header (repeated on every page)
    let cx = contentX;
    doc.rect(cx, y, noW, dims.tableHeaderMm);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('No', cx + noW / 2, y + dims.tableHeaderMm / 2 + 1, { align: 'center' });
    cx += noW;

    doc.rect(cx, y, namaW, dims.tableHeaderMm);
    doc.text('Nama', cx + namaW / 2, y + dims.tableHeaderMm / 2 + 1, { align: 'center' });
    cx += namaW;

    if (config.showClassCol) {
      doc.rect(cx, y, classW, dims.tableHeaderMm);
      doc.text('Kelas', cx + classW / 2, y + dims.tableHeaderMm / 2 + 1, { align: 'center' });
      cx += classW;
    }

    doc.rect(cx, y, totalDateBlockW, topHeadH);
    doc.text('Tanggal', cx + totalDateBlockW / 2, y + 3.9, { align: 'center' });

    for (let dIdx = 0; dIdx < totalDateCols; dIdx++) {
      const dx = cx + dIdx * dateColW;
      doc.rect(dx, y + topHeadH, dateColW, subHeadH);
      const label = dateColLabels[dIdx] ?? '';
      if (label) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.text(label, dx + dateColW / 2 + 1, y + topHeadH + subHeadH - 1.5, {
          angle: 90,
        });
      }
    }
    cx += totalDateBlockW;

    if (config.includeNotesCol) {
      doc.rect(cx, y, notesW, dims.tableHeaderMm);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('Ket.', cx + notesW / 2, y + dims.tableHeaderMm / 2 + 1, { align: 'center' });
    }

    y += dims.tableHeaderMm;

    // 4. Table Body Rows with Alternate Row Color
    let zebraCounter = 0;
    page.rows.forEach((row) => {
      if (row.type === 'group') {
        doc.setFillColor(229, 231, 235);
        doc.rect(contentX, y, tableW, dims.rowHeightMm, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(0, 0, 0);
        doc.text(row.label, contentX + 1.8, y + 4.3);
        y += dims.rowHeightMm;
        zebraCounter = 0;
        return;
      }

      const isZebra = zebraCounter % 2 === 1;
      zebraCounter += 1;
      if (isZebra) {
        doc.setFillColor(244, 246, 249);
        doc.rect(contentX, y, tableW, dims.rowHeightMm, 'F');
      }

      let rx = contentX;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(0, 0, 0);

      // No
      doc.rect(rx, y, noW, dims.rowHeightMm);
      doc.text(String(row.rowNo), rx + noW / 2, y + 4.3, { align: 'center' });
      rx += noW;

      // Nama
      doc.rect(rx, y, namaW, dims.rowHeightMm);
      const maxChars = Math.max(18, Math.floor(namaW * 0.56));
      const displayName =
        row.member.name.length > maxChars
          ? `${row.member.name.slice(0, maxChars - 1)}…`
          : row.member.name;
      doc.text(displayName, rx + 1.6, y + 4.3);
      rx += namaW;

      // Kelas
      if (config.showClassCol) {
        doc.rect(rx, y, classW, dims.rowHeightMm);
        doc.text(row.member.className, rx + classW / 2, y + 4.3, { align: 'center' });
        rx += classW;
      }

      // Dates
      for (let dIdx = 0; dIdx < totalDateCols; dIdx++) {
        const dx = rx + dIdx * dateColW;
        doc.rect(dx, y, dateColW, dims.rowHeightMm);
        if (config.fillAttendanceCodes && dIdx < printSessions.length) {
          const sess = printSessions[dIdx];
          const code = row.member.attendance[sess.id] ?? 'H';
          doc.setFontSize(7.5);
          doc.text(code, dx + dateColW / 2, y + 4.2, { align: 'center' });
          doc.setFontSize(8.2);
        }
      }
      rx += totalDateBlockW;

      // Ket.
      if (config.includeNotesCol) {
        doc.rect(rx, y, notesW, dims.rowHeightMm);
        if (row.member.orgRole) {
          doc.setFontSize(7);
          doc.text(row.member.orgRole.slice(0, 12), rx + 1.2, y + 4.2);
          doc.setFontSize(8.2);
        }
      }

      y += dims.rowHeightMm;
    });

    const tableEndY = y;

    // 5. Signatory Footer on Last Page of Each Class Group
    if (page.isLastPageOfClass && config.signatories.length > 0) {
      const sigY = tableEndY + 7;
      const sigCount = config.signatories.length;
      const colW = tableW / sigCount;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);

      config.signatories.forEach((sig, sIdx) => {
        const centerX = contentX + colW * sIdx + colW / 2;
        doc.text(sig.role, centerX, sigY, { align: 'center' });
        doc.setFont('helvetica', 'bold');
        doc.text(sig.name || '-', centerX, sigY + 14.5, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        if (sig.nip) {
          doc.setFontSize(7.8);
          doc.text(sig.nip, centerX, sigY + 18.8, { align: 'center' });
          doc.setFontSize(8.5);
        }
      });
    }
  });

  return doc;
}

export interface NormalizedCellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function computePageCellGridNormalized(params: {
  paperSize: PaperSize;
  orientation: SheetOrientation;
  isFirstPageOfClass: boolean;
  showRightBarcode: boolean;
  showClassCol: boolean;
  includeNotesCol: boolean;
  totalDateCols: number;
  rowCount: number;
  cornerInsetMm?: number;
}): {
  tableHeaderRect: NormalizedCellRect;
  dateColRects: NormalizedCellRect[];
  cells: NormalizedCellRect[][];
} {
  const dims = getSheetDimensionsMm(params.paperSize, params.orientation);
  const inset = params.cornerInsetMm ?? 5.5;
  const refW = Math.max(50, dims.widthMm - inset * 2);
  const refH = Math.max(50, dims.heightMm - inset * 2);

  const contentX = dims.marginXMm;
  const tableW = dims.widthMm - dims.marginXMm * 2;

  const headerTopMm =
    dims.marginTopMm +
    (params.isFirstPageOfClass ? dims.firstPageHeaderMm : dims.contPageHeaderMm);
  const bodyTopMm = headerTopMm + dims.tableHeaderMm;

  const totalDateCols = Math.max(1, params.totalDateCols);
  const noW = 8.5;
  const classW = params.showClassCol ? 15 : 0;
  const notesW = params.includeNotesCol ? 20 : 0;
  const dateColW = Math.min(8.5, Math.max(5.5, (tableW * 0.45) / totalDateCols));
  const totalDateBlockW = dateColW * totalDateCols;
  const namaW = Math.max(36, tableW - noW - classW - notesW - totalDateBlockW);
  const dateBlockStartX = contentX + noW + namaW + classW;

  const toNorm = (xMm: number, yMm: number, wMm: number, hMm: number): NormalizedCellRect => ({
    x: (xMm - inset) / refW,
    y: (yMm - inset) / refH,
    w: wMm / refW,
    h: hMm / refH,
  });

  const tableHeaderRect = toNorm(contentX, headerTopMm, tableW, dims.tableHeaderMm);
  const dateColRects: NormalizedCellRect[] = [];
  for (let dIdx = 0; dIdx < totalDateCols; dIdx++) {
    dateColRects.push(
      toNorm(dateBlockStartX + dIdx * dateColW, headerTopMm + 5.5, dateColW, dims.tableHeaderMm - 5.5)
    );
  }

  const cells: NormalizedCellRect[][] = [];
  for (let rIdx = 0; rIdx < params.rowCount; rIdx++) {
    const rowY = bodyTopMm + rIdx * dims.rowHeightMm;
    const rowCells: NormalizedCellRect[] = [];
    for (let dIdx = 0; dIdx < totalDateCols; dIdx++) {
      rowCells.push(toNorm(dateBlockStartX + dIdx * dateColW, rowY, dateColW, dims.rowHeightMm));
    }
    cells.push(rowCells);
  }

  return { tableHeaderRect, dateColRects, cells };
}
