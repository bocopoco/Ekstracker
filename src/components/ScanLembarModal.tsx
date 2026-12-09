import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AcademicPeriod,
  AttendanceCode,
  Extracurricular,
  FinalizedAttendanceSheet,
  FinalizedSheetPageSnapshot,
  Member,
  School,
  TrainingSession,
} from '../types/ekskul';
import { formatShortPrintDate } from '../utils/attendanceSheetPdf';
import {
  analyzeWarpedSheetLocally,
  buildFallbackPageSnapshot,
  detectAndDecodeSheetBarcodes,
  detectCornersLocally,
  type DecodedSheetMatch,
  type LocalMarkCode,
} from '../utils/localGridScanner';
import { warpPerspectiveImage, type FourCorners } from '../utils/perspectiveWarp';

interface ScanLembarModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintModal: () => void;
  activeEkskul: Extracurricular;
  activePeriod: AcademicPeriod;
  schools: School[];
  extracurriculars: Extracurricular[];
  ekskulMembers: Member[];
  allMembers: Member[];
  allEkskulSessions: TrainingSession[];
  allSessions: TrainingSession[];
  finalizedSheets: FinalizedAttendanceSheet[];
  onSelectEkskul?: (ekskulId: string) => void;
  onSetAttendanceCode: (memberId: string, sessionId: string, code: AttendanceCode) => void;
  onNotify: (msg: string) => void;
}

type OcrDisplayMark = LocalMarkCode;
type ScanMethod = 'local-grid' | 'ai-ocr';

interface DetectedOcrRow {
  rowNo: number;
  genderGroup?: string;
  detectedName: string;
  matchedMemberId: string;
  marksByDate: Record<string, OcrDisplayMark>;
  thumbsByDate?: Record<string, string>;
}

const DEFAULT_CORNERS: FourCorners = {
  tl: { x: 0.04, y: 0.04 },
  tr: { x: 0.96, y: 0.04 },
  bl: { x: 0.04, y: 0.96 },
  br: { x: 0.96, y: 0.96 },
};

function normalizeMark(raw: string): OcrDisplayMark {
  const up = raw.trim().toUpperCase();
  if (!up) return '';
  if (up === 'H' || up === '✓' || up === '✔' || up === 'V') return 'H';
  if (up === 'S') return 'S';
  if (up === 'I') return 'I';
  if (up === 'X' || up === 'A' || up === '✗' || up === '-') return 'X';
  return '';
}

function toAttendanceCode(mark: OcrDisplayMark): AttendanceCode | null {
  if (mark === 'H') return 'H';
  if (mark === 'S') return 'S';
  if (mark === 'I') return 'I';
  if (mark === 'X') return 'A';
  return null;
}

function normalizeNameForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findBestMemberMatch(detectedName: string, candidates: Member[]): string {
  const target = normalizeNameForMatch(detectedName);
  if (!target || candidates.length === 0) return '';
  const exact = candidates.find((m) => normalizeNameForMatch(m.name) === target);
  if (exact) return exact.id;

  const targetTokens = new Set(target.split(' '));
  let bestId = '';
  let bestScore = 0;
  candidates.forEach((m) => {
    const mNorm = normalizeNameForMatch(m.name);
    if (mNorm.includes(target) || target.includes(mNorm)) {
      if (0.9 > bestScore) {
        bestScore = 0.9;
        bestId = m.id;
      }
      return;
    }
    const mTokens = mNorm.split(' ');
    const overlap = mTokens.filter((t) => targetTokens.has(t)).length;
    const score = overlap / Math.max(targetTokens.size, mTokens.length, 1);
    if (score > bestScore && score >= 0.45) {
      bestScore = score;
      bestId = m.id;
    }
  });
  return bestId;
}

function formatPrintTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function normalizeClassToken(s: string): string {
  return s
    .toLowerCase()
    .replace(/kelas\s*:?/gi, '')
    .replace(/[^a-z0-9]/g, '');
}

export const ScanLembarModal: React.FC<ScanLembarModalProps> = ({
  isOpen,
  onClose,
  onOpenPrintModal,
  activeEkskul,
  activePeriod,
  schools,
  extracurriculars,
  ekskulMembers,
  allMembers,
  allEkskulSessions,
  allSessions,
  finalizedSheets,
  onSelectEkskul,
  onSetAttendanceCode,
  onNotify,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [inputMode, setInputMode] = useState<'camera' | 'upload'>('camera');
  const [scanMethod, setScanMethod] = useState<ScanMethod>('local-grid');
  const [cornerMode, setCornerMode] = useState<'marks' | 'paper'>('marks');
  const [selectedFinalizedId, setSelectedFinalizedId] = useState<string>('');
  const [selectedPageIdx, setSelectedPageIdx] = useState<number>(0);
  const [showSheetPreview, setShowSheetPreview] = useState<boolean>(true);

  const [cameraError, setCameraError] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);

  const [rawImageUrl, setRawImageUrl] = useState<string>('');
  const [warpedImageUrl, setWarpedImageUrl] = useState<string>('');
  const [corners, setCorners] = useState<FourCorners>(DEFAULT_CORNERS);
  const [draggingCorner, setDraggingCorner] = useState<keyof FourCorners | null>(null);
  const [activeCorner, setActiveCorner] = useState<keyof FourCorners>('tl');
  const [busyMessage, setBusyMessage] = useState<string>('');
  const [ocrError, setOcrError] = useState<string>('');
  const [cornerHint, setCornerHint] = useState<string>('');
  const [aiFallbackNotice, setAiFallbackNotice] = useState<string>('');

  // Step 3 Results
  const [activeScanResultMethod, setActiveScanResultMethod] = useState<ScanMethod>('local-grid');
  const [isValidSheet, setIsValidSheet] = useState<boolean>(false);
  const [validationReason, setValidationReason] = useState<string>('');
  const [detectedSchoolName, setDetectedSchoolName] = useState<string>('');
  const [detectedEkskulName, setDetectedEkskulName] = useState<string>('');
  const [detectedPrintCode, setDetectedPrintCode] = useState<string>('');
  const [detectedClass, setDetectedClass] = useState<string>('');
  const [detectedMonth, setDetectedMonth] = useState<string>('');
  const [detectedBarcode, setDetectedBarcode] = useState<string>('');
  const [detectedDates, setDetectedDates] = useState<string[]>([]);
  const [dateToSessionMap, setDateToSessionMap] = useState<Record<string, string>>({});
  const [ocrRows, setOcrRows] = useState<DetectedOcrRow[]>([]);
  const [scannedEkskulId, setScannedEkskulId] = useState<string>(activeEkskul.id);
  const [scannedPeriodId, setScannedPeriodId] = useState<string>(activePeriod.id);
  const [rawImgVersion, setRawImgVersion] = useState(0);
  const [warpedHover, setWarpedHover] = useState<{
    px: number;
    py: number;
    width: number;
    height: number;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cornerStageRef = useRef<HTMLDivElement | null>(null);
  const rawImgObjRef = useRef<HTMLImageElement | null>(null);
  const cornerZoomCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const schoolMap = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);
  const ekskulMap = useMemo(
    () => new Map(extracurriculars.map((e) => [e.id, e])),
    [extracurriculars]
  );

  // All finalized sheets (prioritize current ekskul + period, but allow cross-ekskul barcode scan)
  const relevantFinalized = useMemo(() => {
    const exact = finalizedSheets.filter(
      (f) => f.ekskulId === activeEkskul.id && f.periodId === activePeriod.id
    );
    return exact.length > 0 ? exact : finalizedSheets;
  }, [finalizedSheets, activeEkskul.id, activePeriod.id]);

  // Latest first for Riwayat Cetak dropdown (all finalized sheets so decoded older/other-ekskul sheet can be selected)
  const allFinalizedDesc = useMemo(
    () => [...finalizedSheets].reverse(),
    [finalizedSheets]
  );

  const activeFinalizedSheet = useMemo(() => {
    if (finalizedSheets.length === 0) return undefined;
    return (
      finalizedSheets.find((f) => f.id === selectedFinalizedId) ??
      relevantFinalized[relevantFinalized.length - 1] ??
      finalizedSheets[finalizedSheets.length - 1]
    );
  }, [finalizedSheets, relevantFinalized, selectedFinalizedId]);

  const sheetMembersPool = useMemo(() => {
    const targetEkskulId = activeFinalizedSheet?.ekskulId ?? activeEkskul.id;
    const targetPeriodId = activeFinalizedSheet?.periodId ?? activePeriod.id;
    const matched = allMembers.filter(
      (m) => m.ekskulId === targetEkskulId && m.periodId === targetPeriodId
    );
    return matched.length > 0 ? matched : ekskulMembers;
  }, [activeFinalizedSheet, activeEkskul.id, activePeriod.id, allMembers, ekskulMembers]);

  const effectiveSessionsForStep3 = useMemo(() => {
    const matched = allSessions.filter(
      (s) => s.ekskulId === scannedEkskulId && s.periodId === scannedPeriodId
    );
    return matched.length > 0 ? matched : allEkskulSessions;
  }, [allSessions, scannedEkskulId, scannedPeriodId, allEkskulSessions]);

  const effectiveMembersForStep3 = useMemo(() => {
    const matched = allMembers.filter(
      (m) => m.ekskulId === scannedEkskulId && m.periodId === scannedPeriodId
    );
    return matched.length > 0 ? matched : ekskulMembers;
  }, [allMembers, scannedEkskulId, scannedPeriodId, ekskulMembers]);

  const availablePages: FinalizedSheetPageSnapshot[] = useMemo(() => {
    if (!activeFinalizedSheet) return [];
    if (activeFinalizedSheet.pagesSnapshot && activeFinalizedSheet.pagesSnapshot.length > 0) {
      return activeFinalizedSheet.pagesSnapshot;
    }
    return [buildFallbackPageSnapshot(activeFinalizedSheet, sheetMembersPool)];
  }, [activeFinalizedSheet, sheetMembersPool]);

  const activePageSnapshot = useMemo(() => {
    if (availablePages.length === 0) return undefined;
    return availablePages[selectedPageIdx] ?? availablePages[0];
  }, [availablePages, selectedPageIdx]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Kamera perangkat tidak tersedia pada browser ini. Gunakan opsi Unggah Foto.'
      );
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setCameraError(
        'Izin kamera ditolak atau kamera tidak terdeteksi. Anda tetap dapat mengunggah foto lembar absensi.'
      );
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setStep(1);
    setRawImageUrl('');
    setWarpedImageUrl('');
    setWarpedHover(null);
    setCorners(DEFAULT_CORNERS);
    setOcrError('');
    setCornerHint('');
    setAiFallbackNotice('');
    setBusyMessage('');
    setActiveCorner('tl');
    setScannedEkskulId(activeEkskul.id);
    setScannedPeriodId(activePeriod.id);
    // Otomatis load sesi cetak terakhir yang difinalisasi
    if (relevantFinalized.length > 0) {
      setSelectedFinalizedId(relevantFinalized[relevantFinalized.length - 1].id);
      setSelectedPageIdx(0);
    }
    if (finalizedSheets.length > 0 && inputMode === 'camera') {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || finalizedSheets.length === 0) return;
    if (step === 1 && inputMode === 'camera') {
      void startCamera();
    } else {
      stopCamera();
    }
  }, [inputMode, step, isOpen, finalizedSheets.length]);

  useEffect(() => {
    if (!rawImageUrl) {
      rawImgObjRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      rawImgObjRef.current = img;
      setRawImgVersion((v) => v + 1);
    };
    img.src = rawImageUrl;
  }, [rawImageUrl]);

  useEffect(() => {
    if (step !== 2) return;
    const canvas = cornerZoomCanvasRef.current;
    const img = rawImgObjRef.current;
    if (!canvas || !img || !img.naturalWidth || !img.naturalHeight) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const pt = corners[activeCorner];
    const cx = pt.x * img.naturalWidth;
    const cy = pt.y * img.naturalHeight;
    const cropRadius = Math.max(26, Math.min(img.naturalWidth, img.naturalHeight) * 0.045);
    const scale = size / (cropRadius * 2);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(scale, 0, 0, scale, size / 2 - cx * scale, size / 2 - cy * scale);
    ctx.drawImage(img, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const mid = size / 2;
    const gap = 8;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mid, 0);
    ctx.lineTo(mid, mid - gap);
    ctx.moveTo(mid, mid + gap);
    ctx.lineTo(mid, size);
    ctx.moveTo(0, mid);
    ctx.lineTo(mid - gap, mid);
    ctx.moveTo(mid + gap, mid);
    ctx.lineTo(size, mid);
    ctx.stroke();

    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mid, 0);
    ctx.lineTo(mid, mid - gap);
    ctx.moveTo(mid, mid + gap);
    ctx.lineTo(mid, size);
    ctx.moveTo(0, mid);
    ctx.lineTo(mid - gap, mid);
    ctx.moveTo(mid + gap, mid);
    ctx.lineTo(size, mid);
    ctx.stroke();

    ctx.strokeStyle = '#00E5FF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mid, mid, gap, 0, Math.PI * 2);
    ctx.stroke();
  }, [step, corners, activeCorner, rawImgVersion]);

  if (!isOpen) return null;

  const detectCornersInstantLocal = async (imgUrl: string) => {
    setBusyMessage('Mendeteksi 4 sudut kertas secara lokal...');
    setOcrError('');
    try {
      const { corners: detected, foundCount } = await detectCornersLocally(imgUrl);
      setCorners(detected);
      setCornerHint(
        foundCount >= 3
          ? `${foundCount}/4 tanda sudut terdeteksi otomatis. Klik foto atau seret sudut untuk memindahkan crosshair.`
          : 'Pilih sudut lalu klik langsung di atas foto untuk memindahkan crosshair ke 4 kotak hitam sudut.'
      );
    } catch {
      setCorners(DEFAULT_CORNERS);
      setCornerHint('Klik atau seret 4 titik sudut kertas secara manual lalu lanjutkan.');
    } finally {
      setBusyMessage('');
    }
  };

  const detectCornersWithAi = async (imgUrl: string) => {
    setBusyMessage('Mendeteksi 4 sudut menggunakan AI...');
    setOcrError('');
    try {
      const resp = await fetch('/api/ocr-corners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: imgUrl }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Gagal mendeteksi sudut dengan AI.');
      }
      const clamp01 = (v: number) => Math.max(0.01, Math.min(0.99, v / 1000));
      if (data.tl && data.tr && data.bl && data.br) {
        setCorners({
          tl: { x: clamp01(data.tl.x), y: clamp01(data.tl.y) },
          tr: { x: clamp01(data.tr.x), y: clamp01(data.tr.y) },
          bl: { x: clamp01(data.bl.x), y: clamp01(data.bl.y) },
          br: { x: clamp01(data.br.x), y: clamp01(data.br.y) },
        });
      }
      setCornerHint(
        data.isLikelyAttendanceSheet
          ? `Lembar terdeteksi AI: ${data.reason}.`
          : `Peringatan awal: ${data.reason}.`
      );
    } catch (err) {
      setCornerHint(
        err instanceof Error
          ? `Deteksi sudut AI tidak tersedia (${err.message}). Gunakan titik lokal atau geser manual.`
          : 'Silakan atur 4 sudut kertas secara manual.'
      );
    } finally {
      setBusyMessage('');
    }
  };

  const handleCaptureCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    setRawImageUrl(url);
    setStep(2);
    void detectCornersInstantLocal(url);
  };

  const handleUploadPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      if (!url) return;
      stopCamera();
      setRawImageUrl(url);
      setStep(2);
      void detectCornersInstantLocal(url);
    };
    reader.readAsDataURL(file);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cornerStageRef.current) return;
    const rect = cornerStageRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));

    // Jika klik dekat salah satu sudut, pilih sudut tersebut; jika jauh, pindahkan crosshair sudut aktif ke posisi klik
    let nearestKey: keyof FourCorners | null = null;
    let minDist = 0.045;
    (['tl', 'tr', 'bl', 'br'] as const).forEach((k) => {
      const dist = Math.hypot(corners[k].x - nx, corners[k].y - ny);
      if (dist < minDist) {
        minDist = dist;
        nearestKey = k;
      }
    });

    if (nearestKey) {
      setActiveCorner(nearestKey);
      setDraggingCorner(nearestKey);
    } else {
      setCorners((prev) => ({
        ...prev,
        [activeCorner]: { x: nx, y: ny },
      }));
      setDraggingCorner(activeCorner);
    }
  };

  const handleCornerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingCorner || !cornerStageRef.current) return;
    const rect = cornerStageRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setCorners((prev) => ({
      ...prev,
      [draggingCorner]: { x: nx, y: ny },
    }));
  };

  const nudgeActiveCorner = (dx: number, dy: number) => {
    setCorners((prev) => ({
      ...prev,
      [activeCorner]: {
        x: Math.max(0.01, Math.min(0.99, prev[activeCorner].x + dx)),
        y: Math.max(0.01, Math.min(0.99, prev[activeCorner].y + dy)),
      },
    }));
  };

  const runLocalGridAnalysis = async (params: {
    rectifiedUrl: string;
    sheet: FinalizedAttendanceSheet;
    page: FinalizedSheetPageSnapshot;
    ekskulObj?: Extracurricular;
    schoolObj?: School;
    barcodeMatch?: DecodedSheetMatch | null;
    overrideInsetMm?: number;
    fallbackReason?: string;
  }) => {
    const {
      rectifiedUrl,
      sheet,
      page,
      ekskulObj,
      schoolObj,
      barcodeMatch,
      overrideInsetMm,
      fallbackReason,
    } = params;

    const analysis = await analyzeWarpedSheetLocally({
      warpedImageUrl: rectifiedUrl,
      sheet,
      page,
      cornerMode,
      overrideInsetMm,
    });

    const autoMap: Record<string, string> = {};
    sheet.dateColumns.forEach((dc) => {
      if (dc.sessionId) {
        autoMap[dc.label] = dc.sessionId;
      }
    });

    const rows: DetectedOcrRow[] = analysis.rows.map((r) => {
      const marksByDate: Record<string, OcrDisplayMark> = {};
      const thumbsByDate: Record<string, string> = {};
      analysis.dateLabels.forEach((lbl) => {
        const c = r.cellsByDate[lbl];
        marksByDate[lbl] = c?.code ?? '';
        thumbsByDate[lbl] = c?.thumbUrl ?? '';
      });
      return {
        rowNo: r.rowNo,
        detectedName: r.memberName,
        matchedMemberId: r.memberId,
        marksByDate,
        thumbsByDate,
      };
    });

    const printCodeLabel = sheet.printCode ?? page.barcodeText;
    const barcodeSummary = barcodeMatch?.matched
      ? `${barcodeMatch.reason} • Otomatis terdeteksi Kelas ${page.classLabel}`
      : barcodeMatch?.reason || 'Memakai lembar pilihan manual';

    setActiveScanResultMethod('local-grid');
    setAiFallbackNotice(fallbackReason || '');
    setIsValidSheet(true);
    setValidationReason(
      `${barcodeSummary}. Mode Grid Cepat (${printCodeLabel}): ${rows.length} siswa & ${analysis.dateLabels.length} tanggal dipetakan (${analysis.detectedMarkedCount} sel bertinta).`
    );
    setScannedEkskulId(sheet.ekskulId);
    setScannedPeriodId(sheet.periodId);
    setDetectedSchoolName(schoolObj?.name || sheet.schoolName);
    setDetectedEkskulName(ekskulObj?.name || activeEkskul.name);
    setDetectedPrintCode(printCodeLabel);
    setDetectedClass(page.classLabel);
    setDetectedMonth(sheet.monthLabel);
    setDetectedBarcode(page.barcodeText);
    setDetectedDates(analysis.dateLabels);
    setDateToSessionMap(autoMap);
    setOcrRows(rows);
    setStep(3);
  };

  const handleWarpAndScan = async (forcedMethod?: ScanMethod) => {
    if (!rawImageUrl) return;
    const methodToUse = forcedMethod ?? scanMethod;
    setBusyMessage(
      methodToUse === 'local-grid'
        ? 'Meluruskan kertas, membaca barcode & memetakan sel grid...'
        : 'Meluruskan kertas, membaca barcode & menjalankan OCR AI...'
    );
    setOcrError('');
    setAiFallbackNotice('');

    try {
      const rectified = await warpPerspectiveImage(rawImageUrl, corners);
      setWarpedImageUrl(rectified);

      // 1. Decode barcode kiri & kanan secara lokal untuk identifikasi otomatis Sekolah, Ekskul, Versi Cetak, dan Kelas!
      const barcodeMatch = await detectAndDecodeSheetBarcodes({
        warpedImageUrl: rectified,
        candidateSheets: finalizedSheets,
        schools,
        extracurriculars,
        preferredSheetId: activeFinalizedSheet?.id,
        cornerMode,
      });

      const targetSheet =
        barcodeMatch && barcodeMatch.matched
          ? barcodeMatch.sheet
          : activeFinalizedSheet;

      if (!targetSheet) {
        throw new Error('Lembar terfinalisasi tidak ditemukan.');
      }

      const targetEkskul =
        ekskulMap.get(targetSheet.ekskulId) ?? activeEkskul;
      const targetSchool =
        (targetSheet.schoolId && schoolMap.get(targetSheet.schoolId)) ||
        schoolMap.get(targetEkskul.schoolId);

      const targetMembers = allMembers.filter(
        (m) => m.ekskulId === targetSheet.ekskulId && m.periodId === targetSheet.periodId
      );
      const targetSessions = allSessions.filter(
        (s) => s.ekskulId === targetSheet.ekskulId && s.periodId === targetSheet.periodId
      );
      const targetPages =
        targetSheet.pagesSnapshot && targetSheet.pagesSnapshot.length > 0
          ? targetSheet.pagesSnapshot
          : [buildFallbackPageSnapshot(targetSheet, targetMembers)];

      const targetPageIdx =
        barcodeMatch && barcodeMatch.matched
          ? Math.min(barcodeMatch.pageIndex, Math.max(0, targetPages.length - 1))
          : Math.min(selectedPageIdx, Math.max(0, targetPages.length - 1));
      const targetPage = targetPages[targetPageIdx] ?? targetPages[0];

      // Sinkronkan UI dropdown & ekskul aktif otomatis bila barcode mengenali lembar/kelas/ekskul lain
      if (barcodeMatch && barcodeMatch.matched) {
        setSelectedFinalizedId(targetSheet.id);
        setSelectedPageIdx(targetPageIdx);
        if (targetSheet.ekskulId !== activeEkskul.id) {
          onSelectEkskul?.(targetSheet.ekskulId);
        }
      }

      const overrideInsetMm =
        barcodeMatch &&
        barcodeMatch.matched &&
        (barcodeMatch.leftCrcOk || barcodeMatch.rightCrcOk)
          ? barcodeMatch.usedInsetMm
          : undefined;

      if (methodToUse === 'local-grid') {
        await runLocalGridAnalysis({
          rectifiedUrl: rectified,
          sheet: targetSheet,
          page: targetPage,
          ekskulObj: targetEkskul,
          schoolObj: targetSchool,
          barcodeMatch,
          overrideInsetMm,
        });
        return;
      }

      const pageRosterMembers = targetPage.rows
        .filter((r): r is Extract<typeof r, { type: 'member' }> => r.type === 'member')
        .map((r) => {
          const full = targetMembers.find((m) => m.id === r.memberId);
          return {
            id: r.memberId,
            name: r.memberName,
            className: full?.className ?? targetPage.classLabel,
          };
        });

      const expectedDates = targetSheet.dateColumns
        .filter((dc) => Boolean(dc.sessionId) || !dc.label.startsWith('Kolom Kosong'))
        .map((dc) => dc.label);

      const resp = await fetch('/api/ocr-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: rectified,
          context: {
            schoolName: targetSchool?.name || targetSheet.schoolName,
            ekskulName: targetEkskul.name,
            periodLabel: activePeriod.label,
            printCode: targetSheet.printCode,
            detectedBarcodeClass: barcodeMatch?.matched ? targetPage.classLabel : undefined,
            finalizedClasses: targetSheet.classLabels,
            finalizedBarcodes: targetSheet.barcodes,
            expectedMonth: targetSheet.monthLabel,
            expectedDateLabels:
              expectedDates.length > 0
                ? expectedDates
                : targetSessions.map((s) => formatShortPrintDate(s)),
            rosterMembers:
              barcodeMatch?.matched && pageRosterMembers.length > 0
                ? pageRosterMembers
                : [...targetMembers]
                    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
                    .map((m) => ({ id: m.id, name: m.name, className: m.className })),
          },
        }),
      });
      const data = await resp.json();

      if (!resp.ok) {
        if (resp.status === 503 || resp.status === 429) {
          await runLocalGridAnalysis({
            rectifiedUrl: rectified,
            sheet: targetSheet,
            page: targetPage,
            ekskulObj: targetEkskul,
            schoolObj: targetSchool,
            barcodeMatch,
            overrideInsetMm,
            fallbackReason:
              'Server AI sedang padat (503/429). Dialihkan otomatis ke Mode Grid Cepat (Lokal).',
          });
          return;
        }
        throw new Error(data?.error || 'Gagal menjalankan OCR lembar absensi.');
      }

      // Jika barcode belum sempat mengunci kelas, coba cocokkan detectedClass dari AI ke pagesSnapshot
      let resolvedSheet = targetSheet;
      let resolvedPage = targetPage;
      const aiDetectedClass = String(data.detectedClass ?? '').trim();
      if (!barcodeMatch?.matched && aiDetectedClass) {
        const aiNorm = normalizeClassToken(aiDetectedClass);
        const foundPageIdx = targetPages.findIndex((pg) => {
          const pgNorm = normalizeClassToken(pg.classLabel);
          return pgNorm === aiNorm || pgNorm.includes(aiNorm) || aiNorm.includes(pgNorm);
        });
        if (foundPageIdx >= 0) {
          resolvedPage = targetPages[foundPageIdx];
          setSelectedPageIdx(foundPageIdx);
        }
      }

      const dDates: string[] = Array.isArray(data.detectedDates) ? data.detectedDates : [];
      const finalClassLabel = barcodeMatch?.matched
        ? resolvedPage.classLabel
        : aiDetectedClass || resolvedPage.classLabel;

      const resolvedPageMemberIds = new Set(
        resolvedPage.rows
          .filter((r): r is Extract<typeof r, { type: 'member' }> => r.type === 'member')
          .map((r) => r.memberId)
      );
      const classMembers =
        resolvedPageMemberIds.size > 0
          ? targetMembers.filter((m) => resolvedPageMemberIds.has(m.id))
          : finalClassLabel
          ? targetMembers.filter(
              (m) =>
                normalizeClassToken(m.className) === normalizeClassToken(finalClassLabel) ||
                normalizeClassToken(m.className).includes(normalizeClassToken(finalClassLabel))
            )
          : targetMembers;
      const matchPool = classMembers.length > 0 ? classMembers : targetMembers;

      const autoMap: Record<string, string> = {};
      dDates.forEach((dStr) => {
        const normD = dStr.toLowerCase().replace(/\s+/g, '');
        const fromSheetCol = resolvedSheet.dateColumns.find(
          (dc) =>
            dc.sessionId &&
            (dc.label.toLowerCase().replace(/\s+/g, '') === normD ||
              normD.includes(dc.label.toLowerCase().replace(/\s+/g, '').slice(0, 6)))
        );
        if (fromSheetCol?.sessionId) {
          autoMap[dStr] = fromSheetCol.sessionId;
          return;
        }
        const found = targetSessions.find((s) => {
          const shortF = formatShortPrintDate(s).toLowerCase().replace(/\s+/g, '');
          const labelF = s.dateLabel.toLowerCase().replace(/\s+/g, '');
          return (
            shortF === normD ||
            labelF === normD ||
            normD.includes(shortF.slice(0, 6))
          );
        });
        if (found) autoMap[dStr] = found.id;
      });

      const rawRows: Array<{
        rowNo: number;
        genderGroup?: string;
        detectedName: string;
        marks: Array<{ dateLabel: string; rawText: string; code: string }>;
      }> = Array.isArray(data.detectedRows) ? data.detectedRows : [];

      const parsedRows: DetectedOcrRow[] = rawRows.map((r) => {
        const marksByDate: Record<string, OcrDisplayMark> = {};
        dDates.forEach((dl) => {
          marksByDate[dl] = '';
        });
        (r.marks ?? []).forEach((mk) => {
          marksByDate[mk.dateLabel] = normalizeMark(mk.code || mk.rawText || '');
        });
        return {
          rowNo: r.rowNo,
          genderGroup: r.genderGroup,
          detectedName: r.detectedName,
          matchedMemberId: findBestMemberMatch(r.detectedName, matchPool),
          marksByDate,
        };
      });

      setActiveScanResultMethod('ai-ocr');
      setIsValidSheet(Boolean(data.isValidSheet));
      setValidationReason(
        `${barcodeMatch?.matched ? `${barcodeMatch.reason}. ` : ''}${String(
          data.validationReason ?? ''
        )}${data.usedModel ? ` (Model: ${String(data.usedModel)})` : ''}`
      );
      setScannedEkskulId(resolvedSheet.ekskulId);
      setScannedPeriodId(resolvedSheet.periodId);
      setDetectedSchoolName(targetSchool?.name || resolvedSheet.schoolName);
      setDetectedEkskulName(targetEkskul.name);
      setDetectedPrintCode(resolvedSheet.printCode ?? resolvedPage.barcodeText);
      setDetectedClass(finalClassLabel);
      setDetectedMonth(String(data.detectedMonth || resolvedSheet.monthLabel || ''));
      setDetectedBarcode(
        String(data.detectedBarcodeText || resolvedPage.barcodeText || '')
      );
      setDetectedDates(dDates);
      setDateToSessionMap(autoMap);
      setOcrRows(parsedRows);
      setStep(3);
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses lembar.'
      );
    } finally {
      setBusyMessage('');
    }
  };

  const handleFillColumnAll = (dateLbl: string, mark: OcrDisplayMark) => {
    setOcrRows((prev) =>
      prev.map((r) => ({
        ...r,
        marksByDate: {
          ...r.marksByDate,
          [dateLbl]: mark,
        },
      }))
    );
  };

  const handleSaveOcrToDatabase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidSheet) {
      onNotify('Lembar dinyatakan tidak valid. Ulangi foto atau perbaiki sudut scan.');
      return;
    }

    let savedCells = 0;
    ocrRows.forEach((row) => {
      if (!row.matchedMemberId) return;
      detectedDates.forEach((dateLbl) => {
        const sessionId = dateToSessionMap[dateLbl];
        if (!sessionId) return;
        const code = toAttendanceCode(row.marksByDate[dateLbl] ?? '');
        if (code) {
          onSetAttendanceCode(row.matchedMemberId, sessionId, code);
          savedCells += 1;
        }
      });
    });

    onClose();
    onNotify(
      `Scan lembar kelas ${detectedClass || '-'} selesai: ${savedCells} sel absensi berhasil diperbarui.`
    );
  };

  const activeCornerPt = corners[activeCorner];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-modal-heading"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-gutter-md"
    >
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header Modal */}
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <h3
              id="scan-modal-heading"
              className="font-headline text-title-lg text-light-on-surface"
            >
              Scan Lembar Daftar Hadir — {activeEkskul.name}
            </h3>
            <p className="font-label text-label-sm text-light-on-surface-variant">
              Baca Barcode Otomatis (Sekolah, Ekskul, Versi Cetak &amp; Kelas) • Crosshair 4 Sudut • Koreksi Cepat H/S/I/X
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-md"
          >
            Tutup
          </button>
        </div>

        {/* Konten */}
        <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
          {/* GERBANG FINALISASI */}
          {finalizedSheets.length === 0 ? (
            <div className="p-gutter-lg rounded-md border border-warning/40 bg-warning-container/40 flex flex-col items-center text-center gap-gutter-md">
              <span
                className="material-symbols-outlined text-[40px] text-warning"
                aria-hidden="true"
              >
                lock
              </span>
              <div className="flex flex-col gap-1 max-w-lg">
                <h4 className="font-headline text-title-md text-light-on-surface">
                  Scan Belum Tersedia — Lembar Absensi Belum Difinalisasi
                </h4>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Untuk menjaga kecocokan baris nama, kolom tanggal, dan kode cetakan, pembina
                  wajib melakukan <strong>Finalisasi</strong> lembar absensi terlebih dahulu di menu
                  Cetak sebelum melakukan scan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPrintModal();
                }}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
              >
                Buka Cetak &amp; Finalisasi Lembar
              </button>
            </div>
          ) : (
            <>
              {/* Bar Riwayat Cetakan + Pratinjau Lembar */}
              {activeFinalizedSheet && (
                <div className="p-3 rounded-md border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                      <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                        Riwayat Cetakan (Otomatis dari Barcode):
                      </span>
                      <select
                        value={activeFinalizedSheet.id}
                        onChange={(e) => {
                          setSelectedFinalizedId(e.target.value);
                          setSelectedPageIdx(0);
                        }}
                        className="flex-1 min-w-[220px] rounded border border-light-outline-variant bg-white px-2.5 py-1 text-xs font-label"
                      >
                        {allFinalizedDesc.map((f, idx) => {
                          const fEkskul = ekskulMap.get(f.ekskulId);
                          return (
                            <option key={f.id} value={f.id}>
                              {idx === 0 ? '[Terbaru] ' : ''}
                              {f.printCode || f.barcodes[0] || f.id.slice(0, 8)} •{' '}
                              {fEkskul ? `${fEkskul.name} • ` : ''}
                              {formatPrintTimestamp(f.finalizedAt)} • Kelas{' '}
                              {f.classLabels.join(', ')} ({f.dateColumns.filter((d) => d.sessionId).length} sesi)
                            </option>
                          );
                        })}
                      </select>
                      {availablePages.length > 1 && (
                        <select
                          value={selectedPageIdx}
                          onChange={(e) => setSelectedPageIdx(Number(e.target.value))}
                          className="rounded border border-light-outline-variant bg-white px-2 py-1 text-xs font-label"
                        >
                          {availablePages.map((pg, idx) => (
                            <option key={`${pg.barcodeText}-${idx}`} value={idx}>
                              Hal {pg.pageInClass}/{pg.totalPagesInClass} — Kelas {pg.classLabel}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSheetPreview((v) => !v)}
                      className="px-2.5 py-1 rounded border border-light-outline-variant bg-white text-xs font-label text-light-primary hover:border-light-primary"
                    >
                      {showSheetPreview ? 'Sembunyikan Preview Lembar' : 'Tampilkan Preview Lembar'}
                    </button>
                  </div>

                  {showSheetPreview && activePageSnapshot && (
                    <div className="bg-white border border-light-outline-variant rounded p-2.5 flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-bold text-light-on-surface">
                            {activeFinalizedSheet.title}
                          </span>
                          <span className="text-light-on-surface-variant ml-2">
                            ({activeFinalizedSheet.monthLabel} • Kelas {activePageSnapshot.classLabel}
                            {activePageSnapshot.totalPagesInClass > 1
                              ? ` Hal ${activePageSnapshot.pageInClass}/${activePageSnapshot.totalPagesInClass}`
                              : ''}
                            )
                          </span>
                        </div>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant">
                          Kode: {activeFinalizedSheet.printCode ?? activePageSnapshot.barcodeText}
                        </span>
                      </div>
                      <div className="overflow-x-auto max-h-36">
                        <table className="w-full text-[11px] border-collapse border border-neutral-300">
                          <thead className="bg-neutral-100 sticky top-0">
                            <tr>
                              <th className="border border-neutral-300 px-1.5 py-0.5 w-7 text-center">
                                No
                              </th>
                              <th className="border border-neutral-300 px-2 py-0.5 text-left">
                                Nama Siswa
                              </th>
                              {activeFinalizedSheet.dateColumns.map((dc, idx) => (
                                <th
                                  key={idx}
                                  className="border border-neutral-300 px-1.5 py-0.5 text-center whitespace-nowrap"
                                >
                                  {dc.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {activePageSnapshot.rows.map((r, rIdx) =>
                              r.type === 'group' ? (
                                <tr key={`pgrp-${rIdx}`} className="bg-neutral-200 font-bold">
                                  <td
                                    colSpan={2 + activeFinalizedSheet.dateColumns.length}
                                    className="border border-neutral-300 px-2 py-0.5"
                                  >
                                    {r.label}
                                  </td>
                                </tr>
                              ) : (
                                <tr
                                  key={r.memberId}
                                  className={rIdx % 2 === 1 ? 'bg-[#F4F6F9]' : 'bg-white'}
                                >
                                  <td className="border border-neutral-300 px-1 text-center tabular-nums">
                                    {r.rowNo}
                                  </td>
                                  <td className="border border-neutral-300 px-2 whitespace-nowrap">
                                    {r.memberName}
                                  </td>
                                  {activeFinalizedSheet.dateColumns.map((_, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border border-neutral-300 px-1 text-center text-neutral-400"
                                    >
                                      ·
                                    </td>
                                  ))}
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Stepper */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 1, label: '1. Potret / Unggah' },
                  { id: 2, label: '2. Adjust 4 Sudut & Mode' },
                  { id: 3, label: '3. Konfirmasi & Simpan' },
                ].map((s) => (
                  <div
                    key={s.id}
                    className={`px-3 py-1.5 rounded border text-center font-label text-label-sm ${
                      step === s.id
                        ? 'bg-light-primary text-light-on-primary border-light-primary'
                        : step > s.id
                        ? 'bg-success-container text-on-success-container border-success/30'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                    }`}
                  >
                    {s.label}
                  </div>
                ))}
              </div>

              {ocrError && (
                <div className="p-gutter-sm rounded bg-light-error-container text-light-on-error-container font-body text-body-md flex flex-wrap items-center justify-between gap-2">
                  <span>{ocrError}</span>
                  {step === 2 && (
                    <button
                      type="button"
                      onClick={() => void handleWarpAndScan('local-grid')}
                      className="px-3 py-1 rounded bg-white text-light-primary border border-light-primary font-label text-label-sm shrink-0"
                    >
                      Gunakan Mode Grid Cepat (Tanpa AI)
                    </button>
                  )}
                </div>
              )}

              {/* TAHAP 1: KAMERA / UPLOAD */}
              {step === 1 && (
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="inline-flex p-0.5 rounded bg-light-surface-container border border-light-outline-variant">
                      <button
                        type="button"
                        onClick={() => setInputMode('camera')}
                        className={`px-3 py-1 rounded-sm font-label text-label-md ${
                          inputMode === 'camera'
                            ? 'bg-light-surface-container-lowest text-light-primary'
                            : 'text-light-on-surface-variant'
                        }`}
                      >
                        Kamera Perangkat
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode('upload')}
                        className={`px-3 py-1 rounded-sm font-label text-label-md ${
                          inputMode === 'upload'
                            ? 'bg-light-surface-container-lowest text-light-primary'
                            : 'text-light-on-surface-variant'
                        }`}
                      >
                        Unggah Foto
                      </button>
                    </div>
                  </div>

                  {inputMode === 'camera' ? (
                    <div className="flex flex-col gap-3">
                      <div className="relative bg-black rounded-md overflow-hidden aspect-[4/3] max-h-[380px] flex items-center justify-center">
                        <video
                          ref={videoRef}
                          playsInline
                          muted
                          className="w-full h-full object-contain"
                        />
                        {cameraActive && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-6 border-2 border-dashed border-white/70 rounded"
                          />
                        )}
                        {cameraError && (
                          <div className="absolute inset-0 bg-black/80 text-white p-6 flex flex-col items-center justify-center text-center gap-3">
                            <p className="font-body text-body-md">{cameraError}</p>
                            <button
                              type="button"
                              onClick={() => setInputMode('upload')}
                              className="px-4 py-2 rounded bg-white text-black font-label text-label-md"
                            >
                              Beralih ke Unggah Foto
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-center gap-2">
                        <button
                          type="button"
                          onClick={handleCaptureCamera}
                          disabled={!cameraActive}
                          className="px-5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 font-label text-label-lg"
                        >
                          Potret Lembar Absensi
                        </button>
                        <button
                          type="button"
                          onClick={() => void startCamera()}
                          className="px-3 py-2 rounded border border-light-outline-variant font-label text-label-md"
                        >
                          Muat Ulang Kamera
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="border-2 border-dashed border-light-outline-variant hover:border-light-primary rounded-md p-10 flex flex-col items-center justify-center gap-2 cursor-pointer bg-light-surface-container-low transition-colors">
                      <span
                        className="material-symbols-outlined text-[36px] text-light-primary"
                        aria-hidden="true"
                      >
                        add_a_photo
                      </span>
                      <span className="font-headline text-title-md text-light-on-surface">
                        Pilih atau Seret Foto Daftar Hadir
                      </span>
                      <span className="font-body text-body-md text-light-on-surface-variant">
                        Format JPG / PNG / WebP hasil foto kertas daftar hadir yang telah difinalisasi
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadPhoto}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* TAHAP 2: ADJUST 4 SUDUT DENGAN CROSSHAIR LANGSUNG DI ATAS FOTO (TANPA PANEL ZOOM SAMPING) */}
              {step === 2 && rawImageUrl && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-body text-xs text-light-on-surface-variant">
                      {cornerHint ||
                        'Klik sudut atau klik titik di atas foto untuk memindahkan crosshair ke keempat tanda kotak sudut hitam.'}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(busyMessage)}
                        onClick={() => void detectCornersInstantLocal(rawImageUrl)}
                        className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm hover:border-light-primary"
                      >
                        Deteksi Sudut (Lokal)
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyMessage)}
                        onClick={() => void detectCornersWithAi(rawImageUrl)}
                        className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm hover:border-light-primary"
                      >
                        Deteksi AI
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyMessage)}
                        onClick={() => setCorners(DEFAULT_CORNERS)}
                        className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  {/* Kanvas Foto Penuh + Crosshair Interaktif */}
                  <div
                    ref={cornerStageRef}
                    onPointerDown={handleStagePointerDown}
                    onPointerMove={handleCornerPointerMove}
                    onPointerUp={() => setDraggingCorner(null)}
                    onPointerLeave={() => setDraggingCorner(null)}
                    className="relative w-full max-w-3xl mx-auto bg-black rounded overflow-hidden select-none touch-none cursor-crosshair"
                  >
                    <img
                      src={rawImageUrl}
                      alt="Pratinjau foto lembar absensi"
                      className="w-full h-auto block pointer-events-none"
                    />
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <polygon
                        points={`${corners.tl.x * 100},${corners.tl.y * 100} ${
                          corners.tr.x * 100
                        },${corners.tr.y * 100} ${corners.br.x * 100},${
                          corners.br.y * 100
                        } ${corners.bl.x * 100},${corners.bl.y * 100}`}
                        fill="rgba(15, 76, 92, 0.12)"
                        stroke="#00E5FF"
                        strokeWidth="0.45"
                      />
                      {/* Crosshair (+) penuh pada sudut yang sedang dipilih/diklik */}
                      <line
                        x1={activeCornerPt.x * 100}
                        y1="0"
                        x2={activeCornerPt.x * 100}
                        y2="100"
                        stroke="#EF4444"
                        strokeWidth="0.32"
                        strokeDasharray="1.4 1.2"
                      />
                      <line
                        x1="0"
                        y1={activeCornerPt.y * 100}
                        x2="100"
                        y2={activeCornerPt.y * 100}
                        stroke="#EF4444"
                        strokeWidth="0.32"
                        strokeDasharray="1.4 1.2"
                      />
                    </svg>
                    {(
                      [
                        ['tl', 'Kiri Atas'],
                        ['tr', 'Kanan Atas'],
                        ['bl', 'Kiri Bawah'],
                        ['br', 'Kanan Bawah'],
                      ] as const
                    ).map(([key, title]) => {
                      const isActive = activeCorner === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          title={title}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            setActiveCorner(key);
                            setDraggingCorner(key);
                          }}
                          style={{
                            left: `${corners[key].x * 100}%`,
                            top: `${corners[key].y * 100}%`,
                          }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 cursor-move flex items-center justify-center bg-transparent"
                        >
                          {/* Open-center crosshair reticle so exact corner mark remains visible */}
                          <span
                            className={`relative w-6 h-6 rounded-full border-2 shadow-sm flex items-center justify-center ${
                              isActive
                                ? 'border-red-500 ring-2 ring-cyan-300 bg-transparent'
                                : 'border-cyan-400 bg-transparent'
                            }`}
                          >
                            <span
                              className={`absolute w-3.5 h-[1.5px] ${
                                isActive ? 'bg-red-500' : 'bg-cyan-300'
                              }`}
                            />
                            <span
                              className={`absolute h-3.5 w-[1.5px] ${
                                isActive ? 'bg-red-500' : 'bg-cyan-300'
                              }`}
                            />
                          </span>
                          <span
                            className={`absolute -top-4 px-1 rounded text-[9px] font-bold leading-tight text-white shadow ${
                              isActive ? 'bg-red-600' : 'bg-slate-800/90'
                            }`}
                          >
                            {key.toUpperCase()}
                          </span>
                        </button>
                      );
                    })}

                    {/* Zoom Crosshair Mengambang di Sekitar Sudut yang Diklik */}
                    <div
                      aria-hidden="true"
                      style={{
                        left:
                          activeCornerPt.x < 0.5
                            ? `clamp(8px, calc(${activeCornerPt.x * 100}% + 22px), calc(100% - 140px))`
                            : `clamp(8px, calc(${activeCornerPt.x * 100}% - 154px), calc(100% - 140px))`,
                        top:
                          activeCornerPt.y < 0.5
                            ? `clamp(8px, calc(${activeCornerPt.y * 100}% + 22px), calc(100% - 140px))`
                            : `clamp(8px, calc(${activeCornerPt.y * 100}% - 154px), calc(100% - 140px))`,
                      }}
                      className="pointer-events-none absolute z-20 w-[132px] h-[132px] rounded-full border-2 border-cyan-300 ring-2 ring-red-500/80 shadow-2xl overflow-hidden bg-slate-900"
                    >
                      <canvas
                        ref={cornerZoomCanvasRef}
                        width={144}
                        height={144}
                        className="w-full h-full block"
                      />
                      <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-white whitespace-nowrap">
                        {activeCorner.toUpperCase()} • Zoom
                      </span>
                    </div>
                  </div>

                  {/* Kontrol Sudut Aktif + Metode Scan + Tombol Proses */}
                  <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-3 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-label text-label-sm text-light-on-surface-variant mr-1">
                          Sudut Aktif:
                        </span>
                        {(
                          [
                            ['tl', 'Kiri Atas (TL)'],
                            ['tr', 'Kanan Atas (TR)'],
                            ['bl', 'Kiri Bawah (BL)'],
                            ['br', 'Kanan Bawah (BR)'],
                          ] as const
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setActiveCorner(k)}
                            className={`px-2 py-1 rounded text-xs font-label border ${
                              activeCorner === k
                                ? 'bg-red-600 text-white border-red-600'
                                : 'bg-white text-light-on-surface-variant border-light-outline-variant hover:border-light-primary'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="font-label text-[11px] text-light-on-surface-variant mr-1">
                          Geser Halus:
                        </span>
                        <button
                          type="button"
                          onClick={() => nudgeActiveCorner(-0.003, 0)}
                          className="w-7 h-7 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container text-xs font-bold"
                          title="Geser kiri"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgeActiveCorner(0, -0.003)}
                          className="w-7 h-7 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container text-xs font-bold"
                          title="Geser atas"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgeActiveCorner(0, 0.003)}
                          className="w-7 h-7 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container text-xs font-bold"
                          title="Geser bawah"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => nudgeActiveCorner(0.003, 0)}
                          className="w-7 h-7 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container text-xs font-bold"
                          title="Geser kanan"
                        >
                          →
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch pt-2 border-t border-light-outline-variant">
                      <div className="md:col-span-5 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setScanMethod('local-grid')}
                          className={`p-2 rounded border text-left transition-colors ${
                            scanMethod === 'local-grid'
                              ? 'border-light-primary bg-light-primary-fixed/30'
                              : 'border-light-outline-variant bg-white'
                          }`}
                        >
                          <div className="font-label text-label-sm text-light-on-surface flex items-center justify-between">
                            <span>Grid Cepat</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-success-container text-on-success-container">
                              Instan
                            </span>
                          </div>
                          <p className="font-body text-[11px] text-light-on-surface-variant mt-0.5">
                            Baca barcode + kotak centang/silang lokal.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setScanMethod('ai-ocr')}
                          className={`p-2 rounded border text-left transition-colors ${
                            scanMethod === 'ai-ocr'
                              ? 'border-light-primary bg-light-primary-fixed/30'
                              : 'border-light-outline-variant bg-white'
                          }`}
                        >
                          <div className="font-label text-label-sm text-light-on-surface">
                            OCR AI Gemini
                          </div>
                          <p className="font-body text-[11px] text-light-on-surface-variant mt-0.5">
                            Otomatis fallback ke Grid Cepat jika 503.
                          </p>
                        </button>
                      </div>

                      <div className="md:col-span-3 flex flex-col justify-center gap-1">
                        <span className="font-label text-[11px] text-light-on-surface-variant">
                          Acuan 4 Sudut:
                        </span>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => setCornerMode('marks')}
                            className={`px-2 py-1.5 rounded border text-[11px] font-label ${
                              cornerMode === 'marks'
                                ? 'bg-light-primary text-light-on-primary border-light-primary'
                                : 'bg-white border-light-outline-variant'
                            }`}
                          >
                            Kotak OCR
                          </button>
                          <button
                            type="button"
                            onClick={() => setCornerMode('paper')}
                            className={`px-2 py-1.5 rounded border text-[11px] font-label ${
                              cornerMode === 'paper'
                                ? 'bg-light-primary text-light-on-primary border-light-primary'
                                : 'bg-white border-light-outline-variant'
                            }`}
                          >
                            Tepi Kertas
                          </button>
                        </div>
                      </div>

                      <div className="md:col-span-4 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={Boolean(busyMessage)}
                          onClick={() => setStep(1)}
                          className="px-3 py-2 rounded border border-light-outline-variant bg-white font-label text-label-sm shrink-0"
                        >
                          ← Ulangi
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyMessage)}
                          onClick={() => void handleWarpAndScan()}
                          className="flex-1 py-2 px-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-label-md"
                        >
                          {busyMessage ||
                            (scanMethod === 'local-grid'
                              ? 'Luruskan & Baca Grid Cepat →'
                              : 'Luruskan & Jalankan OCR AI →')}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAHAP 3: HASIL DETEKSI & KOREKSI H/S/I/X */}
              {step === 3 && (
                <form onSubmit={handleSaveOcrToDatabase} className="flex flex-col gap-gutter-md">
                  {aiFallbackNotice && (
                    <div className="p-gutter-sm rounded bg-warning-container/60 border border-warning/40 text-on-warning-container font-body text-xs">
                      {aiFallbackNotice}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-md">
                    {warpedImageUrl && (
                      <div className="md:col-span-4 border border-light-outline-variant rounded bg-light-surface-container-low p-2 flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-label text-label-sm text-light-on-surface-variant">
                            Hasil Pelurusan Lembar
                          </span>
                          <span className="font-label text-[10px] text-light-primary">
                            Arahkan kursor untuk zoom
                          </span>
                        </div>
                        <div
                          className="relative w-full cursor-zoom-in"
                          onMouseMove={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            if (!rect.width || !rect.height) return;
                            setWarpedHover({
                              px: e.clientX - rect.left,
                              py: e.clientY - rect.top,
                              width: rect.width,
                              height: rect.height,
                            });
                          }}
                          onMouseLeave={() => setWarpedHover(null)}
                        >
                          <img
                            src={warpedImageUrl}
                            alt="Hasil lembar lurus"
                            className="w-full h-auto rounded border border-light-outline-variant block select-none"
                          />
                          {warpedHover && (
                            <div
                              aria-hidden="true"
                              style={{
                                left: `${warpedHover.px}px`,
                                top: `${warpedHover.py}px`,
                                width: '168px',
                                height: '168px',
                                backgroundImage: `url(${warpedImageUrl})`,
                                backgroundRepeat: 'no-repeat',
                                backgroundColor: '#ffffff',
                                backgroundSize: `${warpedHover.width * 3.2}px ${
                                  warpedHover.height * 3.2
                                }px`,
                                backgroundPosition: `${84 - warpedHover.px * 3.2}px ${
                                  84 - warpedHover.py * 3.2
                                }px`,
                              }}
                              className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-light-primary ring-2 ring-white shadow-2xl"
                            />
                          )}
                        </div>
                      </div>
                    )}

                    <div
                      className={`${
                        warpedImageUrl ? 'md:col-span-8' : 'md:col-span-12'
                      } flex flex-col gap-gutter-sm`}
                    >
                      <div
                        className={`p-gutter-sm rounded border ${
                          isValidSheet
                            ? 'bg-success-container/50 border-success/40 text-on-success-container'
                            : 'bg-light-error-container border-light-error/40 text-light-on-error-container'
                        }`}
                      >
                        <div className="font-label text-label-md">
                          {isValidSheet
                            ? 'Lembar Terdeteksi Valid'
                            : 'Lembar Tidak Valid / Tidak Sesuai'}
                        </div>
                        <p className="font-body text-xs mt-0.5">{validationReason}</p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <div className="p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            Sekolah
                          </span>
                          <span className="font-label text-label-md text-light-on-surface">
                            {detectedSchoolName || '-'}
                          </span>
                        </div>
                        <div className="p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            Ekstrakurikuler
                          </span>
                          <span className="font-label text-label-md text-light-on-surface">
                            {detectedEkskulName || activeEkskul.name}
                          </span>
                        </div>
                        <div className="p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            Versi Cetak
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface">
                            {detectedPrintCode || '-'}
                          </span>
                        </div>
                        <div className="p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            Kelas
                          </span>
                          <span className="font-label text-label-md text-light-on-surface">
                            {detectedClass || '-'}
                          </span>
                        </div>
                        <div className="p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            Bulan
                          </span>
                          <span className="font-label text-label-md text-light-on-surface">
                            {detectedMonth || '-'}
                          </span>
                        </div>
                        <div className="p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                          <span className="font-label text-label-sm text-light-on-surface-variant block">
                            Kode Barcode
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface">
                            {detectedBarcode || '-'}
                          </span>
                        </div>
                      </div>

                      {/* Mapping Kolom Tanggal Terdeteksi -> Sesi Aplikasi */}
                      {detectedDates.length > 0 && (
                        <div className="p-2.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2">
                          <span className="font-label text-label-sm text-light-on-surface-variant">
                            Pemetaan Kolom Tanggal ({detectedDates.length} kolom):
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {detectedDates.map((dStr) => (
                              <div key={dStr} className="flex items-center gap-2">
                                <span className="font-mono text-xs px-2 py-1 rounded bg-white border border-light-outline-variant shrink-0">
                                  {dStr}
                                </span>
                                <select
                                  value={dateToSessionMap[dStr] ?? ''}
                                  onChange={(e) =>
                                    setDateToSessionMap((prev) => ({
                                      ...prev,
                                      [dStr]: e.target.value,
                                    }))
                                  }
                                  className="flex-1 rounded border border-light-outline-variant bg-white px-2 py-1 text-xs font-body"
                                >
                                  <option value="">-- Abaikan kolom --</option>
                                  {effectiveSessionsForStep3.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {formatShortPrintDate(s)} ({s.dateLabel})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Tabel Hasil Deteksi Baris Nama & Keterangan H/S/I/X */}
                  <div className="border border-light-outline-variant rounded overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                        <tr>
                          <th className="px-2 py-1.5 w-8">No</th>
                          <th className="px-2 py-1.5">Nama Siswa</th>
                          {activeScanResultMethod === 'ai-ocr' && (
                            <th className="px-2 py-1.5">Cocokkan Roster</th>
                          )}
                          {detectedDates.map((dStr) => (
                            <th key={dStr} className="px-2 py-1.5 text-center whitespace-nowrap">
                              <div className="flex flex-col items-center gap-1">
                                <span>{dStr}</span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleFillColumnAll(dStr, 'H')}
                                    className="px-1.5 py-0.5 rounded bg-success-container text-on-success-container text-[10px] font-label"
                                    title="Tandai semua siswa Hadir (H) di tanggal ini"
                                  >
                                    Semua H
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleFillColumnAll(dStr, '')}
                                    className="px-1.5 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant text-[10px] font-label"
                                    title="Kosongkan tanggal ini"
                                  >
                                    Kosong
                                  </button>
                                </div>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant">
                        {ocrRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={3 + detectedDates.length}
                              className="px-4 py-6 text-center text-light-on-surface-variant"
                            >
                              Tidak ada baris siswa yang terbaca dari gambar.
                            </td>
                          </tr>
                        ) : (
                          ocrRows.map((row, idx) => (
                            <tr key={`${row.rowNo}-${idx}`}>
                              <td className="px-2 py-1.5 tabular-nums">{row.rowNo}</td>
                              <td className="px-2 py-1.5 font-medium">{row.detectedName}</td>
                              {activeScanResultMethod === 'ai-ocr' && (
                                <td className="px-2 py-1.5">
                                  <select
                                    value={row.matchedMemberId}
                                    onChange={(e) =>
                                      setOcrRows((prev) =>
                                        prev.map((r, rIdx) =>
                                          rIdx === idx
                                            ? { ...r, matchedMemberId: e.target.value }
                                            : r
                                        )
                                      )
                                    }
                                    className="rounded border border-light-outline-variant bg-white px-1.5 py-0.5 text-xs max-w-[190px]"
                                  >
                                    <option value="">-- Tidak dicocokkan --</option>
                                    {effectiveMembersForStep3.map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.name} ({m.className})
                                      </option>
                                    ))}
                                  </select>
                                </td>
                              )}
                              {detectedDates.map((dStr) => {
                                const current = row.marksByDate[dStr] ?? '';
                                const thumb = row.thumbsByDate?.[dStr];
                                return (
                                  <td key={dStr} className="px-1.5 py-1 text-center">
                                    <div className="inline-flex flex-col items-center gap-1">
                                      {thumb && (
                                        <img
                                          src={thumb}
                                          alt={`Sel ${row.detectedName} ${dStr}`}
                                          className="w-11 h-7 object-contain border border-light-outline-variant rounded-sm bg-white"
                                        />
                                      )}
                                      <div className="inline-flex gap-0.5">
                                        {(['H', 'S', 'I', 'X'] as const).map((mk) => (
                                          <button
                                            key={mk}
                                            type="button"
                                            onClick={() =>
                                              setOcrRows((prev) =>
                                                prev.map((r, rIdx) =>
                                                  rIdx === idx
                                                    ? {
                                                        ...r,
                                                        marksByDate: {
                                                          ...r.marksByDate,
                                                          [dStr]: current === mk ? '' : mk,
                                                        },
                                                      }
                                                    : r
                                                )
                                              )
                                            }
                                            className={`w-5 h-5 rounded font-label text-[11px] ${
                                              current === mk
                                                ? mk === 'H'
                                                  ? 'bg-success-container text-on-success-container font-bold'
                                                  : mk === 'X'
                                                  ? 'bg-light-error-container text-light-on-error-container font-bold'
                                                  : 'bg-warning-container text-on-warning-container font-bold'
                                                : 'bg-light-surface-container text-light-on-surface-variant'
                                            }`}
                                          >
                                            {mk}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                    >
                      ← Sesuaikan Sudut Ulang
                    </button>
                    <button
                      type="submit"
                      disabled={!isValidSheet || ocrRows.length === 0}
                      className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 font-label text-label-md"
                    >
                      Konfirmasi &amp; Simpan Absensi
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
