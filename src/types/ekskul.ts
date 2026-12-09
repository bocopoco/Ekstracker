export type NavRoute =
  | 'dashboard'
  | 'sekolah'
  | 'ekstrakurikuler'
  | 'kalender'
  | 'program-kerja'
  | 'anggota'
  | 'absensi-log'
  | 'penilaian'
  | 'dokumentasi'
  | 'keuangan-prestasi'
  | 'generator-laporan'
  | 'arsip'
  | 'pengaturan';

export type AttendanceCode = 'H' | 'S' | 'I' | 'A';
export type ProkerStatus = 'none' | 'scheduled' | 'done';

export type ProkerMonthKey =
  | 'Jul'
  | 'Agu'
  | 'Sep'
  | 'Okt'
  | 'Nov'
  | 'Des'
  | 'Jan'
  | 'Feb'
  | 'Mar'
  | 'Apr'
  | 'Mei'
  | 'Jun';

export interface AcademicPeriod {
  id: string;
  schoolYear: string; // e.g. '2026/2027'
  label: string; // e.g. '2026/2027'
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface PembinaProfile {
  name: string;
  role: string;
  nip?: string;
  email?: string;
}

export interface School {
  id: string;
  name: string;
  shortName: string;
  level: 'SD/MI' | 'SMP/MTs' | 'SMA/MA' | 'SMK';
  npsn: string;
  address: string;
  city: string;
  province: string;
  district: string;
  email?: string;
  website?: string;
  phone?: string;
  principalName: string;
  principalNip?: string;
  wakaName: string;
  status: 'Aktif' | 'Arsip';
}

export interface Extracurricular {
  id: string;
  schoolId: string;
  name: string;
  category: 'Wajib' | 'Pilihan';
  field: string; // Kepanduan, Seni Vokal, Olahraga, etc.
  coachName: string;
  fieldCoachName: string;
  scheduleDay: string;
  scheduleTime: string; // e.g. '15.00 - 17.00'
  location: string;
  memberCount: number;
  attendanceRate: number;
  status: 'Aktif' | 'Arsip';
  description?: string;
  featuredOnDashboard?: boolean;
}

export interface Member {
  id: string;
  ekskulId: string;
  periodId: string;
  name: string;
  className: string;
  gender: 'L' | 'P';
  nis: string;
  phone?: string;
  orgRole?: string; // e.g. 'Pemimpin Regu', 'Anggota'
  tier?: string; // e.g. 'Ramu', 'Rakit'
  status: 'Aktif' | 'Nonaktif';
  notes?: string;
  customFields?: Record<string, string>;
  attendance: Record<string, AttendanceCode>; // key: sessionId
  predicate: 'Sangat Baik' | 'Baik' | 'Cukup' | 'Perlu Bimbingan';
  achievementNote: string;
}

export interface MemberColumnConfig {
  id: string;
  label: string;
  visible: boolean;
  isCustom: boolean;
  customKey?: string;
}

export interface TrainingSession {
  id: string;
  ekskulId: string;
  periodId: string;
  monthKey: string; // e.g. '2026-11'
  dateLabel: string; // e.g. '28 Nov'
  fullDateLabel: string; // e.g. '28 November 2026'
  isActive?: boolean;
  includedInSheet?: boolean;
  material: string;
  goal?: string;
  method: string;
  notes: string;
  obstacle?: string;
  followUp?: string;
  docUrls: string[];
  status: 'Tercatat' | 'Terjadwal';
  presentOverride?: number;
  prokerId?: string;
  prokerTitle?: string;
}

export interface WorkProgramItem {
  id: string;
  ekskulId: string;
  periodId: string;
  title: string;
  target: string;
  pic: string;
  notes?: string;
  months: Record<ProkerMonthKey, ProkerStatus>;
}

export interface AssessmentAspect {
  id: string;
  ekskulId: string;
  periodId: string;
  name: string;
  type: 'Otomatis' | 'Satu Sesi' | 'Berkala';
  weight: number; // percentage e.g. 30
  maxScale: number; // e.g. 100
  target: string;
  dateLabel?: string;
}

export interface AssessmentScore {
  memberId: string;
  aspectId: string;
  score: number | null; // null means not yet graded (distinct from 0)
  history?: { date: string; value: number }[];
}

export interface FinancialTransaction {
  id: string;
  ekskulId: string;
  periodId: string;
  date: string;
  type: 'Pemasukan' | 'Pengeluaran';
  description: string;
  sourceOrCategory: string;
  volume: number;
  unit: string;
  unitPrice: number;
  receiptNote?: string;
}

export interface Achievement {
  id: string;
  ekskulId: string;
  periodId: string;
  title: string;
  level: 'Sekolah' | 'Kecamatan' | 'Kabupaten' | 'Provinsi' | 'Nasional';
  date: string;
  organizer: string;
  participants: string;
  result: string;
  certificateNo?: string;
}

export interface UpcomingSession {
  id: string;
  ekskulId: string;
  periodId: string;
  dateTimeLabel: string;
  dayName: string;
  startTime: string;
  statusLabel: string;
  title: string;
  location: string;
}

export interface DeadlineProker {
  id: string;
  ekskulId: string;
  periodId: string;
  tag: string;
  monthLabel: string;
  title: string;
  summary: string;
  isUrgent?: boolean;
}

export type ReportChapterId =
  | 'awal'
  | 'bab1'
  | 'bab2'
  | 'bab3'
  | 'bab4'
  | 'lampiran';

export interface ReportMonthlyRow {
  month: string;
  meetings: number;
  topic: string;
  avgAttendance: string;
}

export interface ReportDraft {
  id: string;
  ekskulId: string;
  periodId: string;
  templateTitle: string;
  paperSize: 'A4' | 'F4';
  status: 'Draft' | 'Siap Cetak';
  pendingSummary: string;
  cityDateLabel: string;
  hideEmptyAchievements?: boolean;
  narratives: {
    kataPengantar: string;
    pendahuluan: string;
    dasarPelaksanaan: string;
    tujuan: string;
    sasaranManfaat: string;
    hambatanSolusi: string;
    evaluasiTindakLanjut: string;
    kesimpulanSaran: string;
  };
  monthlyRows: ReportMonthlyRow[];
  chapterStatuses: Record<ReportChapterId, 'Otomatis' | 'Lengkap' | 'Perlu Narasi' | 'Terhubung'>;
}

export interface ArchivedDocument {
  id: string;
  periodId: string;
  title: string;
  ekskulName: string;
  schoolName: string;
  period: string;
  type: 'PDF' | 'DOCX' | 'XLSX';
  updatedAt: string;
  status: 'Final' | 'Draft';
  snapshotHtml?: string;
}

export interface SheetSignatory {
  role: string;
  name: string;
  nip?: string;
}

export type FinalizedSheetRowSnapshot =
  | { type: 'group'; label: string }
  | { type: 'member'; rowNo: number; memberId: string; memberName: string };

export interface FinalizedSheetPageSnapshot {
  barcodeText: string;
  classLabel: string;
  pageInClass: number;
  totalPagesInClass: number;
  isFirstPageOfClass: boolean;
  isLastPageOfClass: boolean;
  leftBits?: number;
  rightBits?: number;
  rows: FinalizedSheetRowSnapshot[];
}

export interface FinalizedAttendanceSheet {
  id: string;
  printCode?: string;
  ekskulId: string;
  schoolId?: string;
  periodId: string;
  finalizedAt: string;
  title: string;
  schoolName: string;
  yearLabel: string;
  monthLabel: string;
  paperSize: 'A4' | 'F4';
  orientation: 'Portrait' | 'Landscape';
  classLabels: string[];
  sessionIds: string[];
  dateColumns: Array<{ sessionId?: string; label: string }>;
  barcodes: string[];
  memberIds: string[];
  showClassCol?: boolean;
  includeNotesCol?: boolean;
  extraBlankCols?: number;
  showLeftBarcode?: boolean;
  showRightBarcode?: boolean;
  showCornerMarks?: boolean;
  splitByClass?: boolean;
  groupByGender?: boolean;
  signatories?: SheetSignatory[];
  pagesSnapshot?: FinalizedSheetPageSnapshot[];
}

