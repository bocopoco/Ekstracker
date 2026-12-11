import React, { useEffect, useRef, useState } from 'react';
import type {
  AcademicPeriod,
  NavRoute,
  PembinaProfile,
  ReportDraft,
  School,
} from '../types/ekskul';

export interface LayoutAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'conflict' | 'error';

interface LayoutProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  schools: School[];
  selectedSchoolId: string;
  onSelectSchool: (schoolId: string) => void;
  periods: AcademicPeriod[];
  activePeriodId: string;
  onSelectPeriod: (periodId: string) => void;
  pageTitle: string;
  draftReports: ReportDraft[];
  onOpenReport: (ekskulId: string) => void;
  profile: PembinaProfile;
  authUser?: LayoutAuthUser | null;
  authReady?: boolean;
  syncStatus?: CloudSyncStatus;
  onSignInGoogle?: () => void;
  onSignOut?: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: NavRoute;
  label: string;
  icon: string;
}

const WORKSPACE_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'sekolah', label: 'Sekolah Saya', icon: 'apartment' },
  { id: 'ekstrakurikuler', label: 'Semua Ekstrakurikuler', icon: 'workspaces' },
  { id: 'kalender', label: 'Kalender Kegiatan', icon: 'calendar_month' },
];

const MANAJEMEN_NAV: NavItem[] = [
  { id: 'program-kerja', label: 'Program Kerja', icon: 'event_note' },
  { id: 'anggota', label: 'Daftar Anggota', icon: 'groups' },
  { id: 'absensi-log', label: 'Absensi & Log Latihan', icon: 'fact_check' },
  { id: 'penilaian', label: 'Penilaian & Capaian', icon: 'assessment' },
  { id: 'dokumentasi', label: 'Dokumentasi', icon: 'folder_shared' },
  { id: 'keuangan-prestasi', label: 'Keuangan & Prestasi', icon: 'account_balance_wallet' },
];

const ADMIN_NAV: NavItem[] = [
  { id: 'generator-laporan', label: 'Generate Laporan', icon: 'description' },
  { id: 'arsip', label: 'Arsip Dokumen', icon: 'folder_open' },
];

const SETTINGS_NAV: NavItem[] = [
  { id: 'pengaturan', label: 'Pengaturan & Backup', icon: 'tune' },
];

export const Layout: React.FC<LayoutProps> = ({
  activeRoute,
  onNavigate,
  schools,
  selectedSchoolId,
  onSelectSchool,
  periods,
  activePeriodId,
  onSelectPeriod,
  pageTitle,
  draftReports,
  onOpenReport,
  profile,
  authUser,
  authReady = true,
  syncStatus = 'local',
  onSignInGoogle,
  onSignOut,
  children,
}) => {
  const [schoolMenuOpen, setSchoolMenuOpen] = useState(false);
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarMinimized, setSidebarMinimized] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ekskulpro_sidebar_minimized') === 'true';
    } catch {
      return false;
    }
  });

  const schoolMenuRef = useRef<HTMLDivElement>(null);
  const periodMenuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('ekskulpro_sidebar_minimized', String(sidebarMinimized));
    } catch {
      // ignore storage errors
    }
  }, [sidebarMinimized]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (schoolMenuRef.current && !schoolMenuRef.current.contains(e.target as Node)) {
        setSchoolMenuOpen(false);
      }
      if (periodMenuRef.current && !periodMenuRef.current.contains(e.target as Node)) {
        setPeriodMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeSchools = schools.filter((s) => s.status !== 'Arsip');
  const activeSchoolLabel =
    selectedSchoolId === 'all'
      ? `Semua Sekolah (${activeSchools.length})`
      : schools.find((s) => s.id === selectedSchoolId)?.name ??
        `Semua Sekolah (${activeSchools.length})`;

  const activePeriod = periods.find((p) => p.id === activePeriodId) ?? periods[0];

  const initials =
    profile.name
      .split(' ')
      .filter((w) => w.length > 0 && /^[A-Za-z]/.test(w))
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || 'BS';

  const renderNavGroup = (title: string, items: NavItem[]) => (
    <div
      className={`flex flex-col gap-gutter-xs ${
        sidebarMinimized ? 'lg:pt-2 lg:border-t lg:border-light-outline-variant/60 lg:first:border-t-0 lg:first:pt-0' : ''
      }`}
    >
      <span
        className={`px-gutter-sm font-label text-label-sm text-light-outline ${
          sidebarMinimized ? 'lg:hidden' : ''
        }`}
      >
        {title}
      </span>
      {items.map((item) => {
        const isActive = activeRoute === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={item.label}
            onClick={() => {
              onNavigate(item.id);
              setMobileNavOpen(false);
            }}
            aria-current={isActive ? 'page' : undefined}
            className={`w-full text-left flex items-center gap-gutter-sm px-gutter-sm py-2 rounded font-label text-label-lg transition-colors duration-state-change whitespace-nowrap ${
              sidebarMinimized ? 'lg:justify-center lg:px-0' : ''
            } ${
              isActive
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[19px] shrink-0 ${
                isActive ? 'material-symbols-filled' : ''
              }`}
              aria-hidden="true"
            >
              {item.icon}
            </span>
            <span className={`truncate ${sidebarMinimized ? 'lg:hidden' : ''}`}>
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface text-light-on-surface">
      {/* Sidebar Navigasi Utama */}
      <aside
        className={`w-full ${
          sidebarMinimized ? 'lg:w-[74px] lg:px-2.5' : 'lg:w-[256px]'
        } lg:min-h-screen shrink-0 bg-light-surface-container-lowest border-b lg:border-b-0 lg:border-r border-light-outline-variant flex flex-col justify-between p-gutter-md gap-gutter-md transition-[width] duration-200 no-print`}
      >
        <div className="flex flex-col gap-gutter-md">
          {/* Brand + Mobile Menu Toggle + Desktop Minimize Toggle */}
          <div
            className={`flex items-center justify-between gap-gutter-sm pt-gutter-xs ${
              sidebarMinimized ? 'lg:flex-col lg:gap-2 lg:px-0' : 'px-gutter-xs'
            }`}
          >
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              title="Extracker — Panel Pembina Terpadu"
              className={`flex items-center gap-gutter-sm text-left min-w-0 ${
                sidebarMinimized ? 'lg:justify-center' : ''
              }`}
            >
              <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  school
                </span>
              </div>
              <div className={`flex flex-col min-w-0 ${sidebarMinimized ? 'lg:hidden' : ''}`}>
                <span className="font-headline text-title-lg text-light-on-surface leading-tight truncate">
                  Extracker
                </span>
                <span className="font-label text-label-sm text-light-on-surface-variant truncate">
                  Panel Pembina Terpadu
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSidebarMinimized((prev) => !prev)}
              aria-label={sidebarMinimized ? 'Perluas navigasi samping' : 'Minimalkan navigasi samping'}
              title={sidebarMinimized ? 'Perluas sidebar' : 'Kecilkan sidebar'}
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low shrink-0 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {sidebarMinimized ? 'chevron_right' : 'chevron_left'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileNavOpen}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {mobileNavOpen ? 'close' : 'menu'}
              </span>
            </button>
          </div>

          <div className={`${mobileNavOpen ? 'flex' : 'hidden'} lg:flex flex-col gap-gutter-md`}>
            {/* Menu Navigasi */}
            <nav aria-label="Navigasi utama" className="flex flex-col gap-gutter-md">
              {renderNavGroup('Workspace', WORKSPACE_NAV)}
              {renderNavGroup('Manajemen Ekskul', MANAJEMEN_NAV)}
              {renderNavGroup('Administrasi', ADMIN_NAV)}
              {renderNavGroup('Pengaturan', SETTINGS_NAV)}
            </nav>
          </div>
        </div>

        {/* Profil Pembina Minimalis */}
        <button
          type="button"
          onClick={() => {
            onNavigate('pengaturan');
            setMobileNavOpen(false);
          }}
          title={`${profile.name} (${profile.role}) — Buka pengaturan profil`}
          className={`${
            mobileNavOpen ? 'flex' : 'hidden'
          } lg:flex pt-gutter-md border-t border-light-outline-variant items-center gap-gutter-sm px-gutter-xs text-left hover:bg-light-surface-container-low rounded py-2 transition-colors ${
            sidebarMinimized ? 'lg:justify-center lg:px-0' : ''
          }`}
        >
          <div className="w-9 h-9 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center font-label text-label-lg shrink-0">
            <span>{initials}</span>
          </div>
          <div className={`flex flex-col min-w-0 flex-1 ${sidebarMinimized ? 'lg:hidden' : ''}`}>
            <span className="font-label text-label-lg text-light-on-surface truncate">
              {profile.name}
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant truncate">
              {profile.role}
            </span>
          </div>
        </button>
      </aside>

      {/* Area Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header Konsisten (Konteks Sekolah, Tahun Pelajaran & Notifikasi) */}
        <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md lg:px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md no-print">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <h1 className="font-headline text-headline-md text-light-on-surface truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm sm:gap-gutter-md">
            {/* Switcher Konteks Sekolah */}
            <div ref={schoolMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setSchoolMenuOpen((prev) => !prev)}
                aria-expanded={schoolMenuOpen}
                title="Ganti konteks sekolah"
                className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors max-w-[240px]"
              >
                <span
                  className="material-symbols-outlined text-[16px] text-light-primary shrink-0"
                  aria-hidden="true"
                >
                  apartment
                </span>
                <span className="font-label text-label-md truncate">{activeSchoolLabel}</span>
                <span
                  className={`material-symbols-outlined text-[16px] text-light-on-surface-variant shrink-0 transition-transform duration-state-change ${
                    schoolMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                >
                  expand_more
                </span>
              </button>

              {schoolMenuOpen && (
                <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg py-1 z-30">
                  <div className="px-gutter-sm py-1.5 border-b border-light-outline-variant">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Konteks Sekolah
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSchool('all');
                      setSchoolMenuOpen(false);
                    }}
                    className={`w-full text-left px-gutter-sm py-2 font-label text-label-md flex items-center justify-between hover:bg-light-surface-container-low ${
                      selectedSchoolId === 'all'
                        ? 'text-light-primary bg-light-secondary-container/40'
                        : 'text-light-on-surface'
                    }`}
                  >
                    <span>Semua Sekolah ({activeSchools.length})</span>
                    {selectedSchoolId === 'all' && (
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        check
                      </span>
                    )}
                  </button>
                  {activeSchools.map((school) => (
                    <button
                      key={school.id}
                      type="button"
                      onClick={() => {
                        onSelectSchool(school.id);
                        setSchoolMenuOpen(false);
                      }}
                      className={`w-full text-left px-gutter-sm py-2 font-label text-label-md flex items-center justify-between hover:bg-light-surface-container-low ${
                        selectedSchoolId === school.id
                          ? 'text-light-primary bg-light-secondary-container/40'
                          : 'text-light-on-surface'
                      }`}
                    >
                      <span className="truncate">{school.name}</span>
                      {selectedSchoolId === school.id && (
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          check
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Switcher Tahun Pelajaran */}
            <div ref={periodMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setPeriodMenuOpen((prev) => !prev)}
                aria-expanded={periodMenuOpen}
                title="Ganti tahun pelajaran"
                className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors"
              >
                <span
                  className="material-symbols-outlined text-[16px] text-light-primary"
                  aria-hidden="true"
                >
                  calendar_today
                </span>
                <span className="font-label text-label-md tabular-nums whitespace-nowrap">
                  {activePeriod?.label ?? '2026/2027'}
                </span>
                <span
                  className="material-symbols-outlined text-[16px] text-light-on-surface-variant"
                  aria-hidden="true"
                >
                  expand_more
                </span>
              </button>

              {periodMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg py-1 z-30">
                  <div className="px-gutter-sm py-1.5 border-b border-light-outline-variant">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Tahun Pelajaran (Jul–Jun)
                    </span>
                  </div>
                  {periods.map((period) => (
                    <button
                      key={period.id}
                      type="button"
                      onClick={() => {
                        onSelectPeriod(period.id);
                        setPeriodMenuOpen(false);
                      }}
                      className={`w-full text-left px-gutter-sm py-2 font-label text-label-md flex items-center justify-between hover:bg-light-surface-container-low ${
                        period.id === activePeriodId
                          ? 'text-light-primary bg-light-secondary-container/40'
                          : 'text-light-on-surface'
                      }`}
                    >
                      <span className="tabular-nums">{period.label}</span>
                      {period.id === activePeriodId && (
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          check
                        </span>
                      )}
                    </button>
                  ))}
                  <div className="border-t border-light-outline-variant mt-1 pt-1 px-gutter-sm pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPeriodMenuOpen(false);
                        onNavigate('pengaturan');
                      }}
                      className="w-full text-left py-1 font-label text-label-sm text-light-primary hover:underline"
                    >
                      Kelola &amp; Salin Tahun Pelajaran →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Notifikasi Draft Laporan */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Notifikasi laporan belum selesai"
                aria-expanded={notifOpen}
                className="relative inline-flex items-center justify-center w-9 h-9 rounded text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  notifications
                </span>
                {draftReports.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm tabular-nums"
                  >
                    {draftReports.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg p-gutter-md z-30 flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-xs">
                    <span className="font-title text-title-md text-light-on-surface">
                      Notifikasi Laporan
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      {draftReports.length} draft
                    </span>
                  </div>
                  {draftReports.length === 0 ? (
                    <p className="font-body text-body-md text-light-on-surface-variant py-2">
                      Semua laporan periode ini sudah lengkap dan siap dicetak.
                    </p>
                  ) : (
                    <ul className="flex flex-col divide-y divide-light-outline-variant">
                      {draftReports.map((rep) => (
                        <li key={rep.id} className="py-2 first:pt-0 last:pb-0">
                          <button
                            type="button"
                            onClick={() => {
                              onOpenReport(rep.ekskulId);
                              setNotifOpen(false);
                            }}
                            className="w-full text-left flex flex-col gap-0.5 hover:bg-light-surface-container-low rounded p-1.5 transition-colors"
                          >
                            <span className="font-label text-label-md text-light-primary">
                              {rep.templateTitle}
                            </span>
                            <span className="font-body text-body-md text-light-on-surface-variant">
                              {rep.pendingSummary}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Akun Google & Sinkronisasi Multi-Perangkat */}
            {authReady && (
              <div ref={accountMenuRef} className="relative">
                {!authUser ? (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    title="Masuk dengan akun Google untuk menyinkronkan data ke perangkat lain"
                    className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors font-label text-label-md whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      cloud_sync
                    </span>
                    <span>Masuk Google</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setAccountMenuOpen((prev) => !prev)}
                      aria-expanded={accountMenuOpen}
                      title={authUser.email ?? authUser.displayName ?? 'Akun Google'}
                      className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors max-w-[190px]"
                    >
                      <span
                        className="material-symbols-outlined text-[16px] text-light-primary shrink-0"
                        aria-hidden="true"
                      >
                        {syncStatus === 'syncing' ? 'sync' : 'cloud_done'}
                      </span>
                      <span className="font-label text-label-md truncate">
                        {authUser.displayName?.split(' ')[0] || authUser.email || 'Akun'}
                      </span>
                      <span
                        className="material-symbols-outlined text-[16px] text-light-on-surface-variant shrink-0"
                        aria-hidden="true"
                      >
                        expand_more
                      </span>
                    </button>

                    {accountMenuOpen && (
                      <div className="absolute right-0 mt-2 w-64 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-lg py-1 z-30">
                        <div className="px-gutter-sm py-2 border-b border-light-outline-variant flex flex-col">
                          <span className="font-label text-label-md text-light-on-surface truncate">
                            {authUser.displayName || 'Akun Google'}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                            {authUser.email ?? ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            onNavigate('pengaturan');
                          }}
                          className="w-full text-left px-gutter-sm py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low flex items-center gap-gutter-xs"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            tune
                          </span>
                          <span>Pengaturan Sinkronisasi</span>
                        </button>
                        {onSignOut && (
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              onSignOut();
                            }}
                            className="w-full text-left px-gutter-sm py-2 font-label text-label-md text-light-error hover:bg-light-surface-container-low flex items-center gap-gutter-xs"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              logout
                            </span>
                            <span>Keluar Akun Google</span>
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-lg w-full">
          {children}
        </main>
      </div>
    </div>
  );
};
