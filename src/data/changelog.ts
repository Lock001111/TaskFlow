import { APP_VERSION } from '../types/taskflow';

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

export interface VersionInstallRecord {
  version: string;
  installedAt: string;
  platform: 'windows' | 'android' | 'web';
}

const VERSION_INSTALL_HISTORY_KEY = 'TaskFlowPro_VersionInstallHistory_v1';

export const APP_CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.2.40',
    date: '2026-12-31',
    title: 'Konsistensi Data, Kapasitas Riwayat Cloud Maksimal & Sinkronisasi Widget',
    highlights: [
      'Menghapus pemangkasan 200 item saat restore ke cloud dan memaksimalkan kapasitas penyimpanan subkoleksi (5.000 tugas, 10.000 riwayat selesai, 10.000 arsip, 1.000 tempat sampah, 2.000 log aktivitas) lengkap dengan indikator batas & panduan tindakan di Pengaturan → Backup.',
      'Menambahkan dukungan kolom Pengingat (Reminder) dan Hashtag (#Tag) pada ekspor/impor Excel serta laporan PDF, tetap kompatibel dengan file Excel versi lama.',
      'Menyelaraskan versi payload aplikasi (APP_VERSION), aturan validasi Firestore (tema & pin header), serta pewarisan hashtag kategori default dan batas 20 tag pada Widget Catat Cepat Android.',
      'Memperbaiki penggunaan CPU tinggi saat cek update dari System Tray Windows, klik ganda untuk membuka jendela dari tray, notifikasi terputus/sesi habis Google di aplikasi maupun widget Android, serta penggabungan konflik tugas lintas perangkat saat login ulang.',
    ],
  },
  {
    version: '1.2.32',
    date: '2026-12-21',
    title: 'Sinkronisasi Harian, Notifikasi Cerdas & Update Otomatis',
    highlights: [
      'Menambahkan sinkronisasi cloud wajib saat aplikasi pertama kali dibuka atau bangun dari tray/sleep pada hari baru, lengkap dengan retry koneksi dan fallback offline.',
      'Menyaring notifikasi agar tidak ganda (tugas terlambat hanya memunculkan status Terlambat tanpa H-n/Hari-H) serta meredam pengingat hari ini bila jadwal baru saja diubah oleh pengguna.',
      'Menyeragamkan tampilan deskripsi dan posisi lencana prioritas di Fokus Hari Ini maupun Daftar Tugas.',
      'Mendukung instalasi update Windows secara otomatis tanpa interaksi wizard dan langsung membuka aplikasi versi terbaru, serta menambahkan Log Perubahan Versi.',
    ],
  },
  {
    version: '1.2.31',
    date: '2026-12-20',
    title: 'Perbaikan Pembungkusan Pesan Error Update Desktop',
    highlights: [
      'Memastikan teks pesan error pada popup pembaruan aplikasi terbungkus rapi di dalam kontainer.',
      'Menyelaraskan penanganan error jaringan (10054) dan hak akses administrator (740) saat unduh & pasang pembaruan Windows.',
    ],
  },
  {
    version: '1.2.29',
    date: '2026-12-19',
    title: 'Peningkatan Keandalan Update Desktop & Sinkronisasi Cloud',
    highlights: [
      'Menambahkan permintaan izin Administrator (UAC) otomatis saat memperbarui aplikasi Windows di Program Files (mengatasi error 740).',
      'Menambahkan mekanisme unduhan cadangan dengan Windows Schannel TLS saat koneksi server utama terputus (mengatasi error 10054).',
      'Memperbaiki pembungkusan teks error agar tetap rapi di dalam popup update.',
    ],
  },
  {
    version: '1.2.28',
    date: '2026-12-18',
    title: 'Perbaikan Pin Header & Drag-and-Drop Kategori Lintas Platform',
    highlights: [
      'Menambahkan drag-and-drop kategori berbasis pointer agar mulus di WebView2 Windows maupun layar sentuh.',
      'Menyelaraskan aturan keamanan Firestore untuk penyimpanan parsial pengaturan workspace seperti Pin Header dan urutan kategori.',
    ],
  },
  {
    version: '1.2.25',
    date: '2026-12-14',
    title: 'Rilis Aplikasi Windows Desktop (NSIS & MSI) & System Tray',
    highlights: [
      'Hadir dalam installer Windows resmi (.exe dan .msi) dengan dukungan autostart Windows dan minimalkan ke System Tray.',
      'Menambahkan jendela Catat Cepat global dan notifikasi toast interaktif Windows dengan tombol Tandai Selesai & Tunda.',
    ],
  },
  {
    version: '1.2.15',
    date: '2026-12-06',
    title: 'Preset Filter Cepat, Floating Navigation Bar & Widget Fokus',
    highlights: [
      'Menambahkan Floating Navigation Bar yang dapat dikustomisasi posisinya beserta tombol Preset Filter Kategori.',
      'Menambahkan sinkronisasi status notifikasi & durasi Tunda (Snooze) per kategori/subkategori di seluruh perangkat.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-11-18',
    title: 'Integrasi Google Calendar 2-Arah & Aplikasi Android Native',
    highlights: [
      'Mendukung sinkronisasi 2-arah dengan Google Calendar dengan pratinjau perubahan sebelum diterapkan.',
      'Menambahkan aplikasi Android APK native lengkap dengan penjadwal Alarm OS untuk pengingat Deadline dan Reminder.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-10-30',
    title: 'Rilis Perdana TaskFlow Pro',
    highlights: [
      'Manajemen tugas lengkap dengan Fokus Hari Ini, tampilan Daftar & Kanban, Subtugas, Hashtag lintas kategori, Backup & Ekspor Excel/PDF.',
    ],
  },
];

export function loadVersionInstallHistory(): VersionInstallRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(VERSION_INSTALL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is VersionInstallRecord =>
          Boolean(x) &&
          typeof (x as VersionInstallRecord).version === 'string' &&
          typeof (x as VersionInstallRecord).installedAt === 'string'
      )
      .slice(0, 50);
  } catch {
    return [];
  }
}

export function recordInstalledVersionHistory(
  version: string = APP_VERSION,
  platform: VersionInstallRecord['platform'] = 'web'
): VersionInstallRecord[] {
  const cleanVer = String(version || APP_VERSION).replace(/^v/i, '').trim();
  if (!cleanVer || typeof window === 'undefined') return [];
  const current = loadVersionInstallHistory();
  const existingIdx = current.findIndex((item) => item.version === cleanVer);
  if (existingIdx >= 0) {
    return current;
  }
  const next: VersionInstallRecord[] = [
    {
      version: cleanVer,
      installedAt: new Date().toISOString(),
      platform,
    },
    ...current,
  ].slice(0, 50);
  try {
    window.localStorage.setItem(VERSION_INSTALL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
