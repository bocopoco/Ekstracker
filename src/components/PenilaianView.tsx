import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AcademicPeriod,
  AssessmentAspect,
  AssessmentScore,
  Extracurricular,
  Member,
  School,
  TrainingSession,
} from '../types/ekskul';
import { sortMembersByClassAndName } from '../utils/memberSortAndGroup';
import {
  exportPenilaianExcel,
  type PenilaianMemberRowData,
} from '../utils/excelExport';

interface PenilaianViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId?: string;
  activePeriod: AcademicPeriod;
  selectedEkskulId: string;
  onSelectEkskul: (id: string) => void;
  members: Member[];
  sessions: TrainingSession[];
  aspects: AssessmentAspect[];
  scores: AssessmentScore[];
  onAddAspect: (aspect: AssessmentAspect) => void;
  onUpdateAspect: (aspect: AssessmentAspect) => void;
  onDeleteAspect: (aspectId: string) => void;
  onUpsertScore: (
    memberId: string,
    aspectId: string,
    score: number | null,
    historyEntry?: { date: string; value: number }
  ) => void;
  onDeleteScoreHistory?: (
    memberId: string,
    aspectId: string,
    historyIndex: number
  ) => void;
  onUpdateMemberAssessment: (
    memberId: string,
    predicate: Member['predicate'],
    note: string
  ) => void;
  onNotify: (msg: string) => void;
}

interface PredicateRule {
  sangatBaikMin: number;
  baikMin: number;
  cukupMin: number;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatCheckpointDate(raw: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-');
    const mIdx = Number(m) - 1;
    const mmm = MONTH_SHORT[mIdx] ?? m;
    return `${d} ${mmm} ${y}`;
  }
  return raw;
}

function formatMonthKeyShort(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-');
  const mIdx = Number(m) - 1;
  return `${MONTH_SHORT[mIdx] ?? m} '${y.slice(-2)}`;
}

function clampToScale(val: number, maxScale: number): number {
  const safeMax = Math.max(1, maxScale);
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(safeMax, Math.round(val)));
}

function parseValidScore(raw: unknown, maxScale: number): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return null;
  return clampToScale(num, maxScale);
}

export const PenilaianView: React.FC<PenilaianViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId = 'all',
  activePeriod,
  selectedEkskulId,
  onSelectEkskul,
  members,
  sessions,
  aspects,
  scores,
  onAddAspect,
  onUpdateAspect,
  onDeleteAspect,
  onUpsertScore,
  onDeleteScoreHistory,
  onUpdateMemberAssessment,
  onNotify,
}) => {
  const [subView, setSubView] = useState<'tabel' | 'grafik'>('tabel');
  const [predicateRule, setPredicateRule] = useState<PredicateRule>({
    sangatBaikMin: 90,
    baikMin: 80,
    cukupMin: 70,
  });
  const [showRuleModal, setShowRuleModal] = useState(false);

  // Add/Edit Aspect Modal
  const [aspectModalOpen, setAspectModalOpen] = useState(false);
  const [editingAspect, setEditingAspect] = useState<AssessmentAspect | null>(null);
  const [aspectForm, setAspectForm] = useState({
    name: '',
    type: 'Satu Sesi' as AssessmentAspect['type'],
    weight: 10,
    maxScale: 100,
    target: '',
    dateLabel: '',
  });

  // Member Progress Drawer
  const [drawerMemberId, setDrawerMemberId] = useState<string | null>(null);
  const [historyDateInput, setHistoryDateInput] = useState<string>(() => getTodayIsoDate());
  const [historyValueInput, setHistoryValueInput] = useState<string>('85');
  const [historyAspectId, setHistoryAspectId] = useState<string>('');

  // Chart Aspect Selector
  const [chartAspectId, setChartAspectId] = useState<string>('');
  const [exportingExcel, setExportingExcel] = useState(false);

  const schoolMap = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);
  const dropdownEkskuls = useMemo(() => {
    const valid =
      schools.length > 0
        ? extracurriculars.filter((e) => schoolMap.has(e.schoolId))
        : extracurriculars;
    if (selectedSchoolId && selectedSchoolId !== 'all') {
      return valid.filter((e) => e.schoolId === selectedSchoolId);
    }
    return valid;
  }, [extracurriculars, schools.length, schoolMap, selectedSchoolId]);

  const activeEkskul =
    dropdownEkskuls.find((e) => e.id === selectedEkskulId) ?? dropdownEkskuls[0];
  const activeEkskulId = activeEkskul?.id ?? '';

  const ekskulMembers = useMemo(
    () =>
      sortMembersByClassAndName(
        members.filter(
          (m) => m.ekskulId === activeEkskulId && m.periodId === activePeriod.id
        )
      ),
    [members, activeEkskulId, activePeriod.id]
  );

  const ekskulSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.ekskulId === activeEkskulId && s.periodId === activePeriod.id)
        .sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
    [sessions, activeEkskulId, activePeriod.id]
  );

  const ekskulAspects = useMemo(
    () =>
      aspects.filter(
        (a) => a.ekskulId === activeEkskulId && a.periodId === activePeriod.id
      ),
    [aspects, activeEkskulId, activePeriod.id]
  );

  // Otomatis pastikan aspek Kehadiran (berjenjang perbulan, default bobot 90%) selalu ada di tiap ekskul & periode
  const seededAttKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!activeEkskul || !activePeriod) return;
    const key = `${activeEkskul.id}__${activePeriod.id}`;
    const hasAttendance = ekskulAspects.some((a) => a.type === 'Otomatis');
    if (!hasAttendance && !seededAttKeysRef.current.has(key)) {
      seededAttKeysRef.current.add(key);
      onAddAspect({
        id: `asp-att-${activeEkskul.id}-${activePeriod.id}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        name: 'Kehadiran',
        type: 'Otomatis',
        weight: 90,
        maxScale: 100,
        target: 'Otomatis berjenjang per bulan (≥ 85% hadir)',
      });
    }
  }, [activeEkskul, activePeriod, ekskulAspects, onAddAspect]);

  // Hitung riwayat kehadiran berjenjang otomatis per bulan
  const computeMonthlyAttendanceHistory = (
    m: Member,
    maxScale: number
  ): Array<{
    monthKey: string;
    label: string;
    value: number;
    pct: number;
    present: number;
    total: number;
  }> => {
    if (ekskulSessions.length === 0) return [];
    const byMonth = new Map<string, TrainingSession[]>();
    ekskulSessions.forEach((s) => {
      const mk = s.monthKey || getTodayIsoDate().slice(0, 7);
      const arr = byMonth.get(mk) ?? [];
      arr.push(s);
      byMonth.set(mk, arr);
    });
    return Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, list]) => {
        const present = list.filter((s) => (m.attendance[s.id] ?? 'H') === 'H').length;
        const pct = Math.round((present / list.length) * 100);
        const value = clampToScale((pct / 100) * maxScale, maxScale);
        return {
          monthKey,
          label: formatMonthKeyShort(monthKey),
          value,
          pct,
          present,
          total: list.length,
        };
      });
  };

  const computeAttendanceScore = (m: Member, maxScale = 100): number => {
    if (ekskulSessions.length === 0) {
      return clampToScale(
        ((activeEkskul?.attendanceRate ?? 100) / 100) * maxScale,
        maxScale
      );
    }
    const present = ekskulSessions.filter(
      (s) => (m.attendance[s.id] ?? 'H') === 'H'
    ).length;
    const ratio = present / ekskulSessions.length;
    return clampToScale(ratio * maxScale, maxScale);
  };

  const getScoreRecord = (memberId: string, aspectId: string) =>
    scores.find((s) => s.memberId === memberId && s.aspectId === aspectId);

  const computeWeightedFinal = (
    m: Member
  ): { finalScore: number | null; gradedCount: number } => {
    if (ekskulAspects.length === 0) return { finalScore: null, gradedCount: 0 };
    let weightedSum = 0;
    let totalWeight = 0;
    let gradedCount = 0;

    for (const asp of ekskulAspects) {
      let val: number | null = null;
      if (asp.type === 'Otomatis') {
        val = computeAttendanceScore(m, asp.maxScale);
      } else {
        const rec = getScoreRecord(m.id, asp.id);
        val = parseValidScore(rec?.score, asp.maxScale);
      }

      if (val !== null) {
        const normalized =
          asp.maxScale === 100 ? val : (val / Math.max(1, asp.maxScale)) * 100;
        weightedSum += normalized * asp.weight;
        totalWeight += asp.weight;
        gradedCount += 1;
      }
    }

    if (totalWeight === 0) return { finalScore: null, gradedCount: 0 };
    return {
      finalScore: Math.round(weightedSum / totalWeight),
      gradedCount,
    };
  };

  const getAutoPredicate = (
    score: number | null,
    fallback: Member['predicate']
  ): Member['predicate'] => {
    if (score === null) return fallback;
    if (score >= predicateRule.sangatBaikMin) return 'Sangat Baik';
    if (score >= predicateRule.baikMin) return 'Baik';
    if (score >= predicateRule.cukupMin) return 'Cukup';
    return 'Perlu Bimbingan';
  };

  const totalWeight = ekskulAspects.reduce((s, a) => s + a.weight, 0);

  const openAddAspect = () => {
    setEditingAspect(null);
    const hasAtt = ekskulAspects.some((a) => a.type === 'Otomatis');
    const remaining = Math.max(5, 100 - totalWeight);
    setAspectForm({
      name: hasAtt ? '' : 'Kehadiran',
      type: hasAtt ? 'Berkala' : 'Otomatis',
      weight: hasAtt ? Math.min(remaining, 20) : 90,
      maxScale: 100,
      target: hasAtt ? '' : 'Otomatis berjenjang per bulan (≥ 85% hadir)',
      dateLabel: formatCheckpointDate(getTodayIsoDate()),
    });
    setAspectModalOpen(true);
  };

  const openEditAspect = (asp: AssessmentAspect) => {
    setEditingAspect(asp);
    setAspectForm({
      name: asp.name,
      type: asp.type,
      weight: asp.weight,
      maxScale: asp.maxScale,
      target: asp.target,
      dateLabel: asp.dateLabel ?? '',
    });
    setAspectModalOpen(true);
  };

  const handleSaveAspect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aspectForm.name.trim()) return;
    const nextMaxScale = Math.max(1, Number(aspectForm.maxScale) || 100);
    if (editingAspect) {
      onUpdateAspect({
        ...editingAspect,
        name: aspectForm.name.trim(),
        type: aspectForm.type,
        weight: Math.max(0, Math.min(100, Number(aspectForm.weight) || 0)),
        maxScale: nextMaxScale,
        target: aspectForm.target.trim(),
        dateLabel: aspectForm.dateLabel.trim() || undefined,
      });
      onNotify(`Aspek penilaian "${aspectForm.name.trim()}" diperbarui.`);
    } else if (activeEkskul) {
      onAddAspect({
        id: `asp-${Date.now()}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        name: aspectForm.name.trim(),
        type: aspectForm.type,
        weight: Math.max(
          0,
          Math.min(100, Number(aspectForm.weight) || (aspectForm.type === 'Otomatis' ? 90 : 10))
        ),
        maxScale: nextMaxScale,
        target:
          aspectForm.target.trim() ||
          (aspectForm.type === 'Otomatis'
            ? 'Otomatis berjenjang per bulan (≥ 85% hadir)'
            : 'Tercapai sesuai target sesi'),
        dateLabel: aspectForm.dateLabel.trim() || undefined,
      });
      onNotify(`Aspek baru "${aspectForm.name.trim()}" ditambahkan.`);
    }
    setAspectModalOpen(false);
  };

  const drawerMember = ekskulMembers.find((m) => m.id === drawerMemberId) ?? null;
  const nonAutoAspects = useMemo(
    () => ekskulAspects.filter((a) => a.type !== 'Otomatis'),
    [ekskulAspects]
  );
  const periodicAspects = useMemo(
    () => ekskulAspects.filter((a) => a.type === 'Berkala'),
    [ekskulAspects]
  );

  const selectedHistoryAspect =
    nonAutoAspects.find((a) => a.id === historyAspectId) ?? nonAutoAspects[0];

  const openMemberDrawer = (m: Member) => {
    const defaultAsp = periodicAspects[0] ?? nonAutoAspects[0];
    setDrawerMemberId(m.id);
    setHistoryDateInput(getTodayIsoDate());
    if (defaultAsp) {
      setHistoryAspectId(defaultAsp.id);
      const existingRec = getScoreRecord(m.id, defaultAsp.id);
      const initialVal =
        existingRec?.score !== null && existingRec?.score !== undefined
          ? clampToScale(existingRec.score, defaultAsp.maxScale)
          : Math.round(defaultAsp.maxScale * 0.85);
      setHistoryValueInput(String(initialVal));
    } else {
      setHistoryAspectId('');
      setHistoryValueInput('85');
    }
  };

  const handleSelectHistoryAspect = (nextAspId: string) => {
    setHistoryAspectId(nextAspId);
    const nextAsp = nonAutoAspects.find((a) => a.id === nextAspId);
    if (nextAsp && drawerMember) {
      const existing = getScoreRecord(drawerMember.id, nextAsp.id);
      const base =
        existing?.score !== null && existing?.score !== undefined
          ? existing.score
          : Number(historyValueInput) || Math.round(nextAsp.maxScale * 0.85);
      setHistoryValueInput(String(clampToScale(base, nextAsp.maxScale)));
    }
  };

  const aspectAverages = useMemo(() => {
    return ekskulAspects.map((asp) => {
      const vals: number[] = [];
      for (const m of ekskulMembers) {
        if (asp.type === 'Otomatis') {
          vals.push(computeAttendanceScore(m, asp.maxScale));
        } else {
          const rec = getScoreRecord(m.id, asp.id);
          const parsed = parseValidScore(rec?.score, asp.maxScale);
          if (parsed !== null) {
            vals.push(parsed);
          }
        }
      }
      const avg =
        vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
      return { aspect: asp, avg, count: vals.length };
    });
  }, [ekskulAspects, ekskulMembers, scores, ekskulSessions]);

  const progressiveAspects = useMemo(
    () => ekskulAspects.filter((a) => a.type === 'Berkala' || a.type === 'Otomatis'),
    [ekskulAspects]
  );
  const selectedChartAspect =
    progressiveAspects.find((a) => a.id === chartAspectId) ??
    periodicAspects[0] ??
    progressiveAspects[0];

  const chartSeriesData = useMemo(() => {
    if (!selectedChartAspect) return { labels: [] as string[], lines: [] as Array<{ member: Member; values: number[]; color: string }> };
    const colors = ['#003441', '#146C2E', '#0369A1', '#854D0E'];
    const sampleMembers = ekskulMembers.slice(0, 4);

    if (selectedChartAspect.type === 'Otomatis') {
      const monthKeys = Array.from(
        new Set(ekskulSessions.map((s) => s.monthKey).filter(Boolean))
      ).sort();
      const labels = monthKeys.map(formatMonthKeyShort);
      const lines = sampleMembers.map((m, idx) => {
        const monthly = computeMonthlyAttendanceHistory(m, selectedChartAspect.maxScale);
        const byKey = new Map(monthly.map((pt) => [pt.monthKey, pt.value]));
        const values = monthKeys.map((mk) => byKey.get(mk) ?? 0);
        return { member: m, values, color: colors[idx % colors.length] };
      });
      return { labels, lines };
    }

    // Berkala aspect: collect ordered checkpoint dates across sampled members
    const dateOrder: string[] = [];
    const seenDates = new Set<string>();
    sampleMembers.forEach((m) => {
      const rec = getScoreRecord(m.id, selectedChartAspect.id);
      (rec?.history ?? []).forEach((h) => {
        if (!seenDates.has(h.date)) {
          seenDates.add(h.date);
          dateOrder.push(h.date);
        }
      });
    });

    if (dateOrder.length === 0) {
      return { labels: [], lines: [] };
    }

    const labels = dateOrder.map(formatCheckpointDate);
    const lines = sampleMembers.map((m, idx) => {
      const rec = getScoreRecord(m.id, selectedChartAspect.id);
      const byDate = new Map((rec?.history ?? []).map((h) => [h.date, h.value]));
      let lastKnown = rec?.score ?? 0;
      const values = dateOrder.map((dt) => {
        const found = byDate.get(dt);
        if (found !== undefined) {
          lastKnown = clampToScale(found, selectedChartAspect.maxScale);
        }
        return clampToScale(lastKnown ?? 0, selectedChartAspect.maxScale);
      });
      return { member: m, values, color: colors[idx % colors.length] };
    });

    return { labels, lines };
  }, [selectedChartAspect, ekskulMembers, ekskulSessions, scores]);

  const parsedHistoryValue = selectedHistoryAspect
    ? clampToScale(Number(historyValueInput), selectedHistoryAspect.maxScale)
    : 0;

  const handleExportExcel = async () => {
    if (!activeEkskul || exportingExcel) return;
    setExportingExcel(true);
    try {
      const rows: PenilaianMemberRowData[] = ekskulMembers.map((m) => {
        const { finalScore } = computeWeightedFinal(m);
        const predicate = getAutoPredicate(finalScore, m.predicate);
        const aspectCells = ekskulAspects.map((asp) => {
          if (asp.type === 'Otomatis') {
            const attScore = computeAttendanceScore(m, asp.maxScale);
            const monthly = computeMonthlyAttendanceHistory(m, asp.maxScale);
            const displayText =
              asp.maxScale === 100 ? `${attScore}%` : `${attScore}/${asp.maxScale}`;
            const monthlyNote =
              monthly.length > 0
                ? monthly
                    .map((pt) => `${pt.label}: ${pt.value} (${pt.present}/${pt.total})`)
                    .join(', ')
                : undefined;
            return {
              aspect: asp,
              rawScore: attScore,
              displayText,
              monthlyNote,
            };
          }
          const rec = getScoreRecord(m.id, asp.id);
          const rawScore = parseValidScore(rec?.score, asp.maxScale);
          return {
            aspect: asp,
            rawScore,
            displayText: rawScore !== null ? String(rawScore) : '—',
            historyEntries: rec?.history,
          };
        });
        return {
          member: m,
          aspectCells,
          finalScore,
          predicate,
        };
      });

      await exportPenilaianExcel({
        ekskul: activeEkskul,
        school: schoolMap.get(activeEkskul.schoolId),
        period: activePeriod,
        aspects: ekskulAspects,
        totalWeight,
        rows,
        aspectAverages,
      });
      onNotify(`File Excel penilaian ${activeEkskul.name} berhasil diunduh.`);
    } catch (err) {
      console.error(err);
      onNotify('Gagal mengekspor Excel penilaian. Silakan coba lagi.');
    } finally {
      setExportingExcel(false);
    }
  };

  if (!activeEkskul) {
    const selectedSchoolObj =
      selectedSchoolId !== 'all' ? schoolMap.get(selectedSchoolId) : undefined;
    return (
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-2">
        <h2 className="font-headline text-title-lg text-light-on-surface">
          Belum ada ekstrakurikuler tersedia
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant">
          {selectedSchoolObj
            ? `${selectedSchoolObj.name} belum memiliki ekstrakurikuler terkait. Tambahkan atau kaitkan ekstrakurikuler pada menu Sekolah Saya atau Semua Ekstrakurikuler.`
            : 'Belum ada ekstrakurikuler yang terdaftar. Silakan tambahkan sekolah dan ekstrakurikuler terlebih dahulu.'}
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Bar Konteks & Kontrol */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label className="font-label text-label-sm text-light-on-surface-variant">
              Ekstrakurikuler ({activePeriod.label})
            </label>
            <select
              value={activeEkskul.id}
              onChange={(e) => onSelectEkskul(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-lg text-light-on-surface py-1.5 px-gutter-sm"
            >
              {dropdownEkskuls.map((e) => {
                const sc = schoolMap.get(e.schoolId);
                return (
                  <option key={e.id} value={e.id}>
                    {e.name}
                    {sc ? ` (${sc.name})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Tampilan
            </span>
            <div className="inline-flex items-center gap-gutter-xs p-1 rounded bg-light-surface-container border border-light-outline-variant">
              <button
                type="button"
                onClick={() => setSubView('tabel')}
                className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors ${
                  subView === 'tabel'
                    ? 'bg-light-surface-container-lowest text-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Tabel Penilaian
              </button>
              <button
                type="button"
                onClick={() => setSubView('grafik')}
                className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors ${
                  subView === 'grafik'
                    ? 'bg-light-surface-container-lowest text-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Grafik Perkembangan
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportingExcel}
            className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low disabled:opacity-60 font-label text-label-md text-light-on-surface transition-colors"
            title="Unduh rekap penilaian & riwayat capaian ke Excel (.xlsx)"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-success"
              aria-hidden="true"
            >
              <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
              <polyline points="14 2 14 8 20 8" />
              <path d="M8 13h8" />
              <path d="M8 17h8" />
              <path d="M10 9H8" />
            </svg>
            <span>{exportingExcel ? 'Menyiapkan...' : 'Excel'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRuleModal(true)}
            className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-md text-light-on-surface"
          >
            Atur Predikat
          </button>
          <button
            type="button"
            onClick={openAddAspect}
            className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-md text-light-primary"
          >
            + Tambah Aspek
          </button>
          <button
            type="button"
            onClick={() =>
              onNotify(`Penilaian ${activeEkskul.name} (${activePeriod.label}) tersimpan.`)
            }
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
          >
            Simpan Penilaian
          </button>
        </div>
      </section>

      {subView === 'tabel' ? (
        <div className="flex flex-col gap-gutter-md">
          {/* Ringkasan Aspek (Klik chip aspek untuk ubah bobot/nama/skala maks/hapus) */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm px-1">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant mr-1">
                Aspek Aktif (Klik untuk atur):
              </span>
              {ekskulAspects.map((asp) => (
                <button
                  key={asp.id}
                  type="button"
                  onClick={() => openEditAspect(asp)}
                  className="px-gutter-sm py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary font-label text-label-sm text-light-on-surface transition-colors tabular-nums"
                >
                  {asp.name} • {asp.weight}% (Maks {asp.maxScale} •{' '}
                  {asp.type === 'Otomatis' ? 'Otomatis/Bulan' : asp.type})
                </button>
              ))}
            </div>
            <span
              className={`font-label text-label-sm tabular-nums ${
                totalWeight === 100 ? 'text-success' : 'text-warning'
              }`}
            >
              Total Bobot: {totalWeight}%
            </span>
          </div>

          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant w-12">
                      No
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant min-w-[180px]">
                      Nama Anggota
                    </th>
                    {ekskulAspects.map((asp) => (
                      <th
                        key={asp.id}
                        className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant text-center min-w-[125px]"
                      >
                        <button
                          type="button"
                          onClick={() => openEditAspect(asp)}
                          className="hover:text-light-primary transition-colors"
                          title="Klik untuk edit bobot & skala maksimal aspek"
                        >
                          {asp.name} ({asp.weight}%)
                        </button>
                        <span className="block font-label text-[11px] font-normal text-light-on-surface-variant">
                          {asp.type === 'Otomatis'
                            ? 'Otomatis / Bulan'
                            : `Maks ${asp.maxScale} • ${asp.type}`}
                        </span>
                      </th>
                    ))}
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right tabular-nums">
                      Nilai Akhir
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                      Predikat
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant min-w-[200px]">
                      Catatan Deskriptif
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {ekskulMembers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={ekskulAspects.length + 5}
                        className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                      >
                        Belum ada anggota untuk {activeEkskul.name} pada periode {activePeriod.label}.
                      </td>
                    </tr>
                  ) : (
                    ekskulMembers.map((m, idx) => {
                      const { finalScore } = computeWeightedFinal(m);
                      const autoPred = getAutoPredicate(finalScore, m.predicate);
                      return (
                        <tr
                          key={m.id}
                          className={`transition-colors ${
                            idx % 2 === 1
                              ? 'bg-[#F4F6F9] hover:bg-light-surface-container-low'
                              : 'hover:bg-light-surface-container-low'
                          }`}
                        >
                          <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <button
                              type="button"
                              onClick={() => openMemberDrawer(m)}
                              className="text-left group"
                            >
                              <span className="font-body text-body-md font-semibold text-light-on-surface group-hover:text-light-primary block">
                                {m.name}
                              </span>
                              <span className="font-label text-label-sm text-light-on-surface-variant">
                                {m.className} {m.tier ? `• ${m.tier}` : ''}
                              </span>
                            </button>
                          </td>

                          {ekskulAspects.map((asp) => {
                            if (asp.type === 'Otomatis') {
                              const attScore = computeAttendanceScore(m, asp.maxScale);
                              const monthly = computeMonthlyAttendanceHistory(m, asp.maxScale);
                              return (
                                <td
                                  key={asp.id}
                                  className="px-gutter-sm py-gutter-sm text-center font-body text-body-md tabular-nums"
                                >
                                  <div className="font-semibold text-light-on-surface">
                                    {asp.maxScale === 100
                                      ? `${attScore}%`
                                      : `${attScore}/${asp.maxScale}`}
                                  </div>
                                  {monthly.length > 0 && (
                                    <div className="text-[11px] text-light-on-surface-variant truncate max-w-[140px] mx-auto">
                                      {monthly
                                        .slice(-2)
                                        .map((pt) => `${pt.label.split(' ')[0]}:${pt.value}`)
                                        .join(' • ')}
                                    </div>
                                  )}
                                </td>
                              );
                            }

                            const rec = getScoreRecord(m.id, asp.id);
                            const clampedVal = parseValidScore(rec?.score, asp.maxScale);

                            return (
                              <td key={asp.id} className="px-gutter-sm py-gutter-sm text-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={asp.maxScale}
                                  placeholder="—"
                                  value={clampedVal === null ? '' : clampedVal}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    onUpsertScore(
                                      m.id,
                                      asp.id,
                                      parseValidScore(raw, asp.maxScale)
                                    );
                                  }}
                                  className="w-16 text-center rounded border border-light-outline-variant bg-light-surface-container-lowest px-1.5 py-1 font-body text-body-md tabular-nums focus:border-light-primary focus:outline-none"
                                />
                              </td>
                            );
                          })}

                          <td className="px-gutter-md py-gutter-sm text-right font-headline text-title-md text-light-on-surface tabular-nums">
                            {finalScore !== null ? finalScore : '—'}
                          </td>

                          <td className="px-gutter-md py-gutter-sm">
                            <span
                              className={`inline-flex px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${
                                autoPred === 'Sangat Baik'
                                  ? 'bg-success-container text-on-success-container'
                                  : autoPred === 'Baik'
                                  ? 'bg-light-secondary-container text-light-on-secondary-container'
                                  : 'bg-warning-container text-on-warning-container'
                              }`}
                            >
                              {autoPred}
                            </span>
                          </td>

                          <td className="px-gutter-md py-gutter-sm">
                            <input
                              type="text"
                              value={m.achievementNote}
                              onChange={(e) =>
                                onUpdateMemberAssessment(m.id, autoPred, e.target.value)
                              }
                              className="w-full rounded border border-transparent hover:border-light-outline-variant focus:border-light-primary bg-transparent focus:bg-light-surface-container-lowest px-2 py-1 font-body text-body-md focus:outline-none"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm font-label text-label-sm text-light-on-surface-variant">
              <span>
                Kehadiran otomatis berjenjang per bulan • Aspek yang belum diisi tidak dihitung sebagai 0 dalam Nilai Akhir.
              </span>
              <span>Klik nama anggota untuk melihat &amp; menambah checkpoint perkembangan.</span>
            </div>
          </div>
        </div>
      ) : (
        /* Tab Grafik Perkembangan */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
          <section className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Rata-rata Capaian per Aspek
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Menghitung anggota yang sudah dinilai pada periode {activePeriod.label}.
              </p>
            </div>
            <div className="flex flex-col gap-gutter-sm pt-1">
              {aspectAverages.map(({ aspect, avg, count }) => (
                <div key={aspect.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between font-label text-label-md">
                    <span className="text-light-on-surface">{aspect.name}</span>
                    <span className="text-light-primary tabular-nums">
                      {avg} / {aspect.maxScale} ({count} dinilai)
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-sm bg-light-surface-container overflow-hidden">
                    <div
                      className="h-full bg-light-primary transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (avg / Math.max(1, aspect.maxScale)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface">
                  Kurva Perkembangan Anggota
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Tren capaian berjenjang per bulan / checkpoint (Maks:{' '}
                  {selectedChartAspect?.maxScale ?? 100}).
                </p>
              </div>
              {progressiveAspects.length > 0 && (
                <select
                  value={selectedChartAspect?.id ?? ''}
                  onChange={(e) => setChartAspectId(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1 font-label text-label-sm"
                >
                  {progressiveAspects.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type === 'Otomatis' ? 'Per Bulan' : 'Berkala'})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {chartSeriesData.labels.length === 0 ? (
              <div className="py-10 text-center font-body text-body-md text-light-on-surface-variant border border-dashed border-light-outline-variant rounded">
                Belum ada riwayat bulan atau checkpoint untuk aspek ini.
              </div>
            ) : (
              <>
                <svg
                  viewBox="0 0 420 180"
                  className="w-full h-48 overflow-visible"
                  aria-label="Grafik perkembangan anggota"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                    const maxS = Math.max(1, selectedChartAspect?.maxScale ?? 100);
                    const tickVal = Math.round(maxS * frac);
                    const y = 150 - frac * 120;
                    return (
                      <g key={frac}>
                        <line x1={36} y1={y} x2={400} y2={y} stroke="#E1E2E4" strokeWidth="1" />
                        <text x={30} y={y + 4} textAnchor="end" fontSize="10" fill="#70787C">
                          {tickVal}
                        </text>
                      </g>
                    );
                  })}
                  {chartSeriesData.labels.map((lbl, idx) => {
                    const count = chartSeriesData.labels.length;
                    const x =
                      count === 1 ? 218 : 60 + (idx / Math.max(1, count - 1)) * 320;
                    return (
                      <text
                        key={`${lbl}-${idx}`}
                        x={x}
                        y={170}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#40484B"
                      >
                        {lbl}
                      </text>
                    );
                  })}
                  {chartSeriesData.lines.map((line) => {
                    const maxS = Math.max(1, selectedChartAspect?.maxScale ?? 100);
                    const count = line.values.length;
                    const coords = line.values.map((v, i) => {
                      const x =
                        count === 1 ? 218 : 60 + (i / Math.max(1, count - 1)) * 320;
                      const frac = Math.min(1, Math.max(0, v / maxS));
                      const y = 150 - frac * 120;
                      return { x, y };
                    });
                    const pts = coords.map((c) => `${c.x},${c.y}`).join(' ');
                    return (
                      <g key={line.member.id}>
                        {coords.length > 1 && (
                          <polyline
                            fill="none"
                            stroke={line.color}
                            strokeWidth="2.5"
                            points={pts}
                          />
                        )}
                        {coords.map((c, i) => (
                          <circle key={i} cx={c.x} cy={c.y} r="4" fill={line.color} />
                        ))}
                      </g>
                    );
                  })}
                </svg>
                <div className="flex flex-wrap gap-gutter-md font-label text-label-sm">
                  {chartSeriesData.lines.map((line) => (
                    <span
                      key={line.member.id}
                      className="inline-flex items-center gap-1.5 text-light-on-surface-variant"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: line.color }}
                      />
                      {line.member.name}
                    </span>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* Modal Tambah / Edit Aspek Penilaian */}
      {aspectModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveAspect}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {editingAspect ? 'Edit Aspek Penilaian' : 'Tambah Aspek Penilaian'}
            </h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Nama Aspek
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Teknik Passing / Lagu Daerah"
                value={aspectForm.name}
                onChange={(e) => setAspectForm((p) => ({ ...p, name: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Jenis
                </label>
                <select
                  value={aspectForm.type}
                  onChange={(e) => {
                    const nextType = e.target.value as AssessmentAspect['type'];
                    setAspectForm((p) => ({
                      ...p,
                      type: nextType,
                      weight:
                        !editingAspect && nextType === 'Otomatis' ? 90 : p.weight,
                      name:
                        !editingAspect && nextType === 'Otomatis' && !p.name.trim()
                          ? 'Kehadiran'
                          : p.name,
                    }));
                  }}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Otomatis">Otomatis / Bulan</option>
                  <option value="Satu Sesi">Satu Sesi</option>
                  <option value="Berkala">Berkala</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Bobot (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={aspectForm.weight}
                  onChange={(e) =>
                    setAspectForm((p) => ({ ...p, weight: Number(e.target.value) }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Skala Maks
                </label>
                <input
                  type="number"
                  min={1}
                  value={aspectForm.maxScale}
                  onChange={(e) =>
                    setAspectForm((p) => ({
                      ...p,
                      maxScale: Math.max(1, Number(e.target.value)),
                    }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 tabular-nums"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Target Capaian
              </label>
              <input
                type="text"
                value={aspectForm.target}
                onChange={(e) => setAspectForm((p) => ({ ...p, target: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              {editingAspect && ekskulAspects.length > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAspect(editingAspect.id);
                    setAspectModalOpen(false);
                    onNotify(`Aspek "${editingAspect.name}" dihapus.`);
                  }}
                  className="text-light-error hover:underline font-label text-label-md"
                >
                  Hapus Aspek
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setAspectModalOpen(false)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan Aspek
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal Atur Ambang Predikat */}
      {showRuleModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-sm w-full p-gutter-lg flex flex-col gap-gutter-md">
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Ambang Batas Predikat
            </h3>
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md">Sangat Baik (&ge;)</span>
                <input
                  type="number"
                  value={predicateRule.sangatBaikMin}
                  onChange={(e) =>
                    setPredicateRule((p) => ({ ...p, sangatBaikMin: Number(e.target.value) }))
                  }
                  className="w-20 rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1 text-right tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md">Baik (&ge;)</span>
                <input
                  type="number"
                  value={predicateRule.baikMin}
                  onChange={(e) =>
                    setPredicateRule((p) => ({ ...p, baikMin: Number(e.target.value) }))
                  }
                  className="w-20 rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1 text-right tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md">Cukup (&ge;)</span>
                <input
                  type="number"
                  value={predicateRule.cukupMin}
                  onChange={(e) =>
                    setPredicateRule((p) => ({ ...p, cukupMin: Number(e.target.value) }))
                  }
                  className="w-20 rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1 text-right tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowRuleModal(false);
                  onNotify('Ambang batas predikat diperbarui.');
                }}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Riwayat Perkembangan & Checkpoint Siswa */}
      {drawerMember && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
        >
          <div className="bg-light-surface-container-lowest border-l border-light-outline-variant w-full max-w-md h-full overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
              <div>
                <h3 className="font-headline text-title-lg text-light-on-surface">
                  {drawerMember.name}
                </h3>
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  {drawerMember.className} • {drawerMember.tier || activeEkskul.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerMemberId(null)}
                className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
              >
                Tutup
              </button>
            </div>

            {/* Bagian 1: Kehadiran Berjenjang Otomatis Perbulan */}
            {ekskulAspects
              .filter((a) => a.type === 'Otomatis')
              .map((asp) => {
                const overall = computeAttendanceScore(drawerMember, asp.maxScale);
                const monthly = computeMonthlyAttendanceHistory(drawerMember, asp.maxScale);
                return (
                  <div
                    key={asp.id}
                    className="p-gutter-sm rounded bg-light-secondary-container/40 border border-light-outline-variant flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-md text-light-on-surface">
                        {asp.name} (Otomatis Perbulan • {asp.weight}%)
                      </span>
                      <span className="font-headline text-title-md text-light-primary tabular-nums">
                        {overall} / {asp.maxScale}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded bg-light-surface-container overflow-hidden">
                      <div
                        className="h-full bg-light-primary transition-all"
                        style={{
                          width: `${Math.min(100, (overall / Math.max(1, asp.maxScale)) * 100)}%`,
                        }}
                      />
                    </div>
                    {monthly.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {monthly.map((pt) => (
                          <span
                            key={pt.monthKey}
                            className="px-2 py-0.5 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm"
                          >
                            {pt.label}: {pt.value}/{asp.maxScale} ({pt.present}/{pt.total})
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Otomatis diperbarui saat sesi latihan tercatat.
                      </span>
                    )}
                  </div>
                );
              })}

            {/* Bagian 2: Riwayat Penilaian Berkala & Satu Sesi */}
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface">
                Riwayat Penilaian &amp; Checkpoint
              </span>
              {nonAutoAspects.map((asp) => {
                const rec = getScoreRecord(drawerMember.id, asp.id);
                const clampedScore =
                  rec && rec.score !== null && rec.score !== undefined
                    ? clampToScale(rec.score, asp.maxScale)
                    : null;
                return (
                  <div
                    key={asp.id}
                    className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-md text-light-on-surface">
                        {asp.name}{' '}
                        <span className="text-xs text-light-on-surface-variant">
                          (Maks {asp.maxScale})
                        </span>
                      </span>
                      <span className="font-headline text-title-md text-light-primary tabular-nums">
                        {clampedScore !== null ? `${clampedScore} / ${asp.maxScale}` : '—'}
                      </span>
                    </div>
                    {clampedScore !== null && (
                      <div className="w-full h-1.5 rounded bg-light-surface-container overflow-hidden">
                        <div
                          className="h-full bg-light-primary transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              (clampedScore / Math.max(1, asp.maxScale)) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    )}
                    {rec?.history && rec.history.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rec.history.map((h, i) => {
                          const clampedH = clampToScale(h.value, asp.maxScale);
                          return (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm"
                            >
                              <span>
                                {formatCheckpointDate(h.date)}: {clampedH}/{asp.maxScale}
                              </span>
                              {onDeleteScoreHistory && (
                                <button
                                  type="button"
                                  aria-label="Hapus checkpoint"
                                  onClick={() => {
                                    onDeleteScoreHistory(drawerMember.id, asp.id, i);
                                    onNotify('Checkpoint perkembangan dihapus.');
                                  }}
                                  className="text-light-error hover:font-bold ml-0.5 leading-none"
                                >
                                  ×
                                </button>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bagian 3: Form Tambah Checkpoint Perkembangan (Date Input default hari ini + Slider + Up/Down) */}
            {selectedHistoryAspect && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const maxScale = selectedHistoryAspect.maxScale;
                  const numVal = clampToScale(Number(historyValueInput), maxScale);
                  const dateVal = historyDateInput || getTodayIsoDate();
                  onUpsertScore(drawerMember.id, selectedHistoryAspect.id, numVal, {
                    date: dateVal,
                    value: numVal,
                  });
                  setHistoryValueInput(String(numVal));
                  onNotify(
                    `Checkpoint ${selectedHistoryAspect.name} (${numVal}/${maxScale}) untuk ${drawerMember.name} dicatat.`
                  );
                }}
                className="border-t border-light-outline-variant pt-gutter-md flex flex-col gap-gutter-sm"
              >
                <span className="font-label text-label-md text-light-on-surface">
                  Tambah Checkpoint Perkembangan
                </span>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Pilih Aspek
                  </label>
                  <select
                    value={selectedHistoryAspect.id}
                    onChange={(e) => handleSelectHistoryAspect(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                  >
                    {nonAutoAspects.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (Maks: {a.maxScale} • {a.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Tanggal Checkpoint
                  </label>
                  <input
                    type="date"
                    required
                    value={historyDateInput}
                    onChange={(e) => setHistoryDateInput(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Nilai Capaian
                    </label>
                    <span className="font-label text-label-sm text-light-primary tabular-nums">
                      Ambang Maksimal: {selectedHistoryAspect.maxScale}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={selectedHistoryAspect.maxScale}
                      step={1}
                      value={parsedHistoryValue}
                      onChange={(e) => setHistoryValueInput(e.target.value)}
                      className="flex-1 accent-light-primary cursor-pointer"
                    />
                    <div className="inline-flex items-center rounded border border-light-outline-variant bg-light-surface-container-low overflow-hidden">
                      <input
                        type="number"
                        min={0}
                        max={selectedHistoryAspect.maxScale}
                        value={historyValueInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setHistoryValueInput('');
                            return;
                          }
                          setHistoryValueInput(
                            String(
                              clampToScale(Number(raw), selectedHistoryAspect.maxScale)
                            )
                          );
                        }}
                        className="w-16 px-2 py-1 text-center font-body text-body-md tabular-nums bg-transparent focus:outline-none"
                      />
                      <div className="flex flex-col border-l border-light-outline-variant bg-light-surface-container-lowest">
                        <button
                          type="button"
                          aria-label="Naikkan nilai checkpoint"
                          onClick={() =>
                            setHistoryValueInput(
                              String(
                                clampToScale(
                                  (Number(historyValueInput) || 0) + 1,
                                  selectedHistoryAspect.maxScale
                                )
                              )
                            )
                          }
                          className="px-1.5 leading-none text-[10px] text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary py-0.5"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          aria-label="Turunkan nilai checkpoint"
                          onClick={() =>
                            setHistoryValueInput(
                              String(
                                clampToScale(
                                  (Number(historyValueInput) || 0) - 1,
                                  selectedHistoryAspect.maxScale
                                )
                              )
                            )
                          }
                          className="px-1.5 leading-none text-[10px] text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary py-0.5 border-t border-light-outline-variant"
                        >
                          ▼
                        </button>
                      </div>
                    </div>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      /{selectedHistoryAspect.maxScale}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
                >
                  Catat Checkpoint
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
