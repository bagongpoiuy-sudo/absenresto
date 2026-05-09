import { useEffect, useState, useCallback, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { supabase, Profile, Attendance, WorkSettings } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { LogOut, QrCode, Users, Calendar, CheckCircle, Clock, FileText, Settings, X, CreditCard as Edit2, Save, ScanLine, AlertCircle, ChevronDown } from 'lucide-react';

type TabType = 'dashboard' | 'scanner' | 'rekap' | 'settings';

type AttendanceWithProfile = Attendance & { profiles: Profile };

const statusColor = (s: string) => {
  if (s === 'hadir') return 'bg-green-100 text-green-700 border-green-200';
  if (s === 'telat') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-blue-100 text-blue-700 border-blue-200';
};

const statusLabel = (s: string) => ({ hadir: 'Hadir', telat: 'Telat', izin: 'Izin' }[s] || s);

export default function AdminDashboard() {
  const { profile, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');

  // Scanner state
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scannedUser, setScannedUser] = useState<Profile | null>(null);
  const [confirmModal, setConfirmModal] = useState(false);
  const [scanTime, setScanTime] = useState<Date | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmSuccess, setConfirmSuccess] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  // Attendance data
  const [todayAttendance, setTodayAttendance] = useState<AttendanceWithProfile[]>([]);
  const [allAttendance, setAllAttendance] = useState<AttendanceWithProfile[]>([]);
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [workSettings, setWorkSettings] = useState<WorkSettings | null>(null);
  const [loading, setLoading] = useState(true);

  // Edit states
  const [editAttendance, setEditAttendance] = useState<AttendanceWithProfile | null>(null);
  const [editReason, setEditReason] = useState('');
  const [editStatus, setEditStatus] = useState<'hadir' | 'telat' | 'izin'>('hadir');
  const [editLoading, setEditLoading] = useState(false);

  // Work settings edit
  const [editWork, setEditWork] = useState(false);
  const [workForm, setWorkForm] = useState({ work_start: '08:00', work_end: '17:00', late_threshold: '08:15' });
  const [workSaving, setWorkSaving] = useState(false);

  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);

  const today = new Date().toISOString().split('T')[0];

  const fetchData = useCallback(async () => {
    const [attRes, profRes, wsRes] = await Promise.all([
      supabase.from('attendance').select('*, profiles(*)').order('date', { ascending: false }).limit(100),
      supabase.from('profiles').select('*').eq('role', 'user'),
      supabase.from('work_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    const att = (attRes.data ?? []) as AttendanceWithProfile[];
    setAllAttendance(att);
    setTodayAttendance(att.filter(a => a.date === today));
    setAllProfiles(profRes.data ?? []);
    if (wsRes.data) {
      setWorkSettings(wsRes.data);
      setWorkForm({
        work_start: wsRes.data.work_start.slice(0, 5),
        work_end: wsRes.data.work_end.slice(0, 5),
        late_threshold: wsRes.data.late_threshold.slice(0, 5),
      });
    }
    setLoading(false);
  }, [today]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('admin-attendance')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => fetchData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchData]);

  // Start QR scanner
  const startScanner = async () => {
    setScanError('');
    setConfirmSuccess('');
    setScannedUser(null);
    setScanning(true);
  };

  useEffect(() => {
    if (!scanning) return;
    const scannerId = 'qr-reader';
    const html5QrCode = new Html5Qrcode(scannerId);
    scannerRef.current = html5QrCode;

    html5QrCode.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 250, height: 250 } },
      async (decodedText) => {
        try {
          await html5QrCode.stop();
          setScanning(false);
          const data = JSON.parse(decodedText);
          const { data: userProfile } = await supabase.from('profiles').select('*').eq('id', data.id).maybeSingle();
          if (!userProfile) { setScanError('Pengguna tidak ditemukan.'); return; }
          setScannedUser(userProfile);
          setScanTime(new Date());
          setConfirmModal(true);
        } catch {
          setScanError('QR Code tidak valid.');
          await html5QrCode.stop().catch(() => {});
          setScanning(false);
        }
      },
      () => {}
    ).catch((err: unknown) => {
      setScanError('Tidak dapat mengakses kamera: ' + (err instanceof Error ? err.message : String(err)));
      setScanning(false);
    });

    return () => {
      html5QrCode.stop().catch(() => {});
    };
  }, [scanning]);

  const stopScanner = async () => {
    await scannerRef.current?.stop().catch(() => {});
    setScanning(false);
  };

  const confirmAttendance = async () => {
    if (!scannedUser || !scanTime || !profile) return;
    setConfirmLoading(true);
    try {
      const dateStr = scanTime.toISOString().split('T')[0];
      const timeStr = scanTime.toTimeString().slice(0, 5);

      let status: 'hadir' | 'telat' = 'hadir';
      if (workSettings) {
        status = timeStr > workSettings.late_threshold.slice(0, 5) ? 'telat' : 'hadir';
      }

      const { error } = await supabase.from('attendance').upsert({
        user_id: scannedUser.id,
        date: dateStr,
        check_in_time: scanTime.toISOString(),
        status,
        scanned_by: profile.id,
      }, { onConflict: 'user_id,date' });

      if (error) throw error;
      setConfirmSuccess(`Kehadiran ${scannedUser.first_name} ${scannedUser.last_name} berhasil dicatat sebagai ${statusLabel(status)}.`);
      setConfirmModal(false);
      setScannedUser(null);
      fetchData();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Gagal mencatat kehadiran.');
    } finally {
      setConfirmLoading(false);
    }
  };

  const saveEditAttendance = async () => {
    if (!editAttendance) return;
    setEditLoading(true);
    await supabase.from('attendance').update({ status: editStatus, reason: editReason }).eq('id', editAttendance.id);
    setEditAttendance(null);
    setEditLoading(false);
    fetchData();
  };

  const saveWorkSettings = async () => {
    setWorkSaving(true);
    await supabase.from('work_settings').upsert({
      id: 1,
      work_start: workForm.work_start + ':00',
      work_end: workForm.work_end + ':00',
      late_threshold: workForm.late_threshold + ':00',
      updated_at: new Date().toISOString(),
    });
    setEditWork(false);
    setWorkSaving(false);
    fetchData();
  };

  const dateAttendance = allAttendance.filter(a => a.date === selectedDate);

  const stats = {
    total: allProfiles.length,
    todayHadir: todayAttendance.filter(a => a.status === 'hadir').length,
    todayTelat: todayAttendance.filter(a => a.status === 'telat').length,
    todayIzin: todayAttendance.filter(a => a.status === 'izin').length,
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-100 sticky top-0 z-20 shadow-sm">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 p-1.5 rounded-lg">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-slate-800">AbsenQR</span>
              <span className="ml-2 text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">Admin</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-600 hidden sm:block">{profile?.first_name} {profile?.last_name}</span>
            <button onClick={signOut} className="p-2 text-slate-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        {/* Tabs */}
        <div className="grid grid-cols-4 gap-1 bg-white rounded-xl p-1 shadow-sm border border-slate-100 mb-6">
          {([
            ['dashboard', 'Dashboard', <Users className="w-4 h-4" />],
            ['scanner', 'Scan QR', <ScanLine className="w-4 h-4" />],
            ['rekap', 'Rekap', <Calendar className="w-4 h-4" />],
            ['settings', 'Pengaturan', <Settings className="w-4 h-4" />],
          ] as const).map(([tab, label, icon]) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-2 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                activeTab === tab ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {icon} <span>{label}</span>
            </button>
          ))}
        </div>

        {/* DASHBOARD TAB */}
        {activeTab === 'dashboard' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-800">Dashboard Admin</h2>
              <p className="text-slate-500 text-sm">
                {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            </div>

            {confirmSuccess && (
              <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                <CheckCircle className="w-4 h-4 flex-shrink-0" /> {confirmSuccess}
              </div>
            )}

            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Total Karyawan', value: stats.total, color: 'slate', icon: <Users className="w-5 h-5" /> },
                { label: 'Hadir Hari Ini', value: stats.todayHadir, color: 'green', icon: <CheckCircle className="w-5 h-5" /> },
                { label: 'Telat', value: stats.todayTelat, color: 'amber', icon: <Clock className="w-5 h-5" /> },
                { label: 'Izin', value: stats.todayIzin, color: 'blue', icon: <FileText className="w-5 h-5" /> },
              ].map(s => (
                <div key={s.label} className={`bg-${s.color}-50 border border-${s.color}-100 rounded-2xl p-4`}>
                  <div className={`inline-flex p-2 rounded-xl bg-${s.color}-100 text-${s.color}-600 mb-2`}>{s.icon}</div>
                  <p className={`text-2xl font-bold text-${s.color}-700`}>{s.value}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>

            {/* Today attendance list */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-semibold text-slate-800">Kehadiran Hari Ini</h3>
                <span className="text-xs text-slate-500">{todayAttendance.length} orang</span>
              </div>
              {todayAttendance.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <Calendar className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Belum ada yang absen hari ini.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {todayAttendance.map(a => (
                    <div key={a.id} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 transition-colors">
                      <div className="w-9 h-9 bg-gradient-to-br from-blue-400 to-blue-600 rounded-xl flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                        {a.profiles?.first_name?.[0]}{a.profiles?.last_name?.[0]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{a.profiles?.first_name} {a.profiles?.last_name}</p>
                        <p className="text-xs text-slate-400">
                          {a.profiles?.division} · {a.check_in_time ? new Date(a.check_in_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${statusColor(a.status)}`}>
                          {statusLabel(a.status)}
                        </span>
                        <button
                          onClick={() => { setEditAttendance(a); setEditStatus(a.status); setEditReason(a.reason ?? ''); }}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SCANNER TAB */}
        {activeTab === 'scanner' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-800">Scan QR Absensi</h2>
              <p className="text-slate-500 text-sm">Arahkan kamera ke QR Code karyawan</p>
            </div>

            {confirmSuccess && (
              <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                <CheckCircle className="w-4 h-4 flex-shrink-0" /> {confirmSuccess}
              </div>
            )}

            {scanError && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" /> {scanError}
              </div>
            )}

            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5">
              {!scanning ? (
                <div className="text-center py-8">
                  <div className="inline-flex items-center justify-center w-20 h-20 bg-blue-50 rounded-2xl mb-4">
                    <ScanLine className="w-10 h-10 text-blue-600" />
                  </div>
                  <h3 className="font-semibold text-slate-800 mb-1">Scanner QR Code</h3>
                  <p className="text-slate-500 text-sm mb-6">Klik tombol di bawah untuk mulai scan</p>
                  <button
                    onClick={startScanner}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-8 py-3 rounded-xl transition-colors shadow-lg shadow-blue-200 flex items-center gap-2 mx-auto"
                  >
                    <QrCode className="w-5 h-5" /> Mulai Scan
                  </button>
                </div>
              ) : (
                <div>
                  <div id="qr-reader" className="w-full rounded-xl overflow-hidden" />
                  <button
                    onClick={stopScanner}
                    className="mt-4 w-full py-2.5 text-red-600 border border-red-200 hover:bg-red-50 rounded-xl text-sm font-medium transition-colors flex items-center justify-center gap-2"
                  >
                    <X className="w-4 h-4" /> Hentikan Scanner
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* REKAP TAB */}
        {activeTab === 'rekap' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-800">Rekap Harian</h2>
                <p className="text-slate-500 text-sm">Pilih tanggal untuk melihat kehadiran</p>
              </div>
              <input
                type="date" value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                max={today}
                className="border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Hadir', value: dateAttendance.filter(a => a.status === 'hadir').length, color: 'green' },
                { label: 'Telat', value: dateAttendance.filter(a => a.status === 'telat').length, color: 'amber' },
                { label: 'Izin', value: dateAttendance.filter(a => a.status === 'izin').length, color: 'blue' },
              ].map(s => (
                <div key={s.label} className={`bg-${s.color}-50 border border-${s.color}-100 rounded-xl p-3 text-center`}>
                  <p className={`text-xl font-bold text-${s.color}-700`}>{s.value}</p>
                  <p className="text-xs text-slate-500">{s.label}</p>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100">
                <h3 className="font-semibold text-slate-800">
                  {new Date(selectedDate).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">{dateAttendance.length} catatan kehadiran</p>
              </div>
              {dateAttendance.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <Calendar className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Tidak ada data untuk tanggal ini.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {dateAttendance.map(a => (
                    <div key={a.id} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 transition-colors">
                      <div className="w-9 h-9 bg-gradient-to-br from-slate-400 to-slate-600 rounded-xl flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                        {a.profiles?.first_name?.[0]}{a.profiles?.last_name?.[0]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-800">{a.profiles?.first_name} {a.profiles?.last_name}</p>
                        <p className="text-xs text-slate-400">
                          NIP: {a.profiles?.nip} · {a.profiles?.division}
                          {a.check_in_time ? ` · Masuk: ${new Date(a.check_in_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : ''}
                        </p>
                        {a.reason && <p className="text-xs text-slate-500 italic mt-0.5">{a.reason}</p>}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${statusColor(a.status)}`}>
                          {statusLabel(a.status)}
                        </span>
                        <button
                          onClick={() => { setEditAttendance(a); setEditStatus(a.status); setEditReason(a.reason ?? ''); }}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Employees not yet present */}
            {(() => {
              const presentIds = new Set(dateAttendance.map(a => a.user_id));
              const absent = allProfiles.filter(p => !presentIds.has(p.id));
              if (absent.length === 0) return null;
              return (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100">
                    <h3 className="font-semibold text-slate-800">Belum Absen ({absent.length})</h3>
                  </div>
                  <div className="divide-y divide-slate-50">
                    {absent.map(p => (
                      <div key={p.id} className="flex items-center gap-3 px-5 py-3">
                        <div className="w-9 h-9 bg-slate-100 rounded-xl flex items-center justify-center text-slate-400 text-xs font-bold flex-shrink-0">
                          {p.first_name?.[0]}{p.last_name?.[0]}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-600">{p.first_name} {p.last_name}</p>
                          <p className="text-xs text-slate-400">{p.division} · NIP: {p.nip}</p>
                        </div>
                        <span className="text-xs text-slate-400 bg-slate-100 px-2.5 py-1 rounded-full">Tidak Hadir</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* SETTINGS TAB */}
        {activeTab === 'settings' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-800">Pengaturan Sistem</h2>
              <p className="text-slate-500 text-sm">Kelola jam kerja dan kebijakan kehadiran</p>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-500" /> Jam Kerja
                </h3>
                {!editWork ? (
                  <button
                    onClick={() => setEditWork(true)}
                    className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 font-medium"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                ) : (
                  <button
                    onClick={() => setEditWork(false)}
                    className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" /> Batal
                  </button>
                )}
              </div>

              {!editWork ? (
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-blue-50 rounded-xl p-4">
                    <p className="text-xs text-slate-500 mb-1">Jam Masuk</p>
                    <p className="text-2xl font-bold text-blue-700">{workSettings?.work_start.slice(0,5) ?? '--:--'}</p>
                  </div>
                  <div className="bg-amber-50 rounded-xl p-4">
                    <p className="text-xs text-slate-500 mb-1">Toleransi Telat</p>
                    <p className="text-2xl font-bold text-amber-700">{workSettings?.late_threshold.slice(0,5) ?? '--:--'}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-4">
                    <p className="text-xs text-slate-500 mb-1">Jam Pulang</p>
                    <p className="text-2xl font-bold text-slate-700">{workSettings?.work_end.slice(0,5) ?? '--:--'}</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {[
                    { key: 'work_start', label: 'Jam Masuk', color: 'blue' },
                    { key: 'late_threshold', label: 'Toleransi Telat', color: 'amber' },
                    { key: 'work_end', label: 'Jam Pulang', color: 'slate' },
                  ].map(({ key, label }) => (
                    <div key={key} className="flex items-center gap-4">
                      <label className="w-36 text-sm font-medium text-slate-700">{label}</label>
                      <input
                        type="time"
                        value={workForm[key as keyof typeof workForm]}
                        onChange={e => setWorkForm(f => ({ ...f, [key]: e.target.value }))}
                        className="border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  ))}
                  <button
                    onClick={saveWorkSettings}
                    disabled={workSaving}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-5 py-2.5 rounded-xl transition-colors disabled:opacity-60 mt-2"
                  >
                    {workSaving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                    Simpan Pengaturan
                  </button>
                </div>
              )}
            </div>

            {/* Employee list */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-semibold text-slate-800">Daftar Karyawan</h3>
                <span className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full">{allProfiles.length} orang</span>
              </div>
              {allProfiles.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Belum ada karyawan terdaftar.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {allProfiles.map(p => (
                    <div key={p.id} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 transition-colors">
                      <div className="w-9 h-9 bg-gradient-to-br from-blue-400 to-blue-600 rounded-xl flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                        {p.first_name?.[0]}{p.last_name?.[0]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-800">{p.first_name} {p.last_name}</p>
                        <p className="text-xs text-slate-400">NIP: {p.nip} · {p.division}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Confirm Scan Modal */}
      {confirmModal && scannedUser && scanTime && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-4">
              <h3 className="text-white font-bold text-lg">Konfirmasi Kehadiran</h3>
              <p className="text-blue-100 text-sm">Verifikasi data karyawan sebelum konfirmasi</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 bg-gradient-to-br from-blue-400 to-blue-600 rounded-2xl flex items-center justify-center text-white text-xl font-bold flex-shrink-0">
                  {scannedUser.first_name?.[0]}{scannedUser.last_name?.[0]}
                </div>
                <div>
                  <p className="text-lg font-bold text-slate-800">{scannedUser.first_name} {scannedUser.last_name}</p>
                  <p className="text-slate-500 text-sm">{scannedUser.division}</p>
                </div>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 space-y-2.5">
                {[
                  ['NIP', scannedUser.nip],
                  ['Email', scannedUser.email],
                  ['No. Telepon', scannedUser.phone],
                  ['Jam Kedatangan', scanTime.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })],
                  ['Tanggal', scanTime.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between text-sm">
                    <span className="text-slate-500">{label}</span>
                    <span className="font-medium text-slate-800">{value}</span>
                  </div>
                ))}
                {workSettings && (
                  <div className="flex justify-between text-sm pt-2 border-t border-slate-200">
                    <span className="text-slate-500">Status Prediksi</span>
                    <span className={`font-semibold ${
                      scanTime.toTimeString().slice(0,5) > workSettings.late_threshold.slice(0,5) ? 'text-amber-600' : 'text-green-600'
                    }`}>
                      {scanTime.toTimeString().slice(0,5) > workSettings.late_threshold.slice(0,5) ? 'Telat' : 'Hadir'}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => { setConfirmModal(false); setScannedUser(null); }}
                  className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  onClick={confirmAttendance}
                  disabled={confirmLoading}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {confirmLoading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <><CheckCircle className="w-4 h-4" /> Konfirmasi</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Attendance Modal */}
      {editAttendance && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">Edit Keterangan</h3>
              <button onClick={() => setEditAttendance(null)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <p className="text-sm font-medium text-slate-700 mb-0.5">{editAttendance.profiles?.first_name} {editAttendance.profiles?.last_name}</p>
                <p className="text-xs text-slate-400">
                  {new Date(editAttendance.date).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Status Kehadiran</label>
                <div className="relative">
                  <select
                    value={editStatus}
                    onChange={e => setEditStatus(e.target.value as 'hadir' | 'telat' | 'izin')}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none bg-white"
                  >
                    <option value="hadir">Hadir</option>
                    <option value="telat">Telat</option>
                    <option value="izin">Izin</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Alasan/Keterangan {(editStatus === 'izin' || editStatus === 'telat') && <span className="text-red-500">*</span>}
                </label>
                <textarea
                  value={editReason}
                  onChange={e => setEditReason(e.target.value)}
                  placeholder={editStatus === 'izin' ? 'Alasan izin...' : editStatus === 'telat' ? 'Alasan telat...' : 'Keterangan tambahan...'}
                  rows={3}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setEditAttendance(null)}
                  className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  onClick={saveEditAttendance}
                  disabled={editLoading}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {editLoading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <><Save className="w-4 h-4" /> Simpan</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
