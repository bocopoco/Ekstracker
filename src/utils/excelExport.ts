import ExcelJS from 'exceljs';
import type {
  AcademicPeriod,
  AssessmentAspect,
  AssessmentScore,
  AttendanceCode,
  Extracurricular,
  Member,
  School,
  TrainingSession,
} from '../types/ekskul';
import type { GroupedMemberRenderItem } from './memberSortAndGroup';

const PALETTE = {
  primary: 'FF003441',
  onPrimary: 'FFFFFFFF',
  secondaryContainer: 'FFCFE3EB',
  onSecondaryContainer: 'FF21333A',
  surfaceLowest: 'FFFFFFFF',
  surfaceLow: 'FFF3F4F5',
  surfaceContainer: 'FFEDEEEF',
  zebraOdd: 'FFF4F6F9',
  onSurface: 'FF191C1D',
  onSurfaceVariant: 'FF40484B',
  mutedText: 'FF70787C',
  outlineVariant: 'FFC0C8CB',
  rowDivider: 'FFE1E2E4',
  successBg: 'FFD3F3DA',
  successText: 'FF0A3817',
  warningBg: 'FFFEF3C7',
  warningText: 'FF451A03',
  errorBg: 'FFFFDAD6',
  errorText: 'FF93000A',
} as const;

const DEFAULT_FONT = 'Calibri';

function triggerWorkbookDownload(buffer: ExcelJS.Buffer, filename: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFileSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'data'
  );
}

function getAttendanceColors(code: AttendanceCode): { fill: string; font: string } {
  switch (code) {
    case 'H':
      return { fill: PALETTE.successBg, font: PALETTE.successText };
    case 'S':
    case 'I':
      return { fill: PALETTE.warningBg, font: PALETTE.warningText };
    case 'A':
      return { fill: PALETTE.errorBg, font: PALETTE.errorText };
  }
}

function getPredicateColors(pred: Member['predicate']): { fill: string; font: string } {
  switch (pred) {
    case 'Sangat Baik':
      return { fill: PALETTE.successBg, font: PALETTE.successText };
    case 'Baik':
      return { fill: PALETTE.secondaryContainer, font: PALETTE.onSecondaryContainer };
    default:
      return { fill: PALETTE.warningBg, font: PALETTE.warningText };
  }
}

function applyThinBorder(
  cell: ExcelJS.Cell,
  color: string = PALETTE.rowDivider,
  edges?: { top?: string; bottom?: string; left?: string; right?: string }
): void {
  cell.border = {
    top: { style: 'thin', color: { argb: edges?.top ?? color } },
    bottom: { style: 'thin', color: { argb: edges?.bottom ?? color } },
    left: { style: 'thin', color: { argb: edges?.left ?? color } },
    right: { style: 'thin', color: { argb: edges?.right ?? color } },
  };
}

export interface ExportAbsensiExcelParams {
  ekskul: Extracurricular;
  school?: School;
  period: AcademicPeriod;
  rangeLabel: string;
  filterLabel: string;
  monthSessions: TrainingSession[];
  activeSessionId?: string;
  groupedItems: GroupedMemberRenderItem[];
  filteredMembers: Member[];
  allEkskulSessions: TrainingSession[];
}

export async function exportAbsensiExcel({
  ekskul,
  school,
  period,
  rangeLabel,
  filterLabel,
  monthSessions,
  activeSessionId,
  groupedItems,
  filteredMembers,
  allEkskulSessions,
}: ExportAbsensiExcelParams): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Extracker';
  wb.created = new Date();

  const totalCols = 5 + monthSessions.length;
  const ws = wb.addWorksheet('Absensi Kehadiran', {
    views: [{ state: 'frozen', ySplit: 5 }],
    pageSetup: {
      orientation: monthSessions.length > 5 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Row 1: Primary Title Banner
  ws.mergeCells(1, 1, 1, totalCols);
  const titleRow = ws.getRow(1);
  titleRow.height = 30;
  const titleCell = titleRow.getCell(1);
  titleCell.value = `DAFTAR HADIR EKSTRAKURIKULER — ${ekskul.name.toUpperCase()}`;
  titleCell.font = {
    name: DEFAULT_FONT,
    size: 13,
    bold: true,
    color: { argb: PALETTE.onPrimary },
  };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: PALETTE.primary },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 2: Context Metadata Bar
  ws.mergeCells(2, 1, 2, totalCols);
  const metaRow = ws.getRow(2);
  metaRow.height = 22;
  const metaCell = metaRow.getCell(1);
  metaCell.value = `${school?.name ?? 'Sekolah'}  •  Tahun Pelajaran ${period.label}  •  Rentang: ${rangeLabel}  •  Pembina: ${ekskul.coachName}`;
  metaCell.font = {
    name: DEFAULT_FONT,
    size: 10,
    color: { argb: PALETTE.onSurfaceVariant },
  };
  metaCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: PALETTE.surfaceLow },
  };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 3: Legend & Filter Bar
  ws.mergeCells(3, 1, 3, totalCols);
  const legendRow = ws.getRow(3);
  legendRow.height = 20;
  const legendCell = legendRow.getCell(1);
  legendCell.value = `Keterangan:  H = Hadir   |   S/I = Sakit/Izin   |   A = Alpa     •     ${filterLabel} (${filteredMembers.length} siswa)`;
  legendCell.font = {
    name: DEFAULT_FONT,
    size: 9.5,
    italic: true,
    color: { argb: PALETTE.mutedText },
  };
  legendCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: PALETTE.surfaceLowest },
  };
  legendCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 4: Spacer
  ws.getRow(4).height = 6;

  // Row 5: Table Header
  const headerLabels = [
    'No',
    'Kode / NISN',
    'Nama Anggota',
    'Kelas',
    ...monthSessions.map((sess) =>
      sess.id === activeSessionId ? `${sess.dateLabel}\n(Aktif)` : sess.dateLabel
    ),
    'Rekap',
  ];
  const headerRow = ws.getRow(5);
  headerRow.height = 28;
  headerLabels.forEach((lbl, idx) => {
    const colIdx = idx + 1;
    const cell = headerRow.getCell(colIdx);
    const sess = idx >= 4 && idx < 4 + monthSessions.length ? monthSessions[idx - 4] : null;
    const isActiveCol = Boolean(sess && sess.id === activeSessionId);

    cell.value = lbl;
    cell.font = {
      name: DEFAULT_FONT,
      size: 10,
      bold: true,
      color: { argb: isActiveCol ? PALETTE.primary : PALETTE.onSurfaceVariant },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isActiveCol ? PALETTE.secondaryContainer : PALETTE.surfaceLow },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal:
        idx === 0 || idx === 1
          ? 'center'
          : idx === 2 || idx === 3
          ? 'left'
          : idx === totalCols - 1
          ? 'right'
          : 'center',
      wrapText: true,
    };
    applyThinBorder(cell, PALETTE.outlineVariant, {
      top: PALETTE.outlineVariant,
      bottom: PALETTE.primary,
    });
  });

  // Rows 6+: Grouped Data Rows
  let currentRowNum = 6;
  if (groupedItems.length === 0) {
    ws.mergeCells(currentRowNum, 1, currentRowNum, totalCols);
    const emptyRow = ws.getRow(currentRowNum);
    emptyRow.height = 26;
    const c = emptyRow.getCell(1);
    c.value = 'Belum ada data anggota yang ditampilkan.';
    c.font = { name: DEFAULT_FONT, size: 10, italic: true, color: { argb: PALETTE.mutedText } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    applyThinBorder(c, PALETTE.rowDivider);
    currentRowNum += 1;
  } else {
    for (const item of groupedItems) {
      const row = ws.getRow(currentRowNum);
      if (item.type === 'group-header') {
        ws.mergeCells(currentRowNum, 1, currentRowNum, totalCols);
        row.height = 22;
        const c = row.getCell(1);
        const prefix = item.level === 2 ? '   ' : '';
        c.value = `${prefix}${item.label}  (${item.count} siswa)`;
        c.font = {
          name: DEFAULT_FONT,
          size: 10,
          bold: item.level === 1,
          color: { argb: PALETTE.onSurface },
        };
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: {
            argb: item.level === 1 ? PALETTE.surfaceContainer : PALETTE.surfaceLow,
          },
        };
        c.alignment = { vertical: 'middle', horizontal: 'left', indent: item.level === 2 ? 1 : 0 };
        for (let col = 1; col <= totalCols; col += 1) {
          applyThinBorder(row.getCell(col), PALETTE.outlineVariant);
        }
        currentRowNum += 1;
        continue;
      }

      row.height = 22;
      const member = item.member;
      const rowBg = item.zebraIdx % 2 === 1 ? PALETTE.zebraOdd : PALETTE.surfaceLowest;
      const presentCount = monthSessions.filter(
        (s) => (member.attendance[s.id] ?? 'H') === 'H'
      ).length;
      const pctRatio = monthSessions.length > 0 ? presentCount / monthSessions.length : 1;

      const cNo = row.getCell(1);
      cNo.value = item.rowNo;
      cNo.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
      cNo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cNo.alignment = { vertical: 'middle', horizontal: 'center' };
      applyThinBorder(cNo, PALETTE.rowDivider);

      const cNis = row.getCell(2);
      cNis.value = member.nis || '—';
      cNis.numFmt = '@';
      cNis.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
      cNis.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cNis.alignment = { vertical: 'middle', horizontal: 'center' };
      applyThinBorder(cNis, PALETTE.rowDivider);

      const cName = row.getCell(3);
      cName.value = member.name;
      cName.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.onSurface } };
      cName.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cName.alignment = { vertical: 'middle', horizontal: 'left' };
      applyThinBorder(cName, PALETTE.rowDivider);

      const cClass = row.getCell(4);
      cClass.value = member.className;
      cClass.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
      cClass.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cClass.alignment = { vertical: 'middle', horizontal: 'left' };
      applyThinBorder(cClass, PALETTE.rowDivider);

      monthSessions.forEach((sess, sIdx) => {
        const code = member.attendance[sess.id] ?? 'H';
        const colors = getAttendanceColors(code);
        const cell = row.getCell(5 + sIdx);
        cell.value = code;
        cell.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: colors.font } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.fill } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        applyThinBorder(cell, PALETTE.rowDivider);
      });

      const cRekap = row.getCell(totalCols);
      cRekap.value = pctRatio;
      cRekap.numFmt = '0%';
      cRekap.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.onSurface } };
      cRekap.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      cRekap.alignment = { vertical: 'middle', horizontal: 'right' };
      applyThinBorder(cRekap, PALETTE.rowDivider);

      currentRowNum += 1;
    }
  }

  // Footer Summary Row
  ws.mergeCells(currentRowNum, 1, currentRowNum, 4);
  const footerRow = ws.getRow(currentRowNum);
  footerRow.height = 24;
  const footerLabel = footerRow.getCell(1);
  footerLabel.value = `Total Hadir per Sesi (${filteredMembers.length} siswa ditampilkan)`;
  footerLabel.font = {
    name: DEFAULT_FONT,
    size: 10,
    bold: true,
    color: { argb: PALETTE.onSurface },
  };
  footerLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  footerLabel.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  for (let col = 1; col <= 4; col += 1) {
    applyThinBorder(footerRow.getCell(col), PALETTE.outlineVariant, {
      top: PALETTE.outlineVariant,
      bottom: PALETTE.outlineVariant,
    });
  }

  let totalPresentAll = 0;
  monthSessions.forEach((sess, sIdx) => {
    const hadir = filteredMembers.filter(
      (m) => (m.attendance[sess.id] ?? 'H') === 'H'
    ).length;
    totalPresentAll += hadir;
    const cell = footerRow.getCell(5 + sIdx);
    cell.value = `${hadir}/${filteredMembers.length}`;
    cell.font = {
      name: DEFAULT_FONT,
      size: 10,
      bold: true,
      color: { argb: sess.id === activeSessionId ? PALETTE.primary : PALETTE.onSurface },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: {
        argb: sess.id === activeSessionId ? PALETTE.secondaryContainer : PALETTE.surfaceLow,
      },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyThinBorder(cell, PALETTE.outlineVariant);
  });

  const overallRatio =
    filteredMembers.length > 0 && monthSessions.length > 0
      ? totalPresentAll / (filteredMembers.length * monthSessions.length)
      : 1;
  const footerRekap = footerRow.getCell(totalCols);
  footerRekap.value = overallRatio;
  footerRekap.numFmt = '0%';
  footerRekap.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.primary } };
  footerRekap.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  footerRekap.alignment = { vertical: 'middle', horizontal: 'right' };
  applyThinBorder(footerRekap, PALETTE.outlineVariant);

  // Column widths
  ws.getColumn(1).width = 6;
  const maxNisLen = Math.max(14, ...filteredMembers.map((m) => (m.nis || '').length + 3));
  ws.getColumn(2).width = Math.min(22, maxNisLen);
  const maxNameLen = Math.max(22, ...filteredMembers.map((m) => m.name.length + 3));
  ws.getColumn(3).width = Math.min(38, maxNameLen);
  ws.getColumn(4).width = 12;
  monthSessions.forEach((sess, sIdx) => {
    ws.getColumn(5 + sIdx).width = Math.max(11, sess.dateLabel.length + 4);
  });
  ws.getColumn(totalCols).width = 11;

  // Worksheet 2: Log Sesi Latihan
  const logSheet = wb.addWorksheet('Log Sesi Latihan', {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const logCols = 7;
  logSheet.mergeCells(1, 1, 1, logCols);
  logSheet.getRow(1).height = 28;
  const logTitle = logSheet.getRow(1).getCell(1);
  logTitle.value = `LOG SESI LATIHAN — ${ekskul.name.toUpperCase()} (${period.label})`;
  logTitle.font = { name: DEFAULT_FONT, size: 12, bold: true, color: { argb: PALETTE.onPrimary } };
  logTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.primary } };
  logTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  logSheet.mergeCells(2, 1, 2, logCols);
  logSheet.getRow(2).height = 20;
  const logMeta = logSheet.getRow(2).getCell(1);
  logMeta.value = `${school?.name ?? 'Sekolah'}  •  Total ${allEkskulSessions.length} sesi tercatat`;
  logMeta.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
  logMeta.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  logMeta.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  logSheet.getRow(3).height = 6;
  const logHeaders = ['No', 'Tanggal', 'Materi Latihan', 'Metode', 'Hadir', 'Catatan & Evaluasi', 'Status'];
  const logHeaderRow = logSheet.getRow(4);
  logHeaderRow.height = 24;
  logHeaders.forEach((h, i) => {
    const c = logHeaderRow.getCell(i + 1);
    c.value = h;
    c.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.onSurfaceVariant } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
    c.alignment = {
      vertical: 'middle',
      horizontal: i === 0 || i === 4 || i === 6 ? 'center' : 'left',
    };
    applyThinBorder(c, PALETTE.outlineVariant, { bottom: PALETTE.primary });
  });

  const periodMembers = filteredMembers;
  allEkskulSessions.forEach((sess, idx) => {
    const r = logSheet.getRow(5 + idx);
    r.height = 24;
    const bg = idx % 2 === 1 ? PALETTE.zebraOdd : PALETTE.surfaceLowest;
    const hadir =
      sess.presentOverride ??
      periodMembers.filter((m) => (m.attendance[sess.id] ?? 'H') === 'H').length;
    const vals = [
      idx + 1,
      sess.fullDateLabel || sess.dateLabel,
      sess.material,
      sess.method,
      periodMembers.length > 0 ? `${hadir}/${periodMembers.length}` : String(hadir),
      sess.notes || '—',
      sess.status,
    ];
    vals.forEach((v, i) => {
      const c = r.getCell(i + 1);
      c.value = v;
      c.font = { name: DEFAULT_FONT, size: 10, bold: i === 2, color: { argb: PALETTE.onSurface } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c.alignment = {
        vertical: 'middle',
        horizontal: i === 0 || i === 4 || i === 6 ? 'center' : 'left',
        wrapText: true,
      };
      applyThinBorder(c, PALETTE.rowDivider);
    });
  });

  logSheet.getColumn(1).width = 6;
  logSheet.getColumn(2).width = 20;
  logSheet.getColumn(3).width = 32;
  logSheet.getColumn(4).width = 26;
  logSheet.getColumn(5).width = 11;
  logSheet.getColumn(6).width = 38;
  logSheet.getColumn(7).width = 13;

  const buffer = await wb.xlsx.writeBuffer();
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerWorkbookDownload(
    buffer,
    `absensi-${safeFileSlug(ekskul.name)}-${safeFileSlug(period.label)}-${dateStamp}.xlsx`
  );
}

export interface PenilaianMemberRowData {
  member: Member;
  aspectCells: Array<{
    aspect: AssessmentAspect;
    rawScore: number | null;
    displayText: string;
    monthlyNote?: string;
    historyEntries?: Array<{ date: string; value: number }>;
  }>;
  finalScore: number | null;
  predicate: Member['predicate'];
}

export interface ExportPenilaianExcelParams {
  ekskul: Extracurricular;
  school?: School;
  period: AcademicPeriod;
  aspects: AssessmentAspect[];
  totalWeight: number;
  rows: PenilaianMemberRowData[];
  aspectAverages: Array<{ aspect: AssessmentAspect; avg: number; count: number }>;
}

export async function exportPenilaianExcel({
  ekskul,
  school,
  period,
  aspects,
  totalWeight,
  rows,
  aspectAverages,
}: ExportPenilaianExcelParams): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Extracker';
  wb.created = new Date();

  const totalCols = 7 + aspects.length;
  const ws = wb.addWorksheet('Penilaian & Capaian', {
    views: [{ state: 'frozen', ySplit: 5 }],
    pageSetup: {
      orientation: aspects.length > 3 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Row 1: Primary Title Banner
  ws.mergeCells(1, 1, 1, totalCols);
  const titleRow = ws.getRow(1);
  titleRow.height = 30;
  const titleCell = titleRow.getCell(1);
  titleCell.value = `REKAP PENILAIAN & CAPAIAN — ${ekskul.name.toUpperCase()}`;
  titleCell.font = {
    name: DEFAULT_FONT,
    size: 13,
    bold: true,
    color: { argb: PALETTE.onPrimary },
  };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.primary } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 2: Metadata Context Bar
  ws.mergeCells(2, 1, 2, totalCols);
  const metaRow = ws.getRow(2);
  metaRow.height = 22;
  const metaCell = metaRow.getCell(1);
  metaCell.value = `${school?.name ?? 'Sekolah'}  •  Tahun Pelajaran ${period.label}  •  Total Bobot: ${totalWeight}%  •  Pembina: ${ekskul.coachName}`;
  metaCell.font = {
    name: DEFAULT_FONT,
    size: 10,
    color: { argb: PALETTE.onSurfaceVariant },
  };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 3: Legend Bar
  ws.mergeCells(3, 1, 3, totalCols);
  const legendRow = ws.getRow(3);
  legendRow.height = 20;
  const legendCell = legendRow.getCell(1);
  const aspectSummary = aspects
    .map((a) => `${a.name} (${a.weight}%, Maks ${a.maxScale})`)
    .join('  |  ');
  legendCell.value = `Aspek: ${aspectSummary || '-'}   •   Catatan: Aspek kosong ("—") tidak dihitung sebagai 0 pada Nilai Akhir`;
  legendCell.font = {
    name: DEFAULT_FONT,
    size: 9.5,
    italic: true,
    color: { argb: PALETTE.mutedText },
  };
  legendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLowest } };
  legendCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 4: Spacer
  ws.getRow(4).height = 6;

  // Row 5: Table Header
  const headerDefs: Array<{ text: string; align: 'center' | 'left' | 'right' }> = [
    { text: 'No', align: 'center' },
    { text: 'Kode / NISN', align: 'center' },
    { text: 'Nama Anggota', align: 'left' },
    { text: 'Kelas', align: 'left' },
    ...aspects.map((asp) => ({
      text: `${asp.name} (${asp.weight}%)\n${
        asp.type === 'Otomatis' ? 'Otomatis / Bulan' : `Maks ${asp.maxScale} • ${asp.type}`
      }`,
      align: 'center' as const,
    })),
    { text: 'Nilai Akhir', align: 'right' },
    { text: 'Predikat', align: 'center' },
    { text: 'Catatan Deskriptif', align: 'left' },
  ];

  const headerRow = ws.getRow(5);
  headerRow.height = 34;
  headerDefs.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h.text;
    cell.font = {
      name: DEFAULT_FONT,
      size: 10,
      bold: true,
      color: { argb: PALETTE.onSurfaceVariant },
    };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
    cell.alignment = { vertical: 'middle', horizontal: h.align, wrapText: true };
    applyThinBorder(cell, PALETTE.outlineVariant, { bottom: PALETTE.primary });
  });

  // Rows 6+: Member Assessment Rows
  let currentRowNum = 6;
  if (rows.length === 0) {
    ws.mergeCells(currentRowNum, 1, currentRowNum, totalCols);
    const emptyRow = ws.getRow(currentRowNum);
    emptyRow.height = 26;
    const c = emptyRow.getCell(1);
    c.value = `Belum ada anggota untuk ${ekskul.name} pada periode ${period.label}.`;
    c.font = { name: DEFAULT_FONT, size: 10, italic: true, color: { argb: PALETTE.mutedText } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    applyThinBorder(c, PALETTE.rowDivider);
    currentRowNum += 1;
  } else {
    rows.forEach((rowItem, idx) => {
      const row = ws.getRow(currentRowNum);
      row.height = 24;
      const bg = idx % 2 === 1 ? PALETTE.zebraOdd : PALETTE.surfaceLowest;
      const { member, aspectCells, finalScore, predicate } = rowItem;

      const cNo = row.getCell(1);
      cNo.value = idx + 1;
      cNo.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
      cNo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cNo.alignment = { vertical: 'middle', horizontal: 'center' };
      applyThinBorder(cNo, PALETTE.rowDivider);

      const cNis = row.getCell(2);
      cNis.value = member.nis || '—';
      cNis.numFmt = '@';
      cNis.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
      cNis.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cNis.alignment = { vertical: 'middle', horizontal: 'center' };
      applyThinBorder(cNis, PALETTE.rowDivider);

      const cName = row.getCell(3);
      cName.value = member.name;
      cName.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.onSurface } };
      cName.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cName.alignment = { vertical: 'middle', horizontal: 'left' };
      applyThinBorder(cName, PALETTE.rowDivider);

      const cClass = row.getCell(4);
      cClass.value = member.tier ? `${member.className} • ${member.tier}` : member.className;
      cClass.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
      cClass.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cClass.alignment = { vertical: 'middle', horizontal: 'left' };
      applyThinBorder(cClass, PALETTE.rowDivider);

      aspectCells.forEach((ac, aIdx) => {
        const cell = row.getCell(5 + aIdx);
        if (ac.rawScore !== null) {
          cell.value = ac.rawScore;
          if (ac.aspect.type === 'Otomatis' && ac.aspect.maxScale === 100) {
            cell.numFmt = '0"%"';
          }
          cell.font = {
            name: DEFAULT_FONT,
            size: 10,
            bold: ac.aspect.type === 'Otomatis',
            color: { argb: PALETTE.onSurface },
          };
        } else {
          cell.value = '—';
          cell.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.mutedText } };
        }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        applyThinBorder(cell, PALETTE.rowDivider);
      });

      const finalColIdx = 5 + aspects.length;
      const cFinal = row.getCell(finalColIdx);
      cFinal.value = finalScore !== null ? finalScore : '—';
      cFinal.font = {
        name: DEFAULT_FONT,
        size: 11,
        bold: true,
        color: { argb: finalScore !== null ? PALETTE.primary : PALETTE.mutedText },
      };
      cFinal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cFinal.alignment = { vertical: 'middle', horizontal: 'right' };
      applyThinBorder(cFinal, PALETTE.rowDivider);

      const predColors = getPredicateColors(predicate);
      const cPred = row.getCell(finalColIdx + 1);
      cPred.value = predicate;
      cPred.font = {
        name: DEFAULT_FONT,
        size: 10,
        bold: true,
        color: { argb: predColors.font },
      };
      cPred.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: predColors.fill } };
      cPred.alignment = { vertical: 'middle', horizontal: 'center' };
      applyThinBorder(cPred, PALETTE.rowDivider);

      const cNote = row.getCell(totalCols);
      cNote.value = member.achievementNote || '—';
      cNote.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
      cNote.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cNote.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      applyThinBorder(cNote, PALETTE.rowDivider);

      currentRowNum += 1;
    });
  }

  // Footer Summary Row (Rata-rata Kelas)
  ws.mergeCells(currentRowNum, 1, currentRowNum, 4);
  const footerRow = ws.getRow(currentRowNum);
  footerRow.height = 24;
  const fLabel = footerRow.getCell(1);
  fLabel.value = `Rata-rata Kelas (${rows.length} anggota)`;
  fLabel.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.onSurface } };
  fLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  fLabel.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  for (let col = 1; col <= 4; col += 1) {
    applyThinBorder(footerRow.getCell(col), PALETTE.outlineVariant);
  }

  aspects.forEach((asp, aIdx) => {
    const avgObj = aspectAverages.find((x) => x.aspect.id === asp.id);
    const cell = footerRow.getCell(5 + aIdx);
    if (avgObj && avgObj.count > 0) {
      cell.value = avgObj.avg;
      if (asp.type === 'Otomatis' && asp.maxScale === 100) {
        cell.numFmt = '0"%"';
      }
    } else {
      cell.value = '—';
    }
    cell.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.primary } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyThinBorder(cell, PALETTE.outlineVariant);
  });

  const validFinals = rows
    .map((r) => r.finalScore)
    .filter((v): v is number => v !== null);
  const avgFinal =
    validFinals.length > 0
      ? Math.round(validFinals.reduce((a, b) => a + b, 0) / validFinals.length)
      : null;

  const fFinal = footerRow.getCell(5 + aspects.length);
  fFinal.value = avgFinal !== null ? avgFinal : '—';
  fFinal.font = { name: DEFAULT_FONT, size: 11, bold: true, color: { argb: PALETTE.primary } };
  fFinal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  fFinal.alignment = { vertical: 'middle', horizontal: 'right' };
  applyThinBorder(fFinal, PALETTE.outlineVariant);

  const fPred = footerRow.getCell(6 + aspects.length);
  fPred.value = '';
  fPred.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  applyThinBorder(fPred, PALETTE.outlineVariant);

  const fNote = footerRow.getCell(totalCols);
  fNote.value = `${validFinals.length} anggota memiliki Nilai Akhir`;
  fNote.font = { name: DEFAULT_FONT, size: 9.5, italic: true, color: { argb: PALETTE.mutedText } };
  fNote.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
  fNote.alignment = { vertical: 'middle', horizontal: 'left' };
  applyThinBorder(fNote, PALETTE.outlineVariant);

  // Column Widths
  ws.getColumn(1).width = 6;
  const maxNisLen = Math.max(14, ...rows.map((r) => (r.member.nis || '').length + 3));
  ws.getColumn(2).width = Math.min(22, maxNisLen);
  const maxNameLen = Math.max(22, ...rows.map((r) => r.member.name.length + 3));
  ws.getColumn(3).width = Math.min(36, maxNameLen);
  ws.getColumn(4).width = 16;
  aspects.forEach((asp, aIdx) => {
    ws.getColumn(5 + aIdx).width = Math.max(16, asp.name.length + 8);
  });
  ws.getColumn(5 + aspects.length).width = 12;
  ws.getColumn(6 + aspects.length).width = 17;
  ws.getColumn(totalCols).width = 36;

  // Worksheet 2: Riwayat Checkpoint & Kehadiran Bulanan (if any)
  const historyRows: Array<{
    memberNis: string;
    memberName: string;
    className: string;
    aspectName: string;
    dateOrMonth: string;
    scoreLabel: string;
    note: string;
  }> = [];

  rows.forEach((r) => {
    r.aspectCells.forEach((ac) => {
      if (ac.aspect.type === 'Otomatis' && ac.monthlyNote) {
        historyRows.push({
          memberNis: r.member.nis || '—',
          memberName: r.member.name,
          className: r.member.className,
          aspectName: ac.aspect.name,
          dateOrMonth: 'Per Bulan',
          scoreLabel: ac.displayText,
          note: ac.monthlyNote,
        });
      }
      if (ac.historyEntries && ac.historyEntries.length > 0) {
        ac.historyEntries.forEach((h) => {
          historyRows.push({
            memberNis: r.member.nis || '—',
            memberName: r.member.name,
            className: r.member.className,
            aspectName: ac.aspect.name,
            dateOrMonth: h.date,
            scoreLabel: `${h.value} / ${ac.aspect.maxScale}`,
            note: 'Checkpoint berkala',
          });
        });
      }
    });
  });

  if (historyRows.length > 0) {
    const hs = wb.addWorksheet('Riwayat Capaian', {
      views: [{ state: 'frozen', ySplit: 4 }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    const hCols = 7;
    hs.mergeCells(1, 1, 1, hCols);
    hs.getRow(1).height = 28;
    const hTitle = hs.getRow(1).getCell(1);
    hTitle.value = `RIWAYAT CAPAIAN & CHECKPOINT — ${ekskul.name.toUpperCase()} (${period.label})`;
    hTitle.font = { name: DEFAULT_FONT, size: 12, bold: true, color: { argb: PALETTE.onPrimary } };
    hTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.primary } };
    hTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    hs.mergeCells(2, 1, 2, hCols);
    hs.getRow(2).height = 20;
    const hMeta = hs.getRow(2).getCell(1);
    hMeta.value = `${school?.name ?? 'Sekolah'}  •  Total ${historyRows.length} catatan perkembangan`;
    hMeta.font = { name: DEFAULT_FONT, size: 10, color: { argb: PALETTE.onSurfaceVariant } };
    hMeta.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
    hMeta.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    hs.getRow(3).height = 6;
    const hHeaders = [
      'No',
      'Kode / NISN',
      'Nama Anggota',
      'Kelas',
      'Aspek',
      'Tanggal / Periode',
      'Capaian & Rincian',
    ];
    const hHeaderRow = hs.getRow(4);
    hHeaderRow.height = 24;
    hHeaders.forEach((lbl, idx) => {
      const c = hHeaderRow.getCell(idx + 1);
      c.value = lbl;
      c.font = { name: DEFAULT_FONT, size: 10, bold: true, color: { argb: PALETTE.onSurfaceVariant } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surfaceLow } };
      c.alignment = {
        vertical: 'middle',
        horizontal: idx === 0 || idx === 1 ? 'center' : 'left',
      };
      applyThinBorder(c, PALETTE.outlineVariant, { bottom: PALETTE.primary });
    });

    historyRows.forEach((item, idx) => {
      const r = hs.getRow(5 + idx);
      r.height = 22;
      const bg = idx % 2 === 1 ? PALETTE.zebraOdd : PALETTE.surfaceLowest;
      const vals = [
        idx + 1,
        item.memberNis,
        item.memberName,
        item.className,
        item.aspectName,
        item.dateOrMonth,
        item.note === 'Checkpoint berkala' ? item.scoreLabel : `${item.scoreLabel} (${item.note})`,
      ];
      vals.forEach((v, i) => {
        const c = r.getCell(i + 1);
        c.value = v;
        if (i === 1) c.numFmt = '@';
        c.font = { name: DEFAULT_FONT, size: 10, bold: i === 2, color: { argb: PALETTE.onSurface } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        c.alignment = {
          vertical: 'middle',
          horizontal: i === 0 || i === 1 ? 'center' : 'left',
        };
        applyThinBorder(c, PALETTE.rowDivider);
      });
    });

    hs.getColumn(1).width = 6;
    hs.getColumn(2).width = 18;
    hs.getColumn(3).width = 28;
    hs.getColumn(4).width = 12;
    hs.getColumn(5).width = 22;
    hs.getColumn(6).width = 18;
    hs.getColumn(7).width = 36;
  }

  const buffer = await wb.xlsx.writeBuffer();
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerWorkbookDownload(
    buffer,
    `penilaian-${safeFileSlug(ekskul.name)}-${safeFileSlug(period.label)}-${dateStamp}.xlsx`
  );
}
