import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AcademicPeriod,
  AttendanceCode,
  Extracurricular,
  FinalizedAttendanceSheet,
  Member,
  School,
  SheetSignatory,
  TrainingSession,
  WorkProgramItem,
} from '../types/ekskul';
import {
  buildGroupedMemberItems,
  compareClassNamesDescGradeAscSection,
  compareMemberNameAZ,
  type MemberGroupingMode,
} from '../utils/memberSortAndGroup';
import { PrintAttendanceModal } from './PrintAttendanceModal';
import { ScanLembarModal } from './ScanLembarModal';
import { exportAbsensiExcel } from '../utils/excelExport';

interface AbsensiLogViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId?: string;
  activePeriod: AcademicPeriod;
  selectedEkskulId: string;
  onSelectEkskul: (id: string) => void;
  members: Member[];
  sessions: TrainingSession[];
  prokerItems: WorkProgramItem[];
  onCycleAttendance: (memberId: string, sessionId: string) => void;
  onSetAttendanceCode: (memberId: string, sessionId: string, code: AttendanceCode) => void;
  onMarkAllPresent: (ekskulId: string, sessionId: string) => void;
  onUpdateSession: (sessionId: string, updates: Partial<TrainingSession>) => void;
  onAddSession: (session: TrainingSession) => void;
  onAddSessionsBulk: (sessions: TrainingSession[]) => void;
  onDeleteSession: (sessionId: string) => void;
  onAddMember: (member: Member) => void;
  onUpdateMember: (member: Member) => void;
  onDeleteMember: (memberId: string) => void;
  onUpdateSchool: (school: School) => void;
  onUpdateEkskul: (ekskul: Extracurricular) => void;
  signatoriesByEkskul?: Record<string, SheetSignatory[]>;
  onSaveSignatories?: (ekskulId: string, sigs: SheetSignatory[]) => void;
  finalizedSheets: FinalizedAttendanceSheet[];
  onFinalizeSheet: (sheet: FinalizedAttendanceSheet) => void;
  onNotify: (message: string) => void;
}

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function detectDayName(scheduleDay: string): string {
  const lower = scheduleDay.toLowerCase();
  const found = DAY_NAMES.find((d) => lower.includes(d.toLowerCase()));
  return found ?? 'Sabtu';
}

function getDatesForMonthAndDay(yearMonth: string, dayName: string): string[] {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!year || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return [];
  const targetDow = DAY_NAMES.indexOf(dayName as (typeof DAY_NAMES)[number]);
  if (targetDow === -1) return [];
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const results: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIdx, d);
    if (dt.getDay() === targetDow) {
      results.push(
        `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      );
    }
  }
  return results;
}

function formatIsoDateIndo(isoDate: string) {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const day = Number(dStr);
  if (!year || Number.isNaN(monthIdx) || !day) {
    return {
      dateLabel: isoDate,
      fullDateLabel: isoDate,
      monthKey: isoDate.slice(0, 7),
      dayName: '',
    };
  }
  const dt = new Date(year, monthIdx, day);
  const dd = String(day).padStart(2, '0');
  return {
    dateLabel: `${dd} ${MONTH_SHORT[monthIdx]}`,
    fullDateLabel: `${dd} ${MONTH_FULL[monthIdx]} ${year}`,
    monthKey: `${year}-${String(monthIdx + 1).padStart(2, '0')}`,
    dayName: DAY_NAMES[dt.getDay()],
  };
}

function formatMonthKeyLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Number(mStr) - 1;
  if (!yStr || Number.isNaN(mIdx) || mIdx < 0 || mIdx > 11) return monthKey;
  return `${MONTH_FULL[mIdx]} ${yStr}`;
}

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  if (!y || Number.isNaN(m)) return monthKey;
  const total = y * 12 + m + deltaMonths;
  const nextY = Math.floor(total / 12);
  const nextM = ((total % 12) + 12) % 12;
  return `${nextY}-${String(nextM + 1).padStart(2, '0')}`;
}

function sessionToIsoDate(sess: TrainingSession): string {
  const mk = /^\d{4}-\d{2}$/.test(sess.monthKey)
    ? sess.monthKey
    : new Date().toISOString().slice(0, 7);
  const dayMatch =
    sess.dateLabel.match(/(\d{1,2})/) ?? sess.fullDateLabel.match(/(\d{1,2})/);
  const dayNum = dayMatch ? Math.min(31, Math.max(1, Number(dayMatch[1]))) : 1;
  return `${mk}-${String(dayNum).padStart(2, '0')}`;
}

const WEEKDAY_HEADERS_MON = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

interface CalendarDayCell {
  dateIso: string | null;
  dayNum: number | null;
  dayName: string;
  isWeekend: boolean;
}

function buildMonthCalendarCells(monthKey: string): CalendarDayCell[] {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!year || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return [];
  const firstDay = new Date(year, monthIdx, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0, Sunday = 6
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const totalSlots = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const dayNum = i - startOffset + 1;
    if (dayNum < 1 || dayNum > daysInMonth) {
      cells.push({ dateIso: null, dayNum: null, dayName: '', isWeekend: i % 7 === 6 });
    } else {
      const dt = new Date(year, monthIdx, dayNum);
      const dateIso = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      cells.push({
        dateIso,
        dayNum,
        dayName: DAY_NAMES[dt.getDay()],
        isWeekend: dt.getDay() === 0,
      });
    }
  }
  return cells;
}

function buildDefaultSignatories(
  ekskul: Extracurricular,
  school?: School
): SheetSignatory[] {
  return [
    { role: 'Wakamad Kesiswaan,', name: school?.wakaName ?? '-', nip: '' },
    { role: 'Pembina Putra,', name: ekskul.coachName, nip: '' },
    { role: 'Pembina Putri,', name: ekskul.fieldCoachName, nip: '' },
    {
      role: 'Kepala Sekolah,',
      name: school?.principalName ?? '-',
      nip: school?.principalNip ? `NIP. ${school.principalNip}` : '',
    },
  ];
}

const CODE_ORDER: AttendanceCode[] = ['H', 'S', 'I', 'A'];

const codeStyle = (code: AttendanceCode) => {
  switch (code) {
    case 'H':
      return 'bg-success-container text-on-success-container';
    case 'S':
    case 'I':
      return 'bg-warning-container text-on-warning-container';
    case 'A':
      return 'bg-light-error-container text-light-on-error-container';
  }
};

type MonthRangeMode = '1m' | '2m' | '3m' | 'all' | 'custom';

export const AbsensiLogView: React.FC<AbsensiLogViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId = 'all',
  activePeriod,
  selectedEkskulId,
  onSelectEkskul,
  members,
  sessions,
  prokerItems,
  onCycleAttendance,
  onSetAttendanceCode,
  onMarkAllPresent,
  onUpdateSession,
  onAddSession: _onAddSession,
  onAddSessionsBulk,
  onDeleteSession,
  onAddMember,
  onUpdateMember,
  onDeleteMember,
  onUpdateSchool,
  onUpdateEkskul,
  signatoriesByEkskul,
  onSaveSignatories,
  finalizedSheets,
  onFinalizeSheet,
  onNotify,
}) => {
  const currentMonthKey = new Date().toISOString().slice(0, 7);
  const [rangeMode, setRangeMode] = useState<MonthRangeMode>('2m');
  const [refEndMonth, setRefEndMonth] = useState<string>(currentMonthKey);
  const [customStartMonth, setCustomStartMonth] = useState<string>(() =>
    shiftMonthKey(currentMonthKey, -1)
  );
  const [customEndMonth, setCustomEndMonth] = useState<string>(currentMonthKey);
  const [classFilter, setClassFilter] = useState<string>('all');
  const [absensiGrouping, setAbsensiGrouping] = useState<MemberGroupingMode>('class-gender');
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'absensi' | 'log'>('absensi');
  const [logViewMode, setLogViewMode] = useState<'list' | 'calendar'>('list');
  const [calendarMonth, setCalendarMonth] = useState<string>(currentMonthKey);

  const [showQrPrintModal, setShowQrPrintModal] = useState(false);
  const [showScanModal, setShowScanModal] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Edit / New Log Modal
  const [editingLogSession, setEditingLogSession] = useState<TrainingSession | null>(null);
  const [editingLogIsoDate, setEditingLogIsoDate] = useState<string>('');
  const [newDocUrlDraft, setNewDocUrlDraft] = useState('');
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);

  // Smart Date & Proker state for Tambah Log Sesi
  const [genMonth, setGenMonth] = useState<string>(currentMonthKey);
  const [genDayName, setGenDayName] = useState<string>('Sabtu');
  const [selectedIsoDates, setSelectedIsoDates] = useState<string[]>([]);
  const [customExtraDates, setCustomExtraDates] = useState<string[]>([]);
  const [customDateInput, setCustomDateInput] = useState<string>('');
  const [dateLabelMode, setDateLabelMode] = useState<'auto' | 'manual'>('auto');
  const [manualDateLabel, setManualDateLabel] = useState<string>('');
  const [manualFullDateLabel, setManualFullDateLabel] = useState<string>('');
  const [materialSource, setMaterialSource] = useState<'manual' | 'proker'>('manual');
  const [selectedProkerId, setSelectedProkerId] = useState<string>('');
  const [newSessionForm, setNewSessionForm] = useState({
    material: '',
    goal: '',
    method: 'Demonstrasi dan praktik regu',
    notes: '',
    obstacle: '',
    followUp: '',
    docUrl: '',
  });

  // Member add / edit modal
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [memberForm, setMemberForm] = useState({
    name: '',
    className: 'VII A',
    nis: '',
    gender: 'L' as 'L' | 'P',
  });

  // Signatory edit modal (Jabatan, Nama, NIP)
  const [showSignatoryModal, setShowSignatoryModal] = useState(false);
  const [signatoryDraftList, setSignatoryDraftList] = useState<SheetSignatory[]>([]);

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
  const activeSchool = schoolMap.get(activeEkskul?.schoolId ?? '');
  const savedSignatoriesForActive = signatoriesByEkskul?.[activeEkskulId];

  const availableMonths = useMemo(() => {
    const keys = new Set<string>([currentMonthKey, refEndMonth]);
    sessions
      .filter((s) => s.ekskulId === activeEkskulId && s.periodId === activePeriod.id)
      .forEach((s) => {
        if (s.monthKey) keys.add(s.monthKey);
      });
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [sessions, activeEkskulId, activePeriod.id, refEndMonth, currentMonthKey]);

  const lastMonthContextRef = useRef<string>('');
  useEffect(() => {
    if (!activeEkskulId) return;
    const ctxKey = `${activeEkskulId}__${activePeriod.id}`;
    if (lastMonthContextRef.current === ctxKey) return;
    lastMonthContextRef.current = ctxKey;
    const ekskulSessMonths = sessions
      .filter(
        (s) =>
          s.ekskulId === activeEkskulId &&
          s.periodId === activePeriod.id &&
          Boolean(s.monthKey)
      )
      .map((s) => s.monthKey)
      .sort();
    if (ekskulSessMonths.length > 0) {
      const latest = ekskulSessMonths[ekskulSessMonths.length - 1];
      setRefEndMonth(latest);
      setCustomStartMonth(ekskulSessMonths[0]);
      setCustomEndMonth(latest);
      setCalendarMonth(latest);
    } else {
      setCalendarMonth(currentMonthKey);
    }
  }, [activeEkskulId, activePeriod.id, sessions, currentMonthKey]);

  const effectiveRange = useMemo(() => {
    if (rangeMode === 'all') {
      return { start: '0000-00', end: '9999-99', label: `Periode ${activePeriod.label}` };
    }
    if (rangeMode === 'custom') {
      const start =
        customStartMonth <= customEndMonth ? customStartMonth : customEndMonth;
      const end =
        customStartMonth <= customEndMonth ? customEndMonth : customStartMonth;
      const label =
        start === end
          ? formatMonthKeyLabel(start)
          : `${formatMonthKeyLabel(start)} - ${formatMonthKeyLabel(end)}`;
      return { start, end, label };
    }
    const lookback = rangeMode === '1m' ? 0 : rangeMode === '2m' ? 1 : 2;
    const start = shiftMonthKey(refEndMonth, -lookback);
    const end = refEndMonth;
    const label =
      start === end
        ? formatMonthKeyLabel(end)
        : `${formatMonthKeyLabel(start)} - ${formatMonthKeyLabel(end)}`;
    return { start, end, label };
  }, [rangeMode, refEndMonth, customStartMonth, customEndMonth, activePeriod.label]);

  const monthSessions = useMemo(() => {
    const periodOnly = sessions.filter(
      (s) => s.ekskulId === activeEkskulId && s.periodId === activePeriod.id
    );
    const inRange =
      rangeMode === 'all'
        ? periodOnly
        : periodOnly.filter(
            (s) =>
              s.monthKey >= effectiveRange.start && s.monthKey <= effectiveRange.end
          );
    return [...inRange].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [sessions, activeEkskulId, activePeriod.id, rangeMode, effectiveRange]);

  const activeSession =
    [...monthSessions].reverse().find((s) => s.isActive) ??
    monthSessions[monthSessions.length - 1];

  const ekskulMembers = useMemo(
    () =>
      members.filter(
        (m) => m.ekskulId === activeEkskulId && m.periodId === activePeriod.id
      ),
    [members, activeEkskulId, activePeriod.id]
  );

  const uniqueClasses = useMemo(() => {
    const set = new Set<string>();
    ekskulMembers.forEach((m) => {
      if (m.className.trim()) set.add(m.className.trim());
    });
    return Array.from(set).sort(compareClassNamesDescGradeAscSection);
  }, [ekskulMembers]);

  const effectiveClassFilter =
    classFilter === 'all' || uniqueClasses.includes(classFilter) ? classFilter : 'all';

  const filteredEkskulMembers = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return ekskulMembers
      .filter((m) => {
        const matchClass =
          effectiveClassFilter === 'all' || m.className === effectiveClassFilter;
        const matchSearch =
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.className.toLowerCase().includes(q) ||
          m.nis.toLowerCase().includes(q);
        return matchClass && matchSearch;
      })
      .sort((a, b) => {
        const clsCmp = compareClassNamesDescGradeAscSection(a.className, b.className);
        if (clsCmp !== 0) return clsCmp;
        return compareMemberNameAZ(a, b);
      });
  }, [ekskulMembers, effectiveClassFilter, rosterSearch]);

  const groupedAbsensiItems = useMemo(
    () => buildGroupedMemberItems(filteredEkskulMembers, absensiGrouping, 'class'),
    [filteredEkskulMembers, absensiGrouping]
  );

  const ekskulProkers = useMemo(
    () =>
      prokerItems.filter(
        (p) => p.ekskulId === activeEkskulId && p.periodId === activePeriod.id
      ),
    [prokerItems, activeEkskulId, activePeriod.id]
  );

  const existingDateLabels = useMemo(
    () =>
      new Set(
        sessions
          .filter((s) => s.ekskulId === activeEkskulId && s.periodId === activePeriod.id)
          .map((s) => s.dateLabel)
      ),
    [sessions, activeEkskulId, activePeriod.id]
  );

  const generatedMonthDates = useMemo(
    () => getDatesForMonthAndDay(genMonth, genDayName),
    [genMonth, genDayName]
  );

  const candidateIsoDates = useMemo(() => {
    const set = new Set<string>([...generatedMonthDates, ...customExtraDates]);
    return Array.from(set).sort();
  }, [generatedMonthDates, customExtraDates]);

  const openNewSessionModal = (presetIsoDate?: string) => {
    if (!activeEkskul) return;
    const defaultDay = detectDayName(activeEkskul.scheduleDay);
    const initialMonth = presetIsoDate
      ? presetIsoDate.slice(0, 7)
      : logViewMode === 'calendar' && calendarMonth
      ? calendarMonth
      : refEndMonth || currentMonthKey;
    const initialDates = presetIsoDate
      ? [presetIsoDate]
      : getDatesForMonthAndDay(initialMonth, defaultDay);
    setGenMonth(initialMonth);
    setGenDayName(defaultDay);
    setCustomExtraDates(presetIsoDate && !getDatesForMonthAndDay(initialMonth, defaultDay).includes(presetIsoDate) ? [presetIsoDate] : []);
    setCustomDateInput(presetIsoDate ?? initialDates[0] ?? `${initialMonth}-01`);
    setSelectedIsoDates(initialDates);
    setDateLabelMode('auto');
    setManualDateLabel('');
    setManualFullDateLabel('');
    setMaterialSource('manual');
    setSelectedProkerId(ekskulProkers[0]?.id ?? '');
    setNewSessionForm({
      material: '',
      goal: '',
      method: 'Demonstrasi dan praktik regu',
      notes: '',
      obstacle: '',
      followUp: '',
      docUrl: '',
    });
    setShowNewSessionModal(true);
  };

  const handleGenMonthOrDayChange = (nextMonth: string, nextDay: string) => {
    setGenMonth(nextMonth);
    setGenDayName(nextDay);
    const autoDates = getDatesForMonthAndDay(nextMonth, nextDay);
    setSelectedIsoDates(Array.from(new Set([...autoDates, ...customExtraDates])).sort());
    if (autoDates[0]) setCustomDateInput(autoDates[0]);
  };

  const handleAddCustomDate = (isoDate: string) => {
    if (!isoDate) return;
    setCustomDateInput(isoDate);
    setCustomExtraDates((prev) =>
      prev.includes(isoDate) ? prev : [...prev, isoDate].sort()
    );
    setSelectedIsoDates((prev) =>
      prev.includes(isoDate) ? prev : [...prev, isoDate].sort()
    );
  };

  const toggleIsoDateSelection = (isoDate: string) => {
    setSelectedIsoDates((prev) =>
      prev.includes(isoDate)
        ? prev.filter((d) => d !== isoDate)
        : [...prev, isoDate].sort()
    );
  };

  const handleSelectProkerSource = (mode: 'manual' | 'proker', prokerIdOverride?: string) => {
    setMaterialSource(mode);
    if (mode === 'proker') {
      const targetId = prokerIdOverride ?? selectedProkerId ?? ekskulProkers[0]?.id ?? '';
      setSelectedProkerId(targetId);
      const found = ekskulProkers.find((p) => p.id === targetId);
      if (found) {
        setNewSessionForm((prev) => ({
          ...prev,
          material: found.title,
          goal: found.target,
        }));
      }
    }
  };

  const openPrintGenerator = () => {
    setShowQrPrintModal(true);
  };

  const openScanOcr = () => {
    setShowScanModal(true);
  };

  const handleExportExcel = async () => {
    if (!activeEkskul || exportingExcel) return;
    setExportingExcel(true);
    try {
      const classText =
        effectiveClassFilter === 'all' ? 'Semua Kelas' : `Kelas ${effectiveClassFilter}`;
      const searchText = rosterSearch.trim() ? ` • Cari: "${rosterSearch.trim()}"` : '';
      await exportAbsensiExcel({
        ekskul: activeEkskul,
        school: activeSchool,
        period: activePeriod,
        rangeLabel: effectiveRange.label,
        filterLabel: `${classText}${searchText}`,
        monthSessions,
        activeSessionId: activeSession?.id,
        groupedItems: groupedAbsensiItems,
        filteredMembers: filteredEkskulMembers,
        allEkskulSessions,
      });
      onNotify(`File Excel absensi ${activeEkskul.name} berhasil diunduh.`);
    } catch (err) {
      console.error(err);
      onNotify('Gagal mengekspor Excel absensi. Silakan coba lagi.');
    } finally {
      setExportingExcel(false);
    }
  };

  const hasFinalizedForActive = finalizedSheets.some(
    (f) => f.ekskulId === activeEkskulId && f.periodId === activePeriod.id
  );

  const allEkskulSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.ekskulId === activeEkskulId && s.periodId === activePeriod.id)
        .sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
    [sessions, activeEkskulId, activePeriod.id]
  );

  const sessionsByIsoDate = useMemo(() => {
    const map = new Map<string, TrainingSession[]>();
    allEkskulSessions.forEach((sess) => {
      const iso = sessionToIsoDate(sess);
      const list = map.get(iso) ?? [];
      list.push(sess);
      map.set(iso, list);
    });
    return map;
  }, [allEkskulSessions]);

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(calendarMonth),
    [calendarMonth]
  );

  const calendarMonthSessionsCount = useMemo(
    () => allEkskulSessions.filter((s) => s.monthKey === calendarMonth).length,
    [allEkskulSessions, calendarMonth]
  );

  const handleCreateSession = (e: React.FormEvent) => {
    e.preventDefault();
    const datesToCreate =
      selectedIsoDates.length > 0
        ? selectedIsoDates
        : customDateInput
        ? [customDateInput]
        : [];
    if (datesToCreate.length === 0) {
      onNotify('Pilih minimal satu tanggal sesi latihan.');
      return;
    }
    if (!newSessionForm.material.trim()) {
      onNotify('Isi materi latihan atau pilih dari program kerja.');
      return;
    }

    const linkedProker =
      materialSource === 'proker'
        ? ekskulProkers.find((p) => p.id === selectedProkerId)
        : undefined;

    const batchBase = Date.now();
    const created: TrainingSession[] = datesToCreate.map((iso, idx) => {
      const auto = formatIsoDateIndo(iso);
      const useManual = dateLabelMode === 'manual';
      const dateLabel =
        useManual && manualDateLabel.trim()
          ? datesToCreate.length === 1
            ? manualDateLabel.trim()
            : `${manualDateLabel.trim()} (${auto.dateLabel})`
          : auto.dateLabel;
      const fullDateLabel =
        useManual && manualFullDateLabel.trim()
          ? datesToCreate.length === 1
            ? manualFullDateLabel.trim()
            : `${manualFullDateLabel.trim()} — ${auto.fullDateLabel}`
          : auto.fullDateLabel;

      return {
        id: `${activeEkskul.id}-${batchBase}-${idx}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        monthKey: auto.monthKey || genMonth,
        dateLabel,
        fullDateLabel,
        includedInSheet: true,
        material: newSessionForm.material.trim(),
        goal: newSessionForm.goal.trim() || undefined,
        method: newSessionForm.method.trim(),
        notes: newSessionForm.notes.trim() || 'Sesi berjalan sesuai rencana.',
        obstacle: newSessionForm.obstacle.trim() || undefined,
        followUp: newSessionForm.followUp.trim() || undefined,
        docUrls: newSessionForm.docUrl.trim() ? [newSessionForm.docUrl.trim()] : [],
        status: 'Tercatat',
        prokerId: linkedProker?.id,
        prokerTitle: linkedProker?.title,
      };
    });

    onAddSessionsBulk(created);
    if (created[0]?.monthKey) {
      setRefEndMonth(created[0].monthKey);
      setCalendarMonth(created[0].monthKey);
      if (rangeMode === 'custom') {
        setCustomEndMonth(created[0].monthKey);
      }
    }
    setShowNewSessionModal(false);
    onNotify(
      created.length === 1
        ? `1 sesi latihan (${created[0].fullDateLabel}) ditambahkan.`
        : `${created.length} sesi latihan sekaligus ditambahkan ke riwayat log.`
    );
  };

  const openEditLogModal = (sess: TrainingSession) => {
    setEditingLogSession(sess);
    setEditingLogIsoDate(sessionToIsoDate(sess));
    setNewDocUrlDraft('');
  };

  const handleSaveEditLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLogSession) return;
    onUpdateSession(editingLogSession.id, {
      ...editingLogSession,
      presentOverride: undefined,
    });
    setEditingLogSession(null);
    onNotify('Log latihan berhasil diperbarui.');
  };

  const openAddMember = () => {
    setEditingMember(null);
    setMemberForm({ name: '', className: 'VII A', nis: '', gender: 'L' });
    setShowMemberModal(true);
  };

  const openEditMember = (m: Member) => {
    setEditingMember(m);
    setMemberForm({
      name: m.name,
      className: m.className,
      nis: m.nis,
      gender: m.gender,
    });
    setShowMemberModal(true);
  };

  const handleSaveMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberForm.name.trim()) return;
    if (editingMember) {
      onUpdateMember({
        ...editingMember,
        name: memberForm.name.trim(),
        className: memberForm.className.trim() || 'VII A',
        nis: memberForm.nis.trim() || editingMember.nis,
        gender: memberForm.gender,
      });
      onNotify(`Data anggota ${memberForm.name.trim()} diperbarui.`);
    } else {
      onAddMember({
        id: `m-${Date.now()}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        name: memberForm.name.trim(),
        className: memberForm.className.trim() || 'VII A',
        gender: memberForm.gender,
        nis: memberForm.nis.trim() || String(Math.floor(20260700 + Math.random() * 99)),
        status: 'Aktif',
        attendance: {},
        predicate: 'Baik',
        achievementNote: 'Aktif mengikuti latihan.',
      });
      onNotify(`${memberForm.name.trim()} ditambahkan ke daftar absensi.`);
    }
    setShowMemberModal(false);
  };

  const openEditSignatories = () => {
    const existing = savedSignatoriesForActive;
    const defaults = buildDefaultSignatories(activeEkskul, activeSchool);
    const merged: SheetSignatory[] = [0, 1, 2, 3].map((idx) => ({
      role: existing?.[idx]?.role ?? defaults[idx].role,
      name: existing?.[idx]?.name ?? defaults[idx].name,
      nip: existing?.[idx]?.nip ?? defaults[idx].nip ?? '',
    }));
    setSignatoryDraftList(merged);
    setShowSignatoryModal(true);
  };

  const handleSaveSignatories = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = signatoryDraftList.map((s) => ({
      role: s.role.trim() || '-',
      name: s.name.trim() || '-',
      nip: s.nip?.trim() || '',
    }));
    onSaveSignatories?.(activeEkskul.id, cleaned);
    if (activeSchool) {
      const wakaEntry = cleaned.find((s) => s.role.toLowerCase().includes('waka'));
      const kepsekEntry = cleaned.find((s) => s.role.toLowerCase().includes('kepala'));
      onUpdateSchool({
        ...activeSchool,
        wakaName: wakaEntry?.name || activeSchool.wakaName,
        principalName: kepsekEntry?.name || activeSchool.principalName,
        principalNip:
          kepsekEntry?.nip?.replace(/^NIP\.?\s*/i, '').trim() || activeSchool.principalNip,
      });
    }
    const pembina1 = cleaned[1]?.name;
    const pembina2 = cleaned[2]?.name;
    if (pembina1 || pembina2) {
      onUpdateEkskul({
        ...activeEkskul,
        coachName: pembina1 || activeEkskul.coachName,
        fieldCoachName: pembina2 || activeEkskul.fieldCoachName,
      });
    }
    setShowSignatoryModal(false);
    onNotify('Data penandatangan cetak berhasil diperbarui dan disinkronkan.');
  };

  const getSessionStats = (sessionId: string) => {
    const total = ekskulMembers.length;
    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    ekskulMembers.forEach((m) => {
      const code = m.attendance[sessionId] ?? 'H';
      if (code === 'H') hadir++;
      else if (code === 'S') sakit++;
      else if (code === 'I') izin++;
      else if (code === 'A') alpa++;
    });
    const pct = total > 0 ? Math.round((hadir / total) * 100) : 0;
    return { hadir, sakit, izin, alpa, total, pct };
  };

  const activeSessionStats = activeSession
    ? getSessionStats(activeSession.id)
    : { hadir: 0, sakit: 0, izin: 0, alpa: 0, total: ekskulMembers.length, pct: 0 };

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
      {/* Filter Konteks Ekstrakurikuler & Rentang Bulan (Tanpa tombol aksi di dalam card) */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-end gap-gutter-md no-print">
        <div className="flex flex-col gap-gutter-xs">
          <label
            htmlFor="ekskul-select"
            className="font-label text-label-sm text-light-on-surface-variant"
          >
            Ekstrakurikuler ({activePeriod.label})
          </label>
          <select
            id="ekskul-select"
            value={activeEkskul.id}
            onChange={(e) => onSelectEkskul(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-lg text-light-on-surface py-1.5 px-gutter-sm"
          >
            {dropdownEkskuls.map((ekskul) => {
              const sc = schoolMap.get(ekskul.schoolId);
              return (
                <option key={ekskul.id} value={ekskul.id}>
                  {ekskul.name}
                  {sc ? ` (${sc.name})` : ''}
                </option>
              );
            })}
          </select>
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <label
            htmlFor="range-mode-select"
            className="font-label text-label-sm text-light-on-surface-variant"
          >
            Rentang Bulan Sesi
          </label>
          <select
            id="range-mode-select"
            value={rangeMode}
            onChange={(e) => setRangeMode(e.target.value as MonthRangeMode)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-lg text-light-on-surface py-1.5 px-gutter-sm"
          >
            <option value="1m">1 Bulan Terpilih</option>
            <option value="2m">2 Bulan Terakhir</option>
            <option value="3m">3 Bulan Terakhir</option>
            <option value="all">Semua Bulan Periode</option>
            <option value="custom">Rentang Bulan Kustom</option>
          </select>
        </div>

        {(rangeMode === '1m' || rangeMode === '2m' || rangeMode === '3m') && (
          <div className="flex flex-col gap-gutter-xs">
            <label
              htmlFor="bulan-select"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              {rangeMode === '1m' ? 'Bulan' : 'Hingga Bulan'}
            </label>
            <select
              id="bulan-select"
              value={refEndMonth}
              onChange={(e) => setRefEndMonth(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-lg text-light-on-surface py-1.5 px-gutter-sm"
            >
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthKeyLabel(mk)}
                </option>
              ))}
            </select>
          </div>
        )}

        {rangeMode === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Dari Bulan
              </label>
              <input
                type="month"
                value={customStartMonth}
                onChange={(e) => setCustomStartMonth(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface py-1.5 px-gutter-sm"
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Sampai Bulan
              </label>
              <input
                type="month"
                value={customEndMonth}
                onChange={(e) => setCustomEndMonth(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface py-1.5 px-gutter-sm"
              />
            </div>
          </div>
        )}
      </section>

      {/* Baris Tabs + Tombol Aksi Sederhana di Luar Card Info */}
      <div className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm no-print">
          <div
            role="tablist"
            aria-label="Bagian absensi dan log"
            className="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container border border-light-outline-variant"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'absensi'}
              onClick={() => setActiveTab('absensi')}
              className={`px-gutter-md py-gutter-sm rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
                activeTab === 'absensi'
                  ? 'bg-light-surface-container-lowest text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Lembar Absensi
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'log'}
              onClick={() => setActiveTab('log')}
              className={`px-gutter-md py-gutter-sm rounded-sm font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
                activeTab === 'log'
                  ? 'bg-light-surface-container-lowest text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Log Latihan ({monthSessions.length} Sesi)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-xs">
            {/* Scan: cukup SVG scan */}
            <button
              type="button"
              onClick={openScanOcr}
              aria-label="Scan Lembar"
              title={
                hasFinalizedForActive
                  ? 'Scan lembar absensi'
                  : 'Finalisasi lembar terlebih dahulu sebelum scan'
              }
              className={`inline-flex items-center justify-center w-9 h-9 rounded border transition-colors duration-state-change ${
                hasFinalizedForActive
                  ? 'bg-light-surface-container-lowest text-light-primary border-light-outline-variant hover:bg-light-surface-container-low'
                  : 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant'
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                <line x1="7" y1="12" x2="17" y2="12" />
              </svg>
            </button>

            {/* Cetak: SVG cetak + text Cetak */}
            <button
              type="button"
              onClick={openPrintGenerator}
              className="inline-flex items-center justify-center gap-1.5 px-gutter-sm h-9 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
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
                className="text-light-primary"
                aria-hidden="true"
              >
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              <span className="font-label text-label-md">Cetak</span>
            </button>

            {/* Excel: export xlsx */}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exportingExcel}
              className="inline-flex items-center justify-center gap-1.5 px-gutter-sm h-9 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low disabled:opacity-60 transition-colors duration-state-change whitespace-nowrap"
              title="Unduh lembar absensi & log latihan ke Excel (.xlsx)"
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
              <span className="font-label text-label-md">
                {exportingExcel ? 'Menyiapkan...' : 'Excel'}
              </span>
            </button>

            {/* Simpan: cukup text Simpan */}
            <button
              type="button"
              onClick={() =>
                onNotify(
                  `Absensi ${activeEkskul.name} (${activeSession?.dateLabel ?? 'Aktif'}) tersimpan (${activeSessionStats.hadir}/${activeSessionStats.total} hadir).`
                )
              }
              className="inline-flex items-center justify-center px-gutter-md h-9 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap font-label text-label-md"
            >
              Simpan
            </button>

            {/* Edit TTD dengan icon pen di samping Simpan */}
            <button
              type="button"
              onClick={openEditSignatories}
              className="inline-flex items-center justify-center gap-1.5 px-gutter-sm h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap font-label text-label-md"
              title="Edit penandatangan cetak (Jabatan, Nama, NIP)"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-light-primary"
                aria-hidden="true"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              <span>Edit TTD</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-sm no-print">
          <div className="flex items-center gap-gutter-sm font-label text-label-sm text-light-on-surface-variant">
            <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container">
              H: Hadir
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container">
              S/I: Sakit/Izin
            </span>
            <span className="px-gutter-sm py-0.5 rounded-full bg-light-error-container text-light-on-error-container">
              A: Alpa
            </span>
          </div>

          {activeTab === 'absensi' && (
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => openNewSessionModal()}
                className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low font-label text-label-md whitespace-nowrap"
              >
                + Tambah Log Sesi
              </button>
              <button
                type="button"
                onClick={openAddMember}
                className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md whitespace-nowrap"
              >
                + Tambah Anggota
              </button>
              {activeSession && (
                <button
                  type="button"
                  onClick={() => {
                    onMarkAllPresent(activeEkskul.id, activeSession.id);
                    onNotify(
                      `Semua anggota ditandai Hadir pada sesi ${activeSession.dateLabel}.`
                    );
                  }}
                  className="px-gutter-sm py-gutter-xs rounded bg-light-secondary-container text-light-on-secondary-container hover:bg-light-surface-variant font-label text-label-md transition-colors duration-state-change whitespace-nowrap"
                >
                  Tandai Semua Hadir ({activeSession.dateLabel})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Panel 1: Lembar Absensi */}
        {activeTab === 'absensi' ? (
          <div className="flex flex-col gap-gutter-lg">
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
              {/* Bar Filter Kelas, Pengelompokan & Pencarian Entri Nama */}
              <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm no-print">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <div className="inline-flex items-center gap-1.5">
                    <label
                      htmlFor="roster-class-filter"
                      className="font-label text-label-sm text-light-on-surface-variant"
                    >
                      Kelas:
                    </label>
                    <select
                      id="roster-class-filter"
                      value={effectiveClassFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 font-label text-label-md text-light-on-surface"
                    >
                      <option value="all">Semua Kelas ({ekskulMembers.length})</option>
                      {uniqueClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          Kelas {cls} ({ekskulMembers.filter((m) => m.className === cls).length})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <label
                      htmlFor="roster-grouping-select"
                      className="font-label text-label-sm text-light-on-surface-variant"
                    >
                      Kelompok:
                    </label>
                    <select
                      id="roster-grouping-select"
                      value={absensiGrouping}
                      onChange={(e) => setAbsensiGrouping(e.target.value as MemberGroupingMode)}
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 font-label text-label-md text-light-on-surface"
                    >
                      <option value="class-gender">Kelas → L/P</option>
                      <option value="class">Per Kelas</option>
                      <option value="gender">Per Jenis Kelamin</option>
                      <option value="none">Tanpa Kelompok</option>
                    </select>
                  </div>
                  <input
                    type="search"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Cari nama siswa..."
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1 font-body text-body-md w-44"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    Rentang: <strong className="text-light-on-surface">{effectiveRange.label}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Menampilkan {filteredEkskulMembers.length} dari {ekskulMembers.length} siswa
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant w-14">
                        No
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                        Nama Anggota
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                        Kelas
                      </th>
                      {monthSessions.map((sess) => (
                        <th
                          key={sess.id}
                          className={`px-gutter-md py-gutter-sm font-label text-label-md text-center tabular-nums whitespace-nowrap ${
                            sess.id === activeSession?.id
                              ? 'text-light-primary bg-light-secondary-container'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          {sess.id === activeSession?.id
                            ? `${sess.dateLabel} (Aktif)`
                            : sess.dateLabel}
                        </th>
                      ))}
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right tabular-nums">
                        Rekap
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {groupedAbsensiItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={monthSessions.length + 4}
                          className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                        >
                          {ekskulMembers.length === 0 ? (
                            <>
                              Belum ada anggota pada periode {activePeriod.label}. Klik{' '}
                              <strong>+ Tambah Anggota</strong> untuk menambahkan siswa.
                            </>
                          ) : (
                            'Tidak ada siswa yang sesuai dengan filter kelas atau pencarian.'
                          )}
                        </td>
                      </tr>
                    ) : (
                      groupedAbsensiItems.map((item) => {
                        if (item.type === 'group-header') {
                          return (
                            <tr
                              key={item.key}
                              className={
                                item.level === 1
                                  ? 'bg-light-surface-container border-t border-light-outline-variant'
                                  : 'bg-light-surface-container-low'
                              }
                            >
                              <td
                                colSpan={monthSessions.length + 4}
                                className="px-gutter-md py-1.5 font-label text-label-sm text-light-on-surface"
                              >
                                <span
                                  className={item.level === 1 ? 'font-semibold' : 'font-medium pl-2'}
                                >
                                  {item.label}
                                </span>
                                <span className="ml-2 text-light-on-surface-variant tabular-nums">
                                  ({item.count} siswa)
                                </span>
                              </td>
                            </tr>
                          );
                        }
                        const member = item.member;
                        const presentCount = monthSessions.filter(
                          (s) => (member.attendance[s.id] ?? 'H') === 'H'
                        ).length;
                        const pct =
                          monthSessions.length > 0
                            ? Math.round((presentCount / monthSessions.length) * 100)
                            : 100;

                        return (
                          <tr
                            key={item.key}
                            className={`transition-colors duration-state-change ${
                              item.zebraIdx % 2 === 1
                                ? 'bg-[#F4F6F9] hover:bg-light-surface-container-low'
                                : 'hover:bg-light-surface-container-low'
                            }`}
                          >
                            <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant tabular-nums">
                              {item.rowNo}
                            </td>
                            <td className="px-gutter-md py-gutter-sm">
                              <button
                                type="button"
                                onClick={() => openEditMember(member)}
                                className="text-left font-body text-body-md font-medium text-light-on-surface hover:text-light-primary transition-colors"
                                title="Klik nama untuk edit atau hapus anggota"
                              >
                                {member.name}
                              </button>
                            </td>
                            <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                              {member.className}
                            </td>
                            {monthSessions.map((sess) => {
                              const code = member.attendance[sess.id] ?? 'H';
                              const isActiveCol = sess.id === activeSession?.id;
                              return (
                                <td
                                  key={sess.id}
                                  className={`px-gutter-md py-gutter-sm text-center ${
                                    isActiveCol ? 'bg-light-surface-container-low/70' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => onCycleAttendance(member.id, sess.id)}
                                    title={`Klik untuk ubah status ${member.name} (${sess.dateLabel})`}
                                    className={`inline-flex items-center justify-center ${
                                      isActiveCol ? 'w-9' : 'w-8'
                                    } h-7 rounded font-label text-label-md transition-transform active:scale-95 ${codeStyle(
                                      code
                                    )}`}
                                  >
                                    {code}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface text-right tabular-nums">
                              {pct}%
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  {monthSessions.length === 0
                    ? 'Belum ada sesi latihan pada rentang bulan ini — klik + Tambah Log Sesi atau ubah rentang bulan.'
                    : `Klik sel tanggal untuk mengubah status (${CODE_ORDER.join(' → ')}) • Klik nama anggota untuk edit data`}
                </span>
                <span className="font-label text-label-md text-light-on-surface tabular-nums">
                  Hadir Sesi Ini: {activeSessionStats.hadir}/{activeSessionStats.total} (
                  {activeSessionStats.pct}%)
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* Panel 2: Riwayat Log Latihan (Daftar & Mode Kalender) */
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Riwayat Sesi Latihan
              </h2>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <div className="inline-flex items-center gap-1 p-1 rounded bg-light-surface-container border border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setLogViewMode('list')}
                    className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors ${
                      logViewMode === 'list'
                        ? 'bg-light-surface-container-lowest text-light-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    Daftar
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogViewMode('calendar')}
                    className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors ${
                      logViewMode === 'calendar'
                        ? 'bg-light-surface-container-lowest text-light-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    Kalender
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => openNewSessionModal()}
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md transition-colors"
                >
                  + Tambah Log Sesi
                </button>
              </div>
            </div>

            {logViewMode === 'calendar' ? (
              <div className="flex flex-col gap-gutter-md">
                {/* Kontrol Navigasi Bulan Kalender */}
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded p-gutter-sm">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCalendarMonth((m) => shiftMonthKey(m, -1))}
                      className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md text-light-on-surface"
                      aria-label="Bulan sebelumnya"
                    >
                      ‹
                    </button>
                    <input
                      type="month"
                      value={calendarMonth}
                      onChange={(e) => {
                        if (e.target.value) setCalendarMonth(e.target.value);
                      }}
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1 font-label text-label-md text-light-on-surface"
                    />
                    <button
                      type="button"
                      onClick={() => setCalendarMonth((m) => shiftMonthKey(m, 1))}
                      className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-md text-light-on-surface"
                      aria-label="Bulan berikutnya"
                    >
                      ›
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalendarMonth(currentMonthKey)}
                      className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-label-sm text-light-primary"
                    >
                      Bulan Ini
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-label text-label-sm text-light-on-surface-variant">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-light-secondary-container border border-light-outline-variant" />
                      Jadwal Rutin ({detectDayName(activeEkskul.scheduleDay)})
                    </span>
                    <span className="tabular-nums font-medium text-light-on-surface">
                      {formatMonthKeyLabel(calendarMonth)}: {calendarMonthSessionsCount} Sesi
                    </span>
                  </div>
                </div>

                {/* Grid Kalender Bulanan */}
                <div className="border border-light-outline-variant rounded overflow-hidden">
                  <div className="grid grid-cols-7 bg-light-surface-container-low border-b border-light-outline-variant">
                    {WEEKDAY_HEADERS_MON.map((dayLbl, i) => (
                      <div
                        key={dayLbl}
                        className={`py-2 px-1 text-center font-label text-label-sm border-r last:border-r-0 border-light-outline-variant ${
                          i === 6 ? 'text-light-error' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {dayLbl}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 divide-x divide-y divide-light-outline-variant">
                    {calendarCells.map((cell, idx) => {
                      if (!cell.dateIso || !cell.dayNum) {
                        return (
                          <div
                            key={`empty-${idx}`}
                            className="min-h-[96px] bg-light-surface-container-low/50 p-1.5"
                          />
                        );
                      }
                      const daySessions = sessionsByIsoDate.get(cell.dateIso) ?? [];
                      const isScheduleDay =
                        cell.dayName === detectDayName(activeEkskul.scheduleDay);
                      const todayIso = new Date().toISOString().slice(0, 10);
                      const isToday = cell.dateIso === todayIso;
                      return (
                        <div
                          key={cell.dateIso}
                          className={`min-h-[96px] p-1.5 flex flex-col gap-1 transition-colors ${
                            daySessions.length > 0
                              ? 'bg-light-surface-container-lowest'
                              : isScheduleDay
                              ? 'bg-light-secondary-container/20'
                              : 'bg-light-surface-container-lowest'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-sm font-label text-label-sm tabular-nums ${
                                isToday
                                  ? 'bg-light-primary text-light-on-primary font-semibold'
                                  : cell.isWeekend
                                  ? 'text-light-error'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              {cell.dayNum}
                            </span>
                            <button
                              type="button"
                              onClick={() => openNewSessionModal(cell.dateIso!)}
                              title={`Tambah log sesi tanggal ${formatIsoDateIndo(cell.dateIso).fullDateLabel}`}
                              aria-label={`Tambah log sesi ${cell.dateIso}`}
                              className="w-5 h-5 rounded hover:bg-light-surface-container text-light-on-surface-variant hover:text-light-primary font-label text-label-md leading-none flex items-center justify-center"
                            >
                              +
                            </button>
                          </div>

                          <div className="flex flex-col gap-1 overflow-y-auto max-h-[88px]">
                            {daySessions.map((sess) => {
                              const stats = getSessionStats(sess.id);
                              return (
                                <button
                                  key={sess.id}
                                  type="button"
                                  onClick={() => openEditLogModal(sess)}
                                  className="w-full text-left p-1 rounded border border-light-outline-variant bg-light-secondary-container/40 hover:border-light-primary hover:bg-light-secondary-container/70 transition-colors flex flex-col gap-0.5"
                                >
                                  <span className="font-label text-[11px] font-semibold text-light-on-surface line-clamp-2 leading-tight">
                                    {sess.material}
                                  </span>
                                  <span className="font-mono text-[10px] text-success tabular-nums leading-tight">
                                    {stats.hadir}/{stats.total} ({stats.pct}%)
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  Klik sesi pada tanggal kalender untuk mengedit atau melihat detail log latihan, atau klik tanda + untuk mencatat sesi baru pada tanggal tersebut.
                </p>
              </div>
            ) : monthSessions.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant py-4 text-center">
                Belum ada riwayat sesi latihan pada rentang bulan terpilih ({effectiveRange.label}).
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-light-outline-variant">
                {[...monthSessions].reverse().map((sess) => {
                  const stats = getSessionStats(sess.id);
                  const nonPresentParts: string[] = [];
                  if (stats.sakit > 0) nonPresentParts.push(`S:${stats.sakit}`);
                  if (stats.izin > 0) nonPresentParts.push(`I:${stats.izin}`);
                  if (stats.alpa > 0) nonPresentParts.push(`A:${stats.alpa}`);
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => openEditLogModal(sess)}
                      className="w-full text-left py-gutter-sm px-2 -mx-2 rounded hover:bg-light-surface-container-low transition-colors flex flex-wrap items-center justify-between gap-gutter-sm"
                    >
                      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-label text-label-md text-light-primary tabular-nums">
                            {sess.fullDateLabel}
                          </span>
                          {sess.prokerTitle && (
                            <span className="px-2 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
                              Proker: {sess.prokerTitle}
                            </span>
                          )}
                        </div>
                        <p className="font-body text-body-md font-medium text-light-on-surface">
                          {sess.material}
                        </p>
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          {sess.method} • {sess.notes}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0 tabular-nums">
                        <span className="font-label text-label-sm text-success">
                          {stats.hadir}/{stats.total} Hadir ({stats.pct}%)
                        </span>
                        {nonPresentParts.length > 0 && (
                          <span className="font-label text-label-sm text-light-on-surface-variant">
                            {nonPresentParts.join(' • ')}
                          </span>
                        )}
                        {sess.docUrls.length > 0 && (
                          <span className="font-label text-label-sm text-light-primary">
                            {sess.docUrls.length} Tautan Drive
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Anggota */}
      {showMemberModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveMember}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {editingMember ? 'Edit Data Anggota' : `Tambah Anggota — ${activeEkskul.name}`}
            </h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Nama Lengkap Siswa
              </label>
              <input
                type="text"
                required
                value={memberForm.name}
                onChange={(e) => setMemberForm((p) => ({ ...p, name: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Kelas
                </label>
                <input
                  type="text"
                  required
                  value={memberForm.className}
                  onChange={(e) => setMemberForm((p) => ({ ...p, className: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  L/P
                </label>
                <select
                  value={memberForm.gender}
                  onChange={(e) =>
                    setMemberForm((p) => ({ ...p, gender: e.target.value as 'L' | 'P' }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="L">L</option>
                  <option value="P">P</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  NIS
                </label>
                <input
                  type="text"
                  value={memberForm.nis}
                  onChange={(e) => setMemberForm((p) => ({ ...p, nis: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              {editingMember ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMember(editingMember.id);
                    setShowMemberModal(false);
                    onNotify(`${editingMember.name} dihapus dari daftar.`);
                  }}
                  className="font-label text-label-md text-light-error hover:underline"
                >
                  Hapus Anggota
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setShowMemberModal(false)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Log Sesi Lengkap */}
      {editingLogSession && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveEditLog}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-xl w-full p-gutter-lg flex flex-col gap-gutter-sm max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Edit Log Latihan — {editingLogSession.fullDateLabel}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Pilih Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={editingLogIsoDate}
                  onChange={(e) => {
                    const iso = e.target.value;
                    setEditingLogIsoDate(iso);
                    if (iso) {
                      const info = formatIsoDateIndo(iso);
                      setEditingLogSession((p) =>
                        p
                          ? {
                              ...p,
                              monthKey: info.monthKey,
                              dateLabel: info.dateLabel,
                              fullDateLabel: info.fullDateLabel,
                            }
                          : p
                      );
                    }
                  }}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Label Tanggal
                </label>
                <input
                  type="text"
                  required
                  value={editingLogSession.fullDateLabel}
                  onChange={(e) =>
                    setEditingLogSession((p) =>
                      p ? { ...p, fullDateLabel: e.target.value } : p
                    )
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Metode Latihan
                </label>
                <input
                  type="text"
                  required
                  value={editingLogSession.method}
                  onChange={(e) =>
                    setEditingLogSession((p) => (p ? { ...p, method: e.target.value } : p))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Materi Latihan
              </label>
              <input
                type="text"
                required
                value={editingLogSession.material}
                onChange={(e) =>
                  setEditingLogSession((p) => (p ? { ...p, material: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Tujuan Latihan
              </label>
              <input
                type="text"
                value={editingLogSession.goal ?? ''}
                onChange={(e) =>
                  setEditingLogSession((p) => (p ? { ...p, goal: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Catatan Pembina
              </label>
              <textarea
                rows={2}
                value={editingLogSession.notes}
                onChange={(e) =>
                  setEditingLogSession((p) => (p ? { ...p, notes: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Hambatan
                </label>
                <input
                  type="text"
                  value={editingLogSession.obstacle ?? ''}
                  onChange={(e) =>
                    setEditingLogSession((p) => (p ? { ...p, obstacle: e.target.value } : p))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Tindak Lanjut
                </label>
                <input
                  type="text"
                  value={editingLogSession.followUp ?? ''}
                  onChange={(e) =>
                    setEditingLogSession((p) => (p ? { ...p, followUp: e.target.value } : p))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Tautan Google Drive Dokumentasi ({editingLogSession.docUrls.length})
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="https://drive.google.com/drive/folders/..."
                  value={newDocUrlDraft}
                  onChange={(e) => setNewDocUrlDraft(e.target.value)}
                  className="flex-1 rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1 font-mono text-mono-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newDocUrlDraft.trim()) return;
                    setEditingLogSession((p) =>
                      p ? { ...p, docUrls: [...p.docUrls, newDocUrlDraft.trim()] } : p
                    );
                    setNewDocUrlDraft('');
                  }}
                  className="px-gutter-sm py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary"
                >
                  + Tambah URL
                </button>
              </div>
              {editingLogSession.docUrls.map((u, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 text-xs bg-light-surface-container-low px-2 py-1 rounded border border-light-outline-variant"
                >
                  <span className="font-mono truncate">{u}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingLogSession((p) =>
                        p ? { ...p, docUrls: p.docUrls.filter((_, i) => i !== idx) } : p
                      )
                    }
                    className="text-light-error hover:underline shrink-0"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteSession(editingLogSession.id);
                  setEditingLogSession(null);
                  onNotify('Sesi latihan dihapus dari riwayat.');
                }}
                className="font-label text-label-md text-light-error hover:underline"
              >
                Hapus Sesi
              </button>
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setEditingLogSession(null)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan Log
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Penandatangan (Jabatan, Nama, NIP — sinkron ke Cetak PDF) */}
      {showSignatoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveSignatories}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-2xl w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="font-headline text-title-lg text-light-on-surface">
                Edit Area Tanda Tangan Cetak
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Ubah jabatan, nama, dan NIP penandatangan. Kolom ke-4 dipakai bila mode cetak memilih 4 penandatangan.
              </p>
            </div>
            <div className="flex flex-col gap-gutter-sm">
              {signatoryDraftList.map((sig, idx) => (
                <div
                  key={idx}
                  className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm"
                >
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Jabatan {idx + 1}
                    </label>
                    <input
                      type="text"
                      required
                      value={sig.role}
                      onChange={(e) =>
                        setSignatoryDraftList((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, role: e.target.value } : item
                          )
                        )
                      }
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Nama Penandatangan
                    </label>
                    <input
                      type="text"
                      required
                      value={sig.name}
                      onChange={(e) =>
                        setSignatoryDraftList((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item
                          )
                        )
                      }
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      NIP / Keterangan
                    </label>
                    <input
                      type="text"
                      placeholder="NIP. 19..."
                      value={sig.nip ?? ''}
                      onChange={(e) =>
                        setSignatoryDraftList((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, nip: e.target.value } : item
                          )
                        )
                      }
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5 font-mono text-mono-sm"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setShowSignatoryModal(false)}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Simpan Penandatangan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Cetak & Finalisasi Lembar Absensi PDF (WYSIWYG Side-by-Side) */}
      <PrintAttendanceModal
        isOpen={showQrPrintModal}
        onClose={() => setShowQrPrintModal(false)}
        activeEkskul={activeEkskul}
        activeSchool={activeSchool}
        activePeriod={activePeriod}
        monthSessions={monthSessions}
        ekskulMembers={ekskulMembers}
        uniqueClasses={uniqueClasses}
        initialMonthLabel={effectiveRange.label}
        initialClassScope={effectiveClassFilter}
        savedSignatories={savedSignatoriesForActive}
        existingFinalizedSheets={finalizedSheets}
        onFinalizeSheet={onFinalizeSheet}
        onNotify={onNotify}
      />

      {/* Modal: Scan Lembar Kamera/Foto + Corner Adjust + OCR H/S/I/X */}
      <ScanLembarModal
        isOpen={showScanModal}
        onClose={() => setShowScanModal(false)}
        onOpenPrintModal={() => setShowQrPrintModal(true)}
        activeEkskul={activeEkskul}
        activePeriod={activePeriod}
        schools={schools}
        extracurriculars={extracurriculars}
        ekskulMembers={ekskulMembers}
        allMembers={members}
        allEkskulSessions={allEkskulSessions}
        allSessions={sessions}
        finalizedSheets={finalizedSheets}
        onSelectEkskul={onSelectEkskul}
        onSetAttendanceCode={onSetAttendanceCode}
        onNotify={onNotify}
      />

      {/* Modal: Tambah Log Sesi (Otomatis Baca Tanggal Bulan/Hari, Multi-Select, Date Input, Proker/Manual, Label Otomatis/Manual) */}
      {showNewSessionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-session-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleCreateSession}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-2xl w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 id="new-session-title" className="font-headline text-title-lg text-light-on-surface">
                Tambah Log Sesi Latihan — {activeEkskul.name}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Pilih bulan &amp; hari latihan untuk memunculkan tanggal otomatis, atau tambahkan tanggal spesifik lewat input kalender.
              </p>
            </div>

            {/* Bagian 1: Pembacaan Tanggal Otomatis + Multi Select + Date Input */}
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Pilih Bulan
                  </label>
                  <input
                    type="month"
                    value={genMonth}
                    onChange={(e) => handleGenMonthOrDayChange(e.target.value, genDayName)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5 font-body text-body-md"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Hari Latihan (Otomatis: {activeEkskul.scheduleDay})
                  </label>
                  <select
                    value={genDayName}
                    onChange={(e) => handleGenMonthOrDayChange(genMonth, e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5 font-body text-body-md"
                  >
                    {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Tambah Tanggal Khusus (Date Input)
                  </label>
                  <input
                    type="date"
                    value={customDateInput}
                    onChange={(e) => handleAddCustomDate(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5 font-body text-body-md"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Tanggal Ditemukan ({selectedIsoDates.length}/{candidateIsoDates.length} dipilih):
                </span>
                <div className="flex items-center gap-2 font-label text-label-sm">
                  <button
                    type="button"
                    onClick={() => setSelectedIsoDates(candidateIsoDates)}
                    className="text-light-primary hover:underline"
                  >
                    Pilih Semua
                  </button>
                  <span className="text-light-outline-variant">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedIsoDates([])}
                    className="text-light-on-surface-variant hover:underline"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {candidateIsoDates.map((iso) => {
                  const info = formatIsoDateIndo(iso);
                  const checked = selectedIsoDates.includes(iso);
                  const alreadyExists = existingDateLabels.has(info.dateLabel);
                  return (
                    <label
                      key={iso}
                      className={`flex items-center justify-between gap-2 px-gutter-sm py-1.5 rounded border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-light-surface-container-lowest border-light-primary text-light-on-surface'
                          : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 font-body text-body-md">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleIsoDateSelection(iso)}
                          className="accent-light-primary cursor-pointer"
                        />
                        <span className="tabular-nums font-medium">{info.fullDateLabel}</span>
                        <span className="text-xs text-light-on-surface-variant">
                          ({info.dayName})
                        </span>
                      </span>
                      {alreadyExists && (
                        <span className="font-label text-label-sm text-warning">
                          Sudah ada
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Bagian 2: Label Tanggal Otomatis / Manual */}
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Format Label Tanggal
                </span>
                <div className="inline-flex items-center gap-1 p-0.5 rounded bg-light-surface-container border border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setDateLabelMode('auto')}
                    className={`px-2 py-0.5 rounded-sm font-label text-label-sm ${
                      dateLabelMode === 'auto'
                        ? 'bg-light-surface-container-lowest text-light-primary'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    Otomatis
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateLabelMode('manual')}
                    className={`px-2 py-0.5 rounded-sm font-label text-label-sm ${
                      dateLabelMode === 'manual'
                        ? 'bg-light-surface-container-lowest text-light-primary'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>

              {dateLabelMode === 'auto' ? (
                <div className="px-gutter-sm py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface-variant">
                  {selectedIsoDates.length === 0
                    ? 'Belum ada tanggal dipilih'
                    : `Preview label: ${selectedIsoDates
                        .map((d) => formatIsoDateIndo(d).dateLabel)
                        .join(', ')}`}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                  <input
                    type="text"
                    placeholder="Label singkat manual (mis. Pertemuan Khusus)"
                    value={manualDateLabel}
                    onChange={(e) => setManualDateLabel(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                  />
                  <input
                    type="text"
                    placeholder="Label lengkap manual (mis. Sabtu, 05 Des 2026)"
                    value={manualFullDateLabel}
                    onChange={(e) => setManualFullDateLabel(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                  />
                </div>
              )}
            </div>

            {/* Bagian 3: Kaitkan Program Kerja atau Isi Manual */}
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Sumber Materi Latihan
                </span>
                <div className="inline-flex items-center gap-1 p-0.5 rounded bg-light-surface-container border border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => handleSelectProkerSource('manual')}
                    className={`px-2 py-0.5 rounded-sm font-label text-label-sm ${
                      materialSource === 'manual'
                        ? 'bg-light-surface-container-lowest text-light-primary'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    Isi Manual
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectProkerSource('proker')}
                    className={`px-2 py-0.5 rounded-sm font-label text-label-sm ${
                      materialSource === 'proker'
                        ? 'bg-light-surface-container-lowest text-light-primary'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    Kaitkan Program Kerja
                  </button>
                </div>
              </div>

              {materialSource === 'proker' && (
                <select
                  value={selectedProkerId}
                  onChange={(e) => handleSelectProkerSource('proker', e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                >
                  {ekskulProkers.length === 0 ? (
                    <option value="">Belum ada program kerja pada periode ini</option>
                  ) : (
                    ekskulProkers.map((pk) => (
                      <option key={pk.id} value={pk.id}>
                        {pk.title} — {pk.target}
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Materi Latihan
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Uji Tanda Kecakapan Khusus"
                value={newSessionForm.material}
                onChange={(e) =>
                  setNewSessionForm((p) => ({ ...p, material: e.target.value }))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Tujuan Latihan
                </label>
                <input
                  type="text"
                  value={newSessionForm.goal}
                  onChange={(e) =>
                    setNewSessionForm((p) => ({ ...p, goal: e.target.value }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Metode Pelaksanaan
                </label>
                <input
                  type="text"
                  required
                  value={newSessionForm.method}
                  onChange={(e) =>
                    setNewSessionForm((p) => ({ ...p, method: e.target.value }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Catatan Pembina
              </label>
              <textarea
                rows={2}
                value={newSessionForm.notes}
                onChange={(e) =>
                  setNewSessionForm((p) => ({ ...p, notes: e.target.value }))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                URL Google Drive Dokumentasi (Opsional)
              </label>
              <input
                type="url"
                placeholder="https://drive.google.com/drive/folders/..."
                value={newSessionForm.docUrl}
                onChange={(e) =>
                  setNewSessionForm((p) => ({ ...p, docUrl: e.target.value }))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
              />
            </div>

            <div className="flex justify-end gap-gutter-sm pt-1">
              <button
                type="button"
                onClick={() => setShowNewSessionModal(false)}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
              >
                Simpan {selectedIsoDates.length > 1 ? `${selectedIsoDates.length} Sesi` : 'Sesi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
