import React, { useEffect, useMemo, useState } from 'react';
import type {
  AcademicPeriod,
  Achievement,
  ArchivedDocument,
  Extracurricular,
  FinancialTransaction,
  Member,
  ReportChapterId,
  ReportDraft,
  ReportMonthlyRow,
  School,
  TrainingSession,
  WorkProgramItem,
} from '../types/ekskul';

interface GeneratorLaporanViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId?: string;
  activePeriod: AcademicPeriod;
  reports: ReportDraft[];
  selectedEkskulId: string;
  onSelectEkskul: (id: string) => void;
  prokerItems: WorkProgramItem[];
  members: Member[];
  sessions: TrainingSession[];
  transactions: FinancialTransaction[];
  achievements: Achievement[];
  onUpdateReport: (ekskulId: string, updates: Partial<ReportDraft>) => void;
  onUpdateSchool: (school: School) => void;
  onUpdateEkskul: (ekskul: Extracurricular) => void;
  onSaveArchiveSnapshot: (doc: ArchivedDocument) => void;
  onNotify: (message: string) => void;
}

const DEFAULT_MONTHLY_ROWS: ReportMonthlyRow[] = [
  { month: 'Bulan I', meetings: 4, topic: 'Materi Pokok Bulan I', avgAttendance: '94%' },
  { month: 'Bulan II', meetings: 4, topic: 'Materi Pokok Bulan II', avgAttendance: '92%' },
  { month: 'Bulan III', meetings: 4, topic: 'Materi Pokok Bulan III', avgAttendance: '91%' },
];

const CHAPTER_LIST: {
  id: ReportChapterId;
  title: string;
  subtitle: string;
  pageLabel: string;
}[] = [
  {
    id: 'awal',
    title: 'Bagian Awal & Pengesahan',
    subtitle: 'Sampul, Identitas, Kata Pengantar, Daftar Isi',
    pageLabel: 'Halaman i–iv (Romawi)',
  },
  {
    id: 'bab1',
    title: 'BAB I — Pendahuluan',
    subtitle: 'Latar Belakang, Dasar, Tujuan, Sasaran',
    pageLabel: 'Halaman 1',
  },
  {
    id: 'bab2',
    title: 'BAB II — Pelaksanaan & Pendanaan',
    subtitle: 'Peserta, Materi, Kehadiran, Keuangan',
    pageLabel: 'Halaman 3',
  },
  {
    id: 'bab3',
    title: 'BAB III — Hasil, Prestasi & Evaluasi',
    subtitle: 'Capaian Proker, Prestasi, Evaluasi, RTL',
    pageLabel: 'Halaman 7',
  },
  {
    id: 'bab4',
    title: 'BAB IV — Penutup',
    subtitle: 'Kesimpulan, Saran, Kalimat Penutup',
    pageLabel: 'Halaman 10',
  },
  {
    id: 'lampiran',
    title: 'Lampiran Otomatis (8 Dokumen)',
    subtitle: 'SK, Proker, Anggota, Absen, Dana, Foto, Piagam, Nilai',
    pageLabel: 'Halaman 11–18',
  },
];

const formatRupiah = (n: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(n);

function buildFallbackDraft(
  ekskul: Extracurricular | undefined,
  school: School | undefined,
  period: AcademicPeriod
): ReportDraft {
  const eksName = ekskul?.name ?? 'Ekstrakurikuler';
  const cityPrefix = school?.city?.trim() || 'Kota/Kabupaten';
  const todayIndo = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return {
    id: `rep-temp-${ekskul?.id ?? 'none'}-${period.id}`,
    ekskulId: ekskul?.id ?? '',
    periodId: period.id,
    templateTitle: `${eksName} • Laporan ${period.schoolYear}`,
    paperSize: 'A4',
    status: 'Draft',
    pendingSummary: 'Lengkapi narasi evaluasi pada BAB III untuk siap cetak.',
    cityDateLabel: `${cityPrefix}, ${todayIndo}`,
    hideEmptyAchievements: false,
    narratives: {
      kataPengantar: `Puji syukur ke hadirat Tuhan Yang Maha Esa atas terselenggaranya kegiatan ekstrakurikuler ${eksName} pada Tahun Pelajaran ${period.schoolYear}.`,
      pendahuluan: `Kegiatan ekstrakurikuler ${eksName} diselenggarakan untuk membina minat, bakat, karakter, dan keterampilan peserta didik.`,
      dasarPelaksanaan:
        '1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional.\n2. Permendikbud Nomor 62 Tahun 2014 tentang Kegiatan Ekstrakurikuler.\n3. Program Kerja Sekolah Tahun Pelajaran berjalan.',
      tujuan: `Mengembangkan kompetensi dan karakter peserta didik pada bidang ${ekskul?.field ?? 'pembinaan'}.`,
      sasaranManfaat: `Seluruh anggota aktif ${eksName}.`,
      hambatanSolusi: 'Penyesuaian jadwal ditangani melalui koordinasi rutin.',
      evaluasiTindakLanjut: '',
      kesimpulanSaran:
        'Pelaksanaan pembinaan berjalan baik dan perlu dukungan sarana berkelanjutan.',
    },
    monthlyRows: DEFAULT_MONTHLY_ROWS,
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

export const GeneratorLaporanView: React.FC<GeneratorLaporanViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId = 'all',
  activePeriod,
  reports,
  selectedEkskulId,
  onSelectEkskul,
  prokerItems,
  members,
  sessions,
  transactions,
  achievements,
  onUpdateReport,
  onUpdateSchool,
  onUpdateEkskul,
  onSaveArchiveSnapshot,
  onNotify,
}) => {
  const [selectedChapter, setSelectedChapter] = useState<ReportChapterId>('bab2');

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

  const activeReport = useMemo(() => {
    const found =
      reports.find(
        (r) => r.ekskulId === activeEkskulId && r.periodId === activePeriod.id
      ) ?? reports.find((r) => r.ekskulId === activeEkskulId);
    return found ?? buildFallbackDraft(activeEkskul, activeSchool, activePeriod);
  }, [reports, activeEkskulId, activePeriod, activeEkskul, activeSchool]);

  const defaultCityDate = `${activeSchool?.city?.trim() || 'Kota/Kabupaten'}, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`;

  const [paperSize, setPaperSize] = useState<'A4' | 'F4'>(activeReport.paperSize ?? 'A4');
  const [hideEmptyAchievements, setHideEmptyAchievements] = useState<boolean>(
    Boolean(activeReport.hideEmptyAchievements)
  );
  const [kataPengantar, setKataPengantar] = useState(
    activeReport.narratives.kataPengantar
  );
  const [draftPendahuluan, setDraftPendahuluan] = useState(
    activeReport.narratives.pendahuluan
  );
  const [draftDasar, setDraftDasar] = useState(activeReport.narratives.dasarPelaksanaan);
  const [draftTujuan, setDraftTujuan] = useState(activeReport.narratives.tujuan);
  const [draftSasaran, setDraftSasaran] = useState(activeReport.narratives.sasaranManfaat);
  const [draftHambatan, setDraftHambatan] = useState(activeReport.narratives.hambatanSolusi);
  const [draftEvaluasi, setDraftEvaluasi] = useState(
    activeReport.narratives.evaluasiTindakLanjut
  );
  const [draftKesimpulan, setDraftKesimpulan] = useState(
    activeReport.narratives.kesimpulanSaran
  );
  const [cityDateLabel, setCityDateLabel] = useState(
    activeReport.cityDateLabel ?? defaultCityDate
  );
  const [monthlyRows, setMonthlyRows] = useState<ReportMonthlyRow[]>(
    activeReport.monthlyRows ?? DEFAULT_MONTHLY_ROWS
  );

  // School & Coach header sync
  const [schoolDistrict, setSchoolDistrict] = useState(activeSchool?.district ?? '');
  const [schoolName, setSchoolName] = useState(activeSchool?.name ?? '');
  const [schoolAddress, setSchoolAddress] = useState(activeSchool?.address ?? '');
  const [principalName, setPrincipalName] = useState(activeSchool?.principalName ?? '');
  const [coachName, setCoachName] = useState(activeEkskul?.coachName ?? '');

  useEffect(() => {
    setPaperSize(activeReport.paperSize ?? 'A4');
    setHideEmptyAchievements(Boolean(activeReport.hideEmptyAchievements));
    setKataPengantar(activeReport.narratives.kataPengantar);
    setDraftPendahuluan(activeReport.narratives.pendahuluan);
    setDraftDasar(activeReport.narratives.dasarPelaksanaan);
    setDraftTujuan(activeReport.narratives.tujuan);
    setDraftSasaran(activeReport.narratives.sasaranManfaat);
    setDraftHambatan(activeReport.narratives.hambatanSolusi);
    setDraftEvaluasi(activeReport.narratives.evaluasiTindakLanjut);
    setDraftKesimpulan(activeReport.narratives.kesimpulanSaran);
    setCityDateLabel(activeReport.cityDateLabel ?? defaultCityDate);
    setMonthlyRows(activeReport.monthlyRows ?? DEFAULT_MONTHLY_ROWS);
    setSchoolDistrict(activeSchool?.district ?? '');
    setSchoolName(activeSchool?.name ?? '');
    setSchoolAddress(activeSchool?.address ?? '');
    setPrincipalName(activeSchool?.principalName ?? '');
    setCoachName(activeEkskul?.coachName ?? '');
  }, [activeReport, activeSchool, activeEkskul, defaultCityDate]);

  const activeProkers = useMemo(
    () =>
      prokerItems.filter(
        (p) => p.ekskulId === activeEkskulId && p.periodId === activePeriod.id
      ),
    [prokerItems, activeEkskulId, activePeriod.id]
  );

  const ekskulMembers = useMemo(
    () =>
      members.filter(
        (m) => m.ekskulId === activeEkskulId && m.periodId === activePeriod.id
      ),
    [members, activeEkskulId, activePeriod.id]
  );

  const ekskulSessions = useMemo(
    () =>
      sessions.filter(
        (s) => s.ekskulId === activeEkskulId && s.periodId === activePeriod.id
      ),
    [sessions, activeEkskulId, activePeriod.id]
  );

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
    .reduce((s, t) => s + t.volume * t.unitPrice, 0);
  const totalPengeluaran = ekskulTx
    .filter((t) => t.type === 'Pengeluaran')
    .reduce((s, t) => s + t.volume * t.unitPrice, 0);
  const allDocUrls = ekskulSessions.flatMap((s) =>
    s.docUrls.map((url) => ({ date: s.fullDateLabel, url }))
  );

  const readyCount = useMemo(() => {
    const base = 5;
    return activeReport.chapterStatuses.bab3 === 'Lengkap' ? 6 : base;
  }, [activeReport.chapterStatuses.bab3]);

  if (!activeEkskul || !activeSchool) {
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

  const buildDocumentHtml = () => {
    const rowsHtml = monthlyRows
      .map(
        (r) =>
          `<tr><td style="border:1px solid #ccc;padding:6px;">${r.month}</td><td style="border:1px solid #ccc;padding:6px;text-align:right;">${r.meetings}</td><td style="border:1px solid #ccc;padding:6px;">${r.topic}</td><td style="border:1px solid #ccc;padding:6px;text-align:right;">${r.avgAttendance}</td></tr>`
      )
      .join('');

    const txHtml =
      ekskulTx.length > 0
        ? `<p><strong>G. Pendanaan:</strong> Total Pemasukan ${formatRupiah(
            totalPemasukan
          )}, Total Pengeluaran ${formatRupiah(totalPengeluaran)}, Saldo ${formatRupiah(
            totalPemasukan - totalPengeluaran
          )}.</p>`
        : '<p><strong>G. Pendanaan:</strong> Tidak ada transaksi pembiayaan terpisah pada periode ini.</p>';

    const achHtml =
      ekskulAch.length > 0
        ? `<ul>${ekskulAch
            .map((a) => `<li><strong>${a.title}</strong> (${a.level}) — ${a.result}</li>`)
            .join('')}</ul>`
        : hideEmptyAchievements
        ? ''
        : '<p>Belum ada kejuaraan atau lomba yang diikuti pada periode ini.</p>';

    return `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${activeReport.templateTitle}</title></head>
      <body style="font-family: Arial, sans-serif; line-height: 1.5; padding: 24px;">
        <div style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 16px;">
          <div style="font-size: 11px; text-transform: uppercase;">${schoolDistrict}</div>
          <h2 style="margin: 4px 0;">${schoolName.toUpperCase()}</h2>
          <div style="font-size: 11px;">NPSN: ${activeSchool.npsn} • ${schoolAddress}</div>
        </div>
        <h3 style="text-align: center;">KATA PENGANTAR</h3>
        <p>${kataPengantar}</p>
        <h3 style="text-align: center; margin-top: 20px;">BAB I — PENDAHULUAN</h3>
        <p><strong>A. Latar Belakang:</strong> ${draftPendahuluan}</p>
        <p><strong>B. Dasar Pelaksanaan:</strong> ${draftDasar}</p>
        <p><strong>C. Tujuan Kegiatan:</strong> ${draftTujuan}</p>
        <p><strong>D. Sasaran & Manfaat:</strong> ${draftSasaran}</p>
        <h3 style="text-align: center; margin-top: 20px;">BAB II — PELAKSANAAN KEGIATAN DAN PENDANAAN</h3>
        <p><strong>A–E. Pelaksanaan & Rekapitulasi:</strong> Kegiatan ekstrakurikuler ${activeEkskul.name} (${activePeriod.label}) dilaksanakan setiap hari ${activeEkskul.scheduleDay} pukul ${activeEkskul.scheduleTime} WIB dengan ${activeEkskul.memberCount} peserta dan kehadiran rata-rata ${activeEkskul.attendanceRate}%.</p>
        <table style="width:100%;border-collapse:collapse;margin:12px 0;">
          <thead><tr><th style="border:1px solid #ccc;padding:6px;text-align:left;">Bulan</th><th style="border:1px solid #ccc;padding:6px;text-align:right;">Pertemuan</th><th style="border:1px solid #ccc;padding:6px;text-align:left;">Materi Pokok</th><th style="border:1px solid #ccc;padding:6px;text-align:right;">Rata-rata Hadir</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <p><strong>F. Hambatan dan Solusi:</strong> ${draftHambatan}</p>
        ${txHtml}
        <h3 style="text-align: center; margin-top: 20px;">BAB III — HASIL DAN EVALUASI</h3>
        <p><strong>A. Capaian Kegiatan:</strong> ${activeProkers.length} program kerja terjadwal.</p>
        ${ekskulAch.length > 0 || !hideEmptyAchievements ? `<p><strong>B. Prestasi:</strong></p>${achHtml}` : ''}
        <p><strong>C–D. Evaluasi & Tindak Lanjut:</strong> ${draftEvaluasi || '-'}</p>
        <h3 style="text-align: center; margin-top: 20px;">BAB IV — PENUTUP</h3>
        <p>${draftKesimpulan}</p>
        <table style="width: 100%; margin-top: 32px; text-align: center;">
          <tr>
            <td>Mengetahui,<br/>Kepala ${schoolName}<br/><br/><br/><u><strong>${principalName}</strong></u></td>
            <td>${cityDateLabel}<br/>Pembina Ekstrakurikuler<br/><br/><br/><u><strong>${coachName}</strong></u></td>
          </tr>
        </table>
      </body></html>
    `;
  };

  const handleSaveChanges = () => {
    const hasEval = draftEvaluasi.trim().length > 0;
    onUpdateSchool({
      ...activeSchool,
      district: schoolDistrict,
      name: schoolName,
      address: schoolAddress,
      principalName,
    });
    onUpdateEkskul({
      ...activeEkskul,
      coachName,
    });
    onUpdateReport(activeReport.ekskulId, {
      paperSize,
      hideEmptyAchievements,
      cityDateLabel,
      monthlyRows,
      narratives: {
        kataPengantar,
        pendahuluan: draftPendahuluan,
        dasarPelaksanaan: draftDasar,
        tujuan: draftTujuan,
        sasaranManfaat: draftSasaran,
        hambatanSolusi: draftHambatan,
        evaluasiTindakLanjut: draftEvaluasi,
        kesimpulanSaran: draftKesimpulan,
      },
      chapterStatuses: {
        ...activeReport.chapterStatuses,
        bab3: hasEval ? 'Lengkap' : 'Perlu Narasi',
      },
      status: hasEval ? 'Siap Cetak' : 'Draft',
    });
    onNotify(`Perubahan laporan & pratinjau ${paperSize} berhasil disimpan.`);
  };

  const handleSaveSnapshot = () => {
    const snapshot: ArchivedDocument = {
      id: `arc-${Date.now()}`,
      periodId: activePeriod.id,
      title: `Laporan ${activeEkskul.name} — ${activePeriod.label}`,
      ekskulName: activeEkskul.name,
      schoolName,
      period: activePeriod.label,
      type: 'PDF',
      updatedAt: cityDateLabel,
      status: draftEvaluasi.trim() ? 'Final' : 'Draft',
      snapshotHtml: buildDocumentHtml(),
    };
    onSaveArchiveSnapshot(snapshot);
    onNotify('Snapshot laporan disimpan permanen ke Arsip Dokumen.');
  };

  const handleExportWord = () => {
    const htmlContent = buildDocumentHtml();
    const blob = new Blob(['\ufeff', htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Laporan_${activeEkskul.name.replace(/\s+/g, '_')}_${activePeriod.schoolYear.replace('/', '-')}.doc`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('Dokumen Word berhasil diekspor dan diunduh.');
  };

  const handleExportExcelSummary = () => {
    const lines = [
      ['Laporan Kegiatan Ekstrakurikuler', activeEkskul.name, activeSchool.name, activePeriod.label],
      [],
      ['Bulan', 'Jumlah Pertemuan', 'Materi Pokok', 'Rata-rata Hadir'],
      ...monthlyRows.map((r) => [r.month, String(r.meetings), `"${r.topic}"`, r.avgAttendance]),
      [],
      ['Total Pemasukan', String(totalPemasukan), 'Total Pengeluaran', String(totalPengeluaran)],
    ];
    const csv = lines.map((l) => l.join(',')).join('\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap_Laporan_${activeEkskul.name.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Ringkasan tabel laporan diekspor ke Excel/CSV.');
  };

  const handleRowChange = (
    idx: number,
    field: keyof ReportMonthlyRow,
    value: string | number
  ) => {
    setMonthlyRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const chapterMeta = CHAPTER_LIST.find((c) => c.id === selectedChapter) ?? CHAPTER_LIST[2];

  const renderBadge = (status: string, isSelected: boolean) => {
    if (isSelected) {
      return (
        <span className="px-gutter-sm py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm shrink-0">
          Dipilih
        </span>
      );
    }
    if (status === 'Perlu Narasi') {
      return (
        <span className="px-gutter-sm py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm shrink-0">
          Perlu Narasi
        </span>
      );
    }
    return (
      <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
        {status}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Bar Konteks & Ekspor */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md no-print">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label
              htmlFor="laporan-ekskul"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              Ekstrakurikuler &amp; Template ({activePeriod.label})
            </label>
            <select
              id="laporan-ekskul"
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
              Ukuran Kertas
            </span>
            <select
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as 'A4' | 'F4')}
              className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md py-1.5 px-gutter-sm"
            >
              <option value="A4">A4 (210 × 297 mm)</option>
              <option value="F4">F4 (215 × 330 mm)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={handleSaveSnapshot}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors whitespace-nowrap font-label text-label-md"
          >
            Simpan ke Arsip
          </button>
          <button
            type="button"
            onClick={handleExportExcelSummary}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors whitespace-nowrap font-label text-label-md"
          >
            Excel (.csv)
          </button>
          <button
            type="button"
            onClick={handleExportWord}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors whitespace-nowrap font-label text-label-md"
          >
            Word (.doc)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors whitespace-nowrap font-label text-label-md"
          >
            PDF / Cetak
          </button>
        </div>
      </section>

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Panel Kiri (5 kolom): Struktur Bab & Isian Manual */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-md no-print">
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-on-surface">
                Struktur Laporan
              </h2>
              <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm tabular-nums">
                {readyCount}/6 Bagian Siap
              </span>
            </div>

            <ul className="flex flex-col gap-gutter-sm">
              {CHAPTER_LIST.map((chap) => {
                const isSelected = selectedChapter === chap.id;
                const chapStatus = activeReport.chapterStatuses[chap.id] ?? 'Lengkap';
                const dynamicSubtitle =
                  chap.id === 'bab2'
                    ? `${activeEkskul.memberCount} Anggota • ${activeEkskul.attendanceRate}% Hadir • ${formatRupiah(totalPengeluaran)}`
                    : chap.id === 'bab3' && chapStatus === 'Lengkap'
                    ? `${ekskulAch.length} Prestasi • RTL terisi`
                    : chap.subtitle;

                return (
                  <li key={chap.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedChapter(chap.id)}
                      className={`w-full text-left p-gutter-sm rounded border flex items-center justify-between gap-gutter-sm transition-colors ${
                        isSelected
                          ? 'bg-light-secondary-container border-light-primary'
                          : 'bg-light-surface-container-low border-light-outline-variant hover:border-light-primary/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`font-label text-label-lg truncate ${
                            isSelected ? 'text-light-primary' : 'text-light-on-surface'
                          }`}
                        >
                          {chap.title}
                        </p>
                        <span
                          className={`font-label text-label-sm block truncate ${
                            isSelected
                              ? 'text-light-on-secondary-container'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          {dynamicSubtitle}
                        </span>
                      </div>
                      {renderBadge(chapStatus, isSelected)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Editor Konten Bab Aktif */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
            {selectedChapter === 'awal' && (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Edit Bagian Awal &amp; Pengesahan
                </h3>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Instansi / Dinas
                  </label>
                  <input
                    type="text"
                    value={schoolDistrict}
                    onChange={(e) => setSchoolDistrict(e.target.value)}
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Nama Sekolah
                    </label>
                    <input
                      type="text"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Kota &amp; Tanggal
                    </label>
                    <input
                      type="text"
                      value={cityDateLabel}
                      onChange={(e) => setCityDateLabel(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Kepala Sekolah
                    </label>
                    <input
                      type="text"
                      value={principalName}
                      onChange={(e) => setPrincipalName(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Pembina
                    </label>
                    <input
                      type="text"
                      value={coachName}
                      onChange={(e) => setCoachName(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    Kata Pengantar
                  </label>
                  <textarea
                    rows={3}
                    value={kataPengantar}
                    onChange={(e) => setKataPengantar(e.target.value)}
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                  />
                </div>
              </>
            )}

            {selectedChapter === 'bab1' && (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Edit BAB I — Pendahuluan
                </h3>
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  A. Latar Belakang
                </label>
                <textarea
                  rows={2}
                  value={draftPendahuluan}
                  onChange={(e) => setDraftPendahuluan(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                />
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  B. Dasar Pelaksanaan
                </label>
                <textarea
                  rows={2}
                  value={draftDasar}
                  onChange={(e) => setDraftDasar(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                />
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  C. Tujuan Kegiatan
                </label>
                <textarea
                  rows={2}
                  value={draftTujuan}
                  onChange={(e) => setDraftTujuan(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                />
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  D–F. Sasaran, Hasil &amp; Manfaat
                </label>
                <textarea
                  rows={2}
                  value={draftSasaran}
                  onChange={(e) => setDraftSasaran(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                />
              </>
            )}

            {selectedChapter === 'bab2' && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-title-md text-light-on-surface">
                    Edit BAB II — Rekap Bulanan &amp; Hambatan
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setMonthlyRows((prev) => [
                        ...prev,
                        {
                          month: 'Desember 2026',
                          meetings: 2,
                          topic: 'Evaluasi Akhir Semester',
                          avgAttendance: '95%',
                        },
                      ])
                    }
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    + Tambah Baris
                  </button>
                </div>
                <div className="flex flex-col gap-2">
                  {monthlyRows.map((r, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-1.5 items-center bg-light-surface-container-low p-1.5 rounded border border-light-outline-variant"
                    >
                      <input
                        type="text"
                        value={r.month}
                        onChange={(e) => handleRowChange(idx, 'month', e.target.value)}
                        className="col-span-4 rounded border border-light-outline-variant bg-white px-2 py-1 text-xs"
                      />
                      <input
                        type="number"
                        value={r.meetings}
                        onChange={(e) => handleRowChange(idx, 'meetings', Number(e.target.value))}
                        className="col-span-2 rounded border border-light-outline-variant bg-white px-2 py-1 text-xs text-right tabular-nums"
                      />
                      <input
                        type="text"
                        value={r.topic}
                        onChange={(e) => handleRowChange(idx, 'topic', e.target.value)}
                        className="col-span-4 rounded border border-light-outline-variant bg-white px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={r.avgAttendance}
                        onChange={(e) => handleRowChange(idx, 'avgAttendance', e.target.value)}
                        className="col-span-2 rounded border border-light-outline-variant bg-white px-2 py-1 text-xs text-right tabular-nums"
                      />
                    </div>
                  ))}
                </div>
                <label className="font-label text-label-sm text-light-on-surface-variant mt-1">
                  F. Hambatan &amp; Solusi
                </label>
                <textarea
                  rows={3}
                  value={draftHambatan}
                  onChange={(e) => setDraftHambatan(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                />
              </>
            )}

            {selectedChapter === 'bab3' && (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Edit BAB III — Hasil, Prestasi &amp; RTL
                </h3>
                <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface-variant cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideEmptyAchievements}
                    onChange={(e) => setHideEmptyAchievements(e.target.checked)}
                  />
                  Sembunyikan sub-bab Prestasi jika tidak ada prestasi tercatat
                </label>
                <label className="font-label text-label-sm text-light-on-surface-variant mt-1">
                  Evaluasi &amp; Rencana Tindak Lanjut
                </label>
                <textarea
                  rows={5}
                  placeholder="Tuliskan evaluasi capaian dan rencana tindak lanjut tahun pelajaran berikutnya..."
                  value={draftEvaluasi}
                  onChange={(e) => setDraftEvaluasi(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                />
              </>
            )}

            {selectedChapter === 'bab4' && (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Edit BAB IV — Penutup
                </h3>
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Kesimpulan, Saran &amp; Kalimat Penutup
                </label>
                <textarea
                  rows={5}
                  value={draftKesimpulan}
                  onChange={(e) => setDraftKesimpulan(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md p-gutter-sm"
                />
              </>
            )}

            {selectedChapter === 'lampiran' && (
              <>
                <h3 className="font-headline text-title-md text-light-on-surface">
                  Pengaturan 8 Lampiran Otomatis
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Lampiran terhubung otomatis ke Program Kerja ({activeProkers.length} agenda),
                  Daftar Anggota ({ekskulMembers.length} tercatat), Keuangan ({ekskulTx.length}{' '}
                  transaksi), Dokumentasi ({allDocUrls.length} Drive), dan Prestasi ({ekskulAch.length}).
                </p>
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Kota &amp; Tanggal Pengesahan
                </label>
                <input
                  type="text"
                  value={cityDateLabel}
                  onChange={(e) => setCityDateLabel(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md"
                />
              </>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleSaveChanges}
                className="px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md transition-colors"
              >
                Simpan &amp; Perbarui Preview
              </button>
            </div>
          </section>
        </div>

        {/* Panel Kanan (7 kolom): Print Preview WYSIWYG */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-sm">
          <div className="bg-light-surface-container-low border border-light-outline-variant rounded px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm no-print">
            <div className="flex items-center gap-gutter-sm font-label text-label-md text-light-on-surface-variant">
              <span>WYSIWYG Print Preview</span>
              <span>•</span>
              <span className="font-mono text-mono-sm">{paperSize} Portrait • Margin 2.5 cm</span>
            </div>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              {chapterMeta.pageLabel}
            </span>
          </div>

          <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-xl shadow-sm flex flex-col gap-gutter-md print-area">
            <header className="border-b-2 border-light-on-surface pb-gutter-sm text-center flex flex-col gap-0.5">
              <span className="font-label text-label-md text-light-on-surface-variant uppercase tracking-wider">
                {schoolDistrict}
              </span>
              <h3 className="font-headline text-title-lg text-light-on-surface uppercase">
                {schoolName}
              </h3>
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                NPSN: {activeSchool.npsn} • {schoolAddress}
              </span>
            </header>

            {selectedChapter === 'awal' && (
              <div className="flex flex-col gap-gutter-md py-gutter-sm">
                <div className="text-center">
                  <span className="font-label text-label-md text-light-primary uppercase tracking-wider">
                    Laporan Pelaksanaan Kegiatan Ekstrakurikuler
                  </span>
                  <h4 className="font-headline text-headline-md text-light-on-surface mt-1">
                    {activeEkskul.name.toUpperCase()}
                  </h4>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {activePeriod.label}
                  </p>
                </div>
                <div className="border border-light-outline-variant rounded p-gutter-md font-body text-body-md grid grid-cols-2 gap-gutter-sm">
                  <span className="text-light-on-surface-variant">Nama Sekolah</span>
                  <span className="font-semibold">{schoolName}</span>
                  <span className="text-light-on-surface-variant">Pembina Utama</span>
                  <span className="font-semibold">{coachName}</span>
                  <span className="text-light-on-surface-variant">Jadwal Rutin</span>
                  <span>
                    {activeEkskul.scheduleDay}, {activeEkskul.scheduleTime} WIB
                  </span>
                  <span className="text-light-on-surface-variant">Peserta Aktif</span>
                  <span className="tabular-nums">{activeEkskul.memberCount} Siswa</span>
                </div>
                <div>
                  <h5 className="font-headline text-title-md text-light-on-surface mb-1">
                    Kata Pengantar
                  </h5>
                  <p className="font-body text-body-md text-light-on-surface leading-relaxed">
                    {kataPengantar}
                  </p>
                </div>
              </div>
            )}

            {selectedChapter === 'bab1' && (
              <div className="flex flex-col gap-gutter-sm">
                <h4 className="font-headline text-title-md text-light-on-surface text-center">
                  BAB I — PENDAHULUAN
                </h4>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>A. Latar Belakang:</strong> {draftPendahuluan}
                </p>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>B. Dasar Pelaksanaan:</strong> {draftDasar}
                </p>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>C. Tujuan Kegiatan:</strong> {draftTujuan}
                </p>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>D–F. Sasaran, Hasil &amp; Manfaat:</strong> {draftSasaran}
                </p>
              </div>
            )}

            {selectedChapter === 'bab2' && (
              <div className="flex flex-col gap-gutter-sm">
                <h4 className="font-headline text-title-md text-light-on-surface text-center">
                  BAB II — PELAKSANAAN KEGIATAN DAN PENDANAAN
                </h4>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>A–E. Pelaksanaan &amp; Kehadiran:</strong> Ekstrakurikuler{' '}
                  {activeEkskul.name} ({activePeriod.label}) dilaksanakan setiap hari{' '}
                  {activeEkskul.scheduleDay} pukul {activeEkskul.scheduleTime} WIB di{' '}
                  {activeEkskul.location} dengan jumlah peserta{' '}
                  <strong>{activeEkskul.memberCount} siswa</strong> dan rata-rata kehadiran{' '}
                  <strong>{activeEkskul.attendanceRate}%</strong>.
                </p>
                <div className="border border-light-outline-variant rounded-sm overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-gutter-sm py-1.5 font-label text-label-sm">Bulan</th>
                        <th className="px-gutter-sm py-1.5 font-label text-label-sm text-right">
                          Pertemuan
                        </th>
                        <th className="px-gutter-sm py-1.5 font-label text-label-sm">Materi Pokok</th>
                        <th className="px-gutter-sm py-1.5 font-label text-label-sm text-right">
                          Hadir
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant font-body text-body-md">
                      {monthlyRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-gutter-sm py-1.5">{row.month}</td>
                          <td className="px-gutter-sm py-1.5 text-right tabular-nums">
                            {row.meetings}
                          </td>
                          <td className="px-gutter-sm py-1.5">{row.topic}</td>
                          <td className="px-gutter-sm py-1.5 text-right tabular-nums">
                            {row.avgAttendance}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>F. Hambatan &amp; Solusi:</strong> {draftHambatan}
                </p>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>G. Pendanaan (Otomatis dari Modul Keuangan):</strong> Total Pemasukan{' '}
                  <span className="tabular-nums font-semibold">{formatRupiah(totalPemasukan)}</span>
                  , Total Pengeluaran{' '}
                  <span className="tabular-nums font-semibold">
                    {formatRupiah(totalPengeluaran)}
                  </span>
                  , Saldo Akhir{' '}
                  <span className="tabular-nums font-semibold">
                    {formatRupiah(totalPemasukan - totalPengeluaran)}
                  </span>
                  .
                </p>
              </div>
            )}

            {selectedChapter === 'bab3' && (
              <div className="flex flex-col gap-gutter-sm">
                <h4 className="font-headline text-title-md text-light-on-surface text-center">
                  BAB III — HASIL CAPAIAN, PRESTASI DAN EVALUASI
                </h4>
                <p className="font-body text-body-md leading-relaxed">
                  <strong>A. Capaian Program Kerja:</strong> Dari {activeProkers.length || 5}{' '}
                  program kerja {activeEkskul.name} pada {activePeriod.label}, progres keterlaksanaan
                  berjalan sesuai jadwal dengan kehadiran rata-rata{' '}
                  <strong>{activeEkskul.attendanceRate}%</strong>.
                </p>
                {(ekskulAch.length > 0 || !hideEmptyAchievements) && (
                  <div className="font-body text-body-md leading-relaxed">
                    <strong>B. Prestasi (Otomatis dari Modul Prestasi):</strong>
                    {ekskulAch.length === 0 ? (
                      <span className="ml-1 text-light-on-surface-variant">
                        Tidak ada kejuaraan eksternal yang diikuti pada periode ini.
                      </span>
                    ) : (
                      <ul className="list-disc pl-5 mt-1">
                        {ekskulAch.map((a) => (
                          <li key={a.id}>
                            <strong>{a.title}</strong> (Tingkat {a.level}) — {a.result} ({a.date})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <p className="font-body text-body-md leading-relaxed">
                  <strong>C–D. Evaluasi &amp; Rencana Tindak Lanjut:</strong>{' '}
                  {draftEvaluasi.trim() ? (
                    draftEvaluasi
                  ) : (
                    <span className="text-warning italic">
                      [Belum diisi — ketik rencana tindak lanjut di panel editor kiri]
                    </span>
                  )}
                </p>
              </div>
            )}

            {selectedChapter === 'bab4' && (
              <div className="flex flex-col gap-gutter-sm">
                <h4 className="font-headline text-title-md text-light-on-surface text-center">
                  BAB IV — PENUTUP
                </h4>
                <p className="font-body text-body-md leading-relaxed">{draftKesimpulan}</p>
              </div>
            )}

            {selectedChapter === 'lampiran' && (
              <div className="flex flex-col gap-gutter-sm">
                <h4 className="font-headline text-title-md text-light-on-surface text-center">
                  LAMPIRAN OTOMATIS DOKUMEN PENDUKUNG
                </h4>
                <ul className="border border-light-outline-variant rounded divide-y divide-light-outline-variant font-body text-body-md">
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>1. SK Pembina dan Pelatih</span>
                    <span className="font-label text-label-sm text-success">Arsip Sekolah</span>
                  </li>
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>2. Program Kerja dan Jadwal Kegiatan</span>
                    <span className="font-label text-label-sm text-success tabular-nums">
                      {activeProkers.length} Agenda
                    </span>
                  </li>
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>3. Daftar Nama Peserta</span>
                    <span className="font-label text-label-sm text-success tabular-nums">
                      {ekskulMembers.length} Terdata
                    </span>
                  </li>
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>4. Rekapitulasi Daftar Hadir</span>
                    <span className="font-label text-label-sm text-success tabular-nums">
                      {ekskulSessions.length} Sesi
                    </span>
                  </li>
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>5. Rincian Dana &amp; Bukti Pendukung</span>
                    <span className="font-label text-label-sm text-success tabular-nums">
                      {ekskulTx.length} Transaksi
                    </span>
                  </li>
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>6. Dokumentasi Foto (Google Drive)</span>
                    <span className="font-label text-label-sm text-success tabular-nums">
                      {allDocUrls.length} Tautan
                    </span>
                  </li>
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>7. Sertifikat dan Piagam Prestasi</span>
                    <span className="font-label text-label-sm text-success tabular-nums">
                      {ekskulAch.length} Piagam
                    </span>
                  </li>
                  <li className="px-gutter-md py-2 flex justify-between">
                    <span>8. Instrumen Penilaian &amp; Predikat</span>
                    <span className="font-label text-label-sm text-success">Terhubung</span>
                  </li>
                </ul>
              </div>
            )}

            <footer className="pt-gutter-lg mt-gutter-sm border-t border-light-outline-variant grid grid-cols-2 gap-gutter-lg text-center font-body text-body-md">
              <div className="flex flex-col gap-gutter-xl">
                <span>
                  Mengetahui,
                  <br />
                  Kepala {schoolName}
                </span>
                <span className="font-semibold underline">{principalName}</span>
              </div>
              <div className="flex flex-col gap-gutter-xl">
                <span>
                  {cityDateLabel}
                  <br />
                  Pembina Ekstrakurikuler
                </span>
                <span className="font-semibold underline">{coachName}</span>
              </div>
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
};
