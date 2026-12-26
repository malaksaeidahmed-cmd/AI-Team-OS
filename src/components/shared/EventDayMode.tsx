import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  CheckSquare,
  Clock,
  Coffee,
  KeyRound,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  type DepartmentId,
  type EventHospitalityItem,
  type EventIncidentLog,
  type EventPhase,
  type EventRunOfShowItem,
  type EventZoneAssignment,
} from '../../types/team';
import { buildWhatsAppEscalationUrl, isTaskOverdue } from '../../utils/taskLogic';

const PHASE_META: Record<EventPhase, { labelAr: string; timeHintAr: string }> = {
  pre_event: { labelAr: 'قبل وصول المتدربين', timeHintAr: 'تجهيز القاعة والتقنيات' },
  doors_open: { labelAr: 'فتح القاعة والاستقبال', timeHintAr: 'تسجيل الحضور والـ QR' },
  live_session: { labelAr: 'أثناء المحاضرة والورشة', timeHintAr: 'التصوير والتوثيق المباشر' },
  wrap_up: { labelAr: 'ختام اليوم التدريبي', timeHintAr: 'التقييم والتاسك العملي' },
};

const PHASES: EventPhase[] = ['pre_event', 'doors_open', 'live_session', 'wrap_up'];

type EventTab = 'run_of_show' | 'qr_attendance' | 'zones_hospitality' | 'incidents' | 'post_report';

export const EventDayMode: React.FC = () => {
  const {
    db,
    currentUser,
    toggleEventChecklistItem,
    addEventChecklistItem,
    resetEventChecklist,
    updateRunOfShowStatus,
    addRunOfShowItem,
    checkInQrAttendance,
    updateZoneStatus,
    addHospitalityItem,
    updateHospitalityStatus,
    logEventIncident,
    resolveEventIncident,
    saveEventPostSummary,
    syncOfflineEventLogs,
  } = useTeamOS();

  const [activeTab, setActiveTab] = useState<EventTab>('run_of_show');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncMessage, setSyncMessage] = useState('');

  // Checklist & Run of Show states
  const [phaseFilter, setPhaseFilter] = useState<EventPhase | 'all'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPhase, setNewPhase] = useState<EventPhase>('pre_event');
  const [newDept, setNewDept] = useState<DepartmentId>('logistics_events');
  const [newOwner, setNewOwner] = useState(currentUser?.fullName || '');
  const [newCritical, setNewCritical] = useState(true);

  const [showAddSlot, setShowAddSlot] = useState(false);
  const [slotTime, setSlotTime] = useState('14:30');
  const [slotEnd, setSlotEnd] = useState('15:00');
  const [slotTitle, setSlotTitle] = useState('');
  const [slotOwner, setSlotOwner] = useState(currentUser?.fullName || '');
  const [slotZone, setSlotZone] = useState('القاعة الرئيسية');

  // QR Check-In state
  const [qrInput, setQrInput] = useState('');
  const [qrGuestName, setQrGuestName] = useState('');
  const [qrRole, setQrRole] = useState<'trainee' | 'staff'>('trainee');
  const [qrFeedback, setQrFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Hospitality state
  const [hospItem, setHospItem] = useState('');
  const [hospVendor, setHospVendor] = useState('');
  const [hospBudget, setHospBudget] = useState(500);

  // Incident state
  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<EventIncidentLog['severity']>('medium');
  const [incZone, setIncZone] = useState('القاعة الرئيسية');
  const [incNotes, setIncNotes] = useState('');
  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});

  // Post-Event AI Summary state
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [summaryNeedsKey, setSummaryNeedsKey] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const isManager = currentUser?.role === 'admin' || currentUser?.role === 'team_lead';
  const eventOps = db.eventOps;
  const items = db.eventChecklist;
  const completedCount = items.filter((i) => i.checked).length;
  const progressPercent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const unsyncedCount = useMemo(() => {
    const attPending = (eventOps?.attendanceLogs || []).filter(
      (a) => a.recordedOffline && !a.syncedAt
    ).length;
    const incPending = (eventOps?.incidents || []).filter((i) => i.recordedOffline).length;
    return attPending + incPending;
  }, [eventOps]);

  const filteredItems = useMemo(
    () => (phaseFilter === 'all' ? items : items.filter((item) => item.phase === phaseFilter)),
    [items, phaseFilter]
  );

  const escalationTasks = useMemo(
    () =>
      db.tasks.filter((t) => t.status !== 'completed' && (isTaskOverdue(t) || Boolean(t.blocked))),
    [db.tasks]
  );

  const hospitalityTotals = useMemo(() => {
    const list = eventOps?.hospitality || [];
    const est = list.reduce((acc, h) => acc + h.estimatedCost, 0);
    const act = list.reduce((acc, h) => acc + (h.actualCost ?? 0), 0);
    return { est, act };
  }, [eventOps?.hospitality]);

  const handleSyncOffline = () => {
    const count = syncOfflineEventLogs();
    setSyncMessage(
      count > 0
        ? `تمت مزامنة ${count} سجل ميداني مع قاعدة البيانات السحابية بنجاح.`
        : 'جميع السجلات الميدانية متزامنة بالفعل.'
    );
  };

  const handleAddChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addEventChecklistItem({
      title: newTitle,
      phase: newPhase,
      department: newDept,
      ownerName: newOwner,
      isCritical: newCritical,
    });
    setNewTitle('');
    setShowAddForm(false);
  };

  const handleAddRunSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotTitle.trim()) return;
    addRunOfShowItem({
      startTime: slotTime,
      endTime: slotEnd,
      title: slotTitle,
      ownerName: slotOwner || currentUser?.fullName || 'فريق اللوجستيات',
      zone: slotZone,
      department: 'logistics_events',
    });
    setSlotTitle('');
    setShowAddSlot(false);
  };

  const handleQrSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrInput.trim()) return;
    const matchedUser = db.users.find(
      (u) => u.internCode?.toLowerCase() === qrInput.trim().toLowerCase()
    );
    const res = checkInQrAttendance({
      qrCode: qrInput.trim(),
      attendeeName: qrGuestName.trim() || matchedUser?.fullName || `متدرب (${qrInput.trim()})`,
      attendeeRole: matchedUser ? 'staff' : qrRole,
      isOnline,
    });
    setQrFeedback({
      ok: res.ok,
      text: res.ok
        ? `تم تسجيل حضور "${res.entry?.attendeeName}" بنجاح وتوثيق التوقيت.`
        : res.error || 'تم تسجيل هذا الكود مسبقاً (حماية منع التكرار).',
    });
    if (res.ok) {
      setQrInput('');
      setQrGuestName('');
    }
  };

  const handleQuickStaffCheckIn = (code: string, name: string) => {
    const res = checkInQrAttendance({
      qrCode: code,
      attendeeName: name,
      attendeeRole: 'staff',
      isOnline,
    });
    setQrFeedback({
      ok: res.ok,
      text: res.ok
        ? `تم تسجيل حضور "${name}" بنجاح.`
        : res.error || 'هذا العضو مسجل حضوره بالفعل اليوم.',
    });
  };

  const handleAddHospitality = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospItem.trim()) return;
    addHospitalityItem({
      item: hospItem,
      category: 'hospitality',
      vendorNote: hospVendor || 'مورد محلي',
      estimatedCost: Number(hospBudget) || 0,
      actualCost: 0,
      status: 'pending',
    });
    setHospItem('');
    setHospVendor('');
  };

  const handleAddIncident = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incTitle.trim()) return;
    logEventIncident({
      title: incTitle,
      severity: incSeverity,
      zone: incZone,
      actionTaken: incNotes || undefined,
      isOnline,
    });
    setIncTitle('');
    setIncNotes('');
  };

  const handleGeneratePostSummary = async () => {
    setSummaryError('');
    setSummaryNeedsKey(false);
    setSummaryLoading(true);
    try {
      const report = await aiService.generatePostEventSummary({
        batchName: db.settings.diplomaBatchName,
        eventOps: db.eventOps,
        checklist: db.eventChecklist,
      });
      saveEventPostSummary(report);
    } catch (err) {
      setSummaryNeedsKey(isApiKeyConfigError(err));
      setSummaryError(
        err instanceof Error ? err.message : 'تعذر توليد التقرير الختامي حالياً.'
      );
    } finally {
      setSummaryLoading(false);
    }
  };

  const runOfShow = eventOps?.runOfShow || [];
  const attendanceLogs = eventOps?.attendanceLogs || [];
  const zones = eventOps?.zones || [];
  const hospitality = eventOps?.hospitality || [];
  const incidents = eventOps?.incidents || [];
  const postReport = eventOps?.postSummary || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FF4D94]">
            <CalendarCheck2 className="h-4 w-4" />
            <span>غرفة عمليات اليوم الميداني الأوفلاين 2.0</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            تشغيل يوم الإيفنت (Event Operations 2.0)
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            جدول زمني دقيقة بدقيقة، حضور QR مع منع التكرار، إدارة المناطق والضيافة، سجل الطوارئ، وتقرير ختامي بالذكاء الاصطناعي.
          </p>
        </div>

        {/* Offline-Resilient Sync Banner */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#23232F] bg-[#121218] px-3.5 py-2.5 text-xs">
          {isOnline ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#22C55E]">
              <Wifi className="h-4 w-4" />
              <span>متصل بالسحابة</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#F59E0B]">
              <WifiOff className="h-4 w-4" />
              <span>وضع عدم الاتصال (حفظ محلي)</span>
            </span>
          )}
          <span className="text-zinc-600">|</span>
          <span className="text-zinc-400">
            غير متزامن: <strong className="num-ltr text-[#F4F4F5]">{unsyncedCount}</strong>
          </span>
          <button
            type="button"
            onClick={handleSyncOffline}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#FF4D94]/40 bg-[#FF4D94]/10 px-2.5 text-[11px] font-bold text-[#FF4D94] hover:bg-[#FF4D94]/20"
          >
            <RefreshCw className="h-3 w-3" />
            <span>مزامنة السجلات</span>
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="rounded-xl border border-[#22C55E]/40 bg-[#0D1E14] px-4 py-2.5 text-xs text-[#86EFAC]">
          {syncMessage}
        </div>
      )}

      {/* Live Readiness Strip */}
      <section className="rounded-2xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <p className="text-[11px] text-zinc-400">جاهزية التشغيل</p>
              <p className="num-ltr text-2xl font-extrabold text-[#F4F4F5]">
                {progressPercent}%{' '}
                <span className="text-xs font-normal text-zinc-400">
                  ({completedCount}/{items.length})
                </span>
              </p>
            </div>
            <div className="h-8 w-px bg-[#23232F]" />
            <div>
              <p className="text-[11px] text-zinc-400">تسجيل حضور QR</p>
              <p className="num-ltr text-2xl font-extrabold text-[#22C55E]">
                {attendanceLogs.length}
              </p>
            </div>
            <div className="h-8 w-px bg-[#23232F]" />
            <div>
              <p className="text-[11px] text-zinc-400">بلاغات مفتوحة</p>
              <p className="num-ltr text-2xl font-extrabold text-[#F59E0B]">
                {incidents.filter((i) => i.status !== 'resolved').length}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-56">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#23232F]">
              <motion.div
                initial={false}
                animate={{ width: `${progressPercent}%` }}
                className="h-full rounded-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 5 Operation Tabs */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[#23232F] bg-[#121218] p-1.5">
        {(
          [
            { id: 'run_of_show', label: 'الجدول الزمني والتشغيل', icon: Clock },
            { id: 'qr_attendance', label: `حضور QR (${attendanceLogs.length})`, icon: QrCode },
            { id: 'zones_hospitality', label: 'المناطق والضيافة', icon: MapPin },
            {
              id: 'incidents',
              label: `الطوارئ (${incidents.filter((i) => i.status !== 'resolved').length})`,
              icon: ShieldAlert,
            },
            { id: 'post_report', label: 'التقرير الختامي AI', icon: Sparkles },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Run-of-Show Timeline + Phase Checklist + Escalations */}
      {activeTab === 'run_of_show' && (
        <div className="space-y-6">
          {/* Minute-by-Minute Run of Show */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                  الجدول الزمني المباشر (Run-of-Show)
                </h3>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  تحكّم في حالة كل فقرة دقيقة بدقيقة لتوحيد توقيت القاعة والتصوير والاستقبال.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSlot((s) => !s)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]"
              >
                <Plus className="h-3.5 w-3.5 text-[#FF4D94]" />
                <span>إضافة فقرة زمنية</span>
              </button>
            </div>

            {showAddSlot && (
              <form
                onSubmit={handleAddRunSlot}
                className="mt-4 grid gap-2.5 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs sm:grid-cols-6"
              >
                <input
                  type="time"
                  value={slotTime}
                  onChange={(e) => setSlotTime(e.target.value)}
                  className="num-ltr min-h-[38px] rounded-lg border border-[#23232F] bg-[#121218] px-2 text-xs text-white"
                />
                <input
                  type="time"
                  value={slotEnd}
                  onChange={(e) => setSlotEnd(e.target.value)}
                  className="num-ltr min-h-[38px] rounded-lg border border-[#23232F] bg-[#121218] px-2 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={slotTitle}
                  onChange={(e) => setSlotTitle(e.target.value)}
                  placeholder="عنوان الفقرة..."
                  className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-white sm:col-span-2"
                />
                <input
                  type="text"
                  value={slotZone}
                  onChange={(e) => setSlotZone(e.target.value)}
                  placeholder="المنطقة"
                  className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-white"
                />
                <button
                  type="submit"
                  className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white"
                >
                  حفظ الفقرة
                </button>
              </form>
            )}

            <div className="mt-4 space-y-2.5">
              {runOfShow.map((slot) => (
                <div
                  key={slot.id}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                    slot.status === 'live'
                      ? 'border-[#FF4D94] bg-[#1C121E]'
                      : slot.status === 'delayed'
                      ? 'border-[#EF4444]/60 bg-[#1A0E10]'
                      : slot.status === 'done'
                      ? 'border-[#22C55E]/35 bg-[#0E1712]'
                      : 'border-[#23232F] bg-[#0B0B0F]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="num-ltr shrink-0 rounded-lg border border-[#23232F] bg-[#121218] px-2.5 py-1.5 text-xs font-extrabold text-[#FF4D94]">
                      {slot.startTime}
                      {slot.endTime ? ` – ${slot.endTime}` : ''}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#F4F4F5]">{slot.title}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        المسؤول: {slot.ownerName} · المكان: {slot.zone}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'upcoming', label: 'قادم' },
                        { id: 'live', label: 'مباشر الآن' },
                        { id: 'delayed', label: 'متأخر' },
                        { id: 'done', label: 'تم' },
                      ] as Array<{ id: EventRunOfShowItem['status']; label: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => updateRunOfShowStatus(slot.id, st.id)}
                        className={`min-h-[30px] rounded-md border px-2.5 text-[11px] font-bold transition-colors ${
                          slot.status === st.id
                            ? st.id === 'live'
                              ? 'border-[#FF4D94] bg-[#E11D84] text-white'
                              : st.id === 'done'
                              ? 'border-[#22C55E] bg-[#22C55E] text-[#0B0B0F]'
                              : st.id === 'delayed'
                              ? 'border-[#EF4444] bg-[#EF4444] text-white'
                              : 'border-zinc-500 bg-zinc-700 text-white'
                            : 'border-[#23232F] bg-[#121218] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Checklist + Rapid WhatsApp Escalation Grid */}
          <div className="grid gap-6 xl:grid-cols-12">
            <section className="min-w-0 space-y-4 xl:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setPhaseFilter('all')}
                    className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                      phaseFilter === 'all'
                        ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                        : 'bg-[#121218] text-zinc-400'
                    }`}
                  >
                    كل المراحل ({items.length})
                  </button>
                  {PHASES.map((phase) => {
                    const pItems = items.filter((i) => i.phase === phase);
                    const pDone = pItems.filter((i) => i.checked).length;
                    return (
                      <button
                        key={phase}
                        type="button"
                        onClick={() => setPhaseFilter(phase)}
                        className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                          phaseFilter === phase
                            ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                            : 'bg-[#121218] text-zinc-400'
                        }`}
                      >
                        {PHASE_META[phase].labelAr} ({pDone}/{pItems.length})
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  {isManager && (
                    <button
                      type="button"
                      onClick={resetEventChecklist}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#23232F] bg-[#121218] px-2.5 text-[11px] text-zinc-300"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>تصفير</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAddForm((p) => !p)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#1A1A26] px-3 text-[11px] font-bold text-[#FF4D94]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>خطوة جديدة</span>
                  </button>
                </div>
              </div>

              {showAddForm && (
                <form
                  onSubmit={handleAddChecklist}
                  className="space-y-3 rounded-xl border border-[#23232F] bg-[#121218] p-4 text-xs"
                >
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="عنوان الخطوة الميدانية..."
                      className="min-h-[40px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] sm:col-span-2"
                    />
                    <select
                      value={newPhase}
                      onChange={(e) => setNewPhase(e.target.value as EventPhase)}
                      className="min-h-[40px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                    >
                      {PHASES.map((p) => (
                        <option key={p} value={p}>
                          {PHASE_META[p].labelAr}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newDept}
                      onChange={(e) => setNewDept(e.target.value as DepartmentId)}
                      className="min-h-[40px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                    >
                      {DEPARTMENT_LIST.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nameAr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="text"
                        value={newOwner}
                        onChange={(e) => setNewOwner(e.target.value)}
                        placeholder="المسؤول"
                        className="min-h-[36px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-white"
                      />
                      <label className="inline-flex items-center gap-2 text-zinc-300">
                        <input
                          type="checkbox"
                          checked={newCritical}
                          onChange={(e) => setNewCritical(e.target.checked)}
                          className="h-4 w-4 accent-[#FF4D94]"
                        />
                        <span>خطوة حرجة</span>
                      </label>
                    </div>
                    <button
                      type="submit"
                      className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 font-bold text-white"
                    >
                      إضافة
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                {filteredItems.map((item) => {
                  const waUrl = buildWhatsAppEscalationUrl(
                    item.ownerPhone,
                    `تذكير عاجل من غرفة عمليات TEAM OS (يوم الإيفنت): يرجى تأكيد إنجاز "${item.title}" الآن.`
                  );
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center ${
                        item.checked
                          ? 'border-[#22C55E]/30 bg-[#0F1712]'
                          : 'border-[#23232F] bg-[#121218]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleEventChecklistItem(item.id)}
                        className="flex flex-1 items-start gap-3 text-right"
                      >
                        {item.checked ? (
                          <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-[#22C55E]" />
                        ) : (
                          <Square className="mt-0.5 h-5 w-5 shrink-0 text-zinc-500" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold ${
                              item.checked ? 'text-zinc-400 line-through' : 'text-[#F4F4F5]'
                            }`}
                          >
                            {item.title}
                          </p>
                          <p className="mt-1 text-[11px] text-zinc-400">
                            {DEPARTMENTS[item.department].shortAr} · {item.ownerName} ·{' '}
                            {PHASE_META[item.phase].labelAr}
                          </p>
                          {item.checked && item.checkedAt && (
                            <p className="mt-1 text-[11px] font-medium text-[#22C55E]">
                              تم التأكيد بواسطة {item.checkedBy} الساعة{' '}
                              <span className="num-ltr">
                                {new Date(item.checkedAt).toLocaleTimeString('en-GB', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </p>
                          )}
                        </div>
                      </button>

                      {!item.checked && item.ownerPhone && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-3 text-xs font-semibold text-[#86EFAC]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>واتساب</span>
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Rapid Escalations Sidebar */}
            <aside className="min-w-0 xl:col-span-4">
              <section className="rounded-xl border border-[#EF4444]/35 bg-[#121218] p-5">
                <div className="flex items-center gap-2 border-b border-[#23232F] pb-3">
                  <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
                  <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                    تصعيد المهام المتأخرة والمحظورة ({escalationTasks.length})
                  </h3>
                </div>
                {escalationTasks.length === 0 ? (
                  <p className="py-8 text-center text-xs text-zinc-500">
                    لا توجد مهام متأخرة أو محظورة الآن.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {escalationTasks.map((task) => {
                      const assignee = db.users.find((u) => u.id === task.assigneeId);
                      const hasPhone = Boolean(assignee?.profile?.phone);
                      const waLink = buildWhatsAppEscalationUrl(
                        assignee?.profile?.phone,
                        `تصعيد عاجل من TEAM OS: المهمة "${task.title}" تحتاج تحديثاً فورياً.`
                      );
                      return (
                        <div
                          key={task.id}
                          className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs"
                        >
                          <p className="font-bold text-[#F4F4F5]">{task.title}</p>
                          <p className="mt-1 text-[11px] text-zinc-400">
                            المسؤول: {assignee?.fullName || 'غير مُسند'}
                          </p>
                          {hasPhone ? (
                            <a
                              href={waLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2.5 flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#22C55E] text-xs font-extrabold text-[#0B0B0F]"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>تصعيد واتساب</span>
                            </a>
                          ) : (
                            <p className="mt-2 text-[10px] text-zinc-500">
                              لا يوجد رقم هاتف مسجل للعضو في ملفه.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </aside>
          </div>
        </div>
      )}

      {/* TAB 2: QR Attendance Logger with Strict Duplicate Prevention */}
      {activeTab === 'qr_attendance' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#F4F4F5]">
              <QrCode className="h-4 w-4 text-[#FF4D94]" />
              <span>تسجيل حضور فوري عبر كود QR</span>
            </div>
            <p className="text-xs text-zinc-400">
              امسح بطاقة الهوية الرقمية أو اكتب الكود (مثال: <span className="num-ltr text-zinc-200">IS-OS-2601</span>). يمنع النظام تسجيل نفس الكود مرتين تلقائياً.
            </p>

            <form onSubmit={handleQrSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-300">كود QR *</label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="IS-OS-2601 or TR-2026-015"
                  className="num-ltr mt-1 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-zinc-300">اسم الحاضر (اختياري لأعضاء الفريق)</label>
                <input
                  type="text"
                  value={qrGuestName}
                  onChange={(e) => setQrGuestName(e.target.value)}
                  placeholder="مثال: كريم مصطفى — متدرب"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
              </div>
              <div>
                <label className="block text-zinc-300">التصنيف</label>
                <select
                  value={qrRole}
                  onChange={(e) => setQrRole(e.target.value as 'trainee' | 'staff')}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                >
                  <option value="trainee">متدرب</option>
                  <option value="staff">فريق التشغيل</option>
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[42px] w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-extrabold text-white"
              >
                تسجيل الدخول الآن
              </button>
            </form>

            {qrFeedback && (
              <div
                role="status"
                className={`rounded-xl border p-3 text-xs font-semibold ${
                  qrFeedback.ok
                    ? 'border-[#22C55E]/40 bg-[#0D1E14] text-[#86EFAC]'
                    : 'border-[#F59E0B]/50 bg-[#1A140A] text-[#FCD34D]'
                }`}
              >
                {qrFeedback.text}
              </div>
            )}

            {/* Quick Staff QR Buttons */}
            <div className="border-t border-[#23232F] pt-3.5">
              <p className="text-[11px] font-semibold text-zinc-400">
                تسجيل حضور سريع لأعضاء الفريق (بطاقات QR المسجلة):
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {db.users
                  .filter((u) => u.internCode && u.status === 'active')
                  .map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleQuickStaffCheckIn(u.internCode!, u.fullName)}
                      className="rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1.5 text-[11px] text-zinc-200 hover:border-[#FF4D94]"
                    >
                      {u.fullName.split(' ')[0]}{' '}
                      <span className="num-ltr text-[10px] text-[#FF4D94]">({u.internCode})</span>
                    </button>
                  ))}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-7">
            <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
              سجل الحضور الموثق بالوقت ({attendanceLogs.length})
            </h3>
            <div className="mt-3 divide-y divide-[#23232F]">
              {attendanceLogs.length === 0 ? (
                <p className="py-10 text-center text-xs text-zinc-500">
                  لم يتم مسح أي كود QR بعد.
                </p>
              ) : (
                attendanceLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#F4F4F5]">{log.attendeeName}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        <span className="num-ltr font-semibold text-[#FF4D94]">{log.qrCode}</span> ·{' '}
                        {log.attendeeRole === 'staff' ? 'فريق التشغيل' : 'متدرب'} · بواسطة{' '}
                        {log.checkedInBy}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {(() => {
                        const isSynced = !log.recordedOffline || Boolean(log.syncedAt);
                        return (
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              isSynced
                                ? 'bg-[#22C55E]/15 text-[#86EFAC]'
                                : 'bg-[#F59E0B]/15 text-[#FCD34D]'
                            }`}
                          >
                            {isSynced ? 'متزامن' : 'محلي — بانتظار المزامنة'}
                          </span>
                        );
                      })()}
                      <span className="num-ltr text-[11px] text-zinc-300">
                        {new Date(log.checkedInAt).toLocaleTimeString('en-GB', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Zones, Equipment & Hospitality Budget Tracker */}
      {activeTab === 'zones_hospitality' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Zones */}
          <section className="space-y-3 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-6">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F4F4F5]">
              <MapPin className="h-4 w-4 text-[#FF4D94]" />
              <span>توزيع المناطق والمعدات ({zones.length})</span>
            </h3>
            <div className="space-y-3">
              {zones.map((z) => (
                <div
                  key={z.id}
                  className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#F4F4F5]">{z.zoneName}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        المسؤول: {z.ownerName}
                      </p>
                    </div>
                    <select
                      aria-label={`حالة منطقة ${z.zoneName}`}
                      value={z.equipmentStatus}
                      onChange={(e) =>
                        updateZoneStatus(
                          z.id,
                          e.target.value as EventZoneAssignment['equipmentStatus']
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                        z.equipmentStatus === 'ready'
                          ? 'border-[#22C55E]/50 bg-[#0D1E14] text-[#86EFAC]'
                          : z.equipmentStatus === 'issue'
                          ? 'border-[#EF4444]/50 bg-[#1A0E10] text-[#FCA5A5]'
                          : 'border-[#F59E0B]/50 bg-[#1A140A] text-[#FCD34D]'
                      }`}
                    >
                      <option value="ready">جاهزة</option>
                      <option value="pending">قيد التجهيز</option>
                      <option value="issue">بها مشكلة</option>
                    </select>
                  </div>
                  <p className="mt-2.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 py-2 text-[11px] text-zinc-300">
                    {z.equipmentNotes || 'تجهيز المعدات الأساسية للمنطقة'} · الفريق المطلوب:{' '}
                    <span className="num-ltr font-bold text-[#FF4D94]">{z.headcountNeeded}</span>
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Hospitality & Purchases */}
          <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F4F4F5]">
                <Coffee className="h-4 w-4 text-[#FF4D94]" />
                <span>الضيافة والمشتريات الميدانية</span>
              </h3>
              <span className="num-ltr text-xs font-bold text-[#FF4D94]">
                فعلي {hospitalityTotals.act} / ميزانية {hospitalityTotals.est} EGP
              </span>
            </div>

            <form onSubmit={handleAddHospitality} className="grid gap-2 text-xs sm:grid-cols-12">
              <input
                type="text"
                required
                value={hospItem}
                onChange={(e) => setHospItem(e.target.value)}
                placeholder="بند الضيافة أو المشتريات..."
                className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-white sm:col-span-5"
              />
              <input
                type="text"
                value={hospVendor}
                onChange={(e) => setHospVendor(e.target.value)}
                placeholder="المورد"
                className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-white sm:col-span-3"
              />
              <input
                type="number"
                dir="ltr"
                value={hospBudget}
                onChange={(e) => setHospBudget(Number(e.target.value))}
                placeholder="EGP"
                className="num-ltr min-h-[38px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2 text-white sm:col-span-2"
              />
              <button
                type="submit"
                className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white sm:col-span-2"
              >
                إضافة
              </button>
            </form>

            <div className="space-y-2.5">
              {hospitality.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#F4F4F5]">{h.item}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {h.vendorNote || 'مورد محلي'} · الميزانية:{' '}
                      <span className="num-ltr text-zinc-200">{h.estimatedCost} EGP</span>
                      {h.actualCost > 0 && (
                        <>
                          {' · الفعلي: '}
                          <span className="num-ltr text-[#22C55E]">{h.actualCost} EGP</span>
                        </>
                      )}
                    </p>
                  </div>
                  <select
                    aria-label={`حالة بند ${h.item}`}
                    value={h.status}
                    onChange={(e) =>
                      updateHospitalityStatus(
                        h.id,
                        e.target.value as EventHospitalityItem['status'],
                        e.target.value === 'delivered'
                          ? h.actualCost || h.estimatedCost
                          : h.actualCost
                      )
                    }
                    className="rounded-lg border border-[#23232F] bg-[#121218] px-2.5 py-1 text-[11px] font-semibold text-zinc-200"
                  >
                    <option value="pending">قيد التجهيز</option>
                    <option value="ordered">تم الطلب</option>
                    <option value="confirmed">مؤكد</option>
                    <option value="delivered">تم الاستلام</option>
                  </select>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: Live Incidents & Escalations Log */}
      {activeTab === 'incidents' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-5">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F4F4F5]">
              <AlertOctagon className="h-4 w-4 text-[#EF4444]" />
              <span>تسجيل بلاغ طارئ أو عطل فني</span>
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              البلاغات ذات الخطورة «حرجة» ترسل إشعاراً فورياً للمدير العام وتظهر في مركز القيادة.
            </p>
            <form onSubmit={handleAddIncident} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block text-zinc-300">وصف الطارئ *</label>
                <input
                  type="text"
                  required
                  value={incTitle}
                  onChange={(e) => setIncTitle(e.target.value)}
                  placeholder="مثال: انقطاع صوت المايك اللاسلكي"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-zinc-300">درجة الخطورة</label>
                  <select
                    value={incSeverity}
                    onChange={(e) =>
                      setIncSeverity(e.target.value as EventIncidentLog['severity'])
                    }
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-white"
                  >
                    <option value="low">منخفضة</option>
                    <option value="medium">متوسطة</option>
                    <option value="critical">حرجة (تصعيد فوري)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-300">المنطقة</label>
                  <input
                    type="text"
                    value={incZone}
                    onChange={(e) => setIncZone(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-zinc-300">تفاصيل إضافية</label>
                <textarea
                  rows={3}
                  value={incNotes}
                  onChange={(e) => setIncNotes(e.target.value)}
                  placeholder="ما الإجراء الأولي المطلوب؟"
                  className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-2.5 text-white"
                />
              </div>
              <button
                type="submit"
                className="min-h-[42px] w-full rounded-lg bg-[#EF4444] font-extrabold text-white hover:bg-[#dc2626]"
              >
                تسجيل البلاغ الآن
              </button>
            </form>
          </section>

          <section className="space-y-3 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-7">
            <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
              سجل الطوارئ والحلول ({incidents.length})
            </h3>
            {incidents.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500">
                لا توجد بلاغات طارئة مسجلة اليوم.
              </p>
            ) : (
              incidents.map((inc) => (
                <div
                  key={inc.id}
                  className={`rounded-xl border p-4 text-xs ${
                    inc.status === 'resolved'
                      ? 'border-[#22C55E]/35 bg-[#0E1712]'
                      : inc.severity === 'critical'
                      ? 'border-[#EF4444]/60 bg-[#1A0D10]'
                      : 'border-[#F59E0B]/40 bg-[#18140C]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#F4F4F5]">{inc.title}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        inc.status === 'resolved'
                          ? 'bg-[#22C55E]/20 text-[#86EFAC]'
                          : inc.severity === 'critical'
                          ? 'bg-[#EF4444]/20 text-[#FCA5A5]'
                          : 'bg-[#F59E0B]/20 text-[#FCD34D]'
                      }`}
                    >
                      {inc.status === 'resolved'
                        ? 'تم الحل'
                        : inc.severity === 'critical'
                        ? 'حرج — مفتوح'
                        : 'مفتوح'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    المنطقة: {inc.zone} · المُبلّغ: {inc.reportedBy}
                  </p>
                  {inc.status !== 'resolved' && inc.actionTaken && (
                    <p className="mt-1.5 text-zinc-200">{inc.actionTaken}</p>
                  )}

                  {inc.status === 'resolved' ? (
                    <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-[#22C55E]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>الإجراء المتخذ: {inc.actionTaken || 'تم الاحتواء ميدانياً'}</span>
                    </p>
                  ) : (
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={resolveNotes[inc.id] || ''}
                        onChange={(e) =>
                          setResolveNotes((prev) => ({ ...prev, [inc.id]: e.target.value }))
                        }
                        placeholder="اكتب كيف تم حل المشكلة..."
                        className="min-h-[34px] flex-1 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          resolveEventIncident(
                            inc.id,
                            resolveNotes[inc.id] || 'تم احتواء المشكلة ميدانياً.'
                          )
                        }
                        className="min-h-[34px] rounded-lg bg-[#22C55E] px-3 font-bold text-[#0B0B0F]"
                      >
                        تأكيد الحل
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* TAB 5: Post-Event AI Summary Report */}
      {activeTab === 'post_report' && (
        <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                التقرير الختامي الآلي ليوم الإيفنت (Post-Event AI Report)
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                يجمع حضور QR، التزام الجدول الزمني، ميزانية الضيافة، وسجل الطوارئ في ملخص تنفيذي واحد قابل للطباعة.
              </p>
            </div>
            <button
              type="button"
              disabled={summaryLoading}
              onClick={handleGeneratePostSummary}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-extrabold text-white disabled:opacity-60"
            >
              {summaryLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>جاري إعداد التقرير...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>توليد التقرير الختامي بالذكاء الاصطناعي</span>
                </>
              )}
            </button>
          </div>

          {summaryError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EF4444]/40 bg-[#180C0D] p-4 text-xs text-[#FCA5A5]">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 text-[#EF4444]" />
                {summaryError}
              </span>
              {summaryNeedsKey && currentUser?.role === 'admin' && (
                <Link
                  to="/admin/settings"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 text-xs font-bold text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>إدخال مفتاح Gemini</span>
                </Link>
              )}
            </div>
          )}

          {!postReport ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              <Sparkles className="mx-auto h-8 w-8 text-zinc-600" />
              <p className="mt-2 font-semibold text-zinc-300">
                لم يتم إصدار التقرير الختامي بعد
              </p>
              <p className="mt-1">
                اضغط الزر أعلاه بعد انتهاء اليوم التدريبي لتوليد تقرير شامل وموثق.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                <h4 className="font-bold text-[#FF4D94]">الملخص التنفيذي ليوم الإيفنت</h4>
                <p className="mt-1.5 leading-relaxed text-zinc-200">{postReport.headlineAr}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="font-bold text-[#22C55E]">ملخص الحضور والانضباط</h4>
                  <p className="mt-1.5 leading-relaxed text-zinc-300">
                    {postReport.attendanceSummary}
                  </p>
                  <ul className="mt-3 space-y-1 text-zinc-300">
                    {postReport.executionHighlights.map((h, i) => (
                      <li key={i}>• {h}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="font-bold text-[#F59E0B]">مراجعة الطوارئ والميزانية</h4>
                  <ul className="mt-1.5 space-y-1 text-zinc-300">
                    {postReport.incidentsReview.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-zinc-300">{postReport.budgetSnapshot}</p>
                </div>
              </div>
              <div className="rounded-xl border border-[#3B82F6]/35 bg-[#0B0B0F] p-4">
                <h4 className="font-bold text-[#93C5FD]">توصيات التحسين للإيفنت القادم</h4>
                <ol className="mt-2 space-y-1.5 text-zinc-200">
                  {postReport.nextEventImprovements.map((imp, i) => (
                    <li key={i}>
                      <span className="num-ltr ml-1.5 font-bold text-[#FF4D94]">{i + 1}.</span>
                      {imp}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
