import React, { useMemo, useState } from 'react';
import type {
  AcademicPeriod,
  Achievement,
  Extracurricular,
  FinancialTransaction,
  School,
  TrainingSession,
} from '../types/ekskul';

interface KeuanganPrestasiViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId?: string;
  activePeriod: AcademicPeriod;
  selectedEkskulId: string;
  onSelectEkskul: (id: string) => void;
  transactions: FinancialTransaction[];
  achievements: Achievement[];
  onAddTransaction: (tx: FinancialTransaction) => void;
  onUpdateTransaction: (tx: FinancialTransaction) => void;
  onDeleteTransaction: (txId: string) => void;
  onAddAchievement: (ach: Achievement) => void;
  onUpdateAchievement: (ach: Achievement) => void;
  onDeleteAchievement: (achId: string) => void;
  onNotify: (msg: string) => void;
}

const formatRupiah = (n: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(n);

export const KeuanganPrestasiView: React.FC<KeuanganPrestasiViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId = 'all',
  activePeriod,
  selectedEkskulId,
  onSelectEkskul,
  transactions,
  achievements,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onAddAchievement,
  onUpdateAchievement,
  onDeleteAchievement,
  onNotify,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [tab, setTab] = useState<'keuangan' | 'prestasi'>('keuangan');

  // Transaction modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinancialTransaction | null>(null);
  const [txForm, setTxForm] = useState({
    date: todayIso,
    type: 'Pengeluaran' as FinancialTransaction['type'],
    description: '',
    sourceOrCategory: 'Sarana Latihan',
    volume: 1,
    unit: 'Paket',
    unitPrice: 100000,
    receiptNote: '',
  });

  // Achievement modal
  const [achModalOpen, setAchModalOpen] = useState(false);
  const [editingAch, setEditingAch] = useState<Achievement | null>(null);
  const [achForm, setAchForm] = useState({
    title: '',
    level: 'Kabupaten' as Achievement['level'],
    date: todayIso,
    organizer: '',
    participants: '',
    result: '',
    certificateNo: '',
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

  const ekskulTx = useMemo(
    () =>
      transactions.filter(
        (t) => t.ekskulId === activeEkskulId && t.periodId === activePeriod.id
      ),
    [transactions, activeEkskulId, activePeriod.id]
  );

  const ekskulAch = useMemo(
    () =>
      achievements.filter(
        (a) => a.ekskulId === activeEkskulId && a.periodId === activePeriod.id
      ),
    [achievements, activeEkskulId, activePeriod.id]
  );

  const totalPemasukan = ekskulTx
    .filter((t) => t.type === 'Pemasukan')
    .reduce((sum, t) => sum + t.volume * t.unitPrice, 0);
  const totalPengeluaran = ekskulTx
    .filter((t) => t.type === 'Pengeluaran')
    .reduce((sum, t) => sum + t.volume * t.unitPrice, 0);
  const saldo = totalPemasukan - totalPengeluaran;

  const openAddTx = () => {
    setEditingTx(null);
    setTxForm({
      date: todayIso,
      type: 'Pengeluaran',
      description: '',
      sourceOrCategory: 'Sarana Latihan',
      volume: 1,
      unit: 'Paket',
      unitPrice: 100000,
      receiptNote: '',
    });
    setTxModalOpen(true);
  };

  const openEditTx = (tx: FinancialTransaction) => {
    setEditingTx(tx);
    setTxForm({
      date: tx.date,
      type: tx.type,
      description: tx.description,
      sourceOrCategory: tx.sourceOrCategory,
      volume: tx.volume,
      unit: tx.unit,
      unitPrice: tx.unitPrice,
      receiptNote: tx.receiptNote ?? '',
    });
    setTxModalOpen(true);
  };

  const handleSaveTx = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txForm.description.trim()) return;
    if (editingTx) {
      onUpdateTransaction({
        ...editingTx,
        ...txForm,
        description: txForm.description.trim(),
      });
      onNotify('Transaksi keuangan diperbarui.');
    } else {
      onAddTransaction({
        id: `tx-${Date.now()}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        ...txForm,
        description: txForm.description.trim(),
      });
      onNotify('Transaksi keuangan dicatat.');
    }
    setTxModalOpen(false);
  };

  const openAddAch = () => {
    setEditingAch(null);
    setAchForm({
      title: '',
      level: 'Kabupaten',
      date: '2026-11-20',
      organizer: '',
      participants: '',
      result: '',
      certificateNo: '',
    });
    setAchModalOpen(true);
  };

  const openEditAch = (ach: Achievement) => {
    setEditingAch(ach);
    setAchForm({
      title: ach.title,
      level: ach.level,
      date: ach.date,
      organizer: ach.organizer,
      participants: ach.participants,
      result: ach.result,
      certificateNo: ach.certificateNo ?? '',
    });
    setAchModalOpen(true);
  };

  const handleSaveAch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!achForm.title.trim()) return;
    if (editingAch) {
      onUpdateAchievement({
        ...editingAch,
        ...achForm,
        title: achForm.title.trim(),
      });
      onNotify('Data prestasi diperbarui.');
    } else {
      onAddAchievement({
        id: `ach-${Date.now()}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        ...achForm,
        title: achForm.title.trim(),
      });
      onNotify('Catatan prestasi baru ditambahkan (otomatis terhubung ke Laporan BAB III).');
    }
    setAchModalOpen(false);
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
      {/* Header Konteks */}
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
              {dropdownEkskuls.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({schoolMap.get(e.schoolId)?.name ?? ''})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Bagian
            </span>
            <div className="inline-flex items-center gap-gutter-xs p-1 rounded bg-light-surface-container border border-light-outline-variant">
              <button
                type="button"
                onClick={() => setTab('keuangan')}
                className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors ${
                  tab === 'keuangan'
                    ? 'bg-light-surface-container-lowest text-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Keuangan &amp; Pendanaan
              </button>
              <button
                type="button"
                onClick={() => setTab('prestasi')}
                className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors ${
                  tab === 'prestasi'
                    ? 'bg-light-surface-container-lowest text-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Prestasi &amp; Lomba ({ekskulAch.length})
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={tab === 'keuangan' ? openAddTx : openAddAch}
          className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
        >
          {tab === 'keuangan' ? '+ Catat Transaksi' : '+ Catat Prestasi'}
        </button>
      </section>

      {tab === 'keuangan' ? (
        <div className="flex flex-col gap-gutter-lg">
          {/* Ringkasan Saldo */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Total Pemasukan
              </span>
              <span className="font-headline text-headline-md text-success tabular-nums">
                {formatRupiah(totalPemasukan)}
              </span>
            </div>
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Total Pengeluaran
              </span>
              <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                {formatRupiah(totalPengeluaran)}
              </span>
            </div>
            <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Saldo Akhir Periode
              </span>
              <span className="font-headline text-headline-md text-light-primary tabular-nums">
                {formatRupiah(saldo)}
              </span>
            </div>
          </div>

          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                      Tanggal
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                      Uraian Transaksi
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                      Sumber / Kategori
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right">
                      Vol &times; Satuan
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {ekskulTx.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                      >
                        Belum ada catatan transaksi keuangan untuk {activeEkskul.name}.
                      </td>
                    </tr>
                  ) : (
                    ekskulTx.map((tx) => (
                      <tr
                        key={tx.id}
                        onClick={() => openEditTx(tx)}
                        className="cursor-pointer hover:bg-light-surface-container-low transition-colors"
                      >
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <span className="font-body text-body-md font-medium text-light-on-surface block">
                            {tx.description}
                          </span>
                          {tx.receiptNote && (
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              Bukti: {tx.receiptNote}
                            </span>
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                          {tx.sourceOrCategory}
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-right font-body text-body-md tabular-nums whitespace-nowrap">
                          {tx.volume} {tx.unit} &times; {formatRupiah(tx.unitPrice)}
                        </td>
                        <td
                          className={`px-gutter-md py-gutter-sm text-right font-label text-label-lg tabular-nums whitespace-nowrap ${
                            tx.type === 'Pemasukan' ? 'text-success' : 'text-light-on-surface'
                          }`}
                        >
                          {tx.type === 'Pemasukan' ? '+' : '−'}{' '}
                          {formatRupiah(tx.volume * tx.unitPrice)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-t border-light-outline-variant font-label text-label-sm text-light-on-surface-variant">
              Klik baris transaksi untuk mengedit atau menghapus. Rekap otomatis masuk ke BAB II.G Laporan.
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                    Nama Lomba / Prestasi
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                    Tingkat
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                    Penyelenggara &amp; Tanggal
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                    Peserta
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                    Capaian
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {ekskulAch.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                    >
                      Belum ada prestasi tercatat pada periode ini. Klik + Catat Prestasi untuk menambahkan.
                    </td>
                  </tr>
                ) : (
                  ekskulAch.map((ach) => (
                    <tr
                      key={ach.id}
                      onClick={() => openEditAch(ach)}
                      className="cursor-pointer hover:bg-light-surface-container-low transition-colors"
                    >
                      <td className="px-gutter-md py-gutter-sm">
                        <span className="font-body text-body-md font-semibold text-light-on-surface block">
                          {ach.title}
                        </span>
                        {ach.certificateNo && (
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">
                            Piagam: {ach.certificateNo}
                          </span>
                        )}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-label text-label-md text-light-primary">
                        {ach.level}
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                        {ach.organizer} ({ach.date})
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                        {ach.participants}
                      </td>
                      <td className="px-gutter-md py-gutter-sm">
                        <span className="inline-flex px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                          {ach.result}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Transaksi */}
      {txModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveTx}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {editingTx ? 'Edit Transaksi Keuangan' : 'Catat Transaksi Keuangan'}
            </h3>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Jenis
                </label>
                <select
                  value={txForm.type}
                  onChange={(e) =>
                    setTxForm((p) => ({
                      ...p,
                      type: e.target.value as FinancialTransaction['type'],
                    }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Pemasukan">Pemasukan</option>
                  <option value="Pengeluaran">Pengeluaran</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={txForm.date}
                  onChange={(e) => setTxForm((p) => ({ ...p, date: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Uraian
              </label>
              <input
                type="text"
                required
                value={txForm.description}
                onChange={(e) => setTxForm((p) => ({ ...p, description: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Sumber / Kategori
                </label>
                <input
                  type="text"
                  required
                  value={txForm.sourceOrCategory}
                  onChange={(e) =>
                    setTxForm((p) => ({ ...p, sourceOrCategory: e.target.value }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nomor Nota / Bukti
                </label>
                <input
                  type="text"
                  value={txForm.receiptNote}
                  onChange={(e) => setTxForm((p) => ({ ...p, receiptNote: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Volume
                </label>
                <input
                  type="number"
                  min={1}
                  value={txForm.volume}
                  onChange={(e) => setTxForm((p) => ({ ...p, volume: Number(e.target.value) || 1 }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Satuan
                </label>
                <input
                  type="text"
                  value={txForm.unit}
                  onChange={(e) => setTxForm((p) => ({ ...p, unit: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Harga Satuan
                </label>
                <input
                  type="number"
                  min={0}
                  value={txForm.unitPrice}
                  onChange={(e) =>
                    setTxForm((p) => ({ ...p, unitPrice: Number(e.target.value) || 0 }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 tabular-nums"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              {editingTx ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTransaction(editingTx.id);
                    setTxModalOpen(false);
                    onNotify('Transaksi dihapus.');
                  }}
                  className="text-light-error hover:underline font-label text-label-md"
                >
                  Hapus Transaksi
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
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

      {/* Modal Prestasi */}
      {achModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveAch}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {editingAch ? 'Edit Data Prestasi' : 'Catat Prestasi / Kejuaraan'}
            </h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Nama Lomba / Prestasi
              </label>
              <input
                type="text"
                required
                value={achForm.title}
                onChange={(e) => setAchForm((p) => ({ ...p, title: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Tingkat
                </label>
                <select
                  value={achForm.level}
                  onChange={(e) =>
                    setAchForm((p) => ({
                      ...p,
                      level: e.target.value as Achievement['level'],
                    }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Sekolah">Sekolah</option>
                  <option value="Kecamatan">Kecamatan</option>
                  <option value="Kabupaten">Kabupaten</option>
                  <option value="Provinsi">Provinsi</option>
                  <option value="Nasional">Nasional</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={achForm.date}
                  onChange={(e) => setAchForm((p) => ({ ...p, date: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Penyelenggara
                </label>
                <input
                  type="text"
                  required
                  value={achForm.organizer}
                  onChange={(e) => setAchForm((p) => ({ ...p, organizer: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Hasil / Juara
                </label>
                <input
                  type="text"
                  required
                  value={achForm.result}
                  onChange={(e) => setAchForm((p) => ({ ...p, result: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Peserta / Tim
                </label>
                <input
                  type="text"
                  required
                  value={achForm.participants}
                  onChange={(e) => setAchForm((p) => ({ ...p, participants: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nomor Sertifikat / Piagam
                </label>
                <input
                  type="text"
                  value={achForm.certificateNo}
                  onChange={(e) => setAchForm((p) => ({ ...p, certificateNo: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              {editingAch ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAchievement(editingAch.id);
                    setAchModalOpen(false);
                    onNotify('Catatan prestasi dihapus.');
                  }}
                  className="text-light-error hover:underline font-label text-label-md"
                >
                  Hapus
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setAchModalOpen(false)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan Prestasi
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface DokumentasiViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId?: string;
  activePeriod: AcademicPeriod;
  selectedEkskulId: string;
  onSelectEkskul: (id: string) => void;
  sessions: TrainingSession[];
  onUpdateSession: (sessionId: string, updates: Partial<TrainingSession>) => void;
  onNotify: (msg: string) => void;
}

export const DokumentasiView: React.FC<DokumentasiViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId = 'all',
  activePeriod,
  selectedEkskulId,
  onSelectEkskul,
  sessions,
  onUpdateSession,
  onNotify,
}) => {
  const [newUrl, setNewUrl] = useState('');
  const [targetSessionId, setTargetSessionId] = useState('');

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

  const ekskulSessions = useMemo(
    () =>
      sessions.filter(
        (s) => s.ekskulId === activeEkskulId && s.periodId === activePeriod.id
      ),
    [sessions, activeEkskulId, activePeriod.id]
  );

  const docsCount = ekskulSessions.reduce((sum, s) => sum + s.docUrls.length, 0);

  const handleAddDocUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newUrl.trim();
    if (!trimmed) return;
    if (!/^https?:\/\/.+/.test(trimmed)) {
      onNotify('Masukkan URL Google Drive yang valid (diawali https://).');
      return;
    }
    const sess =
      ekskulSessions.find((s) => s.id === targetSessionId) ??
      ekskulSessions[ekskulSessions.length - 1];
    if (!sess) return;
    onUpdateSession(sess.id, { docUrls: [...sess.docUrls, trimmed] });
    setNewUrl('');
    onNotify(`Tautan dokumentasi ditambahkan ke sesi ${sess.fullDateLabel}.`);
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
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <label className="font-label text-label-sm text-light-on-surface-variant">
            Ekstrakurikuler ({activePeriod.label})
          </label>
          <select
            value={activeEkskul.id}
            onChange={(e) => onSelectEkskul(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-lg text-light-on-surface py-1.5 px-gutter-sm"
          >
            {dropdownEkskuls.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({schoolMap.get(e.schoolId)?.name ?? ''})
              </option>
            ))}
          </select>
        </div>
        <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
          {docsCount} Tautan Google Drive Terhubung
        </span>
      </section>

      <form
        onSubmit={handleAddDocUrl}
        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end"
      >
        <div className="md:col-span-4 flex flex-col gap-1">
          <label className="font-label text-label-sm text-light-on-surface-variant">
            Pilih Sesi Latihan
          </label>
          <select
            value={targetSessionId || ekskulSessions[ekskulSessions.length - 1]?.id || ''}
            onChange={(e) => setTargetSessionId(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
          >
            {ekskulSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullDateLabel} — {s.material}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-6 flex flex-col gap-1">
          <label className="font-label text-label-sm text-light-on-surface-variant">
            URL Folder / Foto Google Drive
          </label>
          <input
            type="url"
            required
            placeholder="https://drive.google.com/drive/folders/..."
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
          />
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            className="w-full px-gutter-md py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
          >
            + Tautkan
          </button>
        </div>
      </form>

      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md divide-y divide-light-outline-variant">
        {ekskulSessions.length === 0 ? (
          <p className="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
            Belum ada sesi latihan pada periode ini.
          </p>
        ) : (
          [...ekskulSessions].reverse().map((sess) => (
            <div
              key={sess.id}
              className="p-gutter-md flex flex-col gap-gutter-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <span className="font-label text-label-md text-light-primary">
                    {sess.fullDateLabel}
                  </span>
                  <h3 className="font-body text-body-md font-semibold text-light-on-surface">
                    {sess.material}
                  </h3>
                </div>
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  {sess.docUrls.length} tautan
                </span>
              </div>
              {sess.docUrls.length === 0 ? (
                <span className="font-body text-body-md text-light-on-surface-variant">
                  Belum ada tautan dokumentasi terpasang.
                </span>
              ) : (
                <ul className="flex flex-col gap-1 pt-1">
                  {sess.docUrls.map((url, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded px-gutter-sm py-1.5"
                    >
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-mono-sm text-light-primary hover:underline truncate"
                      >
                        {url}
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSession(sess.id, {
                            docUrls: sess.docUrls.filter((_, i) => i !== idx),
                          });
                          onNotify('Tautan dokumentasi dihapus.');
                        }}
                        className="font-label text-label-sm text-light-error hover:underline shrink-0"
                      >
                        Lepas
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
