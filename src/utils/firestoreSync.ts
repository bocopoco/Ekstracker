import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AcademicPeriod,
  Achievement,
  ArchivedDocument,
  AssessmentAspect,
  AssessmentScore,
  DeadlineProker,
  Extracurricular,
  FinalizedAttendanceSheet,
  FinancialTransaction,
  Member,
  MemberColumnConfig,
  PembinaProfile,
  ReportDraft,
  School,
  SheetSignatory,
  TrainingSession,
  UpcomingSession,
  WorkProgramItem,
} from '../types/ekskul';

export interface WorkspaceBundle {
  profile: PembinaProfile;
  periods: AcademicPeriod[];
  activePeriodId: string;
  selectedEkskulId: string;
  selectedSchoolId: string;
  schools: School[];
  extracurriculars: Extracurricular[];
  members: Member[];
  sessions: TrainingSession[];
  prokerItems: WorkProgramItem[];
  aspects: AssessmentAspect[];
  scores: AssessmentScore[];
  transactions: FinancialTransaction[];
  achievements: Achievement[];
  reports: ReportDraft[];
  upcomingSessions: UpcomingSession[];
  deadlineProkers: DeadlineProker[];
  archives: ArchivedDocument[];
  memberColumnsByEkskul: Record<string, MemberColumnConfig[]>;
  finalizedSheets: FinalizedAttendanceSheet[];
  signatoriesByEkskul: Record<string, SheetSignatory[]>;
}

export interface SyncMetaCache {
  createdAtMap: Map<string, Timestamp>;
  serializedDocs: Map<string, string>;
  hydrated: boolean;
}

export const SUBCOLLECTION_NAMES = [
  'periods',
  'schools',
  'extracurriculars',
  'members',
  'sessions',
  'prokerItems',
  'aspects',
  'scores',
  'transactions',
  'achievements',
  'reports',
  'upcomingSessions',
  'deadlineProkers',
  'archives',
  'finalizedSheets',
  'ekskulConfigs',
] as const;

export type SubcollectionName = (typeof SUBCOLLECTION_NAMES)[number];

const MAX_BATCH_OPS = 400;

export function sanitizeFirestoreId(raw: string, fallback = 'item'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val : fallback;
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v !== undefined) {
          out[k] = stripUndefinedDeep(v);
        }
      }
      return out as T;
    }
  }
  return value;
}

function sanitizeProfile(p: PembinaProfile): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: clampStr(p?.name, 160, 'Pembina Ekstrakurikuler'),
    role: clampStr(p?.role, 120, 'Pembina Ekstrakurikuler'),
  };
  if (p?.nip !== undefined && p.nip !== '') out.nip = clampStr(p.nip, 60);
  if (p?.email !== undefined && p.email !== '') out.email = clampStr(p.email, 200);
  return out;
}

function sanitizePeriod(p: AcademicPeriod, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(p.id, 'period');
  return {
    id,
    data: {
      id,
      ownerId,
      schoolYear: clampStr(p.schoolYear, 40, '2026/2027'),
      label: clampStr(p.label, 60, '2026/2027'),
      startDate: clampStr(p.startDate, 30, '2026-07-01'),
      endDate: clampStr(p.endDate, 30, '2027-06-30'),
      isActive: Boolean(p.isActive),
    },
  };
}

function sanitizeSchool(s: School, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(s.id, 'school');
  const validLevels = ['SD/MI', 'SMP/MTs', 'SMA/MA', 'SMK'] as const;
  const level = validLevels.includes(s.level) ? s.level : 'SMP/MTs';
  const out: Record<string, unknown> = {
    id,
    ownerId,
    name: clampStr(s.name, 200),
    shortName: clampStr(s.shortName, 100),
    level,
    npsn: clampStr(s.npsn, 40),
    address: clampStr(s.address, 300),
    city: clampStr(s.city, 120),
    province: clampStr(s.province, 120),
    district: clampStr(s.district, 200),
    principalName: clampStr(s.principalName, 160),
    wakaName: clampStr(s.wakaName, 160),
    status: s.status === 'Arsip' ? 'Arsip' : 'Aktif',
  };
  if (s.email !== undefined) out.email = clampStr(s.email, 160);
  if (s.website !== undefined) out.website = clampStr(s.website, 200);
  if (s.phone !== undefined) out.phone = clampStr(s.phone, 60);
  if (s.principalNip !== undefined) out.principalNip = clampStr(s.principalNip, 60);
  return { id, data: out };
}

function sanitizeEkskul(e: Extracurricular, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(e.id, 'eks');
  const out: Record<string, unknown> = {
    id,
    ownerId,
    schoolId: clampStr(e.schoolId, 128),
    name: clampStr(e.name, 200),
    category: e.category === 'Wajib' ? 'Wajib' : 'Pilihan',
    field: clampStr(e.field, 120),
    coachName: clampStr(e.coachName, 160),
    fieldCoachName: clampStr(e.fieldCoachName, 160),
    scheduleDay: clampStr(e.scheduleDay, 60),
    scheduleTime: clampStr(e.scheduleTime, 60),
    location: clampStr(e.location, 200),
    memberCount: clampNum(e.memberCount, 0, 10000, 0),
    attendanceRate: clampNum(e.attendanceRate, 0, 100, 0),
    status: e.status === 'Arsip' ? 'Arsip' : 'Aktif',
  };
  if (e.description !== undefined) out.description = clampStr(e.description, 1000);
  if (e.featuredOnDashboard !== undefined) out.featuredOnDashboard = Boolean(e.featuredOnDashboard);
  return { id, data: out };
}

function sanitizeMember(m: Member, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(m.id, 'member');
  const validPredicates = ['Sangat Baik', 'Baik', 'Cukup', 'Perlu Bimbingan'] as const;
  const predicate = validPredicates.includes(m.predicate) ? m.predicate : 'Baik';
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(m.ekskulId, 128),
    periodId: clampStr(m.periodId, 128),
    name: clampStr(m.name, 200),
    className: clampStr(m.className, 60),
    gender: m.gender === 'P' ? 'P' : 'L',
    nis: clampStr(m.nis, 60),
    status: m.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
    attendance: stripUndefinedDeep(m.attendance ?? {}),
    predicate,
    achievementNote: clampStr(m.achievementNote, 1000),
  };
  if (m.phone !== undefined) out.phone = clampStr(m.phone, 60);
  if (m.orgRole !== undefined) out.orgRole = clampStr(m.orgRole, 120);
  if (m.tier !== undefined) out.tier = clampStr(m.tier, 120);
  if (m.notes !== undefined) out.notes = clampStr(m.notes, 1000);
  if (m.customFields !== undefined) out.customFields = stripUndefinedDeep(m.customFields);
  return { id, data: out };
}

function sanitizeSession(s: TrainingSession, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(s.id, 'session');
  const docUrls = Array.isArray(s.docUrls)
    ? s.docUrls.filter((u): u is string => typeof u === 'string').slice(0, 50)
    : [];
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(s.ekskulId, 128),
    periodId: clampStr(s.periodId, 128),
    monthKey: clampStr(s.monthKey, 20),
    dateLabel: clampStr(s.dateLabel, 40),
    fullDateLabel: clampStr(s.fullDateLabel, 80),
    material: clampStr(s.material, 300),
    method: clampStr(s.method, 300),
    notes: clampStr(s.notes, 2000),
    docUrls,
    status: s.status === 'Terjadwal' ? 'Terjadwal' : 'Tercatat',
  };
  if (s.isActive !== undefined) out.isActive = Boolean(s.isActive);
  if (s.includedInSheet !== undefined) out.includedInSheet = Boolean(s.includedInSheet);
  if (s.goal !== undefined) out.goal = clampStr(s.goal, 500);
  if (s.obstacle !== undefined) out.obstacle = clampStr(s.obstacle, 1000);
  if (s.followUp !== undefined) out.followUp = clampStr(s.followUp, 1000);
  if (typeof s.presentOverride === 'number' && Number.isFinite(s.presentOverride)) {
    out.presentOverride = s.presentOverride;
  }
  if (s.prokerId !== undefined) out.prokerId = clampStr(s.prokerId, 128);
  if (s.prokerTitle !== undefined) out.prokerTitle = clampStr(s.prokerTitle, 300);
  return { id, data: out };
}

function sanitizeProker(p: WorkProgramItem, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(p.id, 'proker');
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(p.ekskulId, 128),
    periodId: clampStr(p.periodId, 128),
    title: clampStr(p.title, 300),
    target: clampStr(p.target, 500),
    pic: clampStr(p.pic, 160),
    months: stripUndefinedDeep(p.months ?? {}),
  };
  if (p.notes !== undefined) out.notes = clampStr(p.notes, 1000);
  return { id, data: out };
}

function sanitizeAspect(a: AssessmentAspect, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(a.id, 'aspect');
  const validTypes = ['Otomatis', 'Satu Sesi', 'Berkala'] as const;
  const type = validTypes.includes(a.type) ? a.type : 'Satu Sesi';
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(a.ekskulId, 128),
    periodId: clampStr(a.periodId, 128),
    name: clampStr(a.name, 200),
    type,
    weight: clampNum(a.weight, 0, 100, 0),
    maxScale: clampNum(a.maxScale, 1, 1000, 100),
    target: clampStr(a.target, 300),
  };
  if (a.dateLabel !== undefined) out.dateLabel = clampStr(a.dateLabel, 80);
  return { id, data: out };
}

function sanitizeScore(s: AssessmentScore, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(`${s.memberId}__${s.aspectId}`, 'score');
  const scoreVal =
    s.score !== null && typeof s.score === 'number' && Number.isFinite(s.score)
      ? clampNum(s.score, 0, 1000, 0)
      : null;
  const out: Record<string, unknown> = {
    id,
    ownerId,
    memberId: clampStr(s.memberId, 128),
    aspectId: clampStr(s.aspectId, 128),
    score: scoreVal,
  };
  if (Array.isArray(s.history)) {
    out.history = s.history.slice(0, 200).map((h) => ({
      date: clampStr(h.date, 40),
      value: clampNum(h.value, 0, 1000, 0),
    }));
  }
  return { id, data: out };
}

function sanitizeTransaction(t: FinancialTransaction, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(t.id, 'tx');
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(t.ekskulId, 128),
    periodId: clampStr(t.periodId, 128),
    date: clampStr(t.date, 40),
    type: t.type === 'Pengeluaran' ? 'Pengeluaran' : 'Pemasukan',
    description: clampStr(t.description, 400),
    sourceOrCategory: clampStr(t.sourceOrCategory, 200),
    volume: clampNum(t.volume, 0, 1000000, 0),
    unit: clampStr(t.unit, 60),
    unitPrice: clampNum(t.unitPrice, 0, 1000000000, 0),
  };
  if (t.receiptNote !== undefined) out.receiptNote = clampStr(t.receiptNote, 400);
  return { id, data: out };
}

function sanitizeAchievement(a: Achievement, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(a.id, 'ach');
  const validLevels = ['Sekolah', 'Kecamatan', 'Kabupaten', 'Provinsi', 'Nasional'] as const;
  const level = validLevels.includes(a.level) ? a.level : 'Sekolah';
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(a.ekskulId, 128),
    periodId: clampStr(a.periodId, 128),
    title: clampStr(a.title, 300),
    level,
    date: clampStr(a.date, 40),
    organizer: clampStr(a.organizer, 240),
    participants: clampStr(a.participants, 500),
    result: clampStr(a.result, 200),
  };
  if (a.certificateNo !== undefined) out.certificateNo = clampStr(a.certificateNo, 160);
  return { id, data: out };
}

function sanitizeReport(r: ReportDraft, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(r.id, 'rep');
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(r.ekskulId, 128),
    periodId: clampStr(r.periodId, 128),
    templateTitle: clampStr(r.templateTitle, 300),
    paperSize: r.paperSize === 'F4' ? 'F4' : 'A4',
    status: r.status === 'Siap Cetak' ? 'Siap Cetak' : 'Draft',
    pendingSummary: clampStr(r.pendingSummary, 500),
    cityDateLabel: clampStr(r.cityDateLabel, 160),
    narratives: stripUndefinedDeep(r.narratives ?? {}),
    monthlyRows: stripUndefinedDeep((r.monthlyRows ?? []).slice(0, 24)),
    chapterStatuses: stripUndefinedDeep(r.chapterStatuses ?? {}),
  };
  if (r.hideEmptyAchievements !== undefined) {
    out.hideEmptyAchievements = Boolean(r.hideEmptyAchievements);
  }
  return { id, data: out };
}

function sanitizeUpcoming(u: UpcomingSession, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(u.id, 'up');
  return {
    id,
    data: {
      id,
      ownerId,
      ekskulId: clampStr(u.ekskulId, 128),
      periodId: clampStr(u.periodId, 128),
      dateTimeLabel: clampStr(u.dateTimeLabel, 120),
      dayName: clampStr(u.dayName, 40),
      startTime: clampStr(u.startTime, 40),
      statusLabel: clampStr(u.statusLabel, 60),
      title: clampStr(u.title, 300),
      location: clampStr(u.location, 200),
    },
  };
}

function sanitizeDeadline(d: DeadlineProker, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(d.id, 'dl');
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(d.ekskulId, 128),
    periodId: clampStr(d.periodId, 128),
    tag: clampStr(d.tag, 120),
    monthLabel: clampStr(d.monthLabel, 60),
    title: clampStr(d.title, 300),
    summary: clampStr(d.summary, 500),
  };
  if (d.isUrgent !== undefined) out.isUrgent = Boolean(d.isUrgent);
  return { id, data: out };
}

function sanitizeArchive(a: ArchivedDocument, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(a.id, 'arch');
  const validTypes = ['PDF', 'DOCX', 'XLSX'] as const;
  const type = validTypes.includes(a.type) ? a.type : 'PDF';
  const out: Record<string, unknown> = {
    id,
    ownerId,
    periodId: clampStr(a.periodId, 128),
    title: clampStr(a.title, 300),
    ekskulName: clampStr(a.ekskulName, 200),
    schoolName: clampStr(a.schoolName, 200),
    period: clampStr(a.period, 60),
    type,
    updatedAt: clampStr(a.updatedAt, 60),
    status: a.status === 'Final' ? 'Final' : 'Draft',
  };
  if (a.snapshotHtml !== undefined) out.snapshotHtml = clampStr(a.snapshotHtml, 480000);
  return { id, data: out };
}

function sanitizeSheet(f: FinalizedAttendanceSheet, ownerId: string): { id: string; data: Record<string, unknown> } {
  const id = sanitizeFirestoreId(f.id, 'sheet');
  const out: Record<string, unknown> = {
    id,
    ownerId,
    ekskulId: clampStr(f.ekskulId, 128),
    periodId: clampStr(f.periodId, 128),
    finalizedAt: clampStr(f.finalizedAt, 60),
    title: clampStr(f.title, 300),
    schoolName: clampStr(f.schoolName, 200),
    yearLabel: clampStr(f.yearLabel, 60),
    monthLabel: clampStr(f.monthLabel, 60),
    paperSize: f.paperSize === 'F4' ? 'F4' : 'A4',
    orientation: f.orientation === 'Landscape' ? 'Landscape' : 'Portrait',
    classLabels: (f.classLabels ?? []).map((x) => clampStr(x, 60)).slice(0, 100),
    sessionIds: (f.sessionIds ?? []).map((x) => clampStr(x, 128)).slice(0, 100),
    dateColumns: stripUndefinedDeep((f.dateColumns ?? []).slice(0, 100)),
    barcodes: (f.barcodes ?? []).map((x) => clampStr(x, 128)).slice(0, 200),
    memberIds: (f.memberIds ?? []).map((x) => clampStr(x, 128)).slice(0, 500),
  };
  if (f.printCode !== undefined) out.printCode = clampStr(f.printCode, 120);
  if (f.schoolId !== undefined) out.schoolId = clampStr(f.schoolId, 128);
  if (f.showClassCol !== undefined) out.showClassCol = Boolean(f.showClassCol);
  if (f.includeNotesCol !== undefined) out.includeNotesCol = Boolean(f.includeNotesCol);
  if (typeof f.extraBlankCols === 'number') out.extraBlankCols = f.extraBlankCols;
  if (f.showLeftBarcode !== undefined) out.showLeftBarcode = Boolean(f.showLeftBarcode);
  if (f.showRightBarcode !== undefined) out.showRightBarcode = Boolean(f.showRightBarcode);
  if (f.showCornerMarks !== undefined) out.showCornerMarks = Boolean(f.showCornerMarks);
  if (f.splitByClass !== undefined) out.splitByClass = Boolean(f.splitByClass);
  if (f.groupByGender !== undefined) out.groupByGender = Boolean(f.groupByGender);
  if (Array.isArray(f.signatories)) {
    out.signatories = stripUndefinedDeep(f.signatories.slice(0, 10));
  }
  if (Array.isArray(f.pagesSnapshot)) {
    out.pagesSnapshot = stripUndefinedDeep(f.pagesSnapshot.slice(0, 120));
  }
  return { id, data: out };
}

function buildEkskulConfigDocs(
  memberColumnsByEkskul: Record<string, MemberColumnConfig[]>,
  signatoriesByEkskul: Record<string, SheetSignatory[]>,
  ownerId: string
): Array<{ id: string; data: Record<string, unknown> }> {
  const keys = new Set([
    ...Object.keys(memberColumnsByEkskul ?? {}),
    ...Object.keys(signatoriesByEkskul ?? {}),
  ]);
  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  keys.forEach((rawKey) => {
    const id = sanitizeFirestoreId(rawKey, 'eks');
    const out: Record<string, unknown> = { id, ownerId };
    if (Array.isArray(memberColumnsByEkskul?.[rawKey])) {
      out.memberColumns = stripUndefinedDeep(memberColumnsByEkskul[rawKey].slice(0, 50));
    }
    if (Array.isArray(signatoriesByEkskul?.[rawKey])) {
      out.signatories = stripUndefinedDeep(signatoriesByEkskul[rawKey].slice(0, 10));
    }
    docs.push({ id, data: out });
  });
  return docs;
}

function buildRootPayload(
  bundle: WorkspaceBundle,
  uid: string,
  email?: string | null,
  displayName?: string | null
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    ownerId: uid,
    profile: sanitizeProfile(bundle.profile),
    activePeriodId: clampStr(bundle.activePeriodId, 128),
    selectedEkskulId: clampStr(bundle.selectedEkskulId, 128),
    selectedSchoolId: clampStr(bundle.selectedSchoolId || 'all', 128, 'all'),
    hasSeededWorkspace: true,
  };
  if (email) out.email = clampStr(email, 200);
  if (displayName) out.displayName = clampStr(displayName, 200);
  return out;
}

function serializeSubcollectionRecords(
  bundle: WorkspaceBundle,
  uid: string
): Record<SubcollectionName, Array<{ id: string; data: Record<string, unknown> }>> {
  return {
    periods: bundle.periods.map((x) => sanitizePeriod(x, uid)),
    schools: bundle.schools.map((x) => sanitizeSchool(x, uid)),
    extracurriculars: bundle.extracurriculars.map((x) => sanitizeEkskul(x, uid)),
    members: bundle.members.map((x) => sanitizeMember(x, uid)),
    sessions: bundle.sessions.map((x) => sanitizeSession(x, uid)),
    prokerItems: bundle.prokerItems.map((x) => sanitizeProker(x, uid)),
    aspects: bundle.aspects.map((x) => sanitizeAspect(x, uid)),
    scores: bundle.scores.map((x) => sanitizeScore(x, uid)),
    transactions: bundle.transactions.map((x) => sanitizeTransaction(x, uid)),
    achievements: bundle.achievements.map((x) => sanitizeAchievement(x, uid)),
    reports: bundle.reports.map((x) => sanitizeReport(x, uid)),
    upcomingSessions: bundle.upcomingSessions.map((x) => sanitizeUpcoming(x, uid)),
    deadlineProkers: bundle.deadlineProkers.map((x) => sanitizeDeadline(x, uid)),
    archives: bundle.archives.map((x) => sanitizeArchive(x, uid)),
    finalizedSheets: bundle.finalizedSheets.map((x) => sanitizeSheet(x, uid)),
    ekskulConfigs: buildEkskulConfigDocs(
      bundle.memberColumnsByEkskul,
      bundle.signatoriesByEkskul,
      uid
    ),
  };
}

export async function checkWorkspaceExists(uid: string): Promise<boolean> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() && Boolean(snap.data()?.hasSeededWorkspace);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

interface PendingOp {
  kind: 'set' | 'delete';
  col: SubcollectionName | '__root__';
  id: string;
  payload?: Record<string, unknown>;
  isArchive?: boolean;
}

async function commitOpsInChunks(uid: string, ops: PendingOp[], meta: SyncMetaCache): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const slice = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    let currentPath = `users/${uid}`;
    try {
      for (const op of slice) {
        const ref =
          op.col === '__root__'
            ? doc(db, 'users', uid)
            : doc(db, 'users', uid, op.col, op.id);
        const key = op.col === '__root__' ? '__root__' : `${op.col}/${op.id}`;
        currentPath = op.col === '__root__' ? `users/${uid}` : `users/${uid}/${op.col}/${op.id}`;
        if (op.kind === 'delete') {
          batch.delete(ref);
        } else if (op.payload) {
          const existingCreatedAt = meta.createdAtMap.get(key);
          const alreadyExistsWithoutTimestamp =
            !existingCreatedAt && meta.serializedDocs.has(key);
          if (alreadyExistsWithoutTimestamp) {
            const updateTs = op.isArchive
              ? { syncedAt: serverTimestamp() }
              : { updatedAt: serverTimestamp() };
            batch.update(ref, { ...op.payload, ...updateTs });
          } else {
            const timestampFields = op.isArchive
              ? {
                  createdAt: existingCreatedAt ?? serverTimestamp(),
                  syncedAt: serverTimestamp(),
                }
              : {
                  createdAt: existingCreatedAt ?? serverTimestamp(),
                  updatedAt: serverTimestamp(),
                };
            batch.set(ref, { ...op.payload, ...timestampFields });
          }
        }
      }
      await batch.commit();
      for (const op of slice) {
        const key = op.col === '__root__' ? '__root__' : `${op.col}/${op.id}`;
        if (op.kind === 'delete') {
          meta.serializedDocs.delete(key);
          meta.createdAtMap.delete(key);
        } else if (op.payload) {
          meta.serializedDocs.set(key, JSON.stringify(op.payload));
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, currentPath);
    }
  }
}

export async function uploadBundleToFirestore(
  uid: string,
  bundle: WorkspaceBundle,
  meta: SyncMetaCache,
  userEmail?: string | null,
  userDisplayName?: string | null,
  replaceExistingRemote = false
): Promise<void> {
  const rootPayload = buildRootPayload(bundle, uid, userEmail, userDisplayName);
  const subRecords = serializeSubcollectionRecords(bundle, uid);
  const ops: PendingOp[] = [
    { kind: 'set', col: '__root__', id: uid, payload: rootPayload },
  ];

  const desiredKeys = new Set<string>(['__root__']);
  for (const col of SUBCOLLECTION_NAMES) {
    for (const item of subRecords[col]) {
      const key = `${col}/${item.id}`;
      desiredKeys.add(key);
      ops.push({
        kind: 'set',
        col,
        id: item.id,
        payload: item.data,
        isArchive: col === 'archives',
      });
    }
  }

  if (replaceExistingRemote) {
    for (const key of meta.serializedDocs.keys()) {
      if (!desiredKeys.has(key) && key !== '__root__') {
        const slash = key.indexOf('/');
        if (slash > 0) {
          const col = key.slice(0, slash) as SubcollectionName;
          const id = key.slice(slash + 1);
          ops.push({ kind: 'delete', col, id });
        }
      }
    }
  }

  await commitOpsInChunks(uid, ops, meta);
}

export async function syncWorkspaceChanges(
  uid: string,
  bundle: WorkspaceBundle,
  meta: SyncMetaCache,
  userEmail?: string | null,
  userDisplayName?: string | null
): Promise<boolean> {
  if (!meta.hydrated) return false;
  const ops: PendingOp[] = [];

  const rootPayload = buildRootPayload(bundle, uid, userEmail, userDisplayName);
  const rootJson = JSON.stringify(rootPayload);
  if (meta.serializedDocs.get('__root__') !== rootJson) {
    ops.push({ kind: 'set', col: '__root__', id: uid, payload: rootPayload });
  }

  const subRecords = serializeSubcollectionRecords(bundle, uid);
  const currentKeys = new Set<string>(['__root__']);

  for (const col of SUBCOLLECTION_NAMES) {
    for (const item of subRecords[col]) {
      const key = `${col}/${item.id}`;
      currentKeys.add(key);
      const nextJson = JSON.stringify(item.data);
      if (meta.serializedDocs.get(key) !== nextJson) {
        ops.push({
          kind: 'set',
          col,
          id: item.id,
          payload: item.data,
          isArchive: col === 'archives',
        });
      }
    }
  }

  for (const existingKey of meta.serializedDocs.keys()) {
    if (!currentKeys.has(existingKey) && existingKey !== '__root__') {
      const slash = existingKey.indexOf('/');
      if (slash > 0) {
        const col = existingKey.slice(0, slash) as SubcollectionName;
        const id = existingKey.slice(slash + 1);
        ops.push({ kind: 'delete', col, id });
      }
    }
  }

  if (ops.length === 0) return false;
  await commitOpsInChunks(uid, ops, meta);
  return true;
}

function stripServerMeta(
  data: DocumentData,
  omitId = false
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === 'ownerId' || k === 'createdAt' || k === 'syncedAt') continue;
    if (k === 'updatedAt' && v && typeof v === 'object' && 'toMillis' in v) continue;
    if (omitId && k === 'id') continue;
    out[k] = v;
  }
  return out;
}

function assembleBundleFromDocs(
  rootData: DocumentData,
  colDocs: Record<SubcollectionName, DocumentData[]>
): WorkspaceBundle {
  const memberColumnsByEkskul: Record<string, MemberColumnConfig[]> = {};
  const signatoriesByEkskul: Record<string, SheetSignatory[]> = {};
  for (const cfg of colDocs.ekskulConfigs) {
    const eid = String(cfg.id ?? '');
    if (!eid) continue;
    if (Array.isArray(cfg.memberColumns)) {
      memberColumnsByEkskul[eid] = cfg.memberColumns as MemberColumnConfig[];
    }
    if (Array.isArray(cfg.signatories)) {
      signatoriesByEkskul[eid] = cfg.signatories as SheetSignatory[];
    }
  }

  return {
    profile: (rootData.profile as PembinaProfile) ?? {
      name: 'Pembina Ekstrakurikuler',
      role: 'Pembina Ekstrakurikuler',
    },
    activePeriodId: String(rootData.activePeriodId ?? '2026-2027'),
    selectedEkskulId: String(rootData.selectedEkskulId ?? ''),
    selectedSchoolId: String(rootData.selectedSchoolId ?? 'all'),
    periods: colDocs.periods.map((d) => stripServerMeta(d) as unknown as AcademicPeriod),
    schools: colDocs.schools.map((d) => stripServerMeta(d) as unknown as School),
    extracurriculars: colDocs.extracurriculars.map(
      (d) => stripServerMeta(d) as unknown as Extracurricular
    ),
    members: colDocs.members.map((d) => stripServerMeta(d) as unknown as Member),
    sessions: colDocs.sessions.map((d) => stripServerMeta(d) as unknown as TrainingSession),
    prokerItems: colDocs.prokerItems.map(
      (d) => stripServerMeta(d) as unknown as WorkProgramItem
    ),
    aspects: colDocs.aspects.map((d) => stripServerMeta(d) as unknown as AssessmentAspect),
    scores: colDocs.scores.map((d) => stripServerMeta(d, true) as unknown as AssessmentScore),
    transactions: colDocs.transactions.map(
      (d) => stripServerMeta(d) as unknown as FinancialTransaction
    ),
    achievements: colDocs.achievements.map(
      (d) => stripServerMeta(d) as unknown as Achievement
    ),
    reports: colDocs.reports.map((d) => stripServerMeta(d) as unknown as ReportDraft),
    upcomingSessions: colDocs.upcomingSessions.map(
      (d) => stripServerMeta(d) as unknown as UpcomingSession
    ),
    deadlineProkers: colDocs.deadlineProkers.map(
      (d) => stripServerMeta(d) as unknown as DeadlineProker
    ),
    archives: colDocs.archives.map((d) => stripServerMeta(d) as unknown as ArchivedDocument),
    finalizedSheets: colDocs.finalizedSheets.map(
      (d) => stripServerMeta(d) as unknown as FinalizedAttendanceSheet
    ),
    memberColumnsByEkskul,
    signatoriesByEkskul,
  };
}

export function subscribeWorkspaceFromFirestore(
  uid: string,
  meta: SyncMetaCache,
  onRemoteBundle: (bundle: WorkspaceBundle) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const unsubscribes: Unsubscribe[] = [];
  const received = new Set<string>();
  const expectedCount = 1 + SUBCOLLECTION_NAMES.length;

  let rootData: DocumentData | null = null;
  const colDocs: Record<SubcollectionName, DocumentData[]> = {
    periods: [],
    schools: [],
    extracurriculars: [],
    members: [],
    sessions: [],
    prokerItems: [],
    aspects: [],
    scores: [],
    transactions: [],
    achievements: [],
    reports: [],
    upcomingSessions: [],
    deadlineProkers: [],
    archives: [],
    finalizedSheets: [],
    ekskulConfigs: [],
  };

  let emitTimer: number | null = null;

  const scheduleEmit = () => {
    if (received.size < expectedCount || !rootData) return;
    if (emitTimer !== null) window.clearTimeout(emitTimer);
    emitTimer = window.setTimeout(() => {
      if (!rootData) return;
      meta.hydrated = true;

      const bundle = assembleBundleFromDocs(rootData, colDocs);

      // Update serialized cache to match remote snapshot so diff doesn't echo back
      const rootPayload = buildRootPayload(
        bundle,
        uid,
        typeof rootData.email === 'string' ? rootData.email : undefined,
        typeof rootData.displayName === 'string' ? rootData.displayName : undefined
      );
      meta.serializedDocs.set('__root__', JSON.stringify(rootPayload));
      const subRecords = serializeSubcollectionRecords(bundle, uid);
      for (const col of SUBCOLLECTION_NAMES) {
        const prefix = `${col}/`;
        for (const existingKey of Array.from(meta.serializedDocs.keys())) {
          if (existingKey.startsWith(prefix)) meta.serializedDocs.delete(existingKey);
        }
        for (const item of subRecords[col]) {
          meta.serializedDocs.set(`${col}/${item.id}`, JSON.stringify(item.data));
        }
      }

      onRemoteBundle(bundle);
    }, 80);
  };

  const handleListenerFailure = (
    error: unknown,
    op: OperationType,
    path: string
  ) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      if (onError && wrapped instanceof Error) {
        onError(wrapped);
        return;
      }
      throw wrapped;
    }
  };

  const rootPath = `users/${uid}`;
  unsubscribes.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          rootData = data;
          if (data.createdAt && typeof data.createdAt === 'object') {
            meta.createdAtMap.set('__root__', data.createdAt as Timestamp);
          }
          received.add('__root__');
          scheduleEmit();
        }
      },
      (error) => handleListenerFailure(error, OperationType.GET, rootPath)
    )
  );

  for (const colName of SUBCOLLECTION_NAMES) {
    const colPath = `users/${uid}/${colName}`;
    const q = query(collection(db, 'users', uid, colName), where('ownerId', '==', uid), limit(500));
    unsubscribes.push(
      onSnapshot(
        q,
        (snap) => {
          const rows: DocumentData[] = [];
          const activePrefix = `${colName}/`;
          for (const key of Array.from(meta.createdAtMap.keys())) {
            if (key.startsWith(activePrefix)) meta.createdAtMap.delete(key);
          }
          snap.forEach((docSnap) => {
            const d = docSnap.data();
            if (d.createdAt && typeof d.createdAt === 'object') {
              meta.createdAtMap.set(`${colName}/${docSnap.id}`, d.createdAt as Timestamp);
            }
            rows.push(d);
          });
          colDocs[colName] = rows;
          received.add(colName);
          scheduleEmit();
        },
        (error) => handleListenerFailure(error, OperationType.LIST, colPath)
      )
    );
  }

  return () => {
    if (emitTimer !== null) window.clearTimeout(emitTimer);
    unsubscribes.forEach((u) => u());
  };
}

function mergeById<T extends { id: string }>(cloudList: T[], localList: T[]): T[] {
  const map = new Map<string, T>();
  cloudList.forEach((item) => map.set(item.id, item));
  localList.forEach((item) => map.set(item.id, item));
  return Array.from(map.values());
}

function mergeScores(cloudList: AssessmentScore[], localList: AssessmentScore[]): AssessmentScore[] {
  const map = new Map<string, AssessmentScore>();
  cloudList.forEach((s) => map.set(`${s.memberId}__${s.aspectId}`, s));
  localList.forEach((s) => map.set(`${s.memberId}__${s.aspectId}`, s));
  return Array.from(map.values());
}

export function mergeWorkspaceBundles(
  local: WorkspaceBundle,
  cloud: WorkspaceBundle
): WorkspaceBundle {
  return {
    profile: local.profile.name ? local.profile : cloud.profile,
    periods: mergeById(cloud.periods, local.periods),
    activePeriodId: local.activePeriodId || cloud.activePeriodId,
    selectedEkskulId: local.selectedEkskulId || cloud.selectedEkskulId,
    selectedSchoolId: local.selectedSchoolId || cloud.selectedSchoolId || 'all',
    schools: mergeById(cloud.schools, local.schools),
    extracurriculars: mergeById(cloud.extracurriculars, local.extracurriculars),
    members: mergeById(cloud.members, local.members),
    sessions: mergeById(cloud.sessions, local.sessions),
    prokerItems: mergeById(cloud.prokerItems, local.prokerItems),
    aspects: mergeById(cloud.aspects, local.aspects),
    scores: mergeScores(cloud.scores, local.scores),
    transactions: mergeById(cloud.transactions, local.transactions),
    achievements: mergeById(cloud.achievements, local.achievements),
    reports: mergeById(cloud.reports, local.reports),
    upcomingSessions: mergeById(cloud.upcomingSessions, local.upcomingSessions),
    deadlineProkers: mergeById(cloud.deadlineProkers, local.deadlineProkers),
    archives: mergeById(cloud.archives, local.archives),
    finalizedSheets: mergeById(cloud.finalizedSheets, local.finalizedSheets),
    memberColumnsByEkskul: {
      ...cloud.memberColumnsByEkskul,
      ...local.memberColumnsByEkskul,
    },
    signatoriesByEkskul: {
      ...cloud.signatoriesByEkskul,
      ...local.signatoriesByEkskul,
    },
  };
}

export async function fetchWorkspaceBundleOnce(
  uid: string,
  meta?: SyncMetaCache
): Promise<WorkspaceBundle | null> {
  const rootPath = `users/${uid}`;
  let rootData: DocumentData | undefined;
  try {
    const rootSnap = await getDoc(doc(db, 'users', uid));
    if (!rootSnap.exists()) return null;
    rootData = rootSnap.data();
    if (meta && rootData.createdAt && typeof rootData.createdAt === 'object') {
      meta.createdAtMap.set('__root__', rootData.createdAt as Timestamp);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, rootPath);
  }

  const colDocs = {} as Record<SubcollectionName, DocumentData[]>;
  await Promise.all(
    SUBCOLLECTION_NAMES.map(async (colName) => {
      const colPath = `users/${uid}/${colName}`;
      try {
        const q = query(
          collection(db, 'users', uid, colName),
          where('ownerId', '==', uid),
          limit(500)
        );
        const snap = await getDocs(q);
        const rows: DocumentData[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          if (meta && d.createdAt && typeof d.createdAt === 'object') {
            meta.createdAtMap.set(`${colName}/${docSnap.id}`, d.createdAt as Timestamp);
          }
          rows.push(d);
        });
        colDocs[colName] = rows;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, colPath);
      }
    })
  );

  const bundle = assembleBundleFromDocs(rootData, colDocs);
  if (meta) {
    const rootPayload = buildRootPayload(
      bundle,
      uid,
      typeof rootData.email === 'string' ? rootData.email : undefined,
      typeof rootData.displayName === 'string' ? rootData.displayName : undefined
    );
    meta.serializedDocs.set('__root__', JSON.stringify(rootPayload));
    const subRecords = serializeSubcollectionRecords(bundle, uid);
    for (const col of SUBCOLLECTION_NAMES) {
      for (const item of subRecords[col]) {
        meta.serializedDocs.set(`${col}/${item.id}`, JSON.stringify(item.data));
      }
    }
  }
  return bundle;
}
