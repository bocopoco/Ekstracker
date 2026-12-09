import React, { useMemo, useState } from 'react';
import type {
  AcademicPeriod,
  Extracurricular,
  ProkerMonthKey,
  ProkerStatus,
  School,
  WorkProgramItem,
} from '../types/ekskul';

interface ProgramKerjaViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId?: string;
  activePeriod: AcademicPeriod;
  selectedEkskulId: string;
  onSelectEkskul: (id: string) => void;
  prokerItems: WorkProgramItem[];
  onToggleMonth: (itemId: string, month: MonthKey) => void;
  onAddProkerItems: (items: WorkProgramItem[]) => void;
  onUpdateProkerItem: (item: WorkProgramItem) => void;
  onDeleteProkerItem: (itemId: string) => void;
  onNotify: (message: string) => void;
}

type MonthKey = ProkerMonthKey;
type TimelineScale = 'Mingguan' | 'Bulanan' | 'Triwulan' | 'Tahunan';

const MONTHS: MonthKey[] = [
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

const createEmptyMonths = (): Record<MonthKey, ProkerStatus> => ({
  Jul: 'none',
  Agu: 'none',
  Sep: 'none',
  Okt: 'none',
  Nov: 'none',
  Des: 'none',
  Jan: 'none',
  Feb: 'none',
  Mar: 'none',
  Apr: 'none',
  Mei: 'none',
  Jun: 'none',
});

const nextStatus = (current: ProkerStatus): ProkerStatus => {
  if (current === 'none') return 'scheduled';
  if (current === 'scheduled') return 'done';
  return 'none';
};

export const ProgramKerjaView: React.FC<ProgramKerjaViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId = 'all',
  activePeriod,
  selectedEkskulId,
  onSelectEkskul,
  prokerItems,
  onToggleMonth,
  onAddProkerItems,
  onUpdateProkerItem,
  onDeleteProkerItem,
  onNotify,
}) => {
  const [scale, setScale] = useState<TimelineScale>('Bulanan');
  const [sortByEarliest, setSortByEarliest] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<WorkProgramItem | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState(
    'Lomba Tingkat II Regu\tOkt\tNov\nBakti Sosial Akhir Tahun\tMei\tJun'
  );
  const [newForm, setNewForm] = useState({
    title: '',
    target: '',
    pic: '',
    notes: '',
    startMonth: 'Nov' as MonthKey,
    endMonth: 'Des' as MonthKey,
  });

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

  const items = useMemo(() => {
    const base = prokerItems.filter(
      (item) => item.ekskulId === activeEkskulId && item.periodId === activePeriod.id
    );
    if (!sortByEarliest) return base;
    const firstActiveIdx = (it: WorkProgramItem) => {
      const idx = MONTHS.findIndex((m) => it.months[m] !== 'none');
      return idx === -1 ? 99 : idx;
    };
    return [...base].sort((a, b) => firstActiveIdx(a) - firstActiveIdx(b));
  }, [prokerItems, activeEkskulId, activePeriod.id, sortByEarliest]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEkskul || !newForm.title.trim()) return;
    const startIdx = MONTHS.indexOf(newForm.startMonth);
    const endIdx = Math.max(startIdx, MONTHS.indexOf(newForm.endMonth));
    const monthsObj = createEmptyMonths();
    MONTHS.forEach((m, idx) => {
      if (idx >= startIdx && idx <= endIdx) {
        monthsObj[m] = idx < 4 ? 'done' : 'scheduled';
      }
    });

    onAddProkerItems([
      {
        id: `pk-${Date.now()}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        title: newForm.title.trim(),
        target: newForm.target.trim() || 'Terlaksana sesuai jadwal tahun pelajaran',
        pic: newForm.pic.trim() || activeEkskul.coachName.split(',')[0] || 'Pembina',
        notes: newForm.notes.trim() || undefined,
        months: monthsObj,
      },
    ]);
    setShowAddModal(false);
    setNewForm({
      title: '',
      target: '',
      pic: activeEkskul.coachName.split(',')[0] || '',
      notes: '',
      startMonth: 'Nov',
      endMonth: 'Jun',
    });
    onNotify('Kegiatan baru ditambahkan ke matriks Program Kerja.');
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editingItem.title.trim()) return;
    onUpdateProkerItem(editingItem);
    setEditingItem(null);
    onNotify('Program kerja berhasil diperbarui.');
  };

  const parsedImportRows = useMemo(() => {
    return importText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split('\t').map((p) => p.trim());
        const title = parts[0] || 'Kegiatan Baru';
        const startRaw = (parts[1] || 'Nov').slice(0, 3) as MonthKey;
        const endRaw = (parts[2] || startRaw).slice(0, 3) as MonthKey;
        const startMonth = MONTHS.includes(startRaw) ? startRaw : 'Nov';
        const endMonth = MONTHS.includes(endRaw) ? endRaw : startMonth;
        return { title, startMonth, endMonth };
      });
  }, [importText]);

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedImportRows.length === 0) return;
    const newItems: WorkProgramItem[] = parsedImportRows.map((row, idx) => {
      const startIdx = MONTHS.indexOf(row.startMonth);
      const endIdx = Math.max(startIdx, MONTHS.indexOf(row.endMonth));
      const monthsObj = createEmptyMonths();
      MONTHS.forEach((m, mIdx) => {
        if (mIdx >= startIdx && mIdx <= endIdx) {
          monthsObj[m] = mIdx < 4 ? 'done' : 'scheduled';
        }
      });
      return {
        id: `pk-imp-${Date.now()}-${idx}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        title: row.title,
        target: `Target capaian ${activePeriod.label}`,
        pic: activeEkskul.coachName.split(',')[0],
        months: monthsObj,
      };
    });
    onAddProkerItems(newItems);
    setShowImportModal(false);
    onNotify(`${newItems.length} program kerja berhasil diimpor ke timeline.`);
  };

  const handleExportCsv = () => {
    const header = ['No', 'Program/Kegiatan', 'Target', 'Penanggung Jawab', 'Keterangan', ...MONTHS];
    const rows = items.map((it, i) => [
      String(i + 1),
      `"${it.title.replace(/"/g, '""')}"`,
      `"${it.target.replace(/"/g, '""')}"`,
      `"${it.pic.replace(/"/g, '""')}"`,
      `"${(it.notes ?? '').replace(/"/g, '""')}"`,
      ...MONTHS.map((m) => (it.months[m] === 'done' ? 'Terlaksana' : it.months[m] === 'scheduled' ? 'Terjadwal' : '-')),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Program_Kerja_${activeEkskul.name.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Matriks program kerja diekspor ke CSV / Excel.');
  };

  const renderCellBadge = (status: ProkerStatus) => {
    if (status === 'done') {
      return (
        <span className="inline-flex items-center justify-center w-8 h-7 rounded-sm bg-success-container text-on-success-container font-label text-label-md">
          ✓
        </span>
      );
    }
    if (status === 'scheduled') {
      return (
        <span className="inline-flex items-center justify-center w-8 h-7 rounded-sm bg-light-secondary-container text-light-on-secondary-container font-label text-label-md">
          ✓
        </span>
      );
    }
    return <span className="text-light-on-surface-variant">—</span>;
  };

  const getGroupStatus = (
    monthsObj: Record<MonthKey, ProkerStatus>,
    targetMonths: MonthKey[]
  ): ProkerStatus => {
    const statuses = targetMonths.map((m) => monthsObj[m]);
    if (statuses.includes('done')) return 'done';
    if (statuses.includes('scheduled')) return 'scheduled';
    return 'none';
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
            ? `${selectedSchoolObj.name} belum memiliki ekstrakurikuler terkait.`
            : 'Silakan tambahkan sekolah dan ekstrakurikuler terlebih dahulu.'}
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Toolbar Program Kerja */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md no-print">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label
              htmlFor="ekskul-proker"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              Ekstrakurikuler ({activePeriod.label})
            </label>
            <select
              id="ekskul-proker"
              value={activeEkskul.id}
              onChange={(e) => onSelectEkskul(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-lg text-light-on-surface py-1.5 px-gutter-sm"
            >
              {dropdownEkskuls.map((ekskul) => (
                <option key={ekskul.id} value={ekskul.id}>
                  {ekskul.name} ({schoolMap.get(ekskul.schoolId)?.name ?? ''})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Skala Timeline
            </span>
            <div className="inline-flex items-center gap-gutter-xs p-1 rounded bg-light-surface-container border border-light-outline-variant">
              {(['Mingguan', 'Bulanan', 'Triwulan', 'Tahunan'] as TimelineScale[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setScale(opt)}
                  className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors whitespace-nowrap ${
                    scale === opt
                      ? 'bg-light-surface-container-lowest text-light-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => {
              setSortByEarliest((p) => !p);
              onNotify(
                !sortByEarliest
                  ? 'Program kerja diurutkan berdasarkan jadwal paling awal.'
                  : 'Urutan dikembalikan ke urutan awal.'
              );
            }}
            className={`px-gutter-sm py-gutter-sm rounded border font-label text-label-md whitespace-nowrap ${
              sortByEarliest
                ? 'border-light-primary bg-light-secondary-container text-light-primary'
                : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface'
            }`}
          >
            Urutkan Jadwal
          </button>
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors whitespace-nowrap"
          >
            <span className="font-label text-label-md">Paste Text / Import</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors whitespace-nowrap"
          >
            <span className="font-label text-label-md">Ekspor Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors whitespace-nowrap"
          >
            <span className="font-label text-label-md">Print Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors whitespace-nowrap"
          >
            <span className="font-label text-label-md">+ Tambah Kegiatan</span>
          </button>
        </div>
      </section>

      {/* Tabel Timeline Gantt Horizontal (Tanpa kolom icon edit/delete) */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden print-area">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Matriks Program Kerja — {activePeriod.label}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Klik sel bulan untuk mengubah status pelaksanaan, atau klik nama kegiatan untuk mengedit rincian.
            </p>
          </div>
          <div className="flex items-center gap-gutter-md font-label text-label-sm text-light-on-surface-variant">
            <span className="inline-flex items-center gap-gutter-xs">
              <span className="w-4 h-4 rounded-sm bg-success-container text-on-success-container inline-flex items-center justify-center">
                ✓
              </span>{' '}
              Terlaksana
            </span>
            <span className="inline-flex items-center gap-gutter-xs">
              <span className="w-4 h-4 rounded-sm bg-light-secondary-container text-light-on-secondary-container inline-flex items-center justify-center">
                ✓
              </span>{' '}
              Terjadwal
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant w-12">
                  No
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant min-w-[200px]">
                  Program / Kegiatan
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant min-w-[160px]">
                  Target / Capaian
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                  Penanggung Jawab
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                  Keterangan
                </th>

                {scale === 'Bulanan' &&
                  MONTHS.map((m) => (
                    <th
                      key={m}
                      className={`px-gutter-xs py-gutter-sm font-label text-label-md text-center w-12 ${
                        m === 'Nov'
                          ? 'text-light-primary bg-light-secondary-container'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {m}
                    </th>
                  ))}

                {scale === 'Triwulan' && (
                  <>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-center whitespace-nowrap">
                      Triwulan I (Jul–Sep)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-primary bg-light-secondary-container text-center whitespace-nowrap">
                      Triwulan II (Okt–Des)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-center whitespace-nowrap">
                      Triwulan III (Jan–Mar)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-center whitespace-nowrap">
                      Triwulan IV (Apr–Jun)
                    </th>
                  </>
                )}

                {scale === 'Mingguan' &&
                  ['Nov M1', 'Nov M2', 'Nov M3', 'Nov M4', 'Des M1', 'Des M2'].map((w) => (
                    <th
                      key={w}
                      className={`px-gutter-sm py-gutter-sm font-label text-label-md text-center whitespace-nowrap ${
                        w === 'Nov M4'
                          ? 'text-light-primary bg-light-secondary-container'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {w}
                    </th>
                  ))}

                {scale === 'Tahunan' && (
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-primary bg-light-secondary-container text-center">
                    Tahun Pelajaran {activePeriod.label} (Jul–Jun)
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      scale === 'Bulanan'
                        ? 17
                        : scale === 'Triwulan'
                        ? 9
                        : scale === 'Mingguan'
                        ? 11
                        : 6
                    }
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                  >
                    Belum ada kegiatan pada program kerja {activeEkskul.name} ({activePeriod.label}). Klik{' '}
                    <strong>+ Tambah Kegiatan</strong> untuk mulai menyusun timeline.
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => (
                  <tr
                    key={item.id}
                    className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                  >
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <button
                        type="button"
                        onClick={() => setEditingItem(item)}
                        className="text-left font-body text-body-md font-medium text-light-on-surface hover:text-light-primary transition-colors"
                        title="Klik untuk edit atau hapus kegiatan"
                      >
                        {item.title}
                      </button>
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                      {item.target}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                      {item.pic}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                      {item.notes || '—'}
                    </td>

                    {scale === 'Bulanan' &&
                      MONTHS.map((m) => (
                        <td
                          key={m}
                          className={`px-gutter-sm py-gutter-sm text-center ${
                            m === 'Nov' ? 'bg-light-surface-container-low' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onToggleMonth(item.id, m);
                              const next = nextStatus(item.months[m]);
                              onNotify(
                                `${item.title} (${m}): ${
                                  next === 'done'
                                    ? 'Terlaksana'
                                    : next === 'scheduled'
                                    ? 'Terjadwal'
                                    : 'Dikosongkan'
                                }`
                              );
                            }}
                            title={`Ubah status bulan ${m}`}
                            className="inline-flex items-center justify-center rounded-sm hover:opacity-80 transition-opacity"
                          >
                            {renderCellBadge(item.months[m])}
                          </button>
                        </td>
                      ))}

                    {scale === 'Triwulan' && (
                      <>
                        <td className="px-gutter-md py-gutter-sm text-center">
                          {renderCellBadge(getGroupStatus(item.months, ['Jul', 'Agu', 'Sep']))}
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-center bg-light-surface-container-low">
                          {renderCellBadge(getGroupStatus(item.months, ['Okt', 'Nov', 'Des']))}
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-center">
                          {renderCellBadge(getGroupStatus(item.months, ['Jan', 'Feb', 'Mar']))}
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-center">
                          {renderCellBadge(getGroupStatus(item.months, ['Apr', 'Mei', 'Jun']))}
                        </td>
                      </>
                    )}

                    {scale === 'Mingguan' &&
                      (['Nov', 'Nov', 'Nov', 'Nov', 'Des', 'Des'] as MonthKey[]).map((m, wIdx) => (
                        <td
                          key={wIdx}
                          className={`px-gutter-sm py-gutter-sm text-center ${
                            wIdx === 3 ? 'bg-light-surface-container-low' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onToggleMonth(item.id, m)}
                            className="inline-flex items-center justify-center rounded-sm hover:opacity-80 transition-opacity"
                          >
                            {renderCellBadge(item.months[m])}
                          </button>
                        </td>
                      ))}

                    {scale === 'Tahunan' && (
                      <td className="px-gutter-md py-gutter-sm text-center bg-light-surface-container-low">
                        {renderCellBadge(getGroupStatus(item.months, MONTHS))}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bantuan Import Cepat */}
      <section className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md no-print">
        <div className="flex items-center gap-gutter-sm">
          <span
            className="material-symbols-outlined text-light-primary text-[22px]"
            aria-hidden="true"
          >
            tips_and_updates
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Salin daftar dari Excel atau Word lalu klik{' '}
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="font-semibold text-light-on-surface underline hover:text-light-primary"
            >
              Paste Text / Import
            </button>{' '}
            untuk memetakan jadwal ke timeline secara otomatis.
          </p>
        </div>
        <span className="font-mono text-mono-sm text-light-on-surface-variant">
          Format: Nama Kegiatan [Tab] Bulan Mulai [Tab] Bulan Selesai
        </span>
      </section>

      {/* Modal: Edit Kegiatan */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleEditSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Edit Program / Kegiatan
            </h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Nama Program / Kegiatan
              </label>
              <input
                type="text"
                required
                value={editingItem.title}
                onChange={(e) =>
                  setEditingItem((p) => (p ? { ...p, title: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Target / Capaian
              </label>
              <input
                type="text"
                required
                value={editingItem.target}
                onChange={(e) =>
                  setEditingItem((p) => (p ? { ...p, target: e.target.value } : p))
                }
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Penanggung Jawab
                </label>
                <input
                  type="text"
                  required
                  value={editingItem.pic}
                  onChange={(e) =>
                    setEditingItem((p) => (p ? { ...p, pic: e.target.value } : p))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Keterangan
                </label>
                <input
                  type="text"
                  value={editingItem.notes ?? ''}
                  onChange={(e) =>
                    setEditingItem((p) => (p ? { ...p, notes: e.target.value } : p))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  onDeleteProkerItem(editingItem.id);
                  setEditingItem(null);
                  onNotify(`Kegiatan "${editingItem.title}" dihapus.`);
                }}
                className="font-label text-label-md text-light-error hover:underline"
              >
                Hapus Kegiatan
              </button>
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan Perubahan
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Tambah Kegiatan */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-proker-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleAddSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 id="add-proker-title" className="font-headline text-title-lg text-light-on-surface">
              Tambah Kegiatan Program Kerja
            </h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Nama Program / Kegiatan
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Latihan Gabungan Antar Sekolah"
                value={newForm.title}
                onChange={(e) => setNewForm((p) => ({ ...p, title: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Target / Capaian
              </label>
              <input
                type="text"
                placeholder="Contoh: Seluruh regu mengikuti simulasi lapangan"
                value={newForm.target}
                onChange={(e) => setNewForm((p) => ({ ...p, target: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Penanggung Jawab
                </label>
                <input
                  type="text"
                  value={newForm.pic}
                  onChange={(e) => setNewForm((p) => ({ ...p, pic: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Bulan Mulai
                </label>
                <select
                  value={newForm.startMonth}
                  onChange={(e) =>
                    setNewForm((p) => ({ ...p, startMonth: e.target.value as MonthKey }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                >
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Bulan Selesai
                </label>
                <select
                  value={newForm.endMonth}
                  onChange={(e) =>
                    setNewForm((p) => ({ ...p, endMonth: e.target.value as MonthKey }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                >
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Keterangan (Opsional)
              </label>
              <input
                type="text"
                value={newForm.notes}
                onChange={(e) => setNewForm((p) => ({ ...p, notes: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
              >
                Simpan Kegiatan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Paste Text / Import */}
      {showImportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-proker-title"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleImportSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-xl w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 id="import-proker-title" className="font-headline text-title-lg text-light-on-surface">
              Paste Text / Import Program Kerja
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Tempel baris dari Excel atau Word dengan format{' '}
              <span className="font-mono text-mono-sm">
                Nama Kegiatan [Tab] Bulan Mulai [Tab] Bulan Selesai
              </span>
              .
            </p>
            <textarea
              rows={4}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-sm font-mono text-mono-sm text-light-on-surface"
            />
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded p-gutter-sm">
              <span className="font-label text-label-sm text-light-on-surface-variant block mb-1">
                Pratinjau Terdeteksi ({parsedImportRows.length} kegiatan)
              </span>
              <ul className="flex flex-col gap-1 font-body text-body-md text-light-on-surface">
                {parsedImportRows.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span>{r.title}</span>
                    <span className="font-mono text-mono-sm text-light-primary">
                      {r.startMonth} – {r.endMonth}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
              >
                Import ke Timeline
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
