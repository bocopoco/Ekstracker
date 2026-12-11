import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  checkWorkspaceExists,
  fetchWorkspaceBundleOnce,
  mergeWorkspaceBundles,
  subscribeWorkspaceFromFirestore,
  syncWorkspaceChanges,
  uploadBundleToFirestore,
  type SyncMetaCache,
  type WorkspaceBundle,
} from './utils/firestoreSync';
import { AbsensiLogView } from './components/AbsensiLogView';
import { DashboardView } from './components/DashboardView';
import { GeneratorLaporanView } from './components/GeneratorLaporanView';
import {
  DokumentasiView,
  KeuanganPrestasiView,
} from './components/KeuanganPrestasiView';
import { Layout, type CloudSyncStatus, type LayoutAuthUser } from './components/Layout';
import { PenilaianView } from './components/PenilaianView';
import { ProgramKerjaView } from './components/ProgramKerjaView';
import {
  ArsipView,
  DaftarAnggotaView,
  DEFAULT_MEMBER_COLUMNS,
  KalenderView,
  PengaturanView,
  SekolahSayaView,
  SemuaEkskulView,
} from './components/WorkspaceSubViews';
import {
  DEADLINE_PROKERS,
  EXTRACURRICULARS,
  INITIAL_ACHIEVEMENTS,
  INITIAL_ARCHIVES,
  INITIAL_ASPECTS,
  INITIAL_MEMBERS,
  INITIAL_PERIODS,
  INITIAL_PROFILE,
  INITIAL_PROKER,
  INITIAL_REPORTS,
  INITIAL_SCORES,
  INITIAL_SESSIONS,
  INITIAL_TRANSACTIONS,
  SCHOOLS,
  UPCOMING_SESSIONS,
} from './data/seedData';
import type {
  AcademicPeriod,
  Achievement,
  ArchivedDocument,
  AssessmentAspect,
  AssessmentScore,
  AttendanceCode,
  DeadlineProker,
  Extracurricular,
  FinalizedAttendanceSheet,
  FinancialTransaction,
  Member,
  MemberColumnConfig,
  NavRoute,
  PembinaProfile,
  ProkerMonthKey,
  ProkerStatus,
  ReportDraft,
  School,
  SheetSignatory,
  TrainingSession,
  UpcomingSession,
  WorkProgramItem,
} from './types/ekskul';

const PAGE_TITLES: Record<NavRoute, string> = {
  dashboard: 'Dashboard Utama Pembina',
  sekolah: 'Sekolah Saya',
  ekstrakurikuler: 'Semua Ekstrakurikuler',
  kalender: 'Kalender Kegiatan',
  'program-kerja': 'Program Kerja (Timeline)',
  anggota: 'Daftar Anggota',
  'absensi-log': 'Absensi & Log Latihan',
  penilaian: 'Penilaian & Capaian',
  dokumentasi: 'Dokumentasi Kegiatan',
  'keuangan-prestasi': 'Keuangan & Prestasi',
  'generator-laporan': 'Generator Laporan & Preview',
  arsip: 'Arsip Dokumen',
  pengaturan: 'Pengaturan & Backup',
};

const STORAGE_KEY = 'ekskulpro_state_v3';
const LAST_SYNCED_UID_KEY = 'extracker_last_synced_uid';
const ATTENDANCE_CYCLE: AttendanceCode[] = ['H', 'S', 'I', 'A'];

const PROKER_MONTH_KEYS: ProkerMonthKey[] = [
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
];

function parseSchoolYearDates(schoolYear: string): { startDate: string; endDate: string } {
  const nums = schoolYear.match(/\d{4}/g);
  const startYear = nums?.[0] ? Number(nums[0]) : 2026;
  const endYear = nums?.[1] ? Number(nums[1]) : startYear + 1;
  return {
    startDate: `${startYear}-07-01`,
    endDate: `${endYear}-06-30`,
  };
}

function normalizeProkerMonths(
  months: Partial<Record<ProkerMonthKey, ProkerStatus>> | undefined
): Record<ProkerMonthKey, ProkerStatus> {
  const out = {} as Record<ProkerMonthKey, ProkerStatus>;
  PROKER_MONTH_KEYS.forEach((m) => {
    out[m] = months?.[m] ?? 'none';
  });
  return out;
}

function canonicalPeriodIdFromSchoolYear(schoolYear: string, fallbackId: string): string {
  const slug = schoolYear
    .trim()
    .replace(/[^0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (slug) return slug;
  return fallbackId.replace(/-(ganjil|genap)(-\d+)?$/i, '') || fallbackId;
}

function normalizeAcademicBundle(raw: {
  periods?: AcademicPeriod[];
  activePeriodId?: string;
  members?: Member[];
  sessions?: TrainingSession[];
  prokerItems?: WorkProgramItem[];
  aspects?: AssessmentAspect[];
  transactions?: FinancialTransaction[];
  achievements?: Achievement[];
  reports?: ReportDraft[];
  upcomingSessions?: UpcomingSession[];
  deadlineProkers?: DeadlineProker[];
  archives?: ArchivedDocument[];
  finalizedSheets?: FinalizedAttendanceSheet[];
}) {
  const rawPeriods =
    Array.isArray(raw.periods) && raw.periods.length > 0 ? raw.periods : INITIAL_PERIODS;

  const periodIdMap = new Map<string, string>();
  const mergedPeriodsMap = new Map<string, AcademicPeriod>();

  rawPeriods.forEach((p) => {
    const cleanYear =
      (p.schoolYear || p.label || '')
        .replace(/\s*[•·-]\s*(Ganjil|Genap)/gi, '')
        .trim() || '2026/2027';
    const canonicalId = canonicalPeriodIdFromSchoolYear(cleanYear, p.id);
    periodIdMap.set(p.id, canonicalId);
    const { startDate, endDate } = parseSchoolYearDates(cleanYear);

    const existing = mergedPeriodsMap.get(canonicalId);
    if (!existing) {
      mergedPeriodsMap.set(canonicalId, {
        id: canonicalId,
        schoolYear: cleanYear,
        label: cleanYear,
        startDate,
        endDate,
        isActive: Boolean(p.isActive),
      });
    } else {
      mergedPeriodsMap.set(canonicalId, {
        ...existing,
        isActive: existing.isActive || Boolean(p.isActive),
      });
    }
  });

  const normalizedPeriods = Array.from(mergedPeriodsMap.values());
  const mapPid = (pid: string): string => {
    if (periodIdMap.has(pid)) return periodIdMap.get(pid)!;
    const stripped = pid.replace(/-(ganjil|genap)(-\d+)?$/i, '');
    if (mergedPeriodsMap.has(stripped)) return stripped;
    return pid;
  };

  const resolvedActiveId = raw.activePeriodId
    ? mapPid(raw.activePeriodId)
    : normalizedPeriods[0]?.id ?? INITIAL_PERIODS[0].id;
  const activeIdValid = normalizedPeriods.some((p) => p.id === resolvedActiveId)
    ? resolvedActiveId
    : normalizedPeriods[0].id;

  const finalPeriods = normalizedPeriods.map((p) => ({
    ...p,
    isActive: p.id === activeIdValid,
  }));

  const normalizedMembers = (raw.members ?? INITIAL_MEMBERS).map((m) => ({
    ...m,
    periodId: mapPid(m.periodId),
  }));

  const normalizedSessions = (raw.sessions ?? INITIAL_SESSIONS).map((s) => ({
    ...s,
    periodId: mapPid(s.periodId),
  }));

  const normalizedProker = (raw.prokerItems ?? INITIAL_PROKER).map((pk) => ({
    ...pk,
    periodId: mapPid(pk.periodId),
    months: normalizeProkerMonths(pk.months),
  }));

  const rawAspects = (raw.aspects ?? INITIAL_ASPECTS).map((a) => ({
    ...a,
    periodId: mapPid(a.periodId),
  }));
  // Deduplicate automatic Kehadiran aspect if both ganjil and genap existed
  const seenAttKey = new Set<string>();
  const normalizedAspects = rawAspects.filter((a) => {
    if (a.type === 'Otomatis' && a.name.toLowerCase().includes('kehadiran')) {
      const k = `${a.ekskulId}::${a.periodId}`;
      if (seenAttKey.has(k)) return false;
      seenAttKey.add(k);
    }
    return true;
  });

  const normalizedTransactions = (raw.transactions ?? INITIAL_TRANSACTIONS).map((t) => ({
    ...t,
    periodId: mapPid(t.periodId),
  }));

  const normalizedAchievements = (raw.achievements ?? INITIAL_ACHIEVEMENTS).map((a) => ({
    ...a,
    periodId: mapPid(a.periodId),
  }));

  const rawReports = (raw.reports ?? INITIAL_REPORTS).map((r) => ({
    ...r,
    periodId: mapPid(r.periodId),
    templateTitle: r.templateTitle.replace(/Laporan Semester (Ganjil|Genap)/gi, 'Laporan Tahunan'),
  }));
  const reportMap = new Map<string, ReportDraft>();
  rawReports.forEach((r) => {
    const k = `${r.ekskulId}::${r.periodId}`;
    const prev = reportMap.get(k);
    if (!prev || (r.status === 'Siap Cetak' && prev.status !== 'Siap Cetak')) {
      reportMap.set(k, r);
    }
  });

  const normalizedUpcoming = (raw.upcomingSessions ?? UPCOMING_SESSIONS).map((u) => ({
    ...u,
    periodId: mapPid(u.periodId),
  }));

  const normalizedDeadlines = (raw.deadlineProkers ?? DEADLINE_PROKERS).map((d) => ({
    ...d,
    periodId: mapPid(d.periodId),
  }));

  const normalizedArchives = (raw.archives ?? INITIAL_ARCHIVES).map((a) => ({
    ...a,
    periodId: mapPid(a.periodId),
    period: a.period.replace(/\s*[•·]\s*(Ganjil|Genap)/gi, '').trim(),
  }));

  const normalizedSheets = (raw.finalizedSheets ?? []).map((f) => ({
    ...f,
    periodId: mapPid(f.periodId),
  }));

  return {
    periods: finalPeriods,
    activePeriodId: activeIdValid,
    members: normalizedMembers,
    sessions: normalizedSessions,
    prokerItems: normalizedProker,
    aspects: normalizedAspects,
    transactions: normalizedTransactions,
    achievements: normalizedAchievements,
    reports: Array.from(reportMap.values()),
    upcomingSessions: normalizedUpcoming,
    deadlineProkers: normalizedDeadlines,
    archives: normalizedArchives,
    finalizedSheets: normalizedSheets,
  };
}

function loadSaved<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && parsed[key] !== undefined ? parsed[key] : fallback;
  } catch {
    return fallback;
  }
}

function createReportScaffold(
  ekskul: Extracurricular,
  period: AcademicPeriod,
  city = ''
): ReportDraft {
  const todayIndo = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const cityPrefix = city.trim() || 'Kota/Kabupaten';
  return {
    id: `rep-${ekskul.id}-${period.id}`,
    ekskulId: ekskul.id,
    periodId: period.id,
    templateTitle: `${ekskul.name} • Laporan ${period.schoolYear}`,
    paperSize: 'A4',
    status: 'Draft',
    pendingSummary: 'Lengkapi narasi evaluasi pada BAB III untuk siap cetak.',
    cityDateLabel: `${cityPrefix}, ${todayIndo}`,
    hideEmptyAchievements: false,
    narratives: {
      kataPengantar: `Puji syukur ke hadirat Tuhan Yang Maha Esa atas terselenggaranya seluruh rangkaian kegiatan ekstrakurikuler ${ekskul.name} pada Tahun Pelajaran ${period.schoolYear}. Laporan ini disusun sebagai bentuk pertanggungjawaban pelaksanaan program pembinaan peserta didik.`,
      pendahuluan: `Kegiatan ekstrakurikuler ${ekskul.name} dilaksanakan sebagai wadah pembinaan karakter, keterampilan, dan kedisiplinan peserta didik sesuai minat dan bakatnya.`,
      dasarPelaksanaan:
        '1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional.\n2. Permendikbud Nomor 62 Tahun 2014 tentang Kegiatan Ekstrakurikuler pada Pendidikan Dasar dan Pendidikan Menengah.\n3. Program Kerja Tahunan Sekolah dan SK Pembina Ekstrakurikuler.',
      tujuan: `Mengembangkan kompetensi, kerja sama tim, dan kepribadian peserta didik melalui pembinaan terstruktur pada bidang ${ekskul.field}.`,
      sasaranManfaat: `Sasaran kegiatan adalah seluruh anggota aktif ${ekskul.name} dengan manfaat peningkatan keterampilan teknis, kepemimpinan, dan prestasi sekolah.`,
      hambatanSolusi:
        'Penyesuaian jadwal kegiatan sekolah diatasi melalui koordinasi rutin bersama Waka Kesiswaan dan pembagian tugas pelatih lapangan.',
      evaluasiTindakLanjut: '',
      kesimpulanSaran:
        'Secara umum pelaksanaan program kerja berjalan efektif. Diperlukan dukungan sarana latihan berkelanjutan dan penguatan kaderisasi pada tahun pelajaran berikutnya.',
    },
    monthlyRows: [
      {
        month: 'September 2026',
        meetings: 4,
        topic: 'Penguatan Materi Dasar & Disiplin',
        avgAttendance: `${ekskul.attendanceRate}%`,
      },
      {
        month: 'Oktober 2026',
        meetings: 4,
        topic: 'Latihan Terapan & Kerja Sama Regu',
        avgAttendance: `${ekskul.attendanceRate}%`,
      },
      {
        month: 'November 2026',
        meetings: 4,
        topic: 'Evaluasi Capaian & Uji Kompetensi',
        avgAttendance: `${ekskul.attendanceRate}%`,
      },
    ],
    chapterStatuses: {
      awal: 'Otomatis',
      bab1: 'Lengkap',
      bab2: 'Lengkap',
      bab3: 'Perlu Narasi',
      bab4: 'Lengkap',
      lampiran: 'Terhubung',
    },
  };
}

export default function App() {
  const [hadSavedLocalOnBoot] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  });

  const [initialNormalized] = useState(() =>
    normalizeAcademicBundle({
      periods: loadSaved('periods', INITIAL_PERIODS),
      activePeriodId: loadSaved('activePeriodId', INITIAL_PERIODS[0].id),
      members: loadSaved('members', INITIAL_MEMBERS),
      sessions: loadSaved('sessions', INITIAL_SESSIONS),
      prokerItems: loadSaved('prokerItems', INITIAL_PROKER),
      aspects: loadSaved('aspects', INITIAL_ASPECTS),
      transactions: loadSaved('transactions', INITIAL_TRANSACTIONS),
      achievements: loadSaved('achievements', INITIAL_ACHIEVEMENTS),
      reports: loadSaved('reports', INITIAL_REPORTS),
      upcomingSessions: loadSaved('upcomingSessions', UPCOMING_SESSIONS),
      deadlineProkers: loadSaved('deadlineProkers', DEADLINE_PROKERS),
      archives: loadSaved('archives', INITIAL_ARCHIVES),
      finalizedSheets: loadSaved('finalizedSheets', []),
    })
  );

  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('all');

  const [profile, setProfile] = useState<PembinaProfile>(() =>
    loadSaved('profile', INITIAL_PROFILE)
  );
  const [periods, setPeriods] = useState<AcademicPeriod[]>(initialNormalized.periods);
  const [activePeriodId, setActivePeriodId] = useState<string>(initialNormalized.activePeriodId);
  const [schools, setSchools] = useState<School[]>(() => loadSaved('schools', SCHOOLS));
  const [extracurriculars, setExtracurriculars] = useState<Extracurricular[]>(() =>
    loadSaved('extracurriculars', EXTRACURRICULARS)
  );
  const [selectedEkskulId, setSelectedEkskulId] = useState<string>(() => {
    const savedId = loadSaved<string>('selectedEkskulId', '');
    const savedEkskuls = loadSaved<Extracurricular[]>('extracurriculars', EXTRACURRICULARS);
    if (savedId && savedEkskuls.some((e) => e.id === savedId)) return savedId;
    return savedEkskuls[0]?.id ?? '';
  });
  const [members, setMembers] = useState<Member[]>(initialNormalized.members);
  const [sessions, setSessions] = useState<TrainingSession[]>(initialNormalized.sessions);
  const [prokerItems, setProkerItems] = useState<WorkProgramItem[]>(initialNormalized.prokerItems);
  const [aspects, setAspects] = useState<AssessmentAspect[]>(initialNormalized.aspects);
  const [scores, setScores] = useState<AssessmentScore[]>(() =>
    loadSaved('scores', INITIAL_SCORES)
  );
  const [transactions, setTransactions] = useState<FinancialTransaction[]>(
    initialNormalized.transactions
  );
  const [achievements, setAchievements] = useState<Achievement[]>(initialNormalized.achievements);
  const [reports, setReports] = useState<ReportDraft[]>(initialNormalized.reports);
  const [upcomingSessions, setUpcomingSessions] = useState<UpcomingSession[]>(
    initialNormalized.upcomingSessions
  );
  const [deadlineProkers, setDeadlineProkers] = useState<DeadlineProker[]>(
    initialNormalized.deadlineProkers
  );
  const [archives, setArchives] = useState<ArchivedDocument[]>(initialNormalized.archives);
  const [memberColumnsByEkskul, setMemberColumnsByEkskul] = useState<
    Record<string, MemberColumnConfig[]>
  >(() => loadSaved('memberColumnsByEkskul', {}));
  const [finalizedSheets, setFinalizedSheets] = useState<FinalizedAttendanceSheet[]>(
    initialNormalized.finalizedSheets
  );
  const [signatoriesByEkskul, setSignatoriesByEkskul] = useState<
    Record<string, SheetSignatory[]>
  >(() => loadSaved('signatoriesByEkskul', {}));

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [syncConflict, setSyncConflict] = useState<{
    uid: string;
    email: string | null;
    displayName: string | null;
    cloudBundle: WorkspaceBundle;
  } | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState(false);

  const syncMetaRef = useRef<SyncMetaCache>({
    createdAtMap: new Map(),
    serializedDocs: new Map(),
    hydrated: false,
  });
  const unsubscribeFirestoreRef = useRef<(() => void) | null>(null);
  const isApplyingRemoteRef = useRef(false);

  const currentBundle: WorkspaceBundle = useMemo(
    () => ({
      profile,
      periods,
      activePeriodId,
      selectedEkskulId,
      selectedSchoolId,
      schools,
      extracurriculars,
      members,
      sessions,
      prokerItems,
      aspects,
      scores,
      transactions,
      achievements,
      reports,
      upcomingSessions,
      deadlineProkers,
      archives,
      memberColumnsByEkskul,
      finalizedSheets,
      signatoriesByEkskul,
    }),
    [
      profile,
      periods,
      activePeriodId,
      selectedEkskulId,
      selectedSchoolId,
      schools,
      extracurriculars,
      members,
      sessions,
      prokerItems,
      aspects,
      scores,
      transactions,
      achievements,
      reports,
      upcomingSessions,
      deadlineProkers,
      archives,
      memberColumnsByEkskul,
      finalizedSheets,
      signatoriesByEkskul,
    ]
  );

  const latestBundleRef = useRef<WorkspaceBundle>(currentBundle);
  latestBundleRef.current = currentBundle;

  const applyBundleToState = useCallback((bundle: WorkspaceBundle) => {
    isApplyingRemoteRef.current = true;
    const norm = normalizeAcademicBundle({
      periods: bundle.periods,
      activePeriodId: bundle.activePeriodId,
      members: bundle.members,
      sessions: bundle.sessions,
      prokerItems: bundle.prokerItems,
      aspects: bundle.aspects,
      transactions: bundle.transactions,
      achievements: bundle.achievements,
      reports: bundle.reports,
      upcomingSessions: bundle.upcomingSessions,
      deadlineProkers: bundle.deadlineProkers,
      archives: bundle.archives,
      finalizedSheets: bundle.finalizedSheets,
    });
    setProfile(bundle.profile);
    setPeriods(norm.periods);
    setActivePeriodId(norm.activePeriodId);
    setSchools(bundle.schools);
    setExtracurriculars(bundle.extracurriculars);
    setSelectedSchoolId(bundle.selectedSchoolId || 'all');
    const validEkskul = bundle.extracurriculars.some(
      (e) => e.id === bundle.selectedEkskulId
    );
    setSelectedEkskulId(
      validEkskul ? bundle.selectedEkskulId : bundle.extracurriculars[0]?.id ?? ''
    );
    setMembers(norm.members);
    setSessions(norm.sessions);
    setProkerItems(norm.prokerItems);
    setAspects(norm.aspects);
    setScores(bundle.scores);
    setTransactions(norm.transactions);
    setAchievements(norm.achievements);
    setReports(norm.reports);
    setUpcomingSessions(norm.upcomingSessions);
    setDeadlineProkers(norm.deadlineProkers);
    setArchives(norm.archives);
    setMemberColumnsByEkskul(bundle.memberColumnsByEkskul ?? {});
    setFinalizedSheets(norm.finalizedSheets);
    setSignatoriesByEkskul(bundle.signatoriesByEkskul ?? {});
  }, []);

  const attachLiveSubscription = useCallback(
    (uid: string) => {
      unsubscribeFirestoreRef.current?.();
      unsubscribeFirestoreRef.current = subscribeWorkspaceFromFirestore(
        uid,
        syncMetaRef.current,
        (remoteBundle) => {
          applyBundleToState(remoteBundle);
          setSyncStatus('synced');
        },
        (err) => {
          setSyncStatus('error');
          setFatalError(err);
        }
      );
    },
    [applyBundleToState]
  );

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubscribeFirestoreRef.current?.();
      unsubscribeFirestoreRef.current = null;
      syncMetaRef.current = {
        createdAtMap: new Map(),
        serializedDocs: new Map(),
        hydrated: false,
      };
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setSyncStatus('local');
        setSyncConflict(null);
        return;
      }

      if (!user.emailVerified) {
        setSyncStatus('error');
        setToastMessage('Akun Google Anda belum terverifikasi untuk sinkronisasi cloud.');
        return;
      }

      setSyncStatus('syncing');
      try {
        const exists = await checkWorkspaceExists(user.uid);
        if (!exists) {
          await uploadBundleToFirestore(
            user.uid,
            latestBundleRef.current,
            syncMetaRef.current,
            user.email,
            user.displayName,
            false
          );
          try {
            localStorage.setItem(LAST_SYNCED_UID_KEY, user.uid);
          } catch {
            // ignore storage errors
          }
          attachLiveSubscription(user.uid);
          setToastMessage('Seluruh data lokal berhasil diunggah dan tersinkronisasi.');
          return;
        }

        let lastSyncedUid: string | null = null;
        try {
          lastSyncedUid = localStorage.getItem(LAST_SYNCED_UID_KEY);
        } catch {
          lastSyncedUid = null;
        }

        if (!hadSavedLocalOnBoot || lastSyncedUid === user.uid) {
          try {
            localStorage.setItem(LAST_SYNCED_UID_KEY, user.uid);
          } catch {
            // ignore storage errors
          }
          attachLiveSubscription(user.uid);
        } else {
          const cloudBundle = await fetchWorkspaceBundleOnce(
            user.uid,
            syncMetaRef.current
          );
          if (!cloudBundle) {
            attachLiveSubscription(user.uid);
            return;
          }
          setSyncStatus('conflict');
          setSyncConflict({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            cloudBundle,
          });
        }
      } catch (err) {
        setSyncStatus('error');
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return () => {
      unsubAuth();
      unsubscribeFirestoreRef.current?.();
    };
  }, [attachLiveSubscription, hadSavedLocalOnBoot]);

  useEffect(() => {
    if (schools.length === 0) {
      if (selectedSchoolId !== 'all') setSelectedSchoolId('all');
      return;
    }
    const validIds = new Set(schools.map((s) => s.id));
    if (selectedSchoolId !== 'all' && !validIds.has(selectedSchoolId)) {
      setSelectedSchoolId('all');
    }
    const fallbackSchoolId =
      schools.find((s) => s.status !== 'Arsip')?.id ?? schools[0].id;
    const hasOrphan = extracurriculars.some((e) => !validIds.has(e.schoolId));
    if (hasOrphan) {
      setExtracurriculars((prev) =>
        prev.map((e) =>
          validIds.has(e.schoolId) ? e : { ...e, schoolId: fallbackSchoolId }
        )
      );
    }
  }, [schools, extracurriculars, selectedSchoolId]);

  useEffect(() => {
    const scoped =
      selectedSchoolId !== 'all'
        ? extracurriculars.filter((e) => e.schoolId === selectedSchoolId)
        : extracurriculars;
    if (scoped.length === 0) {
      if (selectedEkskulId !== '') setSelectedEkskulId('');
      return;
    }
    if (!scoped.some((e) => e.id === selectedEkskulId)) {
      setSelectedEkskulId(scoped[0].id);
    }
  }, [extracurriculars, selectedSchoolId, selectedEkskulId]);

  useEffect(() => {
    const validEkskulIds = new Set(extracurriculars.map((e) => e.id));
    setMembers((prev) => {
      const next = prev.filter((m) => validEkskulIds.has(m.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setSessions((prev) => {
      const next = prev.filter((s) => validEkskulIds.has(s.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setProkerItems((prev) => {
      const next = prev.filter((p) => validEkskulIds.has(p.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setAspects((prev) => {
      const next = prev.filter((a) => validEkskulIds.has(a.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setTransactions((prev) => {
      const next = prev.filter((t) => validEkskulIds.has(t.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setAchievements((prev) => {
      const next = prev.filter((a) => validEkskulIds.has(a.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setReports((prev) => {
      const next = prev.filter((r) => validEkskulIds.has(r.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setUpcomingSessions((prev) => {
      const next = prev.filter((u) => validEkskulIds.has(u.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setDeadlineProkers((prev) => {
      const next = prev.filter((d) => validEkskulIds.has(d.ekskulId));
      return next.length === prev.length ? prev : next;
    });
    setFinalizedSheets((prev) => {
      const next = prev.filter((f) => validEkskulIds.has(f.ekskulId));
      return next.length === prev.length ? prev : next;
    });
  }, [extracurriculars]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentBundle));
    } catch {
      // ignore storage quota issues
    }
  }, [currentBundle]);

  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !firebaseUser.emailVerified ||
      syncStatus === 'conflict' ||
      !syncMetaRef.current.hydrated
    ) {
      return;
    }
    if (isApplyingRemoteRef.current) {
      isApplyingRemoteRef.current = false;
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setSyncStatus('syncing');
        await syncWorkspaceChanges(
          firebaseUser.uid,
          latestBundleRef.current,
          syncMetaRef.current,
          firebaseUser.email,
          firebaseUser.displayName
        );
        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [authReady, firebaseUser, currentBundle, syncStatus]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handleSignInGoogle = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        return;
      }
      setToastMessage('Gagal masuk dengan akun Google. Silakan coba lagi.');
    }
  };

  const handleSignOut = async () => {
    try {
      unsubscribeFirestoreRef.current?.();
      unsubscribeFirestoreRef.current = null;
      await signOutUser();
      setToastMessage('Anda keluar dari akun Google. Data tetap tersimpan di perangkat ini.');
    } catch {
      setToastMessage('Gagal keluar dari akun Google.');
    }
  };

  const handleSyncNow = async () => {
    if (!firebaseUser) return;
    try {
      setSyncStatus('syncing');
      if (!syncMetaRef.current.hydrated) {
        await uploadBundleToFirestore(
          firebaseUser.uid,
          latestBundleRef.current,
          syncMetaRef.current,
          firebaseUser.email,
          firebaseUser.displayName,
          false
        );
        attachLiveSubscription(firebaseUser.uid);
      } else {
        await syncWorkspaceChanges(
          firebaseUser.uid,
          latestBundleRef.current,
          syncMetaRef.current,
          firebaseUser.email,
          firebaseUser.displayName
        );
      }
      setSyncStatus('synced');
      setToastMessage('Data berhasil disinkronkan ke cloud.');
    } catch (err) {
      setSyncStatus('error');
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const handleResolveConflict = async (mode: 'merge' | 'cloud' | 'local') => {
    if (!syncConflict) return;
    setResolvingConflict(true);
    try {
      const { uid, email, displayName, cloudBundle } = syncConflict;
      if (mode === 'merge') {
        const merged = mergeWorkspaceBundles(latestBundleRef.current, cloudBundle);
        applyBundleToState(merged);
        await uploadBundleToFirestore(
          uid,
          merged,
          syncMetaRef.current,
          email,
          displayName,
          false
        );
        setToastMessage('Data perangkat ini dan data cloud berhasil digabungkan.');
      } else if (mode === 'cloud') {
        applyBundleToState(cloudBundle);
        setToastMessage('Data dari akun cloud Google berhasil dimuat.');
      } else {
        await uploadBundleToFirestore(
          uid,
          latestBundleRef.current,
          syncMetaRef.current,
          email,
          displayName,
          true
        );
        setToastMessage('Data perangkat ini berhasil diunggah ke cloud.');
      }
      try {
        localStorage.setItem(LAST_SYNCED_UID_KEY, uid);
      } catch {
        // ignore storage errors
      }
      setSyncConflict(null);
      attachLiveSubscription(uid);
    } catch (err) {
      setSyncStatus('error');
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setResolvingConflict(false);
    }
  };

  const layoutAuthUser: LayoutAuthUser | null = firebaseUser
    ? {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: firebaseUser.displayName,
        photoURL: firebaseUser.photoURL,
      }
    : null;

  const activePeriod = useMemo(
    () => periods.find((p) => p.id === activePeriodId) ?? periods[0],
    [periods, activePeriodId]
  );

  const draftReports = useMemo(
    () =>
      reports.filter(
        (r) => r.periodId === activePeriod.id && r.status === 'Draft'
      ),
    [reports, activePeriod.id]
  );

  const handleSelectPeriod = (periodId: string) => {
    setActivePeriodId(periodId);
    const chosen = periods.find((p) => p.id === periodId);
    if (chosen) {
      setToastMessage(`Periode aktif dialihkan ke ${chosen.label}.`);
    }
  };

  const handleSelectSchool = (schoolId: string) => {
    setSelectedSchoolId(schoolId);
    if (schoolId !== 'all') {
      const currentMatches = extracurriculars.some(
        (e) => e.id === selectedEkskulId && e.schoolId === schoolId
      );
      if (!currentMatches) {
        const firstForSchool = extracurriculars.find((e) => e.schoolId === schoolId);
        if (firstForSchool) {
          setSelectedEkskulId(firstForSchool.id);
        }
      }
    }
  };

  const handleCycleAttendance = (memberId: string, sessionId: string) => {
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        const current = m.attendance[sessionId] ?? 'H';
        const next =
          ATTENDANCE_CYCLE[
            (ATTENDANCE_CYCLE.indexOf(current) + 1) % ATTENDANCE_CYCLE.length
          ];
        return {
          ...m,
          attendance: { ...m.attendance, [sessionId]: next },
        };
      })
    );
  };

  const handleSetAttendanceCode = (
    memberId: string,
    sessionId: string,
    code: AttendanceCode
  ) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? { ...m, attendance: { ...m.attendance, [sessionId]: code } }
          : m
      )
    );
  };

  const handleMarkAllPresent = (ekskulId: string, sessionId: string) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.ekskulId === ekskulId && m.periodId === activePeriod.id
          ? { ...m, attendance: { ...m.attendance, [sessionId]: 'H' } }
          : m
      )
    );
  };

  const handleUpdateSession = (
    sessionId: string,
    updates: Partial<TrainingSession>
  ) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, ...updates } : s))
    );
  };

  const handleAddSession = (session: TrainingSession) => {
    setSessions((prev) => [...prev, session]);
  };

  const handleAddSessionsBulk = (newSessions: TrainingSession[]) => {
    setSessions((prev) => [...prev, ...newSessions]);
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
  };

  const handleToggleProkerMonth = (itemId: string, month: ProkerMonthKey) => {
    setProkerItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const current = item.months[month] ?? 'none';
        const next: ProkerStatus =
          current === 'none'
            ? 'scheduled'
            : current === 'scheduled'
            ? 'done'
            : 'none';
        return {
          ...item,
          months: { ...item.months, [month]: next },
        };
      })
    );
  };

  const handleAddProkerItems = (newItems: WorkProgramItem[]) => {
    setProkerItems((prev) => [...prev, ...newItems]);
  };

  const handleUpdateProkerItem = (updated: WorkProgramItem) => {
    setProkerItems((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
  };

  const handleDeleteProkerItem = (itemId: string) => {
    setProkerItems((prev) => prev.filter((p) => p.id !== itemId));
  };

  const handleAddAspect = (aspect: AssessmentAspect) => {
    setAspects((prev) => [...prev, aspect]);
  };

  const handleUpdateAspect = (updated: AssessmentAspect) => {
    setAspects((prev) =>
      prev.map((a) => (a.id === updated.id ? updated : a))
    );
  };

  const handleDeleteAspect = (aspectId: string) => {
    setAspects((prev) => prev.filter((a) => a.id !== aspectId));
    setScores((prev) => prev.filter((s) => s.aspectId !== aspectId));
  };

  const handleUpsertScore = (
    memberId: string,
    aspectId: string,
    score: number | null,
    historyEntry?: { date: string; value: number }
  ) => {
    const normalizedScore =
      score !== null && Number.isFinite(score) ? score : null;
    setScores((prev) => {
      const idx = prev.findIndex(
        (s) => s.memberId === memberId && s.aspectId === aspectId
      );
      if (idx === -1) {
        if (normalizedScore === null && !historyEntry) return prev;
        return [
          ...prev,
          {
            memberId,
            aspectId,
            score: normalizedScore,
            history: historyEntry ? [historyEntry] : undefined,
          },
        ];
      }
      if (
        normalizedScore === null &&
        !historyEntry &&
        (!prev[idx].history || prev[idx].history!.length === 0)
      ) {
        return prev.filter((_, i) => i !== idx);
      }
      return prev.map((s, i) => {
        if (i !== idx) return s;
        return {
          ...s,
          score: normalizedScore,
          history: historyEntry
            ? [...(s.history ?? []), historyEntry]
            : s.history,
        };
      });
    });
  };

  const handleDeleteScoreHistory = (
    memberId: string,
    aspectId: string,
    historyIndex: number
  ) => {
    setScores((prev) =>
      prev.map((s) => {
        if (s.memberId !== memberId || s.aspectId !== aspectId) return s;
        const nextHistory = (s.history ?? []).filter((_, i) => i !== historyIndex);
        const latestScore =
          nextHistory.length > 0
            ? nextHistory[nextHistory.length - 1].value
            : s.score;
        return {
          ...s,
          score: latestScore,
          history: nextHistory,
        };
      })
    );
  };

  const handleUpdateMemberAssessment = (
    memberId: string,
    predicate: Member['predicate'],
    note: string
  ) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId ? { ...m, predicate, achievementNote: note } : m
      )
    );
  };

  const handleAddMember = (member: Member) => {
    setMembers((prev) => [...prev, member]);
  };

  const handleAddMembersBulk = (newMembers: Member[]) => {
    setMembers((prev) => [...prev, ...newMembers]);
  };

  const handleUpdateMember = (updated: Member) => {
    setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  };

  const handleUpdateMembersBulk = (updatedList: Member[]) => {
    const map = new Map(updatedList.map((m) => [m.id, m]));
    setMembers((prev) => prev.map((m) => map.get(m.id) ?? m));
  };

  const handleDeleteMember = (memberId: string) => {
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
  };

  const handleDeleteMembersBulk = (memberIds: string[]) => {
    const idSet = new Set(memberIds);
    setMembers((prev) => prev.filter((m) => !idSet.has(m.id)));
  };

  const handleAddTransaction = (tx: FinancialTransaction) => {
    setTransactions((prev) => [...prev, tx]);
  };

  const handleUpdateTransaction = (updated: FinancialTransaction) => {
    setTransactions((prev) =>
      prev.map((t) => (t.id === updated.id ? updated : t))
    );
  };

  const handleDeleteTransaction = (txId: string) => {
    setTransactions((prev) => prev.filter((t) => t.id !== txId));
  };

  const handleAddAchievement = (ach: Achievement) => {
    setAchievements((prev) => [...prev, ach]);
  };

  const handleUpdateAchievement = (updated: Achievement) => {
    setAchievements((prev) =>
      prev.map((a) => (a.id === updated.id ? updated : a))
    );
  };

  const handleDeleteAchievement = (achId: string) => {
    setAchievements((prev) => prev.filter((a) => a.id !== achId));
  };

  const handleUpdateReport = (
    ekskulId: string,
    updates: Partial<ReportDraft>
  ) => {
    setReports((prev) => {
      const exists = prev.some(
        (r) => r.ekskulId === ekskulId && r.periodId === activePeriod.id
      );
      if (exists) {
        return prev.map((r) =>
          r.ekskulId === ekskulId && r.periodId === activePeriod.id
            ? { ...r, ...updates }
            : r
        );
      }
      const targetEkskul =
        extracurriculars.find((e) => e.id === ekskulId) ?? extracurriculars[0];
      if (!targetEkskul) return prev;
      const targetSchool = schools.find((s) => s.id === targetEkskul.schoolId);
      const scaffold = createReportScaffold(
        targetEkskul,
        activePeriod,
        targetSchool?.city
      );
      return [...prev, { ...scaffold, ...updates }];
    });
  };

  const handleSaveArchiveSnapshot = (doc: ArchivedDocument) => {
    setArchives((prev) => [doc, ...prev]);
  };

  const handleAddSchool = (school: School) => {
    setSchools((prev) => [...prev, school]);
  };

  const handleUpdateSchool = (updated: School) => {
    const prevSchool = schools.find((s) => s.id === updated.id);
    setSchools((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    const linkedIds = new Set(
      extracurriculars.filter((e) => e.schoolId === updated.id).map((e) => e.id)
    );
    if (linkedIds.size > 0) {
      setSignatoriesByEkskul((prev) => {
        const next = { ...prev };
        let changed = false;
        linkedIds.forEach((eid) => {
          const list = next[eid];
          if (!list) return;
          changed = true;
          next[eid] = list.map((sig) => {
            const roleLower = sig.role.toLowerCase();
            if (roleLower.includes('waka')) {
              return { ...sig, name: updated.wakaName || sig.name };
            }
            if (roleLower.includes('kepala')) {
              return {
                ...sig,
                name: updated.principalName || sig.name,
                nip: updated.principalNip
                  ? `NIP. ${updated.principalNip}`
                  : sig.nip,
              };
            }
            return sig;
          });
        });
        return changed ? next : prev;
      });
      if (prevSchool && prevSchool.city !== updated.city && updated.city.trim()) {
        setReports((prev) =>
          prev.map((r) => {
            if (!linkedIds.has(r.ekskulId)) return r;
            const currentLabel = r.cityDateLabel ?? '';
            const [, rest] = currentLabel.split(',');
            return {
              ...r,
              cityDateLabel: rest
                ? `${updated.city.trim()},${rest}`
                : updated.city.trim(),
            };
          })
        );
      }
    }
  };

  const handleDeleteSchool = (schoolId: string) => {
    const remainingSchools = schools.filter((s) => s.id !== schoolId);
    const fallbackSchoolId =
      remainingSchools.find((s) => s.status !== 'Arsip')?.id ??
      remainingSchools[0]?.id ??
      '';
    setSchools(remainingSchools);
    if (fallbackSchoolId) {
      setExtracurriculars((prev) =>
        prev.map((e) =>
          e.schoolId === schoolId ? { ...e, schoolId: fallbackSchoolId } : e
        )
      );
      setFinalizedSheets((prev) =>
        prev.map((f) =>
          f.schoolId === schoolId ? { ...f, schoolId: fallbackSchoolId } : f
        )
      );
    } else {
      setExtracurriculars([]);
      setSelectedEkskulId('');
    }
    if (selectedSchoolId === schoolId) setSelectedSchoolId('all');
  };

  const handleAddEkskul = (ekskul: Extracurricular) => {
    setExtracurriculars((prev) => [...prev, ekskul]);
    const school = schools.find((s) => s.id === ekskul.schoolId);
    setReports((prev) => [
      ...prev,
      createReportScaffold(ekskul, activePeriod, school?.city),
    ]);
  };

  const handleUpdateEkskul = (updated: Extracurricular) => {
    const prevEkskul = extracurriculars.find((e) => e.id === updated.id);
    setExtracurriculars((prev) =>
      prev.map((e) => (e.id === updated.id ? updated : e))
    );
    if (prevEkskul && prevEkskul.schoolId !== updated.schoolId) {
      const nextSchool = schools.find((s) => s.id === updated.schoolId);
      if (nextSchool) {
        setSignatoriesByEkskul((prev) => {
          const existing = prev[updated.id];
          if (!existing) return prev;
          return {
            ...prev,
            [updated.id]: existing.map((sig) => {
              const roleLower = sig.role.toLowerCase();
              if (roleLower.includes('waka')) {
                return { ...sig, name: nextSchool.wakaName || '-' };
              }
              if (roleLower.includes('kepala')) {
                return {
                  ...sig,
                  name: nextSchool.principalName || '-',
                  nip: nextSchool.principalNip
                    ? `NIP. ${nextSchool.principalNip}`
                    : '',
                };
              }
              return sig;
            }),
          };
        });
      }
      setFinalizedSheets((prev) =>
        prev.map((f) =>
          f.ekskulId === updated.id ? { ...f, schoolId: updated.schoolId } : f
        )
      );
    }
  };

  const handleDeleteEkskul = (ekskulId: string) => {
    const remaining = extracurriculars.filter((e) => e.id !== ekskulId);
    setExtracurriculars(remaining);
    const removedMemberIds = new Set(
      members.filter((m) => m.ekskulId === ekskulId).map((m) => m.id)
    );
    const removedAspectIds = new Set(
      aspects.filter((a) => a.ekskulId === ekskulId).map((a) => a.id)
    );
    setMembers((prev) => prev.filter((m) => m.ekskulId !== ekskulId));
    setSessions((prev) => prev.filter((s) => s.ekskulId !== ekskulId));
    setProkerItems((prev) => prev.filter((p) => p.ekskulId !== ekskulId));
    setAspects((prev) => prev.filter((a) => a.ekskulId !== ekskulId));
    setScores((prev) =>
      prev.filter(
        (sc) => !removedMemberIds.has(sc.memberId) && !removedAspectIds.has(sc.aspectId)
      )
    );
    setTransactions((prev) => prev.filter((t) => t.ekskulId !== ekskulId));
    setAchievements((prev) => prev.filter((a) => a.ekskulId !== ekskulId));
    setReports((prev) => prev.filter((r) => r.ekskulId !== ekskulId));
    setUpcomingSessions((prev) => prev.filter((u) => u.ekskulId !== ekskulId));
    setDeadlineProkers((prev) => prev.filter((d) => d.ekskulId !== ekskulId));
    setFinalizedSheets((prev) => prev.filter((f) => f.ekskulId !== ekskulId));
    setSignatoriesByEkskul((prev) => {
      const next = { ...prev };
      delete next[ekskulId];
      return next;
    });
    setMemberColumnsByEkskul((prev) => {
      const next = { ...prev };
      delete next[ekskulId];
      return next;
    });
    if (selectedEkskulId === ekskulId) {
      setSelectedEkskulId(remaining[0]?.id ?? '');
    }
  };

  const handleClearDummyData = () => {
    setSchools([]);
    setExtracurriculars([]);
    setSelectedSchoolId('all');
    setSelectedEkskulId('');
    setMembers([]);
    setSessions([]);
    setProkerItems([]);
    setAspects([]);
    setScores([]);
    setTransactions([]);
    setAchievements([]);
    setReports([]);
    setUpcomingSessions([]);
    setDeadlineProkers([]);
    setArchives([]);
    setFinalizedSheets([]);
    setSignatoriesByEkskul({});
    setMemberColumnsByEkskul({});
    setToastMessage(
      'Seluruh data contoh berhasil dibersihkan. Silakan tambahkan sekolah dan ekstrakurikuler Anda.'
    );
  };

  const handleCreatePeriodWithCopy = (
    schoolYear: string,
    copyFromPeriodId: string | null
  ) => {
    const cleanYear = schoolYear.trim() || '2027/2028';
    const existing = periods.find(
      (p) => p.schoolYear.toLowerCase() === cleanYear.toLowerCase()
    );
    if (existing) {
      setActivePeriodId(existing.id);
      setPeriods((prev) => prev.map((p) => ({ ...p, isActive: p.id === existing.id })));
      setToastMessage(`Tahun pelajaran ${existing.label} sudah ada dan diaktifkan.`);
      return;
    }

    const newId = canonicalPeriodIdFromSchoolYear(cleanYear, `periode-${Date.now()}`);
    const { startDate, endDate } = parseSchoolYearDates(cleanYear);
    const newPeriod: AcademicPeriod = {
      id: newId,
      schoolYear: cleanYear,
      label: cleanYear,
      startDate,
      endDate,
      isActive: true,
    };

    setPeriods((prev) => [
      newPeriod,
      ...prev.map((p) => ({ ...p, isActive: false })),
    ]);
    setActivePeriodId(newId);

    if (copyFromPeriodId) {
      const copiedProkers = prokerItems
        .filter((p) => p.periodId === copyFromPeriodId)
        .map((p, idx) => {
          const nextMonths = {} as Record<ProkerMonthKey, ProkerStatus>;
          PROKER_MONTH_KEYS.forEach((m) => {
            const st = p.months[m] ?? 'none';
            nextMonths[m] = st === 'done' ? 'scheduled' : st;
          });
          return {
            ...p,
            id: `pk-${newId}-${idx}-${Date.now()}`,
            periodId: newId,
            months: nextMonths,
          };
        });
      if (copiedProkers.length > 0) {
        setProkerItems((prev) => [...prev, ...copiedProkers]);
      }

      const copiedAspects = aspects
        .filter((a) => a.periodId === copyFromPeriodId)
        .map((a, idx) => ({
          ...a,
          id: `asp-${newId}-${idx}-${Date.now()}`,
          periodId: newId,
        }));
      if (copiedAspects.length > 0) {
        setAspects((prev) => [...prev, ...copiedAspects]);
      }
    }

    const newReportDrafts = extracurriculars
      .filter((e) => e.status !== 'Arsip')
      .map((e) => {
        const sch = schools.find((s) => s.id === e.schoolId);
        return createReportScaffold(e, newPeriod, sch?.city);
      });
    setReports((prev) => [...prev, ...newReportDrafts]);

    setToastMessage(
      copyFromPeriodId
        ? `Tahun pelajaran ${newPeriod.label} dibuat & kerangka proker/aspek berhasil disalin.`
        : `Tahun pelajaran baru ${newPeriod.label} berhasil dibuat.`
    );
  };

  const handleExportFullJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 4,
      profile,
      periods,
      activePeriodId,
      schools,
      extracurriculars,
      members,
      sessions,
      prokerItems,
      aspects,
      scores,
      transactions,
      achievements,
      reports,
      upcomingSessions,
      deadlineProkers,
      archives,
      memberColumnsByEkskul,
      finalizedSheets,
      signatoriesByEkskul,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-extracker-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToastMessage('Backup JSON seluruh data berhasil diunduh.');
  };

  const handleImportFullJson = (jsonText: string) => {
    try {
      const data = JSON.parse(jsonText);
      if (!data || typeof data !== 'object' || !Array.isArray(data.schools)) {
        setToastMessage('Format file JSON backup tidak valid.');
        return;
      }
      const norm = normalizeAcademicBundle({
        periods: Array.isArray(data.periods) ? data.periods : undefined,
        activePeriodId: typeof data.activePeriodId === 'string' ? data.activePeriodId : undefined,
        members: Array.isArray(data.members) ? data.members : undefined,
        sessions: Array.isArray(data.sessions) ? data.sessions : undefined,
        prokerItems: Array.isArray(data.prokerItems) ? data.prokerItems : undefined,
        aspects: Array.isArray(data.aspects) ? data.aspects : undefined,
        transactions: Array.isArray(data.transactions) ? data.transactions : undefined,
        achievements: Array.isArray(data.achievements) ? data.achievements : undefined,
        reports: Array.isArray(data.reports) ? data.reports : undefined,
        upcomingSessions: Array.isArray(data.upcomingSessions) ? data.upcomingSessions : undefined,
        deadlineProkers: Array.isArray(data.deadlineProkers) ? data.deadlineProkers : undefined,
        archives: Array.isArray(data.archives) ? data.archives : undefined,
        finalizedSheets: Array.isArray(data.finalizedSheets) ? data.finalizedSheets : undefined,
      });
      if (data.profile) setProfile(data.profile);
      setPeriods(norm.periods);
      setActivePeriodId(norm.activePeriodId);
      if (Array.isArray(data.schools)) setSchools(data.schools);
      if (Array.isArray(data.extracurriculars)) {
        setExtracurriculars(data.extracurriculars);
      }
      if (Array.isArray(data.members)) setMembers(norm.members);
      if (Array.isArray(data.sessions)) setSessions(norm.sessions);
      if (Array.isArray(data.prokerItems)) setProkerItems(norm.prokerItems);
      if (Array.isArray(data.aspects)) setAspects(norm.aspects);
      if (Array.isArray(data.scores)) setScores(data.scores);
      if (Array.isArray(data.transactions)) setTransactions(norm.transactions);
      if (Array.isArray(data.achievements)) setAchievements(norm.achievements);
      if (Array.isArray(data.reports)) setReports(norm.reports);
      if (Array.isArray(data.upcomingSessions)) {
        setUpcomingSessions(norm.upcomingSessions);
      }
      if (Array.isArray(data.deadlineProkers)) {
        setDeadlineProkers(norm.deadlineProkers);
      }
      if (Array.isArray(data.archives)) setArchives(norm.archives);
      if (data.memberColumnsByEkskul && typeof data.memberColumnsByEkskul === 'object') {
        setMemberColumnsByEkskul(data.memberColumnsByEkskul);
      }
      if (Array.isArray(data.finalizedSheets)) {
        setFinalizedSheets(norm.finalizedSheets);
      }
      if (data.signatoriesByEkskul && typeof data.signatoriesByEkskul === 'object') {
        setSignatoriesByEkskul(data.signatoriesByEkskul);
      }

      setToastMessage('Seluruh data berhasil dipulihkan dari file backup.');
    } catch {
      setToastMessage('Gagal membaca file JSON. Pastikan berkas tidak rusak.');
    }
  };

  const openAbsensi = (ekskulId: string) => {
    setSelectedEkskulId(ekskulId);
    setActiveRoute('absensi-log');
  };

  const openProker = (ekskulId: string) => {
    setSelectedEkskulId(ekskulId);
    setActiveRoute('program-kerja');
  };

  const openReport = (ekskulId: string) => {
    setSelectedEkskulId(ekskulId);
    setActiveRoute('generator-laporan');
  };

  const openMembers = (ekskulId: string) => {
    setSelectedEkskulId(ekskulId);
    setActiveRoute('anggota');
  };

  const openPenilaian = (ekskulId: string) => {
    setSelectedEkskulId(ekskulId);
    setActiveRoute('penilaian');
  };

  const openDokumentasi = (ekskulId: string) => {
    setSelectedEkskulId(ekskulId);
    setActiveRoute('dokumentasi');
  };

  if (fatalError) {
    throw fatalError;
  }

  return (
    <>
      <Layout
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        schools={schools}
        selectedSchoolId={selectedSchoolId}
        onSelectSchool={handleSelectSchool}
        periods={periods}
        activePeriodId={activePeriod.id}
        onSelectPeriod={handleSelectPeriod}
        pageTitle={PAGE_TITLES[activeRoute]}
        draftReports={draftReports}
        onOpenReport={openReport}
        profile={profile}
        authUser={layoutAuthUser}
        authReady={authReady}
        syncStatus={syncStatus}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
      >
        {activeRoute === 'dashboard' && (
          <DashboardView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            members={members}
            sessions={sessions}
            aspects={aspects}
            scores={scores}
            deadlineProkers={deadlineProkers}
            upcomingSessions={upcomingSessions}
            draftReports={draftReports}
            onNavigate={setActiveRoute}
            onOpenAbsensi={openAbsensi}
            onOpenProker={openProker}
            onOpenReport={openReport}
            onUpdateUpcoming={(item) => {
              setUpcomingSessions((prev) =>
                prev.map((u) => (u.id === item.id ? item : u))
              );
              setToastMessage('Jadwal latihan mendatang diperbarui.');
            }}
            onAddUpcoming={(item) => {
              setUpcomingSessions((prev) => [...prev, item]);
              setToastMessage('Jadwal latihan mendatang ditambahkan.');
            }}
            onDeleteUpcoming={(id) => {
              setUpcomingSessions((prev) => prev.filter((u) => u.id !== id));
              setToastMessage('Jadwal latihan dihapus.');
            }}
            onUpdateDeadline={(item) => {
              setDeadlineProkers((prev) =>
                prev.map((d) => (d.id === item.id ? item : d))
              );
              setToastMessage('Ringkasan program kerja tenggat diperbarui.');
            }}
          />
        )}

        {activeRoute === 'absensi-log' && (
          <AbsensiLogView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            selectedEkskulId={selectedEkskulId}
            onSelectEkskul={setSelectedEkskulId}
            members={members}
            sessions={sessions}
            prokerItems={prokerItems}
            onCycleAttendance={handleCycleAttendance}
            onSetAttendanceCode={handleSetAttendanceCode}
            onMarkAllPresent={handleMarkAllPresent}
            onUpdateSession={handleUpdateSession}
            onAddSession={handleAddSession}
            onAddSessionsBulk={handleAddSessionsBulk}
            onDeleteSession={handleDeleteSession}
            onAddMember={handleAddMember}
            onUpdateMember={handleUpdateMember}
            onDeleteMember={handleDeleteMember}
            onUpdateSchool={handleUpdateSchool}
            onUpdateEkskul={handleUpdateEkskul}
            signatoriesByEkskul={signatoriesByEkskul}
            onSaveSignatories={(ekskulId, sigs) =>
              setSignatoriesByEkskul((prev) => ({ ...prev, [ekskulId]: sigs }))
            }
            finalizedSheets={finalizedSheets}
            onFinalizeSheet={(sheet) => setFinalizedSheets((prev) => [...prev, sheet])}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'program-kerja' && (
          <ProgramKerjaView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            selectedEkskulId={selectedEkskulId}
            onSelectEkskul={setSelectedEkskulId}
            prokerItems={prokerItems}
            onToggleMonth={handleToggleProkerMonth}
            onAddProkerItems={handleAddProkerItems}
            onUpdateProkerItem={handleUpdateProkerItem}
            onDeleteProkerItem={handleDeleteProkerItem}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'generator-laporan' && (
          <GeneratorLaporanView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            reports={reports}
            selectedEkskulId={selectedEkskulId}
            onSelectEkskul={setSelectedEkskulId}
            prokerItems={prokerItems}
            members={members}
            sessions={sessions}
            transactions={transactions}
            achievements={achievements}
            onUpdateReport={handleUpdateReport}
            onUpdateSchool={handleUpdateSchool}
            onUpdateEkskul={handleUpdateEkskul}
            onSaveArchiveSnapshot={handleSaveArchiveSnapshot}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'sekolah' && (
          <SekolahSayaView
            schools={schools}
            extracurriculars={extracurriculars}
            defaultCoachName={profile.name}
            onSelectSchoolAndOpenDashboard={(schoolId) => {
              setSelectedSchoolId(schoolId);
              setActiveRoute('dashboard');
            }}
            onAddSchool={handleAddSchool}
            onUpdateSchool={handleUpdateSchool}
            onDeleteSchool={handleDeleteSchool}
            onUpdateEkskul={handleUpdateEkskul}
            onAddEkskul={handleAddEkskul}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'ekstrakurikuler' && (
          <SemuaEkskulView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            defaultCoachName={profile.name}
            onOpenAbsensi={openAbsensi}
            onOpenProker={openProker}
            onOpenReport={openReport}
            onOpenMembers={openMembers}
            onOpenPenilaian={openPenilaian}
            onOpenDokumentasi={openDokumentasi}
            onAddEkskul={handleAddEkskul}
            onUpdateEkskul={handleUpdateEkskul}
            onDeleteEkskul={handleDeleteEkskul}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'kalender' && (
          <KalenderView
            extracurriculars={extracurriculars}
            schools={schools}
            upcomingSessions={upcomingSessions}
            onOpenAbsensi={openAbsensi}
          />
        )}

        {activeRoute === 'anggota' && (
          <DaftarAnggotaView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            members={members}
            selectedEkskulId={selectedEkskulId}
            onSelectEkskul={setSelectedEkskulId}
            memberColumns={
              memberColumnsByEkskul[selectedEkskulId] ?? DEFAULT_MEMBER_COLUMNS
            }
            onUpdateMemberColumns={(cols) =>
              setMemberColumnsByEkskul((prev) => ({
                ...prev,
                [selectedEkskulId]: cols,
              }))
            }
            onAddMember={handleAddMember}
            onAddMembersBulk={handleAddMembersBulk}
            onUpdateMember={handleUpdateMember}
            onUpdateMembersBulk={handleUpdateMembersBulk}
            onDeleteMember={handleDeleteMember}
            onDeleteMembersBulk={handleDeleteMembersBulk}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'penilaian' && (
          <PenilaianView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            selectedEkskulId={selectedEkskulId}
            onSelectEkskul={setSelectedEkskulId}
            members={members}
            sessions={sessions}
            aspects={aspects}
            scores={scores}
            onAddAspect={handleAddAspect}
            onUpdateAspect={handleUpdateAspect}
            onDeleteAspect={handleDeleteAspect}
            onUpsertScore={handleUpsertScore}
            onDeleteScoreHistory={handleDeleteScoreHistory}
            onUpdateMemberAssessment={handleUpdateMemberAssessment}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'dokumentasi' && (
          <DokumentasiView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            selectedEkskulId={selectedEkskulId}
            onSelectEkskul={setSelectedEkskulId}
            sessions={sessions}
            onUpdateSession={handleUpdateSession}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'keuangan-prestasi' && (
          <KeuanganPrestasiView
            schools={schools}
            extracurriculars={extracurriculars}
            selectedSchoolId={selectedSchoolId}
            activePeriod={activePeriod}
            selectedEkskulId={selectedEkskulId}
            onSelectEkskul={setSelectedEkskulId}
            transactions={transactions}
            achievements={achievements}
            onAddTransaction={handleAddTransaction}
            onUpdateTransaction={handleUpdateTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onAddAchievement={handleAddAchievement}
            onUpdateAchievement={handleUpdateAchievement}
            onDeleteAchievement={handleDeleteAchievement}
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'arsip' && (
          <ArsipView
            archives={archives}
            onOpenGenerator={() => setActiveRoute('generator-laporan')}
            onDeleteArchive={(id) =>
              setArchives((prev) => prev.filter((a) => a.id !== id))
            }
            onRenameArchive={(id, title) =>
              setArchives((prev) =>
                prev.map((a) => (a.id === id ? { ...a, title } : a))
              )
            }
            onNotify={setToastMessage}
          />
        )}

        {activeRoute === 'pengaturan' && (
          <PengaturanView
            profile={profile}
            onUpdateProfile={setProfile}
            periods={periods}
            activePeriodId={activePeriod.id}
            onSelectPeriod={handleSelectPeriod}
            onCreatePeriodWithCopy={handleCreatePeriodWithCopy}
            onExportFullJson={handleExportFullJson}
            onImportFullJson={handleImportFullJson}
            onClearDummyData={handleClearDummyData}
            authUser={layoutAuthUser}
            syncStatus={syncStatus}
            onSignInGoogle={handleSignInGoogle}
            onSignOut={handleSignOut}
            onSyncNow={handleSyncNow}
            onNotify={setToastMessage}
          />
        )}
      </Layout>

      {syncConflict && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-gutter-md no-print"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md shadow-xl">
            <div className="flex items-center gap-gutter-sm text-light-primary">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                cloud_sync
              </span>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Ditemukan Data Lokal &amp; Data Cloud
              </h2>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Akun Google <span className="font-medium text-light-on-surface">{syncConflict.email ?? syncConflict.uid}</span> sudah memiliki data tersimpan di cloud, dan perangkat ini juga memiliki data lokal. Pilih cara sinkronisasi agar data Anda tidak hilang:
            </p>
            <div className="grid grid-cols-2 gap-gutter-sm text-sm bg-light-surface-container-low p-gutter-sm rounded border border-light-outline-variant">
              <span className="text-light-on-surface-variant">Data Perangkat Ini</span>
              <span className="font-medium tabular-nums">
                {schools.length} sekolah, {extracurriculars.length} ekskul, {members.length} anggota
              </span>
              <span className="text-light-on-surface-variant">Data Cloud Google</span>
              <span className="font-medium tabular-nums">
                {syncConflict.cloudBundle.schools.length} sekolah,{' '}
                {syncConflict.cloudBundle.extracurriculars.length} ekskul,{' '}
                {syncConflict.cloudBundle.members.length} anggota
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs pt-1">
              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => handleResolveConflict('merge')}
                className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md text-left flex items-center justify-between disabled:opacity-60"
              >
                <span>Gabungkan Data Lokal &amp; Cloud (Disarankan)</span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  merge
                </span>
              </button>
              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => handleResolveConflict('cloud')}
                className="w-full px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary font-label text-label-md text-left flex items-center justify-between disabled:opacity-60"
              >
                <span>Gunakan Data Cloud (Ganti data perangkat ini)</span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  cloud_download
                </span>
              </button>
              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => handleResolveConflict('local')}
                className="w-full px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary font-label text-label-md text-left flex items-center justify-between disabled:opacity-60"
              >
                <span>Unggah Data Perangkat Ini (Timpa data cloud)</span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  cloud_upload
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 bg-light-inverse-surface text-light-inverse-on-surface px-gutter-md py-gutter-sm rounded shadow-lg font-label text-label-md flex items-center gap-gutter-sm no-print"
        >
          <span
            className="material-symbols-outlined text-[18px] text-light-inverse-primary"
            aria-hidden="true"
          >
            check_circle
          </span>
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
