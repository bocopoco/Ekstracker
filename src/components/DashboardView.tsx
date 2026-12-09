import React, { useMemo, useState } from 'react';
import type {
  AcademicPeriod,
  AssessmentAspect,
  AssessmentScore,
  DeadlineProker,
  Extracurricular,
  Member,
  NavRoute,
  ReportDraft,
  School,
  TrainingSession,
  UpcomingSession,
} from '../types/ekskul';

interface DashboardViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId: string;
  activePeriod: AcademicPeriod;
  members: Member[];
  sessions: TrainingSession[];
  aspects: AssessmentAspect[];
  scores: AssessmentScore[];
  deadlineProkers: DeadlineProker[];
  upcomingSessions: UpcomingSession[];
  draftReports: ReportDraft[];
  onNavigate: (route: NavRoute) => void;
  onOpenAbsensi: (ekskulId: string) => void;
  onOpenProker: (ekskulId: string) => void;
  onOpenReport: (ekskulId: string) => void;
  onUpdateUpcoming: (item: UpcomingSession) => void;
  onAddUpcoming: (item: UpcomingSession) => void;
  onDeleteUpcoming: (id: string) => void;
  onUpdateDeadline: (item: DeadlineProker) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId,
  activePeriod,
  members,
  sessions,
  aspects,
  scores,
  deadlineProkers,
  upcomingSessions,
  draftReports,
  onNavigate,
  onOpenAbsensi,
  onOpenProker,
  onOpenReport,
  onUpdateUpcoming,
  onAddUpcoming,
  onDeleteUpcoming,
  onUpdateDeadline,
}) => {
  const schoolMap = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);

  const [editingUpcoming, setEditingUpcoming] = useState<UpcomingSession | null>(null);
  const [addingUpcoming, setAddingUpcoming] = useState(false);
  const [newUpcoming, setNewUpcoming] = useState({
    ekskulId: extracurriculars[0]?.id ?? '',
    dateTimeLabel: 'Kamis, 03 Des • 16.00',
    dayName: 'Kamis',
    startTime: '16.00',
    statusLabel: 'Siap',
    title: '',
    location: '',
  });
  const [editingDeadline, setEditingDeadline] = useState<DeadlineProker | null>(null);

  const activeSchools = schools.filter((s) => s.status !== 'Arsip');
  const filteredEkskuls = extracurriculars.filter(
    (e) =>
      e.status !== 'Arsip' &&
      (selectedSchoolId === 'all' || e.schoolId === selectedSchoolId)
  );

  const tableEkskuls =
    selectedSchoolId === 'all'
      ? filteredEkskuls.filter((e) => e.featuredOnDashboard !== false)
      : filteredEkskuls;

  const filteredSchoolCount = selectedSchoolId === 'all' ? activeSchools.length : 1;
  const periodMembers = members.filter(
    (m) =>
      m.periodId === activePeriod.id &&
      m.status !== 'Nonaktif' &&
      filteredEkskuls.some((e) => e.id === m.ekskulId)
  );
  const totalMembers = filteredEkskuls.reduce((sum, e) => {
    const actualCount = periodMembers.filter((m) => m.ekskulId === e.id).length;
    return sum + (actualCount > 0 ? actualCount : e.memberCount);
  }, 0);

  const avgAttendance =
    filteredEkskuls.length > 0
      ? Math.round(
          filteredEkskuls.reduce((sum, e) => sum + e.attendanceRate, 0) / filteredEkskuls.length
        )
      : 0;

  const periodSessions = sessions.filter(
    (s) =>
      s.periodId === activePeriod.id &&
      filteredEkskuls.some((e) => e.id === s.ekskulId)
  );

  const sessionsMonthCount = periodSessions.length;

  const schoolLevelSummary =
    selectedSchoolId === 'all'
      ? Array.from(new Set(activeSchools.map((s) => s.level))).join(', ') || 'Belum ada sekolah'
      : schoolMap.get(selectedSchoolId)?.level ?? 'Sekolah Binaan';

  const filteredDeadlines = deadlineProkers.filter(
    (d) =>
      d.periodId === activePeriod.id &&
      filteredEkskuls.some((e) => e.id === d.ekskulId)
  );

  const filteredUpcoming = upcomingSessions.filter(
    (u) =>
      u.periodId === activePeriod.id &&
      filteredEkskuls.some((e) => e.id === u.ekskulId)
  );

  // Anggota perkembangan terbaik secara dinamis berdasarkan nilai rata-rata periode aktif
  const topMembers = useMemo(() => {
    const periodAspects = aspects.filter((a) => a.periodId === activePeriod.id);
    return periodMembers
      .map((m) => {
        const ekskul = filteredEkskuls.find((e) => e.id === m.ekskulId);
        const mScores = scores.filter(
          (sc) =>
            sc.memberId === m.id &&
            typeof sc.score === 'number' &&
            Number.isFinite(sc.score) &&
            periodAspects.some((a) => a.id === sc.aspectId)
        );
        const avg =
          mScores.length > 0
            ? Math.round(
                mScores.reduce((acc, s) => acc + (s.score as number), 0) / mScores.length
              )
            : m.predicate === 'Sangat Baik'
            ? 94
            : 84;
        return {
          member: m,
          ekskulName: ekskul?.name ?? '',
          avgScore: avg,
        };
      })
      .sort((a, b) => b.avgScore - a.avgScore)
      .slice(0, 3);
  }, [periodMembers, filteredEkskuls, aspects, scores, activePeriod.id]);

  const handleSaveNewUpcoming = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUpcoming.title.trim()) return;
    onAddUpcoming({
      id: `up-${Date.now()}`,
      ekskulId: newUpcoming.ekskulId,
      periodId: activePeriod.id,
      dateTimeLabel: newUpcoming.dateTimeLabel,
      dayName: newUpcoming.dayName,
      startTime: newUpcoming.startTime,
      statusLabel: newUpcoming.statusLabel,
      title: newUpcoming.title.trim(),
      location: newUpcoming.location.trim() || 'Aula Sekolah',
    });
    setAddingUpcoming(false);
    setNewUpcoming({
      ekskulId: filteredEkskuls[0]?.id ?? extracurriculars[0]?.id ?? '',
      dateTimeLabel: 'Kamis, 03 Des • 16.00',
      dayName: 'Kamis',
      startTime: '16.00',
      statusLabel: 'Siap',
      title: '',
      location: '',
    });
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Ringkasan Cepat & Aksi Utama */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {selectedSchoolId === 'all'
              ? `Ringkasan kegiatan lintas sekolah untuk periode ${activePeriod.label}.`
              : `Ringkasan kegiatan ${schoolMap.get(selectedSchoolId)?.name ?? ''} untuk periode ${activePeriod.label}.`}
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            disabled={filteredEkskuls.length === 0}
            onClick={() => {
              const targetId = filteredEkskuls[0]?.id;
              if (targetId) onOpenAbsensi(targetId);
              else onNavigate('ekstrakurikuler');
            }}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 transition-colors duration-state-change whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              fact_check
            </span>
            <span className="font-label text-label-lg">Catat Absensi Hari Ini</span>
          </button>
        </div>
      </div>

      {/* 4 Kartu Metrik Utama */}
      <section
        aria-label="Metrik utama"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
      >
        <button
          type="button"
          onClick={() => onNavigate('sekolah')}
          className="text-left h-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm transition-colors"
        >
          <header className="w-full flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-lg text-light-on-surface-variant">
              Sekolah Dikelola
            </h2>
            <span
              className="material-symbols-outlined text-light-primary text-[20px]"
              aria-hidden="true"
            >
              apartment
            </span>
          </header>
          <div className="w-full flex items-baseline justify-between gap-gutter-sm">
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {filteredSchoolCount}
            </p>
            <span className="font-body text-body-md text-light-on-surface-variant">
              {schoolLevelSummary}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ekstrakurikuler')}
          className="text-left h-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm transition-colors"
        >
          <header className="w-full flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-lg text-light-on-surface-variant">
              Ekstrakurikuler Aktif
            </h2>
            <span
              className="material-symbols-outlined text-light-primary text-[20px]"
              aria-hidden="true"
            >
              workspaces
            </span>
          </header>
          <div className="w-full flex items-baseline justify-between gap-gutter-sm">
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {filteredEkskuls.length}
            </p>
            <span className="font-body text-body-md text-light-on-surface-variant">
              Semua terjadwal
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('anggota')}
          className="text-left h-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm transition-colors"
        >
          <header className="w-full flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-lg text-light-on-surface-variant">
              Total Anggota
            </h2>
            <span
              className="material-symbols-outlined text-light-primary text-[20px]"
              aria-hidden="true"
            >
              groups
            </span>
          </header>
          <div className="w-full flex items-baseline justify-between gap-gutter-sm">
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {totalMembers}
            </p>
            <span className="font-body text-body-md text-success tabular-nums">
              {avgAttendance}% rata-rata hadir
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('absensi-log')}
          className="text-left h-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm transition-colors"
        >
          <header className="w-full flex items-center justify-between gap-gutter-sm">
            <h2 className="font-label text-label-lg text-light-on-surface-variant">
              Sesi Tercatat
            </h2>
            <span
              className="material-symbols-outlined text-light-primary text-[20px]"
              aria-hidden="true"
            >
              event_available
            </span>
          </header>
          <div className="w-full flex items-baseline justify-between gap-gutter-sm">
            <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">
              {sessionsMonthCount}
            </p>
            <span className="font-body text-body-md text-warning tabular-nums">
              {draftReports.length} laporan draft
            </span>
          </div>
        </button>
      </section>

      {/* Grid Utama 12 Kolom */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Kolom Kiri (8 kolom) */}
        <div className="lg:col-span-8 flex flex-col gap-gutter-lg">
          {/* Ringkasan Sekolah & Ekstrakurikuler */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Ringkasan Sekolah &amp; Ekstrakurikuler
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('ekstrakurikuler')}
                className="font-label text-label-md text-light-primary hover:underline transition-colors"
              >
                Kelola ({filteredEkskuls.length} Ekskul)
              </button>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th
                      scope="col"
                      className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant"
                    >
                      Sekolah &amp; Ekstrakurikuler
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant"
                    >
                      Jadwal Rutin
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right"
                    >
                      Anggota
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right"
                    >
                      Kehadiran
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {tableEkskuls.map((ekskul) => {
                    const school = schoolMap.get(ekskul.schoolId);
                    const isWarning = ekskul.attendanceRate < 90;
                    return (
                      <tr
                        key={ekskul.id}
                        onClick={() => onOpenAbsensi(ekskul.id)}
                        className="cursor-pointer hover:bg-light-surface-container-low transition-colors duration-state-change"
                      >
                        <td className="px-gutter-md py-gutter-sm">
                          <div className="flex flex-col">
                            <span className="font-body text-body-md font-semibold text-light-on-surface">
                              {ekskul.name}
                            </span>
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              {school?.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant whitespace-nowrap">
                          {ekskul.scheduleDay}, {ekskul.scheduleTime}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface text-right tabular-nums">
                          {ekskul.memberCount}
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-right">
                          <span
                            className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm tabular-nums ${
                              isWarning
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-success-container text-on-success-container'
                            }`}
                          >
                            {ekskul.attendanceRate}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Program Kerja Mendekati Tenggat (Klik kartu untuk edit, tanpa icon pensil) */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Program Kerja Mendekati Tenggat
              </h2>
              <button
                type="button"
                onClick={() => {
                  const targetId = filteredEkskuls[0]?.id;
                  if (targetId) onOpenProker(targetId);
                  else onNavigate('ekstrakurikuler');
                }}
                className="font-label text-label-md text-light-primary hover:underline inline-flex items-center gap-gutter-xs whitespace-nowrap"
              >
                <span>Lihat Timeline</span>
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>
            {filteredDeadlines.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Belum ada program kerja tenggat untuk periode {activePeriod.label}.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                {filteredDeadlines.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setEditingDeadline(item)}
                    className="text-left p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary transition-colors flex flex-col justify-between gap-gutter-xs"
                  >
                    <div className="w-full flex items-center justify-between gap-gutter-sm">
                      <span className="font-label text-label-sm text-light-primary truncate">
                        {item.tag}
                      </span>
                      <span
                        className={`font-label text-label-sm shrink-0 ${
                          item.isUrgent ? 'text-warning' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {item.monthLabel}
                      </span>
                    </div>
                    <div>
                      <p className="font-title text-title-md text-light-on-surface">
                        {item.title}
                      </p>
                      <p className="font-body text-body-md text-light-on-surface-variant mt-0.5">
                        {item.summary}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Kolom Kanan (4 kolom) */}
        <div className="lg:col-span-4 flex flex-col gap-gutter-lg">
          {/* Notifikasi Laporan */}
          <section className="bg-warning-container border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm text-on-warning-container">
              <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                edit_document
              </span>
              <h2 className="font-title text-title-md">
                {draftReports.length > 0
                  ? `${draftReports.length} Laporan Belum Selesai`
                  : 'Semua Laporan Siap Cetak'}
              </h2>
            </div>
            <p className="font-body text-body-md text-on-warning-container">
              {draftReports.length > 0
                ? `Laporan ${activePeriod.label} sudah menarik data absensi otomatis. Lengkapi narasi evaluasi untuk dicetak.`
                : 'Seluruh laporan periode aktif telah dilengkapi narasinya dan siap diekspor ke PDF maupun Word.'}
            </p>
            <div className="pt-gutter-xs">
              <button
                type="button"
                onClick={() => {
                  const targetId = draftReports[0]?.ekskulId ?? filteredEkskuls[0]?.id;
                  if (targetId) onOpenReport(targetId);
                  else onNavigate('ekstrakurikuler');
                }}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-state-change whitespace-nowrap"
              >
                <span>Buka Generator Laporan</span>
              </button>
            </div>
          </section>

          {/* Jadwal Latihan Mendatang (Klik item untuk edit, tanpa icon pensil) */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Jadwal Latihan Mendatang
              </h2>
              <button
                type="button"
                onClick={() => setAddingUpcoming(true)}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                + Tambah
              </button>
            </div>
            {filteredUpcoming.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Belum ada sesi mendatang tercatat pada periode ini.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-light-outline-variant">
                {filteredUpcoming.map((up) => (
                  <li key={up.id} className="py-1 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setEditingUpcoming(up)}
                      className="w-full text-left py-gutter-xs px-1.5 -mx-1.5 rounded hover:bg-light-surface-container-low transition-colors flex flex-col gap-gutter-xs"
                    >
                      <div className="w-full flex items-center justify-between gap-gutter-sm">
                        <span className="font-label text-label-md text-light-primary tabular-nums">
                          {up.dateTimeLabel}
                        </span>
                        <span className="font-label text-label-sm text-success">
                          {up.statusLabel}
                        </span>
                      </div>
                      <p className="font-body text-body-md font-semibold text-light-on-surface">
                        {up.title}
                      </p>
                      <span className="font-label text-label-sm text-light-on-surface-variant inline-flex items-center gap-gutter-xs">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          location_on
                        </span>
                        {up.location}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Anggota Perkembangan Terbaik */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Perkembangan Terbaik
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('penilaian')}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                Lihat Nilai
              </button>
            </div>
            {topMembers.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Belum ada data penilaian anggota untuk periode ini.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-light-outline-variant">
                {topMembers.map(({ member, ekskulName, avgScore }) => (
                  <li
                    key={member.id}
                    className="py-gutter-xs first:pt-0 last:pb-0 flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-body text-body-md font-semibold text-light-on-surface truncate">
                        {member.name}
                      </p>
                      <span className="font-label text-label-sm text-light-on-surface-variant block truncate">
                        {ekskulName} • {member.className}
                      </span>
                    </div>
                    <span className="font-label text-label-md text-success tabular-nums shrink-0">
                      {avgScore}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Modal Edit Tenggat Proker */}
      {editingDeadline && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateDeadline(editingDeadline);
              setEditingDeadline(null);
            }}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-title-lg text-light-on-surface">
                Edit Program Kerja Tenggat
              </h3>
              <button
                type="button"
                onClick={() => {
                  const ekId = editingDeadline.ekskulId;
                  setEditingDeadline(null);
                  onOpenProker(ekId);
                }}
                className="font-label text-label-sm text-light-primary hover:underline"
              >
                Buka Matriks Proker →
              </button>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Judul Kegiatan
              </label>
              <input
                type="text"
                required
                value={editingDeadline.title}
                onChange={(e) =>
                  setEditingDeadline((p) => (p ? { ...p, title: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Target Bulan
              </label>
              <input
                type="text"
                required
                value={editingDeadline.monthLabel}
                onChange={(e) =>
                  setEditingDeadline((p) => (p ? { ...p, monthLabel: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Ringkasan Progres
              </label>
              <textarea
                rows={3}
                value={editingDeadline.summary}
                onChange={(e) =>
                  setEditingDeadline((p) => (p ? { ...p, summary: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setEditingDeadline(null)}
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
          </form>
        </div>
      )}

      {/* Modal Edit Jadwal Mendatang */}
      {editingUpcoming && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateUpcoming(editingUpcoming);
              setEditingUpcoming(null);
            }}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Edit Jadwal Latihan Mendatang
            </h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Waktu
              </label>
              <input
                type="text"
                required
                value={editingUpcoming.dateTimeLabel}
                onChange={(e) =>
                  setEditingUpcoming((p) => (p ? { ...p, dateTimeLabel: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Ekstrakurikuler &amp; Sekolah
              </label>
              <input
                type="text"
                required
                value={editingUpcoming.title}
                onChange={(e) =>
                  setEditingUpcoming((p) => (p ? { ...p, title: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Lokasi
                </label>
                <input
                  type="text"
                  required
                  value={editingUpcoming.location}
                  onChange={(e) =>
                    setEditingUpcoming((p) => (p ? { ...p, location: e.target.value } : p))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Status
                </label>
                <select
                  value={editingUpcoming.statusLabel}
                  onChange={(e) =>
                    setEditingUpcoming((p) => (p ? { ...p, statusLabel: e.target.value } : p))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Siap">Siap</option>
                  <option value="Dijadwalkan">Dijadwalkan</option>
                  <option value="Ditunda">Ditunda</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  onDeleteUpcoming(editingUpcoming.id);
                  setEditingUpcoming(null);
                }}
                className="px-gutter-sm py-gutter-sm rounded text-light-error hover:bg-light-error-container font-label text-label-md"
              >
                Hapus Jadwal
              </button>
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setEditingUpcoming(null)}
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

      {/* Modal Tambah Jadwal Mendatang */}
      {addingUpcoming && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveNewUpcoming}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Tambah Jadwal Latihan Mendatang
            </h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Ekstrakurikuler
              </label>
              <select
                value={newUpcoming.ekskulId}
                onChange={(e) => {
                  const ek = extracurriculars.find((x) => x.id === e.target.value);
                  const sc = schoolMap.get(ek?.schoolId ?? '');
                  setNewUpcoming((p) => ({
                    ...p,
                    ekskulId: e.target.value,
                    dayName: ek?.scheduleDay ?? p.dayName,
                    startTime: ek?.scheduleTime ?? p.startTime,
                    title: ek ? `${ek.name} — ${sc?.name ?? ''}` : p.title,
                    location: ek?.location ?? p.location,
                  }));
                }}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              >
                {extracurriculars.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({schoolMap.get(e.schoolId)?.name})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Waktu
              </label>
              <input
                type="text"
                required
                value={newUpcoming.dateTimeLabel}
                onChange={(e) =>
                  setNewUpcoming((p) => ({ ...p, dateTimeLabel: e.target.value }))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Judul Sesi
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Futsal Putra — SMAN 2 Harapan"
                value={newUpcoming.title}
                onChange={(e) => setNewUpcoming((p) => ({ ...p, title: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Lokasi
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Lapangan Futsal SMAN 2"
                value={newUpcoming.location}
                onChange={(e) =>
                  setNewUpcoming((p) => ({ ...p, location: e.target.value }))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setAddingUpcoming(false)}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Simpan Jadwal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
