import React, { useEffect, useMemo, useState } from 'react';
import type { CloudSyncStatus, LayoutAuthUser } from './Layout';
import type {
  AcademicPeriod,
  ArchivedDocument,
  Extracurricular,
  Member,
  MemberColumnConfig,
  PembinaProfile,
  School,
  UpcomingSession,
} from '../types/ekskul';
import {
  buildGroupedMemberItems,
  compareClassNamesDescGradeAscSection,
  compareMemberNameAZ,
  type MemberGroupingMode,
} from '../utils/memberSortAndGroup';

/* ============================================================================
 * 1. SEKOLAH SAYA (Modul 1.A — Identitas lengkap, arsip, tanpa icon pensil)
 * ============================================================================ */
interface SekolahSayaViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  defaultCoachName?: string;
  onSelectSchoolAndOpenDashboard: (schoolId: string) => void;
  onAddSchool: (school: School) => void;
  onUpdateSchool: (school: School) => void;
  onDeleteSchool: (schoolId: string) => void;
  onUpdateEkskul: (ekskul: Extracurricular) => void;
  onAddEkskul: (ekskul: Extracurricular) => void;
  onNotify: (msg: string) => void;
}

export const SekolahSayaView: React.FC<SekolahSayaViewProps> = ({
  schools,
  extracurriculars,
  defaultCoachName = '',
  onSelectSchoolAndOpenDashboard,
  onAddSchool,
  onUpdateSchool,
  onDeleteSchool,
  onUpdateEkskul,
  onAddEkskul,
  onNotify,
}) => {
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Aktif' | 'Arsip'>('Aktif');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<School | null>(null);
  const [linkEkskulId, setLinkEkskulId] = useState('');
  const [quickEkskulName, setQuickEkskulName] = useState('');
  const [form, setForm] = useState<Omit<School, 'id'>>({
    name: '',
    shortName: '',
    level: 'SMP/MTs',
    npsn: '',
    address: '',
    city: '',
    province: '',
    district: '',
    email: '',
    website: '',
    phone: '',
    principalName: '',
    principalNip: '',
    wakaName: '',
    status: 'Aktif',
  });

  const filteredSchools = schools.filter(
    (s) => statusFilter === 'Semua' || s.status === statusFilter
  );

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      shortName: '',
      level: 'SMP/MTs',
      npsn: '',
      address: '',
      city: '',
      province: '',
      district: '',
      email: '',
      website: '',
      phone: '',
      principalName: '',
      principalNip: '',
      wakaName: '',
      status: 'Aktif',
    });
    setModalOpen(true);
  };

  const openEdit = (s: School) => {
    setEditing(s);
    const otherEkskul = extracurriculars.find((e) => e.schoolId !== s.id);
    setLinkEkskulId(otherEkskul?.id ?? '');
    setQuickEkskulName('');
    setForm({
      name: s.name,
      shortName: s.shortName,
      level: s.level,
      npsn: s.npsn,
      address: s.address,
      city: s.city,
      province: s.province,
      district: s.district,
      email: s.email ?? '',
      website: s.website ?? '',
      phone: s.phone ?? '',
      principalName: s.principalName,
      principalNip: s.principalNip ?? '',
      wakaName: s.wakaName,
      status: s.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const trimmedName = form.name.trim();
    if (editing) {
      const syncedShortName =
        form.name.trim() !== editing.name.trim() &&
        (!form.shortName.trim() || form.shortName.trim() === editing.shortName.trim())
          ? trimmedName
          : form.shortName.trim() || trimmedName;
      onUpdateSchool({ ...editing, ...form, name: trimmedName, shortName: syncedShortName });
      onNotify(`Data ${trimmedName} berhasil diperbarui.`);
    } else {
      onAddSchool({
        id: `sch-${Date.now()}`,
        ...form,
        name: trimmedName,
        shortName: form.shortName.trim() || trimmedName,
      });
      onNotify(`Sekolah ${trimmedName} berhasil ditambahkan.`);
    }
    setModalOpen(false);
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="inline-flex items-center gap-gutter-xs p-1 rounded bg-light-surface-container border border-light-outline-variant">
          {(['Aktif', 'Arsip', 'Semua'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-gutter-sm py-1 rounded-sm font-label text-label-md transition-colors ${
                statusFilter === st
                  ? 'bg-light-surface-container-lowest text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
        >
          + Tambah Sekolah
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        {filteredSchools.map((school) => {
          const ekskuls = extracurriculars.filter((e) => e.schoolId === school.id);
          const totalMembers = ekskuls.reduce((s, e) => s + e.memberCount, 0);
          return (
            <article
              key={school.id}
              onClick={() => openEdit(school)}
              className="cursor-pointer bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md transition-colors"
              title="Klik kartu untuk mengelola identitas & arsip sekolah"
            >
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-sm text-light-primary">
                    {school.level} • {school.status}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    NPSN {school.npsn}
                  </span>
                </div>
                <h2 className="font-headline text-title-lg text-light-on-surface">{school.name}</h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  {school.address}, {school.city}
                </p>
              </div>
              <div className="border-t border-light-outline-variant pt-gutter-sm flex flex-col gap-1 font-body text-body-md">
                <div className="flex justify-between gap-2">
                  <span className="text-light-on-surface-variant">Kepala Sekolah</span>
                  <span className="font-medium text-light-on-surface text-right truncate">
                    {school.principalName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">Ekskul Dikelola</span>
                  <span className="font-medium tabular-nums">{ekskuls.length} Ekskul</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">Total Anggota</span>
                  <span className="font-medium tabular-nums">{totalMembers} Siswa</span>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSchoolAndOpenDashboard(school.id);
                }}
                className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md transition-colors"
              >
                Fokus Konteks Sekolah Ini
              </button>
            </article>
          );
        })}
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-xl w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {editing ? 'Identitas & Pengaturan Sekolah' : 'Tambah Sekolah Binaan'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nama Resmi Sekolah
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Jenjang
                </label>
                <select
                  value={form.level}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, level: e.target.value as School['level'] }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="SD/MI">SD/MI</option>
                  <option value="SMP/MTs">SMP/MTs</option>
                  <option value="SMA/MA">SMA/MA</option>
                  <option value="SMK">SMK</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  NPSN
                </label>
                <input
                  type="text"
                  required
                  value={form.npsn}
                  onChange={(e) => setForm((p) => ({ ...p, npsn: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Kabupaten / Kota
                </label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Provinsi
                </label>
                <input
                  type="text"
                  value={form.province}
                  onChange={(e) => setForm((p) => ({ ...p, province: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Alamat Lengkap
              </label>
              <input
                type="text"
                required
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Email Resmi
                </label>
                <input
                  type="email"
                  value={form.email ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Website
                </label>
                <input
                  type="text"
                  value={form.website ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nomor Telepon
                </label>
                <input
                  type="text"
                  value={form.phone ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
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
                  required
                  value={form.principalName}
                  onChange={(e) => setForm((p) => ({ ...p, principalName: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  value={form.principalNip ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, principalNip: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Waka / Wakamad Kesiswaan
                </label>
                <input
                  type="text"
                  value={form.wakaName}
                  onChange={(e) => setForm((p) => ({ ...p, wakaName: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value as 'Aktif' | 'Arsip' }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Arsip">Arsip</option>
                </select>
              </div>
            </div>

            {editing && (
              <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Ekstrakurikuler Terkait ({extracurriculars.filter((e) => e.schoolId === editing.id).length})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {extracurriculars
                    .filter((e) => e.schoolId === editing.id)
                    .map((e) => (
                      <span
                        key={e.id}
                        className="px-2 py-0.5 rounded bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-primary"
                      >
                        {e.name}
                      </span>
                    ))}
                  {extracurriculars.filter((e) => e.schoolId === editing.id).length === 0 && (
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      Belum ada ekstrakurikuler yang dikaitkan ke sekolah ini.
                    </span>
                  )}
                </div>

                {extracurriculars.some((e) => e.schoolId !== editing.id) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <select
                      value={linkEkskulId}
                      onChange={(e) => setLinkEkskulId(e.target.value)}
                      className="flex-1 min-w-[180px] rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 font-body text-body-md"
                    >
                      {extracurriculars
                        .filter((e) => e.schoolId !== editing.id)
                        .map((e) => {
                          const curSchool = schools.find((s) => s.id === e.schoolId);
                          return (
                            <option key={e.id} value={e.id}>
                              {e.name} (saat ini: {curSchool?.name ?? 'Belum terkait'})
                            </option>
                          );
                        })}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const target = extracurriculars.find((e) => e.id === linkEkskulId);
                        if (!target) return;
                        onUpdateEkskul({ ...target, schoolId: editing.id });
                        const nextOther = extracurriculars.find(
                          (e) => e.schoolId !== editing.id && e.id !== target.id
                        );
                        setLinkEkskulId(nextOther?.id ?? '');
                        onNotify(`${target.name} dikaitkan ke ${editing.name}.`);
                      }}
                      className="px-gutter-sm py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary font-label text-label-sm text-light-primary"
                    >
                      Kaitkan ke Sekolah Ini
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Atau buat ekskul baru di sekolah ini..."
                    value={quickEkskulName}
                    onChange={(e) => setQuickEkskulName(e.target.value)}
                    className="flex-1 min-w-[180px] rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 font-body text-body-md"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!quickEkskulName.trim()) return;
                      onAddEkskul({
                        id: `eks-${Date.now()}`,
                        schoolId: editing.id,
                        name: quickEkskulName.trim(),
                        category: 'Pilihan',
                        field: 'Umum',
                        coachName: defaultCoachName || 'Pembina Ekstrakurikuler',
                        fieldCoachName: '',
                        scheduleDay: 'Sabtu',
                        scheduleTime: '15.00',
                        location: 'Lingkungan Sekolah',
                        memberCount: 0,
                        attendanceRate: 100,
                        status: 'Aktif',
                        featuredOnDashboard: true,
                      });
                      onNotify(`${quickEkskulName.trim()} ditambahkan dan dikaitkan ke ${editing.name}.`);
                      setQuickEkskulName('');
                    }}
                    className="px-gutter-sm py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                  >
                    + Buat Ekskul
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              {editing ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteSchool(editing.id);
                    setModalOpen(false);
                    onNotify(`Sekolah ${editing.name} dihapus.`);
                  }}
                  className="font-label text-label-md text-light-error hover:underline"
                >
                  Hapus Sekolah
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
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
    </div>
  );
};

/* ============================================================================
 * 2. SEMUA EKSTRAKURIKULER (Modul 1.B + Navigasi dalam satu ekskul)
 * ============================================================================ */
interface SemuaEkskulViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId: string;
  defaultCoachName?: string;
  onOpenAbsensi: (ekskulId: string) => void;
  onOpenProker: (ekskulId: string) => void;
  onOpenReport: (ekskulId: string) => void;
  onOpenMembers: (ekskulId: string) => void;
  onOpenPenilaian: (ekskulId: string) => void;
  onOpenDokumentasi: (ekskulId: string) => void;
  onAddEkskul: (ekskul: Extracurricular) => void;
  onUpdateEkskul: (ekskul: Extracurricular) => void;
  onDeleteEkskul: (ekskulId: string) => void;
  onNotify: (msg: string) => void;
}

export const SemuaEkskulView: React.FC<SemuaEkskulViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId,
  defaultCoachName = '',
  onOpenAbsensi,
  onOpenProker,
  onOpenReport,
  onOpenMembers,
  onOpenPenilaian,
  onOpenDokumentasi,
  onAddEkskul,
  onUpdateEkskul,
  onDeleteEkskul,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [localSchoolFilter, setLocalSchoolFilter] = useState<string>(selectedSchoolId);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Extracurricular | null>(null);
  const [form, setForm] = useState({
    schoolId: schools[0]?.id ?? '',
    name: '',
    category: 'Pilihan' as 'Wajib' | 'Pilihan',
    field: 'Umum',
    scheduleDay: 'Sabtu',
    scheduleTime: '15.00',
    location: 'Lingkungan Sekolah',
    memberCount: 0,
    attendanceRate: 100,
    coachName: defaultCoachName,
    fieldCoachName: '',
    status: 'Aktif' as 'Aktif' | 'Arsip',
    description: '',
  });

  const schoolMap = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);
  const effectiveSchoolFilter = selectedSchoolId !== 'all' ? selectedSchoolId : localSchoolFilter;

  const filtered = extracurriculars.filter((e) => {
    const matchesSchool =
      effectiveSchoolFilter === 'all' || e.schoolId === effectiveSchoolFilter;
    const matchesSearch =
      e.name.toLowerCase().includes(search.toLowerCase()) ||
      e.field.toLowerCase().includes(search.toLowerCase());
    return matchesSchool && matchesSearch;
  });

  const openAdd = () => {
    if (schools.length === 0) {
      onNotify('Tambahkan sekolah terlebih dahulu pada menu Sekolah Saya.');
      return;
    }
    setEditing(null);
    const preferredSchoolId =
      selectedSchoolId !== 'all' && schools.some((s) => s.id === selectedSchoolId)
        ? selectedSchoolId
        : localSchoolFilter !== 'all' && schools.some((s) => s.id === localSchoolFilter)
        ? localSchoolFilter
        : schools.find((s) => s.status !== 'Arsip')?.id ?? schools[0]?.id ?? '';
    setForm({
      schoolId: preferredSchoolId,
      name: '',
      category: 'Pilihan',
      field: 'Umum',
      scheduleDay: 'Sabtu',
      scheduleTime: '15.00',
      location: 'Lingkungan Sekolah',
      memberCount: 0,
      attendanceRate: 100,
      coachName: defaultCoachName,
      fieldCoachName: '',
      status: 'Aktif',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (e: Extracurricular) => {
    setEditing(e);
    setForm({
      schoolId: schools.some((s) => s.id === e.schoolId)
        ? e.schoolId
        : schools[0]?.id ?? e.schoolId,
      name: e.name,
      category: e.category,
      field: e.field,
      scheduleDay: e.scheduleDay,
      scheduleTime: e.scheduleTime,
      location: e.location,
      memberCount: e.memberCount,
      attendanceRate: e.attendanceRate,
      coachName: e.coachName,
      fieldCoachName: e.fieldCoachName,
      status: e.status,
      description: e.description ?? '',
    });
    setModalOpen(true);
  };

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form.name.trim()) return;
    const chosenSchoolId =
      schools.some((s) => s.id === form.schoolId)
        ? form.schoolId
        : schools[0]?.id ?? form.schoolId;
    const chosenSchoolName = schoolMap.get(chosenSchoolId)?.name ?? 'Sekolah';

    if (editing) {
      onUpdateEkskul({ ...editing, ...form, schoolId: chosenSchoolId });
      onNotify(`Ekstrakurikuler ${form.name} berhasil diperbarui (${chosenSchoolName}).`);
    } else {
      onAddEkskul({
        id: `eks-${Date.now()}`,
        ...form,
        schoolId: chosenSchoolId,
        featuredOnDashboard: true,
      });
      if (selectedSchoolId === 'all') {
        setLocalSchoolFilter('all');
      }
      onNotify(`Ekstrakurikuler ${form.name} berhasil ditambahkan dan dikaitkan ke ${chosenSchoolName}.`);
    }
    setModalOpen(false);
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <p className="font-body text-body-md text-light-on-surface-variant">
          Klik nama ekstrakurikuler untuk membuka identitas, pengaturan sekolah terkait, dan hub modul satu ekskul.
        </p>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {selectedSchoolId === 'all' && (
            <select
              value={localSchoolFilter}
              onChange={(e) => setLocalSchoolFilter(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5 font-label text-label-md"
            >
              <option value="all">Semua Sekolah</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau bidang..."
            className="w-full sm:w-56 rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-sm py-1.5 font-body text-body-md"
          />
          <button
            type="button"
            onClick={openAdd}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md whitespace-nowrap"
          >
            + Tambah Ekskul
          </button>
        </div>
      </div>

      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                  Ekstrakurikuler
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                  Sekolah
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                  Jadwal &amp; Lokasi
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right">
                  Peserta
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right">
                  Kehadiran
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right">
                  Modul Cepat
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-light-surface-container-low transition-colors">
                  <td className="px-gutter-md py-gutter-sm">
                    <button
                      type="button"
                      onClick={() => openEdit(e)}
                      className="text-left group"
                    >
                      <span className="font-body text-body-md font-semibold text-light-on-surface group-hover:text-light-primary block">
                        {e.name}
                      </span>
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {e.category} • {e.field}
                      </span>
                    </button>
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                    {schoolMap.get(e.schoolId)?.name}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface-variant">
                    {e.scheduleDay}, {e.scheduleTime} • {e.location}
                  </td>
                  <td className="px-gutter-md py-gutter-sm text-right font-body text-body-md tabular-nums">
                    {e.memberCount}
                  </td>
                  <td className="px-gutter-md py-gutter-sm text-right">
                    <span
                      className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                        e.attendanceRate < 90
                          ? 'bg-warning-container text-on-warning-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {e.attendanceRate}%
                    </span>
                  </td>
                  <td className="px-gutter-md py-gutter-sm text-right">
                    <div className="inline-flex items-center gap-gutter-sm font-label text-label-md">
                      <button
                        type="button"
                        onClick={() => onOpenAbsensi(e.id)}
                        className="text-light-primary hover:underline"
                      >
                        Absensi
                      </button>
                      <span className="text-light-outline-variant">|</span>
                      <button
                        type="button"
                        onClick={() => onOpenProker(e.id)}
                        className="text-light-primary hover:underline"
                      >
                        Proker
                      </button>
                      <span className="text-light-outline-variant">|</span>
                      <button
                        type="button"
                        onClick={() => onOpenReport(e.id)}
                        className="text-light-primary hover:underline"
                      >
                        Laporan
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-xl w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {editing ? `Detail & Pengaturan — ${editing.name}` : 'Tambah Ekstrakurikuler Baru'}
            </h3>

            {editing && (
              <div className="flex flex-wrap gap-1.5 bg-light-surface-container-low p-2 rounded border border-light-outline-variant">
                {[
                  { label: 'Program Kerja', fn: () => onOpenProker(editing.id) },
                  { label: 'Anggota', fn: () => onOpenMembers(editing.id) },
                  { label: 'Absensi & Log', fn: () => onOpenAbsensi(editing.id) },
                  { label: 'Penilaian', fn: () => onOpenPenilaian(editing.id) },
                  { label: 'Dokumentasi', fn: () => onOpenDokumentasi(editing.id) },
                  { label: 'Laporan', fn: () => onOpenReport(editing.id) },
                ].map((nav) => (
                  <button
                    key={nav.label}
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      nav.fn();
                    }}
                    className="px-2.5 py-1 rounded bg-white border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-primary"
                  >
                    {nav.label} →
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nama Ekstrakurikuler
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Sekolah
                </label>
                <select
                  value={form.schoolId}
                  onChange={(e) => setForm((p) => ({ ...p, schoolId: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Kategori
                </label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, category: e.target.value as 'Wajib' | 'Pilihan' }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Wajib">Wajib</option>
                  <option value="Pilihan">Pilihan</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Bidang
                </label>
                <input
                  type="text"
                  value={form.field}
                  onChange={(e) => setForm((p) => ({ ...p, field: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value as 'Aktif' | 'Arsip' }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Arsip">Arsip</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Hari Latihan
                </label>
                <select
                  value={form.scheduleDay}
                  onChange={(e) => setForm((p) => ({ ...p, scheduleDay: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Jam Latihan
                </label>
                <input
                  type="text"
                  value={form.scheduleTime}
                  onChange={(e) => setForm((p) => ({ ...p, scheduleTime: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Tempat Latihan
                </label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Pembina Utama / Pembina Putra
                </label>
                <input
                  type="text"
                  value={form.coachName}
                  onChange={(e) => setForm((p) => ({ ...p, coachName: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Pelatih / Pembina Putri
                </label>
                <input
                  type="text"
                  value={form.fieldCoachName}
                  onChange={(e) => setForm((p) => ({ ...p, fieldCoachName: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Deskripsi Pembinaan
              </label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              {editing && extracurriculars.length > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteEkskul(editing.id);
                    setModalOpen(false);
                    onNotify(`${editing.name} dihapus.`);
                  }}
                  className="font-label text-label-md text-light-error hover:underline"
                >
                  Hapus Ekstrakurikuler
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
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
    </div>
  );
};

/* ============================================================================
 * 3. KALENDER TERPADU (§4.1 — Filter & Deteksi Bentrok Jadwal Antar Sekolah)
 * ============================================================================ */
interface KalenderViewProps {
  extracurriculars: Extracurricular[];
  schools: School[];
  upcomingSessions: UpcomingSession[];
  onOpenAbsensi: (ekskulId: string) => void;
}

export const KalenderView: React.FC<KalenderViewProps> = ({
  extracurriculars,
  schools,
  upcomingSessions,
  onOpenAbsensi,
}) => {
  const [filterSchoolId, setFilterSchoolId] = useState('all');
  const [filterEkskulId, setFilterEkskulId] = useState('all');
  const schoolMap = useMemo(() => new Map(schools.map((s) => [s.id, s])), [schools]);
  const daysOrder = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const visibleEkskuls = extracurriculars.filter(
    (e) =>
      e.status !== 'Arsip' &&
      (filterSchoolId === 'all' || e.schoolId === filterSchoolId) &&
      (filterEkskulId === 'all' || e.id === filterEkskulId)
  );

  // Deteksi bentrok hari & jam yang sama antar ekstrakurikuler
  const conflicts = useMemo(() => {
    const found: { day: string; time: string; items: Extracurricular[] }[] = [];
    for (const day of daysOrder) {
      const sameDay = extracurriculars.filter((e) => e.status !== 'Arsip' && e.scheduleDay === day);
      const byTime = new Map<string, Extracurricular[]>();
      sameDay.forEach((e) => {
        const key = e.scheduleTime.trim();
        byTime.set(key, [...(byTime.get(key) ?? []), e]);
      });
      byTime.forEach((list, time) => {
        if (list.length > 1) found.push({ day, time, items: list });
      });
    }
    return found;
  }, [extracurriculars]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-light-on-surface-variant">
              Filter Sekolah
            </label>
            <select
              value={filterSchoolId}
              onChange={(e) => {
                setFilterSchoolId(e.target.value);
                setFilterEkskulId('all');
              }}
              className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-label text-label-md"
            >
              <option value="all">Semua Sekolah</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-light-on-surface-variant">
              Filter Ekstrakurikuler
            </label>
            <select
              value={filterEkskulId}
              onChange={(e) => setFilterEkskulId(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-label text-label-md"
            >
              <option value="all">Semua Ekstrakurikuler</option>
              {extracurriculars
                .filter((e) => filterSchoolId === 'all' || e.schoolId === filterSchoolId)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <span className="font-label text-label-sm text-light-on-surface-variant">
          {conflicts.length === 0
            ? 'Tidak ada bentrok jadwal antar sekolah'
            : `${conflicts.length} jadwal berpotensi bentrok`}
        </span>
      </section>

      {conflicts.length > 0 && (
        <section className="bg-warning-container border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-1 text-on-warning-container">
          <span className="font-label text-label-md font-semibold">
            Deteksi Bentrok Jadwal Pembina:
          </span>
          {conflicts.map((c, idx) => (
            <p key={idx} className="font-body text-body-md">
              {c.day} pukul {c.time} WIB:{' '}
              {c.items.map((x) => `${x.name} (${schoolMap.get(x.schoolId)?.name ?? ''})`).join(' vs ')}
            </p>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
        {daysOrder.map((day) => {
          const dayEkskuls = visibleEkskuls.filter((e) => e.scheduleDay === day);
          return (
            <section
              key={day}
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-xs">
                <h2 className="font-headline text-title-md text-light-on-surface">{day}</h2>
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  {dayEkskuls.length} Sesi
                </span>
              </div>
              {dayEkskuls.length === 0 ? (
                <span className="font-body text-body-md text-light-on-surface-variant py-2">
                  Tidak ada jadwal rutin.
                </span>
              ) : (
                dayEkskuls.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onOpenAbsensi(e.id)}
                    className="text-left p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary transition-colors flex flex-col gap-0.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-md text-light-primary tabular-nums">
                        {e.scheduleTime} WIB
                      </span>
                      <span className="font-label text-label-sm text-success">Terjadwal</span>
                    </div>
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {e.name}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {schoolMap.get(e.schoolId)?.name} • {e.location}
                    </span>
                  </button>
                ))
              )}
            </section>
          );
        })}
      </div>

      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg">
        <h2 className="font-headline text-title-lg text-light-on-surface mb-gutter-sm">
          Agenda Khusus &amp; Terkonfirmasi
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          {upcomingSessions.map((u) => (
            <div
              key={u.id}
              className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1"
            >
              <span className="font-label text-label-md text-light-primary">{u.dateTimeLabel}</span>
              <span className="font-body text-body-md font-semibold">{u.title}</span>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {u.location}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

/* ============================================================================
 * 4. DAFTAR ANGGOTA (Modul 3 — Kustomisasi Nama & Tata Letak Kolom, Multi-Select & Batch Edit)
 * ============================================================================ */
export const DEFAULT_MEMBER_COLUMNS: MemberColumnConfig[] = [
  { id: 'nis', label: 'NIS', visible: true, isCustom: false },
  { id: 'name', label: 'Nama Siswa', visible: true, isCustom: false },
  { id: 'className', label: 'Kelas', visible: true, isCustom: false },
  { id: 'gender', label: 'JK', visible: true, isCustom: false },
  { id: 'orgRoleTier', label: 'Jabatan / Tingkat', visible: true, isCustom: false },
  { id: 'phone', label: 'No. HP', visible: false, isCustom: false },
  { id: 'predicate', label: 'Predikat', visible: false, isCustom: false },
  { id: 'notes', label: 'Catatan', visible: false, isCustom: false },
  { id: 'status', label: 'Status', visible: true, isCustom: false },
];

interface DaftarAnggotaViewProps {
  schools: School[];
  extracurriculars: Extracurricular[];
  selectedSchoolId?: string;
  activePeriod: AcademicPeriod;
  members: Member[];
  selectedEkskulId: string;
  onSelectEkskul: (id: string) => void;
  memberColumns: MemberColumnConfig[];
  onUpdateMemberColumns: (cols: MemberColumnConfig[]) => void;
  onAddMember: (member: Member) => void;
  onAddMembersBulk: (members: Member[]) => void;
  onUpdateMember: (member: Member) => void;
  onUpdateMembersBulk: (members: Member[]) => void;
  onDeleteMember: (memberId: string) => void;
  onDeleteMembersBulk: (memberIds: string[]) => void;
  onNotify: (message: string) => void;
}

export const DaftarAnggotaView: React.FC<DaftarAnggotaViewProps> = ({
  schools,
  extracurriculars,
  selectedSchoolId = 'all',
  activePeriod,
  members,
  selectedEkskulId,
  onSelectEkskul,
  memberColumns,
  onUpdateMemberColumns,
  onAddMember,
  onAddMembersBulk,
  onUpdateMember,
  onUpdateMembersBulk,
  onDeleteMember,
  onDeleteMembersBulk,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'L' | 'P'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Aktif' | 'Nonaktif'>('Aktif');
  const [sortBy, setSortBy] = useState<'className' | 'name'>('className');
  const [grouping, setGrouping] = useState<MemberGroupingMode>('class-gender');

  // Column customization modal state
  const [showColModal, setShowColModal] = useState(false);
  const [colDraft, setColDraft] = useState<MemberColumnConfig[]>(memberColumns);
  const [newColName, setNewColName] = useState('');

  // Multi-select & Batch Edit state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchForm, setBatchForm] = useState<{
    applyStatus: boolean;
    status: 'Aktif' | 'Nonaktif';
    applyClass: boolean;
    className: string;
    applyGender: boolean;
    gender: 'L' | 'P';
    applyOrgRole: boolean;
    orgRole: string;
    applyTier: boolean;
    tier: string;
    applyPhone: boolean;
    phone: string;
    applyPredicate: boolean;
    predicate: Member['predicate'];
    applyNotes: boolean;
    notes: string;
    applyAchievementNote: boolean;
    achievementNote: string;
    applyCustom: Record<string, boolean>;
    customValues: Record<string, string>;
  }>({
    applyStatus: false,
    status: 'Aktif',
    applyClass: false,
    className: '',
    applyGender: false,
    gender: 'L',
    applyOrgRole: false,
    orgRole: '',
    applyTier: false,
    tier: '',
    applyPhone: false,
    phone: '',
    applyPredicate: false,
    predicate: 'Baik',
    applyNotes: false,
    notes: '',
    applyAchievementNote: false,
    achievementNote: '',
    applyCustom: {},
    customValues: {},
  });

  // Single member modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState({
    name: '',
    className: 'VII A',
    gender: 'L' as 'L' | 'P',
    nis: '',
    phone: '',
    orgRole: 'Anggota',
    tier: '',
    status: 'Aktif' as 'Aktif' | 'Nonaktif',
    predicate: 'Baik' as Member['predicate'],
    notes: '',
    achievementNote: '',
    customFields: {} as Record<string, string>,
  });

  // Import Paste Text / CSV
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState(
    'Zahra Aulia\tVII A\tP\t20260741\nGilang Pratama\tVII B\tL\t20260742'
  );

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

  const activeColumns = useMemo(
    () => (memberColumns.length > 0 ? memberColumns : DEFAULT_MEMBER_COLUMNS),
    [memberColumns]
  );
  const visibleColumns = useMemo(
    () => activeColumns.filter((c) => c.visible),
    [activeColumns]
  );
  const customColumnDefs = useMemo(
    () => activeColumns.filter((c) => c.isCustom && c.customKey),
    [activeColumns]
  );

  const baseMembers = useMemo(
    () =>
      members.filter(
        (m) => m.ekskulId === activeEkskulId && m.periodId === activePeriod.id
      ),
    [members, activeEkskulId, activePeriod.id]
  );

  const uniqueClasses = useMemo(
    () =>
      Array.from(new Set(baseMembers.map((m) => m.className))).sort(
        compareClassNamesDescGradeAscSection
      ),
    [baseMembers]
  );

  const effectiveClassFilter =
    classFilter === 'all' || uniqueClasses.includes(classFilter) ? classFilter : 'all';

  const filteredMembers = useMemo(() => {
    return baseMembers
      .filter((m) => {
        const q = search.toLowerCase();
        const matchSearch =
          m.name.toLowerCase().includes(q) || m.nis.toLowerCase().includes(q);
        const matchClass =
          effectiveClassFilter === 'all' || m.className === effectiveClassFilter;
        const matchGender = genderFilter === 'all' || m.gender === genderFilter;
        const matchStatus = statusFilter === 'all' || m.status === statusFilter;
        return matchSearch && matchClass && matchGender && matchStatus;
      })
      .sort((a, b) => {
        if (sortBy === 'className') {
          const clsCmp = compareClassNamesDescGradeAscSection(a.className, b.className);
          if (clsCmp !== 0) return clsCmp;
          return compareMemberNameAZ(a, b);
        }
        return compareMemberNameAZ(a, b);
      });
  }, [baseMembers, search, effectiveClassFilter, genderFilter, statusFilter, sortBy]);

  const groupedRenderItems = useMemo(
    () =>
      buildGroupedMemberItems(
        filteredMembers,
        grouping,
        sortBy === 'name' ? 'name' : 'class'
      ),
    [filteredMembers, grouping, sortBy]
  );

  const filteredIdSet = useMemo(
    () => new Set(filteredMembers.map((m) => m.id)),
    [filteredMembers]
  );
  const selectedMembers = useMemo(
    () => baseMembers.filter((m) => selectedIds.includes(m.id)),
    [baseMembers, selectedIds]
  );
  const allFilteredSelected =
    filteredMembers.length > 0 &&
    filteredMembers.every((m) => selectedIds.includes(m.id));

  const toggleSelectOne = (id: string) => {
    setConfirmBatchDelete(false);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    setConfirmBatchDelete(false);
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredMembers.map((m) => m.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const parsedImport = useMemo(() => {
    const existingNis = new Set(baseMembers.map((m) => m.nis.trim()));
    const existingNameClass = new Set(
      baseMembers.map((m) => `${m.name.toLowerCase()}|${m.className.toLowerCase()}`)
    );

    return importText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const sep = line.includes('\t') ? '\t' : ',';
        const parts = line.split(sep).map((p) => p.trim());
        const name = parts[0] || '';
        const className = parts[1] || 'VII A';
        const genderRaw = (parts[2] || 'L').toUpperCase();
        const gender: 'L' | 'P' = genderRaw.startsWith('P') ? 'P' : 'L';
        const nis = parts[3] || String(Math.floor(20260750 + Math.random() * 49));
        const isDuplicate =
          Boolean(parts[3] && existingNis.has(parts[3])) ||
          existingNameClass.has(`${name.toLowerCase()}|${className.toLowerCase()}`);
        return { name, className, gender, nis, isDuplicate };
      });
  }, [importText, baseMembers]);

  const openColModal = () => {
    setColDraft(activeColumns.map((c) => ({ ...c })));
    setNewColName('');
    setShowColModal(true);
  };

  const moveColumn = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= colDraft.length) return;
    const next = [...colDraft];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setColDraft(next);
  };

  const handleAddCustomColumnToDraft = () => {
    const label = newColName.trim();
    if (!label) return;
    const key = `custom_${label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString().slice(-4)}`;
    setColDraft((prev) => [
      ...prev,
      {
        id: key,
        label,
        visible: true,
        isCustom: true,
        customKey: key,
      },
    ]);
    setNewColName('');
  };

  const handleSaveColumns = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = colDraft.map((c) => ({
      ...c,
      label: c.label.trim() || c.id,
    }));
    if (cleaned.every((c) => !c.visible)) {
      onNotify('Minimal satu kolom harus ditampilkan.');
      return;
    }
    onUpdateMemberColumns(cleaned);
    setShowColModal(false);
    onNotify('Nama dan tata letak kolom tabel anggota diperbarui.');
  };

  const openBatchEditModal = () => {
    setBatchForm({
      applyStatus: false,
      status: 'Aktif',
      applyClass: false,
      className: '',
      applyGender: false,
      gender: 'L',
      applyOrgRole: false,
      orgRole: '',
      applyTier: false,
      tier: '',
      applyPhone: false,
      phone: '',
      applyPredicate: false,
      predicate: 'Baik',
      applyNotes: false,
      notes: '',
      applyAchievementNote: false,
      achievementNote: '',
      applyCustom: {},
      customValues: {},
    });
    setShowBatchModal(true);
  };

  const handleApplyBatchEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMembers.length === 0) return;

    const updatedList: Member[] = selectedMembers.map((m) => {
      const nextCustom = { ...(m.customFields ?? {}) };
      for (const col of customColumnDefs) {
        const key = col.customKey!;
        if (batchForm.applyCustom[key]) {
          nextCustom[key] = batchForm.customValues[key] ?? '';
        }
      }
      return {
        ...m,
        status: batchForm.applyStatus ? batchForm.status : m.status,
        className: batchForm.applyClass
          ? batchForm.className.trim() || m.className
          : m.className,
        gender: batchForm.applyGender ? batchForm.gender : m.gender,
        orgRole: batchForm.applyOrgRole
          ? batchForm.orgRole.trim() || undefined
          : m.orgRole,
        tier: batchForm.applyTier
          ? batchForm.tier.trim() || undefined
          : m.tier,
        phone: batchForm.applyPhone
          ? batchForm.phone.trim() || undefined
          : m.phone,
        predicate: batchForm.applyPredicate ? batchForm.predicate : m.predicate,
        notes: batchForm.applyNotes
          ? batchForm.notes.trim() || undefined
          : m.notes,
        achievementNote: batchForm.applyAchievementNote
          ? batchForm.achievementNote.trim()
          : m.achievementNote,
        customFields: nextCustom,
      };
    });

    onUpdateMembersBulk(updatedList);
    setShowBatchModal(false);
    onNotify(`${updatedList.length} data siswa berhasil diperbarui secara batch.`);
  };

  const handleQuickBatchStatus = (nextStatus: 'Aktif' | 'Nonaktif') => {
    if (selectedMembers.length === 0) return;
    const updatedList = selectedMembers.map((m) => ({ ...m, status: nextStatus }));
    onUpdateMembersBulk(updatedList);
    onNotify(`${updatedList.length} siswa diubah menjadi ${nextStatus}.`);
  };

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      className: 'VII A',
      gender: 'L',
      nis: '',
      phone: '',
      orgRole: 'Anggota',
      tier: '',
      status: 'Aktif',
      predicate: 'Baik',
      notes: '',
      achievementNote: '',
      customFields: {},
    });
    setModalOpen(true);
  };

  const openEdit = (m: Member) => {
    setEditing(m);
    setForm({
      name: m.name,
      className: m.className,
      gender: m.gender,
      nis: m.nis,
      phone: m.phone ?? '',
      orgRole: m.orgRole ?? 'Anggota',
      tier: m.tier ?? '',
      status: m.status,
      predicate: m.predicate,
      notes: m.notes ?? '',
      achievementNote: m.achievementNote ?? '',
      customFields: m.customFields ?? {},
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (editing) {
      onUpdateMember({
        ...editing,
        name: form.name.trim(),
        className: form.className.trim() || 'VII A',
        gender: form.gender,
        nis: form.nis.trim() || editing.nis,
        phone: form.phone.trim() || undefined,
        orgRole: form.orgRole.trim() || undefined,
        tier: form.tier.trim() || undefined,
        status: form.status,
        predicate: form.predicate,
        notes: form.notes.trim() || undefined,
        achievementNote: form.achievementNote.trim() || editing.achievementNote,
        customFields: form.customFields,
      });
      onNotify(`Data anggota ${form.name.trim()} diperbarui.`);
    } else {
      onAddMember({
        id: `m-${Date.now()}`,
        ekskulId: activeEkskul.id,
        periodId: activePeriod.id,
        name: form.name.trim(),
        className: form.className.trim() || 'VII A',
        gender: form.gender,
        nis: form.nis.trim() || String(Math.floor(20260700 + Math.random() * 99)),
        phone: form.phone.trim() || undefined,
        orgRole: form.orgRole.trim() || undefined,
        tier: form.tier.trim() || undefined,
        status: form.status,
        notes: form.notes.trim() || undefined,
        customFields: form.customFields,
        attendance: {},
        predicate: form.predicate,
        achievementNote:
          form.achievementNote.trim() || `Anggota terdaftar pada ${activePeriod.label}.`,
      });
      onNotify('Anggota baru berhasil ditambahkan ke daftar.');
    }
    setModalOpen(false);
  };

  const handleConfirmImport = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = parsedImport.filter((r) => r.name && !r.isDuplicate);
    if (valid.length === 0) {
      onNotify('Tidak ada baris baru yang valid untuk diimpor (semua duplikat/kosong).');
      return;
    }
    const newMembers: Member[] = valid.map((r, i) => ({
      id: `m-imp-${Date.now()}-${i}`,
      ekskulId: activeEkskul.id,
      periodId: activePeriod.id,
      name: r.name,
      className: r.className,
      gender: r.gender,
      nis: r.nis,
      status: 'Aktif',
      attendance: {},
      predicate: 'Baik',
      achievementNote: 'Diimpor pada daftar anggota aktif.',
    }));
    onAddMembersBulk(newMembers);
    setShowImportModal(false);
    onNotify(`${newMembers.length} anggota baru diimpor (duplikat dilewati otomatis).`);
  };

  const renderCell = (m: Member, col: MemberColumnConfig) => {
    if (col.isCustom && col.customKey) {
      return (
        <td key={col.id} className="px-gutter-md py-gutter-sm text-light-on-surface-variant">
          {m.customFields?.[col.customKey] || '—'}
        </td>
      );
    }
    switch (col.id) {
      case 'nis':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
            {m.nis}
          </td>
        );
      case 'name':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm font-medium text-light-on-surface">
            {m.name}
          </td>
        );
      case 'className':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm text-light-on-surface-variant">
            {m.className}
          </td>
        );
      case 'gender':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm text-light-on-surface-variant">
            {m.gender}
          </td>
        );
      case 'orgRoleTier':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm text-light-on-surface-variant">
            {[m.orgRole, m.tier].filter(Boolean).join(' • ') || 'Anggota'}
          </td>
        );
      case 'phone':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
            {m.phone || '—'}
          </td>
        );
      case 'predicate':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm text-light-on-surface-variant">
            {m.predicate}
          </td>
        );
      case 'notes':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm text-light-on-surface-variant max-w-[200px] truncate">
            {m.notes || '—'}
          </td>
        );
      case 'status':
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm">
            <span
              className={`inline-flex px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                m.status === 'Aktif'
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-surface-container text-light-on-surface-variant'
              }`}
            >
              {m.status}
            </span>
          </td>
        );
      default:
        return (
          <td key={col.id} className="px-gutter-md py-gutter-sm text-light-on-surface-variant">
            —
          </td>
        );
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
      {/* Filter Bar */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-wrap items-end gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-light-on-surface-variant">
              Ekstrakurikuler ({activePeriod.label})
            </label>
            <select
              value={activeEkskul.id}
              onChange={(e) => {
                onSelectEkskul(e.target.value);
                setSelectedIds([]);
              }}
              className="rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md py-1.5 px-gutter-sm"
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
          <input
            type="search"
            placeholder="Cari nama atau NIS..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-body text-body-md w-44"
          />
          <select
            value={effectiveClassFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1.5 font-label text-label-sm"
          >
            <option value="all">Semua Kelas</option>
            {uniqueClasses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'all' | 'L' | 'P')}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1.5 font-label text-label-sm"
          >
            <option value="all">L &amp; P</option>
            <option value="L">Laki-laki</option>
            <option value="P">Perempuan</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'Aktif' | 'Nonaktif')}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1.5 font-label text-label-sm"
          >
            <option value="Aktif">Aktif</option>
            <option value="Nonaktif">Nonaktif</option>
            <option value="all">Semua Status</option>
          </select>
          <select
            value={grouping}
            onChange={(e) => setGrouping(e.target.value as MemberGroupingMode)}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1.5 font-label text-label-sm"
          >
            <option value="class-gender">Kelompok: Kelas → L/P</option>
            <option value="class">Kelompok: Per Kelas</option>
            <option value="gender">Kelompok: Per L/P</option>
            <option value="none">Tanpa Kelompok</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'className' | 'name')}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-2 py-1.5 font-label text-label-sm"
          >
            <option value="className">Urut: Kelas (9→8→7)</option>
            <option value="name">Urut: Nama (A–Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={openColModal}
            className="px-gutter-sm py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-md"
          >
            Atur Kolom
          </button>
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="px-gutter-sm py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-md"
          >
            Import Paste/CSV
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
          >
            + Tambah Anggota
          </button>
        </div>
      </section>

      {/* Bar Aksi Batch Multi-Select */}
      {selectedMembers.length > 0 && (
        <section className="bg-light-secondary-container border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <span className="font-label text-label-lg text-light-on-secondary-container tabular-nums">
              {selectedMembers.length} siswa dipilih
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                setConfirmBatchDelete(false);
              }}
              className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface underline"
            >
              Batal pilih
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <button
              type="button"
              onClick={() => handleQuickBatchStatus('Aktif')}
              className="px-gutter-sm py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-sm text-light-on-surface"
            >
              Set Aktif
            </button>
            <button
              type="button"
              onClick={() => handleQuickBatchStatus('Nonaktif')}
              className="px-gutter-sm py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-sm text-light-on-surface"
            >
              Set Nonaktif
            </button>
            <button
              type="button"
              onClick={openBatchEditModal}
              className="px-gutter-md py-1 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm"
            >
              Edit Batch Properti ({selectedMembers.length})
            </button>
            {!confirmBatchDelete ? (
              <button
                type="button"
                onClick={() => setConfirmBatchDelete(true)}
                className="px-gutter-sm py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-error-container font-label text-label-sm text-light-error"
              >
                Hapus
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const ids = selectedMembers.map((m) => m.id);
                  onDeleteMembersBulk(ids);
                  setSelectedIds([]);
                  setConfirmBatchDelete(false);
                  onNotify(`${ids.length} anggota dihapus dari daftar.`);
                }}
                className="px-gutter-sm py-1 rounded bg-light-error text-white font-label text-label-sm"
              >
                Konfirmasi Hapus ({selectedMembers.length})
              </button>
            )}
          </div>
        </section>
      )}

      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-gutter-sm w-10">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua siswa pada filter ini"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    className="rounded border-light-outline-variant accent-light-primary cursor-pointer"
                  />
                </th>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant w-12">
                  No
                </th>
                {visibleColumns.map((col) => (
                  <th
                    key={col.id}
                    className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap"
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {groupedRenderItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={2 + visibleColumns.length}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                  >
                    Tidak ada anggota yang sesuai filter pada {activeEkskul.name}.
                  </td>
                </tr>
              ) : (
                groupedRenderItems.map((item) => {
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
                          colSpan={2 + visibleColumns.length}
                          className="px-gutter-md py-1.5 font-label text-label-sm text-light-on-surface"
                        >
                          <span className={item.level === 1 ? 'font-semibold' : 'font-medium pl-2'}>
                            {item.label}
                          </span>
                          <span className="ml-2 text-light-on-surface-variant tabular-nums">
                            ({item.count} siswa)
                          </span>
                        </td>
                      </tr>
                    );
                  }
                  const m = item.member;
                  const isSelected = selectedIds.includes(m.id);
                  return (
                    <tr
                      key={item.key}
                      onClick={() => openEdit(m)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-light-secondary-container/40 hover:bg-light-secondary-container/60'
                          : item.zebraIdx % 2 === 1
                          ? 'bg-[#F4F6F9] hover:bg-light-surface-container-low'
                          : 'hover:bg-light-surface-container-low'
                      }`}
                      title="Klik baris untuk edit siswa, atau centang untuk edit batch"
                    >
                      <td
                        className="px-gutter-md py-gutter-sm"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${m.name}`}
                          checked={isSelected}
                          onChange={() => toggleSelectOne(m.id)}
                          className="rounded border-light-outline-variant accent-light-primary cursor-pointer"
                        />
                      </td>
                      <td className="px-gutter-sm py-gutter-sm tabular-nums text-light-on-surface-variant">
                        {item.rowNo}
                      </td>
                      {visibleColumns.map((col) => renderCell(m, col))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-t border-light-outline-variant font-label text-label-sm text-light-on-surface-variant flex flex-wrap items-center justify-between gap-2">
          <span>
            Menampilkan {filteredMembers.length} anggota • Klik baris untuk edit individu atau centang beberapa siswa untuk edit batch.
          </span>
          <span>{visibleColumns.length} kolom aktif</span>
        </div>
      </div>

      {/* Modal Tambah / Edit Anggota Individu */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSubmit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              {editing ? 'Edit Anggota' : `Tambah Anggota — ${activeEkskul.name}`}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nama Lengkap Siswa
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Jenis Kelamin
                </label>
                <select
                  value={form.gender}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, gender: e.target.value as 'L' | 'P' }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Kelas (Pindah Kelas)
                </label>
                <input
                  type="text"
                  required
                  value={form.className}
                  onChange={(e) => setForm((p) => ({ ...p, className: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  NIS / NISN
                </label>
                <input
                  type="text"
                  value={form.nis}
                  onChange={(e) => setForm((p) => ({ ...p, nis: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value as 'Aktif' | 'Nonaktif' }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Nomor HP
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Jabatan Organisasi
                </label>
                <input
                  type="text"
                  value={form.orgRole}
                  onChange={(e) => setForm((p) => ({ ...p, orgRole: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Tingkatan SKU/SKK
                </label>
                <input
                  type="text"
                  value={form.tier}
                  onChange={(e) => setForm((p) => ({ ...p, tier: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Predikat
                </label>
                <select
                  value={form.predicate}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      predicate: e.target.value as Member['predicate'],
                    }))
                  }
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                >
                  <option value="Sangat Baik">Sangat Baik</option>
                  <option value="Baik">Baik</option>
                  <option value="Cukup">Cukup</option>
                  <option value="Perlu Bimbingan">Perlu Bimbingan</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label-sm text-light-on-surface-variant">
                  Catatan Anggota
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                />
              </div>
            </div>

            {customColumnDefs.map((col) => {
              const key = col.customKey!;
              return (
                <div key={col.id} className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface-variant">
                    {col.label}
                  </label>
                  <input
                    type="text"
                    value={form.customFields[key] ?? ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        customFields: { ...p.customFields, [key]: e.target.value },
                      }))
                    }
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
                  />
                </div>
              );
            })}

            <div className="flex items-center justify-between pt-1">
              {editing ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMember(editing.id);
                    setModalOpen(false);
                    onNotify(`${editing.name} dihapus dari daftar.`);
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
                  onClick={() => setModalOpen(false)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan Anggota
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Batch Multi-Select */}
      {showBatchModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleApplyBatchEdit}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-xl w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="font-headline text-title-lg text-light-on-surface">
                Edit Properti Batch ({selectedMembers.length} Siswa)
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Centang properti yang ingin diperbarui sekaligus. Properti yang tidak dicentang tetap mempertahankan nilai masing-masing siswa.
              </p>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              {/* Status */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyStatus}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyStatus: e.target.checked }))
                    }
                  />
                  Status Keanggotaan
                </label>
                <select
                  disabled={!batchForm.applyStatus}
                  value={batchForm.status}
                  onChange={(e) =>
                    setBatchForm((p) => ({
                      ...p,
                      status: e.target.value as 'Aktif' | 'Nonaktif',
                    }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>

              {/* Kelas */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyClass}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyClass: e.target.checked }))
                    }
                  />
                  Kelas (Pindah Kelas)
                </label>
                <input
                  type="text"
                  disabled={!batchForm.applyClass}
                  placeholder="Mis. VIII A"
                  value={batchForm.className}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, className: e.target.value }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                />
              </div>

              {/* Jenis Kelamin */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyGender}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyGender: e.target.checked }))
                    }
                  />
                  Jenis Kelamin
                </label>
                <select
                  disabled={!batchForm.applyGender}
                  value={batchForm.gender}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, gender: e.target.value as 'L' | 'P' }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                >
                  <option value="L">Laki-laki (L)</option>
                  <option value="P">Perempuan (P)</option>
                </select>
              </div>

              {/* Jabatan Organisasi */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyOrgRole}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyOrgRole: e.target.checked }))
                    }
                  />
                  Jabatan Organisasi
                </label>
                <input
                  type="text"
                  disabled={!batchForm.applyOrgRole}
                  placeholder="Mis. Anggota / Pemimpin Regu"
                  value={batchForm.orgRole}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, orgRole: e.target.value }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                />
              </div>

              {/* Tingkatan */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyTier}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyTier: e.target.checked }))
                    }
                  />
                  Tingkatan SKU/SKK
                </label>
                <input
                  type="text"
                  disabled={!batchForm.applyTier}
                  placeholder="Mis. Rakit / Terap"
                  value={batchForm.tier}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, tier: e.target.value }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                />
              </div>

              {/* Nomor HP */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyPhone}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyPhone: e.target.checked }))
                    }
                  />
                  Nomor HP
                </label>
                <input
                  type="text"
                  disabled={!batchForm.applyPhone}
                  placeholder="Nomor HP / kontak wali"
                  value={batchForm.phone}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                />
              </div>

              {/* Predikat */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyPredicate}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyPredicate: e.target.checked }))
                    }
                  />
                  Predikat Penilaian
                </label>
                <select
                  disabled={!batchForm.applyPredicate}
                  value={batchForm.predicate}
                  onChange={(e) =>
                    setBatchForm((p) => ({
                      ...p,
                      predicate: e.target.value as Member['predicate'],
                    }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                >
                  <option value="Sangat Baik">Sangat Baik</option>
                  <option value="Baik">Baik</option>
                  <option value="Cukup">Cukup</option>
                  <option value="Perlu Bimbingan">Perlu Bimbingan</option>
                </select>
              </div>

              {/* Catatan */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyNotes}
                    onChange={(e) =>
                      setBatchForm((p) => ({ ...p, applyNotes: e.target.checked }))
                    }
                  />
                  Catatan Anggota
                </label>
                <input
                  type="text"
                  disabled={!batchForm.applyNotes}
                  placeholder="Catatan khusus"
                  value={batchForm.notes}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, notes: e.target.value }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                />
              </div>

              {/* Catatan Capaian */}
              <div className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant">
                <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={batchForm.applyAchievementNote}
                    onChange={(e) =>
                      setBatchForm((p) => ({
                        ...p,
                        applyAchievementNote: e.target.checked,
                      }))
                    }
                  />
                  Catatan Capaian
                </label>
                <input
                  type="text"
                  disabled={!batchForm.applyAchievementNote}
                  placeholder="Deskripsi capaian"
                  value={batchForm.achievementNote}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, achievementNote: e.target.value }))
                  }
                  className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                />
              </div>

              {/* Custom Columns in Batch */}
              {customColumnDefs.map((col) => {
                const key = col.customKey!;
                return (
                  <div
                    key={col.id}
                    className="grid grid-cols-12 items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant"
                  >
                    <label className="col-span-5 inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(batchForm.applyCustom[key])}
                        onChange={(e) =>
                          setBatchForm((p) => ({
                            ...p,
                            applyCustom: { ...p.applyCustom, [key]: e.target.checked },
                          }))
                        }
                      />
                      {col.label}
                    </label>
                    <input
                      type="text"
                      disabled={!batchForm.applyCustom[key]}
                      placeholder={`Nilai ${col.label}`}
                      value={batchForm.customValues[key] ?? ''}
                      onChange={(e) =>
                        setBatchForm((p) => ({
                          ...p,
                          customValues: { ...p.customValues, [key]: e.target.value },
                        }))
                      }
                      className="col-span-7 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 disabled:opacity-50"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-gutter-sm pt-1">
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Terapkan ke {selectedMembers.length} Siswa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Atur Nama & Tata Letak Kolom */}
      {showColModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleSaveColumns}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="font-headline text-title-lg text-light-on-surface">
                Atur Nama &amp; Tata Letak Kolom
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Ubah nama label kolom, centang untuk menampilkan/menyembunyikan, atur urutan posisi kolom, atau tambah kolom kustom baru.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              {colDraft.map((col, idx) => (
                <div
                  key={col.id}
                  className="flex items-center gap-2 p-2 rounded bg-light-surface-container-low border border-light-outline-variant"
                >
                  <input
                    type="checkbox"
                    checked={col.visible}
                    onChange={(e) =>
                      setColDraft((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, visible: e.target.checked } : c
                        )
                      )
                    }
                    title="Tampilkan kolom"
                    className="accent-light-primary cursor-pointer"
                  />
                  <input
                    type="text"
                    value={col.label}
                    onChange={(e) =>
                      setColDraft((prev) =>
                        prev.map((c, i) =>
                          i === idx ? { ...c, label: e.target.value } : c
                        )
                      )
                    }
                    className="flex-1 rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 font-body text-body-md"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveColumn(idx, -1)}
                      className="px-2 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm disabled:opacity-30 hover:bg-light-surface-container"
                      title="Geser ke kiri / atas"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === colDraft.length - 1}
                      onClick={() => moveColumn(idx, 1)}
                      className="px-2 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm disabled:opacity-30 hover:bg-light-surface-container"
                      title="Geser ke kanan / bawah"
                    >
                      ↓
                    </button>
                    {col.isCustom && (
                      <button
                        type="button"
                        onClick={() =>
                          setColDraft((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="px-2 py-1 font-label text-label-sm text-light-error hover:underline"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-1 border-t border-light-outline-variant">
              <input
                type="text"
                placeholder="Nama kolom kustom baru (mis. Ukuran Seragam)"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                className="flex-1 rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
              <button
                type="button"
                onClick={handleAddCustomColumnToDraft}
                className="px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-md text-light-primary whitespace-nowrap"
              >
                + Tambah Kolom
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setColDraft(DEFAULT_MEMBER_COLUMNS.map((c) => ({ ...c })))}
                className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface underline"
              >
                Reset Default
              </button>
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setShowColModal(false)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan Tata Letak
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal Import Paste Text / CSV */}
      {showImportModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <form
            onSubmit={handleConfirmImport}
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-xl w-full p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Import Anggota (Paste Text / CSV)
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                Format: Nama [Tab/Koma] Kelas [Tab/Koma] L/P [Tab/Koma] NIS
              </span>
              <input
                type="file"
                accept=".csv,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then((txt) => setImportText(txt));
                }}
                className="text-xs"
              />
            </div>
            <textarea
              rows={4}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-sm font-mono text-mono-sm"
            />
            <div className="border border-light-outline-variant rounded overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-2 py-1.5">Nama</th>
                    <th className="px-2 py-1.5">Kelas</th>
                    <th className="px-2 py-1.5">JK</th>
                    <th className="px-2 py-1.5">NIS</th>
                    <th className="px-2 py-1.5">Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {parsedImport.map((r, i) => (
                    <tr key={i}>
                      <td className="px-2 py-1">{r.name}</td>
                      <td className="px-2 py-1">{r.className}</td>
                      <td className="px-2 py-1">{r.gender}</td>
                      <td className="px-2 py-1 font-mono">{r.nis}</td>
                      <td className="px-2 py-1">
                        {r.isDuplicate ? (
                          <span className="text-warning font-semibold">Duplikat (Dilewati)</span>
                        ) : (
                          <span className="text-success font-semibold">Valid</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Import Data Valid
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 5. ARSIP DOKUMEN (Klik baris untuk pratinjau snapshot, ubah nama, unduh, hapus)
 * ============================================================================ */
interface ArsipViewProps {
  archives: ArchivedDocument[];
  onOpenGenerator: () => void;
  onDeleteArchive: (id: string) => void;
  onRenameArchive: (id: string, title: string) => void;
  onNotify: (message: string) => void;
}

export const ArsipView: React.FC<ArsipViewProps> = ({
  archives,
  onOpenGenerator,
  onDeleteArchive,
  onRenameArchive,
  onNotify,
}) => {
  const [selectedDoc, setSelectedDoc] = useState<ArchivedDocument | null>(null);
  const [titleDraft, setTitleDraft] = useState('');

  const openDoc = (doc: ArchivedDocument) => {
    setSelectedDoc(doc);
    setTitleDraft(doc.title);
  };

  const handleDownloadSnapshot = (doc: ArchivedDocument) => {
    const content =
      doc.snapshotHtml ??
      `<html><body style="font-family:sans-serif;padding:24px;"><h2>${doc.title}</h2><p>${doc.schoolName} • ${doc.period}</p></body></html>`;
    const blob = new Blob(['\ufeff', content], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.title.replace(/\s+/g, '_')}.doc`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Mengunduh arsip "${doc.title}".`);
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <p className="font-body text-body-md text-light-on-surface-variant">
          Arsip snapshot laporan dan dokumen sekolah. Klik baris dokumen untuk pratinjau, ubah nama, atau unduh.
        </p>
        <button
          type="button"
          onClick={onOpenGenerator}
          className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg"
        >
          Buat Laporan Baru
        </button>
      </div>

      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                Judul Dokumen
              </th>
              <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                Sekolah
              </th>
              <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                Periode
              </th>
              <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                Format
              </th>
              <th className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {archives.map((doc) => (
              <tr
                key={doc.id}
                onClick={() => openDoc(doc)}
                className="cursor-pointer hover:bg-light-surface-container-low transition-colors"
              >
                <td className="px-gutter-md py-gutter-sm font-medium text-light-on-surface">
                  {doc.title}
                </td>
                <td className="px-gutter-md py-gutter-sm text-light-on-surface-variant">
                  {doc.schoolName}
                </td>
                <td className="px-gutter-md py-gutter-sm text-light-on-surface-variant tabular-nums">
                  {doc.period}
                </td>
                <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">{doc.type}</td>
                <td className="px-gutter-md py-gutter-sm">
                  <span
                    className={`inline-flex px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                      doc.status === 'Final'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {doc.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-gutter-md"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-lg w-full p-gutter-lg flex flex-col gap-gutter-md">
            <h3 className="font-headline text-title-lg text-light-on-surface">Detail Arsip Dokumen</h3>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Judul Dokumen
              </label>
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm text-sm bg-light-surface-container-low p-gutter-sm rounded border border-light-outline-variant">
              <span className="text-light-on-surface-variant">Sekolah</span>
              <span className="font-medium">{selectedDoc.schoolName}</span>
              <span className="text-light-on-surface-variant">Periode</span>
              <span>{selectedDoc.period}</span>
              <span className="text-light-on-surface-variant">Tanggal Simpan</span>
              <span>{selectedDoc.updatedAt}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-1">
              <button
                type="button"
                onClick={() => {
                  onDeleteArchive(selectedDoc.id);
                  setSelectedDoc(null);
                  onNotify(`Arsip "${selectedDoc.title}" dihapus.`);
                }}
                className="font-label text-label-md text-light-error hover:underline"
              >
                Hapus Arsip
              </button>
              <div className="flex gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => handleDownloadSnapshot(selectedDoc)}
                  className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md text-light-primary"
                >
                  Unduh Dokumen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (titleDraft.trim()) {
                      onRenameArchive(selectedDoc.id, titleDraft.trim());
                      onNotify('Nama arsip diperbarui.');
                    }
                    setSelectedDoc(null);
                  }}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Simpan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 6. PENGATURAN, PERIODE TAHUN PELAJARAN & BACKUP (§1.C & §4.5)
 * ============================================================================ */
interface PengaturanViewProps {
  profile: PembinaProfile;
  onUpdateProfile: (profile: PembinaProfile) => void;
  periods: AcademicPeriod[];
  activePeriodId: string;
  onSelectPeriod: (periodId: string) => void;
  onCreatePeriodWithCopy: (
    schoolYear: string,
    copyFromPeriodId: string | null
  ) => void;
  onExportFullJson: () => void;
  onImportFullJson: (jsonText: string) => void;
  onClearDummyData?: () => void;
  authUser?: LayoutAuthUser | null;
  syncStatus?: CloudSyncStatus;
  onSignInGoogle?: () => void;
  onSignOut?: () => void;
  onSyncNow?: () => void;
  onNotify: (msg: string) => void;
}

export const PengaturanView: React.FC<PengaturanViewProps> = ({
  profile,
  onUpdateProfile,
  periods,
  activePeriodId,
  onSelectPeriod,
  onCreatePeriodWithCopy,
  onExportFullJson,
  onImportFullJson,
  onClearDummyData,
  authUser,
  syncStatus = 'local',
  onSignInGoogle,
  onSignOut,
  onSyncNow,
  onNotify,
}) => {
  const [profileForm, setProfileForm] = useState(profile);
  const [newYear, setNewYear] = useState('2027/2028');
  const [copyFromId, setCopyFromId] = useState<string>(activePeriodId);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setProfileForm(profile);
  }, [profile]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile(profileForm);
    onNotify('Profil pembina berhasil diperbarui.');
  };

  const handleCreatePeriod = (e: React.FormEvent) => {
    e.preventDefault();
    onCreatePeriodWithCopy(newYear.trim() || '2027/2028', copyFromId || null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
      {/* Profil Pembina */}
      <form
        onSubmit={handleSaveProfile}
        className="lg:col-span-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md"
      >
        <h2 className="font-headline text-title-lg text-light-on-surface">Profil Akun Pembina</h2>
        <div className="flex flex-col gap-1">
          <label className="font-label text-label-sm text-light-on-surface-variant">
            Nama Lengkap &amp; Gelar
          </label>
          <input
            type="text"
            required
            value={profileForm.name}
            onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-light-on-surface-variant">
              Jabatan / Peran
            </label>
            <input
              type="text"
              required
              value={profileForm.role}
              onChange={(e) => setProfileForm((p) => ({ ...p, role: e.target.value }))}
              className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-light-on-surface-variant">
              NIP (Opsional)
            </label>
            <input
              type="text"
              value={profileForm.nip ?? ''}
              onChange={(e) => setProfileForm((p) => ({ ...p, nip: e.target.value }))}
              className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5 font-mono text-mono-sm"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="font-label text-label-sm text-light-on-surface-variant">
            Email Pembina
          </label>
          <input
            type="email"
            value={profileForm.email ?? ''}
            onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
          >
            Simpan Profil
          </button>
        </div>
      </form>

      {/* Manajemen Tahun Pelajaran & Duplikasi Konfigurasi */}
      <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface">
              Arsip Tahun Pelajaran &amp; Periode Baru
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Pergantian periode membuka ruang administrasi baru tanpa menghapus riwayat absensi dan nilai sebelumnya.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            {periods.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPeriod(p.id)}
                className={`w-full text-left px-gutter-sm py-2 rounded border flex items-center justify-between ${
                  p.id === activePeriodId
                    ? 'border-light-primary bg-light-secondary-container/40 text-light-primary'
                    : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface'
                }`}
              >
                <span className="font-label text-label-md tabular-nums">{p.label}</span>
                <span className="font-label text-label-sm">
                  {p.id === activePeriodId ? 'Periode Aktif' : 'Buka Arsip'}
                </span>
              </button>
            ))}
          </div>

          <form
            onSubmit={handleCreatePeriod}
            className="border-t border-light-outline-variant pt-gutter-md flex flex-col gap-gutter-sm"
          >
            <span className="font-label text-label-md text-light-on-surface">
              Buat Tahun Pelajaran Baru (Juli – Juni)
            </span>
            <input
              type="text"
              required
              placeholder="Contoh: 2027/2028"
              value={newYear}
              onChange={(e) => setNewYear(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
            />
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant">
                Salin Program Kerja &amp; Aspek Penilaian (tanpa absensi/nilai lama)
              </label>
              <select
                value={copyFromId}
                onChange={(e) => setCopyFromId(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-1.5"
              >
                <option value="">Kosong (Mulai dari awal)</option>
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    Salin konfigurasi dari {p.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
            >
              + Aktifkan Periode Baru
            </button>
          </form>
        </section>

        {/* Sinkronisasi Cloud & Multi-Perangkat */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Sinkronisasi Cloud &amp; Multi-Perangkat
          </h2>
          {!authUser ? (
            <>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Data Anda saat ini tersimpan aman di perangkat ini. Masuk dengan akun Google untuk mencadangkan dan membuka seluruh data yang sudah Anda masukkan dari perangkat lain tanpa menghapus data lokal.
              </p>
              <div className="flex flex-wrap items-center gap-gutter-sm pt-1">
                {onSignInGoogle && (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      cloud_upload
                    </span>
                    <span>Masuk Google &amp; Sinkronkan Data</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-md text-light-on-surface truncate">
                    {authUser.displayName || 'Akun Google'}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                    {authUser.email ?? authUser.uid}
                  </span>
                </div>
                <span className="font-label text-label-sm text-light-primary">
                  {syncStatus === 'syncing'
                    ? 'Menyinkronkan...'
                    : syncStatus === 'conflict'
                    ? 'Menunggu konfirmasi'
                    : syncStatus === 'error'
                    ? 'Perlu coba ulang'
                    : 'Tersinkronisasi otomatis'}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Masuk dengan akun Google yang sama di perangkat lain untuk mengakses sekolah, anggota, absensi, nilai, log, dan riwayat cetak lembar secara langsung.
              </p>
              <div className="flex flex-wrap items-center gap-gutter-sm pt-1">
                {onSyncNow && (
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={syncStatus === 'syncing'}
                    className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md disabled:opacity-60"
                  >
                    Sinkronkan Sekarang
                  </button>
                )}
                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-error-container font-label text-label-md text-light-error"
                  >
                    Keluar Akun Google
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        {/* Backup & Pemulihan */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-title-lg text-light-on-surface">
            Backup &amp; Pemulihan Data
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Unduh salinan seluruh data sekolah, ekstrakurikuler, anggota, absensi, nilai, keuangan, dan arsip ke file JSON.
          </p>
          <div className="flex flex-wrap items-center gap-gutter-sm pt-1">
            <button
              type="button"
              onClick={onExportFullJson}
              className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary font-label text-label-md"
            >
              Backup Semua Data (.json)
            </button>
            <label className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary font-label text-label-md cursor-pointer">
              Pulihkan dari JSON
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  f.text().then((txt) => onImportFullJson(txt));
                }}
              />
            </label>
          </div>
          {onClearDummyData && (
            <div className="border-t border-light-outline-variant pt-gutter-sm mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-body text-body-md text-light-on-surface-variant">
                Ingin memulai dari nol tanpa bekas data contoh?
              </span>
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="px-gutter-sm py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-error-container font-label text-label-sm text-light-error"
                >
                  Bersihkan Data Contoh
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-gutter-sm py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearDummyData();
                      setConfirmClear(false);
                    }}
                    className="px-gutter-sm py-1.5 rounded bg-light-error text-white font-label text-label-sm"
                  >
                    Ya, Kosongkan Semua Data
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
