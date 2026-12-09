import React, { useEffect, useMemo, useState } from 'react';
import type {
  AcademicPeriod,
  Extracurricular,
  FinalizedAttendanceSheet,
  Member,
  School,
  SheetSignatory,
  TrainingSession,
} from '../types/ekskul';
import {
  BARCODE_TOTAL_SLOTS,
  buildPaginatedSheetPages,
  buildVerticalBarcodeBarsFromBits,
  formatShortPrintDate,
  generateAttendancePdfDoc,
  getBarcodeGeometryMm,
  getSheetDimensionsMm,
  type PaperSize,
  type SheetOrientation,
  type SheetPrintConfig,
} from '../utils/attendanceSheetPdf';
import type { MemberGroupingMode } from '../utils/memberSortAndGroup';

interface PrintAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeEkskul: Extracurricular;
  activeSchool?: School;
  activePeriod: AcademicPeriod;
  monthSessions: TrainingSession[];
  ekskulMembers: Member[];
  uniqueClasses: string[];
  initialMonthLabel: string;
  initialClassScope: string;
  savedSignatories?: SheetSignatory[];
  existingFinalizedSheets: FinalizedAttendanceSheet[];
  onFinalizeSheet: (sheet: FinalizedAttendanceSheet) => void;
  onNotify: (msg: string) => void;
}

function makeDefaultSignatories(
  activeEkskul: Extracurricular,
  activeSchool?: School
): SheetSignatory[] {
  return [
    { role: 'Wakamad Kesiswaan,', name: activeSchool?.wakaName ?? '-', nip: '' },
    { role: 'Pembina Putra,', name: activeEkskul.coachName, nip: '' },
    { role: 'Pembina Putri,', name: activeEkskul.fieldCoachName, nip: '' },
    {
      role: 'Kepala Sekolah,',
      name: activeSchool?.principalName ?? '-',
      nip: activeSchool?.principalNip ? `NIP. ${activeSchool.principalNip}` : '',
    },
  ];
}

function generatePrintCode(existingCount: number): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(2, '0');
  return `CTK-${yy}${mm}${dd}-${seq}`;
}

export const PrintAttendanceModal: React.FC<PrintAttendanceModalProps> = ({
  isOpen,
  onClose,
  activeEkskul,
  activeSchool,
  activePeriod,
  monthSessions,
  ekskulMembers,
  uniqueClasses,
  initialMonthLabel,
  initialClassScope,
  savedSignatories,
  existingFinalizedSheets,
  onFinalizeSheet,
  onNotify,
}) => {
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [orientation, setOrientation] = useState<SheetOrientation>('Portrait');
  const [signatoryCount, setSignatoryCount] = useState<2 | 3 | 4>(3);
  const [includeNotesCol, setIncludeNotesCol] = useState(false);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [printTitle, setPrintTitle] = useState('');
  const [printSchoolName, setPrintSchoolName] = useState('');
  const [printYearLabel, setPrintYearLabel] = useState('');
  const [printMonthLabel, setPrintMonthLabel] = useState('');
  const [classScope, setClassScope] = useState<string>('all');
  const [splitByClass, setSplitByClass] = useState(true);
  const [groupByGender, setGroupByGender] = useState(true);
  const [groupingMode, setGroupingMode] = useState<MemberGroupingMode>('class-gender');
  const [showClassCol, setShowClassCol] = useState(false);
  const [extraBlankCols, setExtraBlankCols] = useState(4);
  const [fillAttendanceCodes, setFillAttendanceCodes] = useState(false);
  const [showLeftBarcode, setShowLeftBarcode] = useState(true);
  const [showRightBarcode, setShowRightBarcode] = useState(true);
  const [showCornerMarks, setShowCornerMarks] = useState(true);
  const [sigList, setSigList] = useState<SheetSignatory[]>([]);

  const [sidebarTab, setSidebarTab] = useState<'settings' | 'history'>('settings');
  const [finalizedRecord, setFinalizedRecord] = useState<FinalizedAttendanceSheet | null>(null);
  const [previewMode, setPreviewMode] = useState<'wysiwyg' | 'pdf'>('wysiwyg');
  const [zoomPct, setZoomPct] = useState<number>(80);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedSessionIds(monthSessions.map((s) => s.id));
    setPrintTitle(`DAFTAR HADIR ANGGOTA EKSTRAKURIKULER ${activeEkskul.name.toUpperCase()}`);
    setPrintSchoolName((activeSchool?.name ?? '').toUpperCase());
    setPrintYearLabel(`TAHUN PELAJARAN ${activePeriod.schoolYear}`);
    setPrintMonthLabel(initialMonthLabel);
    setClassScope(initialClassScope);

    const baseSigs =
      savedSignatories && savedSignatories.length >= 3
        ? savedSignatories.map((s) => ({ ...s }))
        : makeDefaultSignatories(activeEkskul, activeSchool);
    if (baseSigs.length === 3) {
      baseSigs.push({
        role: 'Kepala Sekolah,',
        name: activeSchool?.principalName ?? '-',
        nip: activeSchool?.principalNip ? `NIP. ${activeSchool.principalNip}` : '',
      });
    }
    setSigList(baseSigs);
    setSignatoryCount(savedSignatories && savedSignatories.length === 2 ? 2 : 3);
    setFinalizedRecord(null);
    setSidebarTab('settings');
    setPreviewMode('wysiwyg');
  }, [
    isOpen,
    activeEkskul.id,
    activeEkskul.schoolId,
    activeEkskul.name,
    activeSchool?.id,
    activeSchool?.name,
    activePeriod.id,
    savedSignatories,
  ]);

  const printSessions = useMemo(
    () => monthSessions.filter((s) => selectedSessionIds.includes(s.id)),
    [monthSessions, selectedSessionIds]
  );

  const activeSignatories = useMemo(
    () => sigList.slice(0, signatoryCount),
    [sigList, signatoryCount]
  );

  const matchingHistory = useMemo(
    () =>
      existingFinalizedSheets
        .filter((f) => f.ekskulId === activeEkskul.id && f.periodId === activePeriod.id)
        .slice()
        .reverse(),
    [existingFinalizedSheets, activeEkskul.id, activePeriod.id]
  );

  const sheetConfig: SheetPrintConfig = useMemo(() => {
    return {
      ekskulId: activeEkskul.id,
      schoolId: activeEkskul.schoolId,
      ekskulName: activeEkskul.name,
      printCode: finalizedRecord?.printCode,
      title: printTitle,
      schoolName: printSchoolName,
      yearLabel: printYearLabel,
      monthLabel: printMonthLabel,
      paperSize,
      orientation,
      classScope,
      splitByClass,
      groupByGender,
      groupingMode,
      showClassCol,
      includeNotesCol,
      extraBlankCols,
      fillAttendanceCodes,
      showLeftBarcode,
      showRightBarcode,
      showCornerMarks,
      signatories: activeSignatories,
    };
  }, [
    activeEkskul.id,
    activeEkskul.schoolId,
    activeEkskul.name,
    finalizedRecord?.printCode,
    printTitle,
    printSchoolName,
    printYearLabel,
    printMonthLabel,
    paperSize,
    orientation,
    classScope,
    splitByClass,
    groupByGender,
    groupingMode,
    showClassCol,
    includeNotesCol,
    extraBlankCols,
    fillAttendanceCodes,
    showLeftBarcode,
    showRightBarcode,
    showCornerMarks,
    activeSignatories,
  ]);

  const pages = useMemo(
    () => buildPaginatedSheetPages(sheetConfig, ekskulMembers),
    [sheetConfig, ekskulMembers]
  );

  const dims = useMemo(
    () => getSheetDimensionsMm(paperSize, orientation),
    [paperSize, orientation]
  );

  useEffect(() => {
    if (!isOpen || previewMode !== 'pdf' || pages.length === 0) return;
    const doc = generateAttendancePdfDoc(sheetConfig, pages, printSessions);
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    setPdfBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [isOpen, previewMode, sheetConfig, pages, printSessions]);

  if (!isOpen) return null;

  const isLocked = Boolean(finalizedRecord);

  const toggleDate = (sessId: string) => {
    if (isLocked) return;
    setSelectedSessionIds((prev) =>
      prev.includes(sessId)
        ? prev.length > 1
          ? prev.filter((id) => id !== sessId)
          : prev
        : [...prev, sessId]
    );
  };

  const handleLoadFromHistory = (hist: FinalizedAttendanceSheet) => {
    setPrintTitle(hist.title);
    setPrintSchoolName(hist.schoolName);
    setPrintYearLabel(hist.yearLabel);
    setPrintMonthLabel(hist.monthLabel);
    setPaperSize(hist.paperSize);
    setOrientation(hist.orientation);
    setSelectedSessionIds(hist.sessionIds);
    setShowClassCol(hist.showClassCol ?? false);
    setIncludeNotesCol(hist.includeNotesCol ?? false);
    setExtraBlankCols(hist.extraBlankCols ?? 0);
    setShowLeftBarcode(hist.showLeftBarcode ?? true);
    setShowRightBarcode(hist.showRightBarcode ?? true);
    setShowCornerMarks(hist.showCornerMarks ?? true);
    setSplitByClass(hist.splitByClass ?? true);
    setGroupByGender(hist.groupByGender ?? true);
    if (hist.signatories && hist.signatories.length >= 2) {
      const defaults = makeDefaultSignatories(activeEkskul, activeSchool);
      const merged = [0, 1, 2, 3].map((idx) => hist.signatories![idx] ?? defaults[idx]);
      setSigList(merged);
      setSignatoryCount(
        hist.signatories.length === 2 ? 2 : hist.signatories.length === 4 ? 4 : 3
      );
    }
    setFinalizedRecord(hist);
    setSidebarTab('settings');
    setPreviewMode('pdf');
  };

  const handleFinalize = () => {
    if (pages.length === 0) {
      onNotify('Tidak ada anggota pada cakupan kelas terpilih untuk difinalisasi.');
      return;
    }
    const printCode = generatePrintCode(existingFinalizedSheets.length);
    const finalizedConfig: SheetPrintConfig = { ...sheetConfig, printCode };
    const finalizedPages = buildPaginatedSheetPages(finalizedConfig, ekskulMembers);

    const classLabels = Array.from(new Set(finalizedPages.map((p) => p.classLabel)));
    const barcodes = finalizedPages.map((p) => p.barcodeText);
    const memberIds = Array.from(
      new Set(
        finalizedPages.flatMap((p) =>
          p.rows
            .filter((r): r is Extract<typeof r, { type: 'member' }> => r.type === 'member')
            .map((r) => r.member.id)
        )
      )
    );
    const dateColumns = [
      ...printSessions.map((ps) => ({
        sessionId: ps.id,
        label: formatShortPrintDate(ps),
      })),
      ...Array.from({ length: extraBlankCols }).map((_, idx) => ({
        label: `Kolom Kosong ${idx + 1}`,
      })),
    ];

    const pagesSnapshot = finalizedPages.map((p) => ({
      barcodeText: p.barcodeText,
      classLabel: p.classLabel,
      pageInClass: p.pageInClass,
      totalPagesInClass: p.totalPagesInClass,
      isFirstPageOfClass: p.isFirstPageOfClass,
      isLastPageOfClass: p.isLastPageOfClass,
      leftBits: p.leftBits,
      rightBits: p.rightBits,
      rows: p.rows.map((r) =>
        r.type === 'group'
          ? { type: 'group' as const, label: r.label }
          : {
              type: 'member' as const,
              rowNo: r.rowNo,
              memberId: r.member.id,
              memberName: r.member.name,
            }
      ),
    }));

    const record: FinalizedAttendanceSheet = {
      id: `fin-${activeEkskul.id}-${Date.now()}`,
      printCode,
      ekskulId: activeEkskul.id,
      schoolId: activeEkskul.schoolId,
      periodId: activePeriod.id,
      finalizedAt: new Date().toISOString(),
      title: printTitle,
      schoolName: printSchoolName,
      yearLabel: printYearLabel,
      monthLabel: printMonthLabel,
      paperSize,
      orientation,
      classLabels,
      sessionIds: printSessions.map((s) => s.id),
      dateColumns,
      barcodes,
      memberIds,
      showClassCol,
      includeNotesCol,
      extraBlankCols,
      showLeftBarcode,
      showRightBarcode,
      showCornerMarks,
      splitByClass,
      groupByGender,
      signatories: activeSignatories,
      pagesSnapshot,
    };

    onFinalizeSheet(record);
    setFinalizedRecord(record);
    setPreviewMode('pdf');
    onNotify(
      `Cetakan ${printCode} difinalisasi (${finalizedPages.length} halaman). Siap unduh/cetak PDF & tersimpan di Riwayat Cetak.`
    );
  };

  const handleDownloadPdf = () => {
    if (!isLocked || pages.length === 0) return;
    const doc = generateAttendancePdfDoc(sheetConfig, pages, printSessions);
    const safeName = activeEkskul.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const codePart = finalizedRecord?.printCode ? `-${finalizedRecord.printCode}` : '';
    doc.save(`daftar-hadir-${safeName}${codePart}-${paperSize.toLowerCase()}.pdf`);
    onNotify('File PDF lembar absensi berhasil diunduh.');
  };

  const handlePrintPdf = () => {
    if (!isLocked || pages.length === 0) return;
    const doc = generateAttendancePdfDoc(sheetConfig, pages, printSessions);
    doc.autoPrint();
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    setPdfBlobUrl(url);
    setPreviewMode('pdf');

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // Fallback: user can print directly from PDF preview
      }
      window.setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 60_000);
    };
  };

  const pxScale = (3.1 * zoomPct) / 100;
  const pageWidthPx = Math.round(dims.widthMm * pxScale);
  const pageHeightPx = Math.round(dims.heightMm * pxScale);
  const totalDateCols = Math.max(1, printSessions.length + extraBlankCols);
  const totalCols = 2 + (showClassCol ? 1 : 0) + totalDateCols + (includeNotesCol ? 1 : 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-modal-heading"
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md w-full max-w-[1440px] h-[94vh] flex flex-col md:flex-row overflow-hidden shadow-xl">
        {/* SIDEBAR PENGATURAN & RIWAYAT CETAK */}
        <aside className="w-full md:w-[360px] lg:w-[390px] shrink-0 border-b md:border-b-0 md:border-r border-light-outline-variant bg-light-surface-container-low flex flex-col h-[46vh] md:h-full">
          <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant bg-light-surface-container-lowest flex items-center justify-between gap-2">
            <div>
              <h2
                id="print-modal-heading"
                className="font-headline text-title-md text-light-on-surface"
              >
                Cetak Lembar Absensi (PDF)
              </h2>
              <p className="font-label text-label-sm text-light-on-surface-variant">
                {isLocked
                  ? `Final: ${finalizedRecord?.printCode ?? 'Terkunci'}`
                  : `Draft • ${matchingHistory.length} riwayat cetak`}
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                isLocked
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              {isLocked ? 'Final' : 'Draft'}
            </span>
          </div>

          {/* Tab Pengaturan vs Riwayat Cetak */}
          <div className="px-gutter-md pt-2 bg-light-surface-container-lowest border-b border-light-outline-variant flex gap-2">
            <button
              type="button"
              onClick={() => setSidebarTab('settings')}
              className={`pb-2 px-1 font-label text-label-sm border-b-2 transition-colors ${
                sidebarTab === 'settings'
                  ? 'border-light-primary text-light-primary'
                  : 'border-transparent text-light-on-surface-variant'
              }`}
            >
              Pengaturan Lembar
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('history')}
              className={`pb-2 px-1 font-label text-label-sm border-b-2 transition-colors ${
                sidebarTab === 'history'
                  ? 'border-light-primary text-light-primary'
                  : 'border-transparent text-light-on-surface-variant'
              }`}
            >
              Riwayat Cetak ({matchingHistory.length})
            </button>
          </div>

          {sidebarTab === 'history' ? (
            <div className="flex-1 overflow-y-auto p-gutter-md flex flex-col gap-2">
              {matchingHistory.length === 0 ? (
                <p className="font-body text-xs text-light-on-surface-variant py-6 text-center">
                  Belum ada riwayat cetak yang difinalisasi.
                </p>
              ) : (
                matchingHistory.map((h) => (
                  <div
                    key={h.id}
                    className={`p-2.5 rounded border bg-white flex flex-col gap-1.5 ${
                      finalizedRecord?.id === h.id
                        ? 'border-light-primary'
                        : 'border-light-outline-variant'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-light-primary">
                        {h.printCode || h.barcodes[0] || h.id.slice(0, 10)}
                      </span>
                      <span className="font-label text-[11px] text-light-on-surface-variant">
                        {new Date(h.finalizedAt).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="font-body text-xs text-light-on-surface">
                      Kelas: <strong>{h.classLabels.join(', ')}</strong> • {h.paperSize}{' '}
                      {h.orientation}
                    </div>
                    <div className="font-body text-[11px] text-light-on-surface-variant">
                      Tanggal sesi: {h.dateColumns.map((d) => d.label).join(', ')}
                    </div>
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => handleLoadFromHistory(h)}
                        className="px-2.5 py-1 rounded border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-primary"
                      >
                        Muat &amp; Buka PDF
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-gutter-md flex flex-col gap-3">
              {isLocked && (
                <div className="p-2.5 rounded bg-success-container/60 border border-success/30 text-on-success-container font-body text-xs leading-relaxed">
                  Kode Cetakan: <strong className="font-mono">{finalizedRecord?.printCode}</strong>.
                  Lembar sudah dikunci dan tercatat di Riwayat Cetak.
                </div>
              )}

              {/* Ukuran Kertas & Orientasi */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Ukuran Kertas
                  </label>
                  <select
                    disabled={isLocked}
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-label disabled:opacity-60"
                  >
                    <option value="A4">A4 (210 × 297 mm)</option>
                    <option value="F4">F4 / Folio (215 × 330 mm)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Orientasi
                  </label>
                  <select
                    disabled={isLocked}
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as SheetOrientation)}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-label disabled:opacity-60"
                  >
                    <option value="Portrait">Portrait</option>
                    <option value="Landscape">Landscape</option>
                  </select>
                </div>
              </div>

              {/* Header Dokumen */}
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Judul Dokumen
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={printTitle}
                  onChange={(e) => setPrintTitle(e.target.value)}
                  className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nama Sekolah / Madrasah
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={printSchoolName}
                  onChange={(e) => setPrintSchoolName(e.target.value)}
                  className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Tahun Pelajaran
                  </label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={printYearLabel}
                    onChange={(e) => setPrintYearLabel(e.target.value)}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Label Bulan
                  </label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={printMonthLabel}
                    onChange={(e) => setPrintMonthLabel(e.target.value)}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Cakupan Kelas & Kolom Tambahan */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Cakupan Kelas
                  </label>
                  <select
                    disabled={isLocked}
                    value={classScope}
                    onChange={(e) => setClassScope(e.target.value)}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                  >
                    <option value="all">Semua Kelas ({ekskulMembers.length})</option>
                    {uniqueClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        Kelas {cls}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Kolom Kosong
                  </label>
                  <select
                    disabled={isLocked}
                    value={extraBlankCols}
                    onChange={(e) => setExtraBlankCols(Number(e.target.value))}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                  >
                    {[0, 2, 4, 6, 8, 10].map((n) => (
                      <option key={n} value={n}>
                        +{n} Kolom
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pengelompokan & Isi Kolom */}
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Isi Kotak Absensi
                  </label>
                  <select
                    disabled={isLocked}
                    value={fillAttendanceCodes ? 'codes' : 'blank'}
                    onChange={(e) => setFillAttendanceCodes(e.target.value === 'codes')}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                  >
                    <option value="blank">Kosong (Tulis/Scan)</option>
                    <option value="codes">Kode (H/S/I/A)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Pengelompokan
                  </label>
                  <select
                    disabled={isLocked}
                    value={groupingMode}
                    onChange={(e) => {
                      const next = e.target.value as MemberGroupingMode;
                      setGroupingMode(next);
                      setGroupByGender(next === 'gender' || next === 'class-gender');
                    }}
                    className="rounded border border-light-outline-variant bg-white px-2 py-1.5 text-xs font-body disabled:opacity-60"
                  >
                    <option value="class-gender">Kelas → L/P</option>
                    <option value="class">Per Kelas</option>
                    <option value="gender">Putra / Putri</option>
                    <option value="none">Tanpa Kelompok</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1 font-label text-label-sm">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={splitByClass}
                    onChange={(e) => setSplitByClass(e.target.checked)}
                    className="accent-light-primary"
                  />
                  Pisah per Kelas
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={showClassCol}
                    onChange={(e) => setShowClassCol(e.target.checked)}
                    className="accent-light-primary"
                  />
                  Kolom Kelas
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={includeNotesCol}
                    onChange={(e) => setIncludeNotesCol(e.target.checked)}
                    className="accent-light-primary"
                  />
                  Kolom Ket.
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={showLeftBarcode}
                    onChange={(e) => setShowLeftBarcode(e.target.checked)}
                    className="accent-light-primary"
                  />
                  Barcode Kiri
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={showRightBarcode}
                    onChange={(e) => setShowRightBarcode(e.target.checked)}
                    className="accent-light-primary"
                  />
                  Barcode Kanan
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={showCornerMarks}
                    onChange={(e) => setShowCornerMarks(e.target.checked)}
                    className="accent-light-primary"
                  />
                  4 Sudut OCR
                </label>
              </div>

              {/* Pilih Tanggal Sesi */}
              <div className="flex flex-col gap-1.5 pt-1 border-t border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Tanggal Sesi ({printSessions.length} tanggal)
                </span>
                <div className="flex flex-wrap gap-1">
                  {monthSessions.map((s) => {
                    const active = selectedSessionIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={isLocked}
                        onClick={() => toggleDate(s.id)}
                        className={`px-2 py-0.5 rounded font-label text-label-sm border disabled:opacity-60 ${
                          active
                            ? 'bg-light-primary text-light-on-primary border-light-primary'
                            : 'bg-white text-light-on-surface-variant border-light-outline-variant'
                        }`}
                      >
                        {formatShortPrintDate(s)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Penandatangan (sinkron dengan Edit TTD) */}
              <div className="flex flex-col gap-2 pt-1 border-t border-light-outline-variant">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Penandatangan
                  </span>
                  <select
                    disabled={isLocked}
                    value={signatoryCount}
                    onChange={(e) => setSignatoryCount(Number(e.target.value) as 2 | 3 | 4)}
                    className="rounded border border-light-outline-variant bg-white px-2 py-0.5 text-xs font-label disabled:opacity-60"
                  >
                    <option value={2}>2 Kolom</option>
                    <option value={3}>3 Kolom</option>
                    <option value={4}>4 Kolom</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  {activeSignatories.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-1.5 rounded bg-white border border-light-outline-variant flex flex-col gap-1"
                    >
                      <input
                        type="text"
                        disabled={isLocked}
                        value={item.role}
                        onChange={(e) =>
                          setSigList((prev) =>
                            prev.map((s, sIdx) =>
                              sIdx === idx ? { ...s, role: e.target.value } : s
                            )
                          )
                        }
                        placeholder="Jabatan..."
                        className="text-xs font-label border-b border-light-outline-variant pb-0.5 disabled:opacity-60"
                      />
                      <input
                        type="text"
                        disabled={isLocked}
                        value={item.name}
                        onChange={(e) =>
                          setSigList((prev) =>
                            prev.map((s, sIdx) =>
                              sIdx === idx ? { ...s, name: e.target.value } : s
                            )
                          )
                        }
                        placeholder="Nama lengkap..."
                        className="text-xs font-body disabled:opacity-60"
                      />
                      <input
                        type="text"
                        disabled={isLocked}
                        value={item.nip ?? ''}
                        onChange={(e) =>
                          setSigList((prev) =>
                            prev.map((s, sIdx) =>
                              sIdx === idx ? { ...s, nip: e.target.value } : s
                            )
                          )
                        }
                        placeholder="NIP. ..."
                        className="text-[11px] font-mono text-light-on-surface-variant disabled:opacity-60"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TOMBOL FINALISASI, CETAK/PDF & TUTUP DI SIDEBAR SAMPING */}
          <div className="p-gutter-md border-t border-light-outline-variant bg-light-surface-container-lowest flex flex-col gap-2">
            {!isLocked ? (
              <button
                type="button"
                onClick={handleFinalize}
                disabled={pages.length === 0}
                className="w-full py-2 px-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 font-label text-label-md transition-colors"
              >
                Finalisasi Lembar (Kunci &amp; Aktifkan Cetak)
              </button>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="py-2 px-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
                  >
                    Unduh PDF
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="py-2 px-3 rounded bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant font-label text-label-md"
                  >
                    Cetak PDF
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFinalizedRecord(null);
                    setPreviewMode('wysiwyg');
                  }}
                  className="w-full py-1.5 px-3 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface font-label text-label-sm"
                >
                  Buat Draft Lembar Baru
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full py-1.5 px-3 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-light-on-surface font-label text-label-md"
            >
              Tutup
            </button>
          </div>
        </aside>

        {/* KANAN: PRATINJAU WYSIWYG / PDF */}
        <main className="flex-1 min-w-0 bg-[#E3E6EA] flex flex-col h-full overflow-hidden">
          <div className="px-gutter-md py-gutter-sm bg-light-surface-container-lowest border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="inline-flex p-0.5 rounded bg-light-surface-container border border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setPreviewMode('wysiwyg')}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm ${
                    previewMode === 'wysiwyg'
                      ? 'bg-light-surface-container-lowest text-light-primary'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Pratinjau WYSIWYG
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('pdf')}
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm ${
                    previewMode === 'pdf'
                      ? 'bg-light-surface-container-lowest text-light-primary'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Pratinjau PDF Asli
                </button>
              </div>
              <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                {pages.length} Halaman • {paperSize} {orientation} • Urut Kelas 9→7 &amp; Nama A–Z
              </span>
            </div>

            {previewMode === 'wysiwyg' && (
              <div className="flex items-center gap-1.5 font-label text-label-sm">
                <span className="text-light-on-surface-variant">Zoom:</span>
                {[65, 80, 95, 110].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZoomPct(z)}
                    className={`px-2 py-0.5 rounded border ${
                      zoomPct === z
                        ? 'bg-light-primary text-light-on-primary border-light-primary'
                        : 'bg-white text-light-on-surface-variant border-light-outline-variant'
                    }`}
                  >
                    {z}%
                  </button>
                ))}
              </div>
            )}
          </div>

          {previewMode === 'pdf' ? (
            <div className="flex-1 p-gutter-md overflow-hidden">
              {pdfBlobUrl ? (
                <iframe
                  title="Pratinjau PDF Lembar Absensi"
                  src={pdfBlobUrl}
                  className="w-full h-full rounded border border-light-outline-variant bg-white"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-light-on-surface-variant font-body">
                  Menyiapkan dokumen PDF...
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-auto p-6 flex flex-col items-center gap-6">
              {pages.length === 0 ? (
                <div className="bg-white border border-light-outline-variant rounded p-8 text-center font-body text-body-md text-light-on-surface-variant">
                  Tidak ada anggota pada kelas terpilih.
                </div>
              ) : (
                pages.map((page) => {
                  const leftBars = buildVerticalBarcodeBarsFromBits(page.leftBits);
                  const rightBars = buildVerticalBarcodeBarsFromBits(page.rightBits);
                  const geo = getBarcodeGeometryMm(dims);
                  const marginPx = Math.round(dims.marginXMm * pxScale);
                  const fontBasePx = Math.max(8, Math.round(2.7 * pxScale));
                  const rowHpx = Math.max(15, Math.round(dims.rowHeightMm * pxScale));
                  let zebraCounter = 0;

                  return (
                    <div
                      key={page.globalPageIndex}
                      style={{
                        width: `${pageWidthPx}px`,
                        minHeight: `${pageHeightPx}px`,
                        height: `${pageHeightPx}px`,
                        padding: `${marginPx}px`,
                        fontSize: `${fontBasePx}px`,
                      }}
                      className="relative bg-white text-black shadow-md border border-neutral-300 shrink-0 flex flex-col justify-between overflow-hidden"
                    >
                      {/* 4 Sudut OCR */}
                      {showCornerMarks && (
                        <>
                          <div className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t-2 border-l-2 border-black flex items-start justify-start">
                            <span className="w-1.5 h-1.5 bg-black block m-0.5" />
                          </div>
                          <div className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t-2 border-r-2 border-black flex items-start justify-end">
                            <span className="w-1.5 h-1.5 bg-black block m-0.5" />
                          </div>
                          <div className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b-2 border-l-2 border-black flex items-end justify-start">
                            <span className="w-1.5 h-1.5 bg-black block m-0.5" />
                          </div>
                          <div className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b-2 border-r-2 border-black flex items-end justify-end">
                            <span className="w-1.5 h-1.5 bg-black block m-0.5" />
                          </div>
                        </>
                      )}

                      {/* Barcode Vertikal Kiri (Sekolah + Ekskul + Versi Cetak) — Maks 15 cm, Tanpa Text, Tanpa Border */}
                      {showLeftBarcode && (
                        <div
                          aria-hidden="true"
                          style={{
                            left: `${Math.round(geo.leftBxMm * pxScale)}px`,
                            top: `${Math.round(geo.barTopMm * pxScale)}px`,
                            height: `${Math.round(geo.barZoneHMm * pxScale)}px`,
                            width: `${Math.max(5, Math.round(geo.bwMm * pxScale))}px`,
                          }}
                          className="absolute pointer-events-none"
                        >
                          <svg
                            viewBox={`0 0 12 ${BARCODE_TOTAL_SLOTS}`}
                            preserveAspectRatio="none"
                            className="w-full h-full"
                          >
                            {leftBars.map((b, bIdx) => (
                              <rect
                                key={bIdx}
                                x="0"
                                y={b.y}
                                width="12"
                                height={b.h}
                                fill="#000000"
                              />
                            ))}
                          </svg>
                        </div>
                      )}

                      {/* Barcode Vertikal Kanan (Versi Cetak + Kelas + Halaman) — Maks 15 cm, Tanpa Text, Tanpa Border */}
                      {showRightBarcode && (
                        <div
                          aria-hidden="true"
                          style={{
                            right: `${Math.round(5.2 * pxScale)}px`,
                            top: `${Math.round(geo.barTopMm * pxScale)}px`,
                            height: `${Math.round(geo.barZoneHMm * pxScale)}px`,
                            width: `${Math.max(5, Math.round(geo.bwMm * pxScale))}px`,
                          }}
                          className="absolute pointer-events-none"
                        >
                          <svg
                            viewBox={`0 0 12 ${BARCODE_TOTAL_SLOTS}`}
                            preserveAspectRatio="none"
                            className="w-full h-full"
                          >
                            {rightBars.map((b, bIdx) => (
                              <rect
                                key={bIdx}
                                x="0"
                                y={b.y}
                                width="12"
                                height={b.h}
                                fill="#000000"
                              />
                            ))}
                          </svg>
                        </div>
                      )}

                      <div>
                        {/* Header */}
                        {page.isFirstPageOfClass ? (
                          <>
                            <div
                              className="text-center font-bold uppercase leading-snug mb-2"
                              style={{ fontSize: `${Math.round(fontBasePx * 1.2)}px` }}
                            >
                              <div>{printTitle}</div>
                              <div>{printSchoolName}</div>
                              <div>{printYearLabel}</div>
                            </div>
                            <div className="flex items-center justify-between font-bold mb-1">
                              <span>Bulan : {printMonthLabel}</span>
                              <span>
                                Kelas: {page.classLabel}
                                {page.totalPagesInClass > 1
                                  ? ` (Hal. ${page.pageInClass}/${page.totalPagesInClass})`
                                  : ''}
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="flex items-center justify-between font-bold mb-1.5 pb-0.5 border-b border-black/40">
                            <span>{printTitle} — Lanjutan</span>
                            <span>
                              Kelas: {page.classLabel} (Hal. {page.pageInClass}/
                              {page.totalPagesInClass})
                            </span>
                          </div>
                        )}

                        {/* Tabel Penuh dengan Alternate Row Color */}
                        <table className="w-full border-collapse border border-black leading-tight">
                          <thead>
                            <tr>
                              <th
                                rowSpan={2}
                                className="border border-black px-1 py-0.5 text-center font-bold w-7"
                              >
                                No
                              </th>
                              <th
                                rowSpan={2}
                                className="border border-black px-1.5 py-0.5 text-center font-bold"
                              >
                                Nama
                              </th>
                              {showClassCol && (
                                <th
                                  rowSpan={2}
                                  className="border border-black px-1 py-0.5 text-center font-bold w-12"
                                >
                                  Kelas
                                </th>
                              )}
                              <th
                                colSpan={totalDateCols}
                                className="border border-black px-1 py-0.5 text-center font-bold"
                              >
                                Tanggal
                              </th>
                              {includeNotesCol && (
                                <th
                                  rowSpan={2}
                                  className="border border-black px-1 py-0.5 text-center font-bold w-14"
                                >
                                  Ket.
                                </th>
                              )}
                            </tr>
                            <tr>
                              {printSessions.map((ps) => (
                                <th
                                  key={ps.id}
                                  className="border border-black p-0.5 text-center font-bold w-6 h-14 align-middle"
                                >
                                  <span
                                    className="inline-block whitespace-nowrap"
                                    style={{
                                      writingMode: 'vertical-rl',
                                      transform: 'rotate(180deg)',
                                      fontSize: `${Math.max(7, fontBasePx - 1)}px`,
                                    }}
                                  >
                                    {formatShortPrintDate(ps)}
                                  </span>
                                </th>
                              ))}
                              {Array.from({ length: extraBlankCols }).map((_, bIdx) => (
                                <th
                                  key={`bh-${bIdx}`}
                                  className="border border-black p-0.5 w-6 h-14"
                                />
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {page.rows.map((row, rIdx) => {
                              if (row.type === 'group') {
                                zebraCounter = 0;
                                return (
                                  <tr
                                    key={`grp-${rIdx}-${row.label}`}
                                    style={{ height: `${rowHpx}px` }}
                                    className="bg-[#E5E7EB]"
                                  >
                                    <td
                                      colSpan={totalCols}
                                      className="border border-black px-1.5 font-bold"
                                    >
                                      {row.label}
                                    </td>
                                  </tr>
                                );
                              }
                              const isZebra = zebraCounter % 2 === 1;
                              zebraCounter += 1;
                              return (
                                <tr
                                  key={row.member.id}
                                  style={{ height: `${rowHpx}px` }}
                                  className={isZebra ? 'bg-[#F4F6F9]' : 'bg-white'}
                                >
                                  <td className="border border-black px-1 text-center tabular-nums">
                                    {row.rowNo}
                                  </td>
                                  <td className="border border-black px-1.5 whitespace-nowrap">
                                    {row.member.name}
                                  </td>
                                  {showClassCol && (
                                    <td className="border border-black px-1 text-center whitespace-nowrap">
                                      {row.member.className}
                                    </td>
                                  )}
                                  {printSessions.map((ps) => (
                                    <td
                                      key={ps.id}
                                      className="border border-black px-0.5 text-center font-mono"
                                    >
                                      {fillAttendanceCodes
                                        ? row.member.attendance[ps.id] ?? 'H'
                                        : ''}
                                    </td>
                                  ))}
                                  {Array.from({ length: extraBlankCols }).map((_, bIdx) => (
                                    <td key={`b-${bIdx}`} className="border border-black px-0.5" />
                                  ))}
                                  {includeNotesCol && (
                                    <td className="border border-black px-1 truncate max-w-[60px]">
                                      {row.member.orgRole ?? ''}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Tanda Tangan di Halaman Terakhir Kelas */}
                      {page.isLastPageOfClass ? (
                        <div
                          className={`grid gap-3 pt-4 text-center leading-snug ${
                            signatoryCount === 2
                              ? 'grid-cols-2'
                              : signatoryCount === 4
                              ? 'grid-cols-4'
                              : 'grid-cols-3'
                          }`}
                        >
                          {activeSignatories.map((item, sIdx) => (
                            <div key={sIdx}>
                              <div>{item.role}</div>
                              <div className="mt-7 font-bold">{item.name || '-'}</div>
                              {item.nip && <div className="text-[90%]">{item.nip}</div>}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-right text-[85%] text-neutral-500 pt-2">
                          Berlanjut ke halaman berikutnya (Kelas {page.classLabel} — Hal.{' '}
                          {page.pageInClass}/{page.totalPagesInClass})
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
