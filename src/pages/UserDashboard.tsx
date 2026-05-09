import { useEffect, useState, useCallback } from 'react';
import QRCode from 'react-qr-code';
import { supabase, Attendance, WorkSettings } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  LogOut, QrCode, CheckCircle, Clock, FileText,
  Calendar, TrendingUp, User, Briefcase, Hash, Download,
} from 'lucide-react';

const statusColor = (s: string) => {
  if (s === 'hadir') return 'bg-green-100 text-green-700 border-green-200';
  if (s === 'telat') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-blue-100 text-blue-700 border-blue-200';
};

const statusLabel = (s: string) => {
  if (s === 'hadir') return 'Hadir';
  if (s === 'telat') return 'Telat';
  return 'Izin';
};

const statusIcon = (s: string) => {
  if (s === 'hadir') return <CheckCircle className="w-4 h-4" />;
  if (s === 'telat') return <Clock className="w-4 h-4" />;
  return <FileText className="w-4 h-4" />;
};

export default function UserDashboard() {
  const { profile, signOut } = useAuth();
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [todayAttendance, setTodayAttendance] = useState<Attendance | null>(null);
  const [workSettings, setWorkSettings] = useState<WorkSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'qr' | 'rekap'>('dashboard');

  const today = new Date().toISOString().split('T')[0];

  const fetchData = useCallback(async () => {
    if (!profile) return;
    const [attRes, wsRes] = await Promise.all([
      supabase.from('attendance').select('*').eq('user_id', profile.id).order('date', { ascending: false }).limit(30),
      supabase.from('work_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    const list = attRes.data ?? [];
    setAttendance(list);
    setTodayAttendance(list.find(a => a.date === today) ?? null);
    setWorkSettings(wsRes.data);
    setLoading(false);
  }, [profile, today]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Realtime subscription
  useEffect(() => {
    if (!profile) return;
    const channel = supabase
      .channel('user-attendance')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'attendance',
        filter: `user_id=eq.${profile.id}`,
      }, () => fetchData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile, fetchData]);

  const counts = {
    hadir: attendance.filter(a => a.status === 'hadir').length,
    telat: attendance.filter(a => a.status === 'telat').length,
    izin: attendance.filter(a => a.status === 'izin').length,
  };

  const qrData = profile ? JSON.stringify({ nip: profile.nip, id: profile.id, name: `${profile.first_name} ${profile.last_name}` }) : '';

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
      <header className="bg-white border-b border-slate-100 sticky top-0 z-10 shadow-sm">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 p-1.5 rounded-lg">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-slate-800">AbsenQR</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium text-slate-800">{profile?.first_name} {profile?.last_name}</p>
              <p className="text-xs text-slate-500">{profile?.division}</p>
            </div>
            <button onClick={signOut} className="p-2 text-slate-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Today status banner */}
      {todayAttendance && (
        <div className={`border-b ${
          todayAttendance.status === 'hadir' ? 'bg-green-50 border-green-200' :
          todayAttendance.status === 'telat' ? 'bg-amber-50 border-amber-200' :
          'bg-blue-50 border-blue-200'
        }`}>
          <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center gap-2 text-sm">
            {statusIcon(todayAttendance.status)}
            <span className={`font-medium ${
              todayAttendance.status === 'hadir' ? 'text-green-700' :
              todayAttendance.status === 'telat' ? 'text-amber-700' : 'text-blue-700'
            }`}>
              Hari ini: {statusLabel(todayAttendance.status)}
              {todayAttendance.check_in_time && ` — ${new Date(todayAttendance.check_in_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`}
              {todayAttendance.reason && ` (${todayAttendance.reason})`}
            </span>
          </div>
        </div>
      )}

      <main className="max-w-2xl mx-auto px-4 py-6">
        {/* Tabs */}
        <div className="flex gap-1 bg-white rounded-xl p-1 shadow-sm border border-slate-100 mb-6">
          {([['dashboard', 'Dashboard'], ['qr', 'QR Code Saya'], ['rekap', 'Rekap Kehadiran']] as const).map(([tab, label]) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Dashboard Tab */}
        {activeTab === 'dashboard' && (
          <div className="space-y-5">
            {/* Profile card */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5">
              <div className="flex items-start gap-4">
                <div className="bg-gradient-to-br from-blue-500 to-blue-600 w-14 h-14 rounded-xl flex items-center justify-center text-white text-xl font-bold flex-shrink-0">
                  {profile?.first_name?.[0]}{profile?.last_name?.[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-lg font-bold text-slate-800">{profile?.first_name} {profile?.last_name}</h2>
                  <div className="flex flex-wrap gap-3 mt-2 text-sm text-slate-600">
                    <span className="flex items-center gap-1"><Hash className="w-3.5 h-3.5" />{profile?.nip}</span>
                    <span className="flex items-center gap-1"><Briefcase className="w-3.5 h-3.5" />{profile?.division}</span>
                    <span className="flex items-center gap-1"><User className="w-3.5 h-3.5" />@{profile?.username}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Jam Kerja */}
            {workSettings && (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5">
                <h3 className="font-semibold text-slate-700 flex items-center gap-2 mb-3">
                  <Clock className="w-4 h-4 text-blue-500" /> Jam Kerja
                </h3>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-blue-50 rounded-xl p-3">
                    <p className="text-xs text-slate-500 mb-1">Masuk</p>
                    <p className="text-lg font-bold text-blue-700">{workSettings.work_start.slice(0,5)}</p>
                  </div>
                  <div className="bg-amber-50 rounded-xl p-3">
                    <p className="text-xs text-slate-500 mb-1">Toleransi</p>
                    <p className="text-lg font-bold text-amber-700">{workSettings.late_threshold.slice(0,5)}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3">
                    <p className="text-xs text-slate-500 mb-1">Pulang</p>
                    <p className="text-lg font-bold text-slate-700">{workSettings.work_end.slice(0,5)}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Stats */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Hadir', count: counts.hadir, color: 'green', icon: <CheckCircle className="w-5 h-5" /> },
                { label: 'Telat', count: counts.telat, color: 'amber', icon: <Clock className="w-5 h-5" /> },
                { label: 'Izin', count: counts.izin, color: 'blue', icon: <FileText className="w-5 h-5" /> },
              ].map(s => (
                <div key={s.label} className={`bg-${s.color}-50 border border-${s.color}-100 rounded-2xl p-4 text-center`}>
                  <div className={`inline-flex p-2 rounded-xl bg-${s.color}-100 text-${s.color}-600 mb-2`}>{s.icon}</div>
                  <p className={`text-2xl font-bold text-${s.color}-700`}>{s.count}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>

            {/* Recent attendance */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5">
              <h3 className="font-semibold text-slate-700 flex items-center gap-2 mb-4">
                <TrendingUp className="w-4 h-4 text-blue-500" /> Kehadiran Terkini
              </h3>
              {attendance.length === 0 ? (
                <p className="text-slate-400 text-sm text-center py-4">Belum ada data kehadiran.</p>
              ) : (
                <div className="space-y-2">
                  {attendance.slice(0, 7).map(a => (
                    <div key={a.id} className="flex items-center justify-between py-2 border-b border-slate-50 last:border-0">
                      <div className="flex items-center gap-3">
                        <Calendar className="w-4 h-4 text-slate-400" />
                        <div>
                          <p className="text-sm font-medium text-slate-700">
                            {new Date(a.date).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })}
                          </p>
                          {a.check_in_time && (
                            <p className="text-xs text-slate-400">{new Date(a.check_in_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {a.reason && <span className="text-xs text-slate-400 italic truncate max-w-20">{a.reason}</span>}
                        <span className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border ${statusColor(a.status)}`}>
                          {statusIcon(a.status)} {statusLabel(a.status)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* QR Code Tab */}
        {activeTab === 'qr' && (
          <div className="flex flex-col items-center gap-5">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 w-full text-center">
              <h2 className="text-lg font-bold text-slate-800 mb-1">QR Code Absensi Anda</h2>
              <p className="text-slate-500 text-sm mb-6">Tunjukkan QR Code ini kepada admin saat absensi</p>

              <div className="flex justify-center mb-6">
                <div className="bg-white p-4 rounded-2xl shadow-md border-2 border-slate-100">
                  <QRCode value={qrData} size={200} />
                </div>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 text-left space-y-2 mb-4">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Nama</span>
                  <span className="font-medium text-slate-800">{profile?.first_name} {profile?.last_name}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">NIP</span>
                  <span className="font-medium text-slate-800">{profile?.nip}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Divisi</span>
                  <span className="font-medium text-slate-800">{profile?.division}</span>
                </div>
              </div>

              {todayAttendance ? (
                <div className={`flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-medium ${
                  todayAttendance.status === 'hadir' ? 'bg-green-50 text-green-700' :
                  todayAttendance.status === 'telat' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700'
                }`}>
                  <CheckCircle className="w-4 h-4" />
                  Sudah absen hari ini — {statusLabel(todayAttendance.status)}
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-medium bg-slate-100 text-slate-500">
                  <Clock className="w-4 h-4" />
                  Belum absen hari ini
                </div>
              )}
            </div>

            <button
              onClick={() => {
                const svg = document.querySelector('#qr-print svg') as SVGElement;
                if (!svg) return;
                const data = new XMLSerializer().serializeToString(svg);
                const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
                const a = document.createElement('a');
                a.href = url;
                a.download = `QR-${profile?.nip}.svg`;
                a.click();
              }}
              className="flex items-center gap-2 text-blue-600 hover:text-blue-700 text-sm font-medium"
            >
              <Download className="w-4 h-4" /> Unduh QR Code
            </button>
            <div id="qr-print" className="hidden">
              <QRCode value={qrData} size={200} />
            </div>
          </div>
        )}

        {/* Rekap Tab */}
        {activeTab === 'rekap' && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h2 className="font-bold text-slate-800">Rekap Kehadiran</h2>
              <p className="text-slate-500 text-sm mt-0.5">30 hari terakhir</p>
            </div>
            {attendance.length === 0 ? (
              <div className="p-10 text-center text-slate-400">
                <Calendar className="w-10 h-10 mx-auto mb-2 opacity-40" />
                <p>Belum ada data kehadiran.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50">
                {attendance.map(a => (
                  <div key={a.id} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50 transition-colors">
                    <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-bold text-slate-600">
                        {new Date(a.date).getDate()}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-700">
                        {new Date(a.date).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                      </p>
                      <p className="text-xs text-slate-400">
                        {a.check_in_time
                          ? `Masuk: ${new Date(a.check_in_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
                          : 'Tidak ada jam masuk'}
                        {a.reason ? ` · ${a.reason}` : ''}
                      </p>
                    </div>
                    <span className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full border flex-shrink-0 ${statusColor(a.status)}`}>
                      {statusIcon(a.status)} {statusLabel(a.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
