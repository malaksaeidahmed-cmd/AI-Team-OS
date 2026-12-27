import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  Archive,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  CheckSquare,
  Clock,
  Coffee,
  Eye,
  KeyRound,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Ticket,
  Trash2,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  type AttendeeTicket,
  type DepartmentId,
  type EventChecklistItem,
  type EventHospitalityItem,
  type EventIncidentLog,
  type EventPhase,
  type EventRunOfShowItem,
  type EventZoneAssignment,
} from '../../types/team';
import { parseBulkAttendeesInput } from '../../utils/eventTicketLogic';
import { buildWhatsAppEscalationUrl, isTaskOverdue } from '../../utils/taskLogic';
import { PortraitTicketCard } from './PortraitTicketCard';
import { QRCheckInScanner } from './QRCheckInScanner';

const PHASE_META: Record<EventPhase, { labelAr: string; timeHintAr: string }> = {
  pre_event: { labelAr: 'قبل وصول المتدربين', timeHintAr: 'تجهيز القاعة والتقنيات' },
  doors_open: { labelAr: 'فتح القاعة والاستقبال', timeHintAr: 'تسجيل الحضور والـ QR' },
  live_session: { labelAr: 'أثناء المحاضرة والورشة', timeHintAr: 'التصوير والتوثيق المباشر' },
  wrap_up: { labelAr: 'ختام اليوم التدريبي', timeHintAr: 'التقييم والتاسك العملي' },
};

const PHASES: EventPhase[] = ['pre_event', 'doors_open', 'live_session', 'wrap_up'];

const TICKET_CATEGORIES = ['متدرب', 'VIP', 'ضيف', 'متحدث', 'شريك'];

type EventTab = 'operations' | 'team_attendance' | 'tickets' | 'scanner' | 'incidents_report';

export const EventDayMode: React.FC = () => {
  const {
    db,
    currentUser,
    createEvent,
    setActiveEvent,
    updateEvent,
    deleteEvent,
    toggleTeamEventAttendanceAction,
    issueAttendeeTicket,
    issueBulkAttendeeTickets,
    deleteAttendeeTicket,
    toggleEventChecklistItem,
    addEventChecklistItem,
    resetEventChecklist,
    updateRunOfShowStatus,
    addRunOfShowItem,
    updateZoneStatus,
    addHospitalityItem,
    updateHospitalityStatus,
    logEventIncident,
    resolveEventIncident,
    saveEventPostSummary,
    syncOfflineEventLogs,
  } = useTeamOS();

  const [activeTab, setActiveTab] = useState<EventTab>('operations');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [bannerMessage, setBannerMessage] = useState('');

  // Dynamic Event Builder Modal state
  const [showCreateEventModal, setShowCreateEventModal] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evVenue, setEvVenue] = useState('');
  const [evExpected, setEvExpected] = useState(50);
  const [evBrief, setEvBrief] = useState('');
  const [aiStructuring, setAiStructuring] = useState(false);
  const [aiStructureError, setAiStructureError] = useState('');
  const [aiStructureNeedsKey, setAiStructureNeedsKey] = useState(false);
  const [draftRunOfShow, setDraftRunOfShow] = useState<EventRunOfShowItem[]>([]);
  const [draftChecklist, setDraftChecklist] = useState<EventChecklistItem[]>([]);
  const [draftZones, setDraftZones] = useState<EventZoneAssignment[]>([]);

  // Delete Event Confirmation Modal
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);

  // Operations Tab states
  const [phaseFilter, setPhaseFilter] = useState<EventPhase | 'all'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPhase, setNewPhase] = useState<EventPhase>('pre_event');
  const [newDept, setNewDept] = useState<DepartmentId>('logistics_events');
  const [newOwner, setNewOwner] = useState(currentUser?.fullName || '');
  const [newCritical, setNewCritical] = useState(true);

  const [showAddSlot, setShowAddSlot] = useState(false);
  const [slotTime, setSlotTime] = useState('14:00');
  const [slotEnd, setSlotEnd] = useState('14:45');
  const [slotTitle, setSlotTitle] = useState('');
  const [slotOwner, setSlotOwner] = useState(currentUser?.fullName || '');
  const [slotZone, setSlotZone] = useState('القاعة الرئيسية');

  const [hospItem, setHospItem] = useState('');
  const [hospVendor, setHospVendor] = useState('');
  const [hospBudget, setHospBudget] = useState(500);

  // Team Attendance Tab state
  const [staffCodeInput, setStaffCodeInput] = useState('');
  const [staffFeedback, setStaffFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Attendee Tickets Tab state
  const [ticketIssueMode, setTicketIssueMode] = useState<'single' | 'bulk'>('single');
  const [tFullName, setTFullName] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tCategory, setTCategory] = useState('متدرب');
  const [tNotes, setTNotes] = useState('');
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkDefaultCategory, setBulkDefaultCategory] = useState('متدرب');
  const [ticketFeedback, setTicketFeedback] = useState<{
    ok: boolean;
    text: string;
    ticket?: AttendeeTicket;
  } | null>(null);
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<'all' | 'issued' | 'checked_in'>(
    'all'
  );
  const [previewTicket, setPreviewTicket] = useState<AttendeeTicket | null>(null);

  // Incident & Post-Event AI Report states
  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<EventIncidentLog['severity']>('medium');
  const [incZone, setIncZone] = useState('القاعة الرئيسية');
  const [incNotes, setIncNotes] = useState('');
  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});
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

  const events = db.events || [];
  const activeEvent = useMemo(() => {
    if (events.length === 0) return null;
    if (db.activeEventId) {
      const matched = events.find((e) => e.id === db.activeEventId);
      if (matched) return matched;
    }
    return events[0];
  }, [events, db.activeEventId]);

  const activeEventTickets = useMemo(() => {
    if (!activeEvent) return [];
    return (db.tickets || []).filter((t) => t.eventId === activeEvent.id);
  }, [db.tickets, activeEvent]);

  const filteredTickets = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return activeEventTickets.filter((t) => {
      if (ticketStatusFilter !== 'all' && t.status !== ticketStatusFilter) return false;
      if (!q) return true;
      return (
        t.fullName.toLowerCase().includes(q) ||
        t.serialNumber.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [activeEventTickets, ticketSearch, ticketStatusFilter]);

  const bulkParsedPreview = useMemo(
    () => parseBulkAttendeesInput(bulkRawText, bulkDefaultCategory),
    [bulkRawText, bulkDefaultCategory]
  );

  const items = activeEvent?.checklist || [];
  const runOfShow = activeEvent?.runOfShow || [];
  const zones = activeEvent?.zones || [];
  const hospitality = activeEvent?.hospitality || [];
  const incidents = activeEvent?.incidents || [];
  const teamAttendance = activeEvent?.teamAttendance || [];
  const postReport = activeEvent?.postSummary || null;

  const completedCount = items.filter((i) => i.checked).length;
  const progressPercent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
  const checkedInTicketsCount = activeEventTickets.filter((t) => t.status === 'checked_in').length;
  const openIncidentsCount = incidents.filter((i) => i.status !== 'resolved').length;
  const presentTeamCount = teamAttendance.filter((r) => !r.checkedOutAt).length;

  const unsyncedCount = useMemo(() => {
    const attPending = (activeEvent?.attendanceLogs || []).filter(
      (a) => a.recordedOffline && !a.syncedAt
    ).length;
    const incPending = incidents.filter((i) => i.recordedOffline).length;
    return attPending + incPending;
  }, [activeEvent?.attendanceLogs, incidents]);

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
    const est = hospitality.reduce((acc, h) => acc + h.estimatedCost, 0);
    const act = hospitality.reduce((acc, h) => acc + (h.actualCost ?? 0), 0);
    return { est, act };
  }, [hospitality]);

  const activeTeamUsers = useMemo(
    () => db.users.filter((u) => u.status === 'active'),
    [db.users]
  );

  // Handlers
  const handleSyncOffline = () => {
    const count = syncOfflineEventLogs();
    setBannerMessage(
      count > 0
        ? `تمت مزامنة ${count} سجل ميداني مع قاعدة البيانات السحابية بنجاح.`
        : 'جميع السجلات الميدانية متزامنة بالفعل.'
    );
  };

  const resetEventBuilderModal = () => {
    setEvTitle('');
    setEvDate(new Date().toISOString().slice(0, 10));
    setEvVenue('');
    setEvExpected(50);
    setEvBrief('');
    setDraftRunOfShow([]);
    setDraftChecklist([]);
    setDraftZones([]);
    setAiStructureError('');
    setAiStructureNeedsKey(false);
  };

  const handleStructureWithAI = async () => {
    if (!evTitle.trim()) {
      setAiStructureError('يرجى إدخال اسم الإيفنت أولاً قبل التوليد بالذكاء الاصطناعي.');
      return;
    }
    setAiStructuring(true);
    setAiStructureError('');
    setAiStructureNeedsKey(false);
    try {
      const result = await aiService.structureEventWithAI({
        title: evTitle,
        eventDate: evDate,
        venueName: evVenue || 'القاعة الرئيسية',
        expectedAttendees: Number(evExpected) || 50,
        brief: evBrief,
      });
      setDraftRunOfShow(result.runOfShow);
      setDraftChecklist(result.checklist);
      setDraftZones(result.zones);
    } catch (err) {
      setAiStructureNeedsKey(isApiKeyConfigError(err));
      setAiStructureError(
        err instanceof Error ? err.message : 'تعذر هيكلة الإيفنت بالذكاء الاصطناعي حالياً.'
      );
    } finally {
      setAiStructuring(false);
    }
  };

  const handleCreateEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    const created = createEvent({
      title: evTitle,
      eventDate: evDate,
      venueName: evVenue || 'القاعة الرئيسية',
      expectedAttendees: Number(evExpected) || 50,
      brief: evBrief,
      runOfShow: draftRunOfShow,
      checklist: draftChecklist,
      zones: draftZones,
    });
    if (created) {
      setShowCreateEventModal(false);
      resetEventBuilderModal();
      setBannerMessage(`تم إنشاء الإيفنت "${created.title}" وتفعيله بنجاح.`);
      setActiveTab('operations');
    }
  };

  const handleConfirmDeleteEvent = () => {
    if (!confirmDeleteEventId) return;
    const target = events.find((e) => e.id === confirmDeleteEventId);
    deleteEvent(confirmDeleteEventId);
    setConfirmDeleteEventId(null);
    if (target) {
      setBannerMessage(`تم حذف الإيفنت "${target.title}" وتذاكره المرتبطة بنجاح.`);
    }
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

  const handleStaffCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || !staffCodeInput.trim()) return;
    const clean = staffCodeInput.trim().toLowerCase();
    const matched = activeTeamUsers.find(
      (u) =>
        u.internCode?.toLowerCase() === clean ||
        u.username.toLowerCase() === clean
    );
    if (!matched) {
      setStaffFeedback({
        ok: false,
        text: `لم يتم العثور على عضو فريق بالكود أو اسم المستخدم (${staffCodeInput.trim()}).`,
      });
      return;
    }
    const res = toggleTeamEventAttendanceAction(activeEvent.id, matched.id, 'auto');
    if (res.ok) {
      setStaffFeedback({
        ok: true,
        text:
          res.action === 'checked_in'
            ? `تم تسجيل حضور "${matched.fullName}" في فريق التشغيل الآن.`
            : `تم تسجيل انصراف "${matched.fullName}" بنجاح.`,
      });
      setStaffCodeInput('');
    } else {
      setStaffFeedback({ ok: false, text: res.error || 'تعذر تسجيل حضور العضو.' });
    }
  };

  const handleToggleTeamMember = (userId: string, fullName: string, mode: 'check_in' | 'check_out' | 'auto') => {
    if (!activeEvent) return;
    const res = toggleTeamEventAttendanceAction(activeEvent.id, userId, mode);
    if (res.ok) {
      setStaffFeedback({
        ok: true,
        text:
          res.action === 'checked_in'
            ? `تم تسجيل حضور "${fullName}" بنجاح.`
            : `تم تسجيل انصراف "${fullName}" بنجاح.`,
      });
    }
  };

  const handleIssueSingleTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || !tFullName.trim()) return;
    const res = issueAttendeeTicket(activeEvent.id, {
      fullName: tFullName,
      phone: tPhone,
      email: tEmail,
      category: tCategory,
      notes: tNotes,
    });
    if (res.ok && res.ticket) {
      setTicketFeedback({
        ok: true,
        text: `تم إصدار التذكرة ${res.ticket.serialNumber} باسم "${res.ticket.fullName}" بنجاح.`,
        ticket: res.ticket,
      });
      setTFullName('');
      setTPhone('');
      setTEmail('');
      setTNotes('');
    } else {
      setTicketFeedback({ ok: false, text: res.error || 'تعذر إصدار التذكرة.' });
    }
  };

  const handleIssueBulkTickets = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || bulkParsedPreview.length === 0) return;
    const res = issueBulkAttendeeTickets(activeEvent.id, bulkParsedPreview);
    if (res.ok) {
      setTicketFeedback({
        ok: true,
        text: `تم إصدار ${res.createdCount} تذكرة جماعية بأرقام تسلسلية فريدة بنجاح.`,
      });
      setBulkRawText('');
    } else {
      setTicketFeedback({ ok: false, text: res.error || 'تعذر الإصدار الجماعي للتذاكر.' });
    }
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
    if (!activeEvent) return;
    setSummaryError('');
    setSummaryNeedsKey(false);
    setSummaryLoading(true);
    try {
      const report = await aiService.generatePostEventSummary({
        batchName: activeEvent.title || db.settings.diplomaBatchName,
        eventOps: {
          ...db.eventOps,
          eventId: activeEvent.id,
          eventTitle: activeEvent.title,
          eventDate: activeEvent.eventDate,
          venueName: activeEvent.venueName,
          runOfShow: activeEvent.runOfShow,
          zones: activeEvent.zones,
          hospitality: activeEvent.hospitality,
          incidents: activeEvent.incidents,
          attendanceLogs: activeEventTickets
            .filter((t) => t.status === 'checked_in')
            .map((t) => ({
              id: t.id,
              eventId: t.eventId,
              qrCode: t.serialNumber,
              attendeeName: t.fullName,
              attendeeRole: 'trainee' as const,
              checkedInAt: t.checkedInAt || t.createdAt,
              recordedOffline: false,
              checkedInBy: t.checkedInBy || 'فريق الاستقبال',
            })),
        },
        checklist: activeEvent.checklist,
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

  return (
    <div className="space-y-6">
      {/* Header + Dynamic Event Selector */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FF4D94]">
            <CalendarCheck2 className="h-4 w-4" />
            <span>غرفة عمليات الفعاليات والتذاكر الذكية</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            تشغيل الفعاليات (Event Operations 2.0)
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            إنشاء وهيكلة الفعاليات بالذكاء الاصطناعي، حضور الفريق منفصلاً عن تذاكر الضيوف (9×15 سم)، والتحقق الميداني بالـ QR على خطوتين.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Online / Offline Sync Pill */}
          <div className="flex items-center gap-2 rounded-xl border border-[#23232F] bg-[#121218] px-3 py-2 text-xs">
            {isOnline ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#22C55E]">
                <Wifi className="h-3.5 w-3.5" />
                <span>متصل</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#F59E0B]">
                <WifiOff className="h-3.5 w-3.5" />
                <span>محلي</span>
              </span>
            )}
            {unsyncedCount > 0 && (
              <>
                <span className="text-zinc-600">|</span>
                <button
                  type="button"
                  onClick={handleSyncOffline}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF4D94]"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>مزامنة ({unsyncedCount})</span>
                </button>
              </>
            )}
          </div>

          {isManager && (
            <button
              type="button"
              onClick={() => {
                resetEventBuilderModal();
                setShowCreateEventModal(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#E11D84]/20 hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>إنشاء إيفنت جديد</span>
            </button>
          )}
        </div>
      </div>

      {bannerMessage && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#22C55E]/40 bg-[#0D1E14] px-4 py-2.5 text-xs text-[#86EFAC]">
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage('')}
            className="text-zinc-400 hover:text-white"
            aria-label="إغلاق التنبيه"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Event Switcher Bar */}
      {events.length > 0 && activeEvent && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#23232F] bg-[#121218] p-3.5 sm:p-4">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <label htmlFor="active-event-select" className="text-xs font-bold text-zinc-400">
              الإيفنت النشط:
            </label>
            <select
              id="active-event-select"
              value={activeEvent.id}
              onChange={(e) => setActiveEvent(e.target.value)}
              className="min-h-[38px] max-w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-bold text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:min-w-[260px]"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.eventDate}) —{' '}
                  {ev.status === 'live' ? 'مباشر' : ev.status === 'archived' ? 'مؤرشف' : 'قادم'}
                </option>
              ))}
            </select>

            <span className="inline-flex items-center gap-1 rounded-md border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1 text-[11px] text-zinc-300">
              <MapPin className="h-3 w-3 text-[#FF4D94]" />
              <span>{activeEvent.venueName}</span>
            </span>
            <span className="num-ltr inline-flex items-center gap-1 rounded-md border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1 text-[11px] text-zinc-300">
              <Calendar className="h-3 w-3 text-[#FF4D94]" />
              <span>{activeEvent.eventDate}</span>
            </span>
          </div>

          {isManager && (
            <div className="flex items-center gap-2">
              <select
                aria-label="حالة الإيفنت"
                value={activeEvent.status}
                onChange={(e) =>
                  updateEvent(activeEvent.id, {
                    status: e.target.value as 'upcoming' | 'live' | 'archived',
                  })
                }
                className="min-h-[34px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-[11px] font-bold text-zinc-200"
              >
                <option value="upcoming">قادم</option>
                <option value="live">مباشر الآن</option>
                <option value="archived">مؤرشف</option>
              </select>

              <button
                type="button"
                onClick={() => setConfirmDeleteEventId(activeEvent.id)}
                title="حذف الإيفنت"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#EF4444]/35 bg-[#1A0E10] px-2.5 text-[11px] font-bold text-[#FCA5A5] hover:border-[#EF4444]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">حذف الإيفنت</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Clean Empty State when 0 Events Exist */}
      {!activeEvent ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#23232F] bg-[#121218] px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#23232F] bg-[#0B0B0F] text-[#FF4D94]">
            <CalendarCheck2 className="h-7 w-7" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-[#F4F4F5]">
            لا توجد فعاليات أو إيفنتات مضافة بعد
          </h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
            ابدأ بإنشاء أول إيفنت أو ورشة أوفلاين لتفعيل الجدول الزمني، حضور الفريق المنفصل، وإصدار تذاكر الدخول الرقمية (9×15 سم) مع التحقق الفوري بالـ QR.
          </p>
          {isManager ? (
            <button
              type="button"
              onClick={() => {
                resetEventBuilderModal();
                setShowCreateEventModal(true);
              }}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-extrabold text-white shadow-lg shadow-[#E11D84]/20"
            >
              <Plus className="h-4 w-4" />
              <span>إنشاء إيفنت جديد</span>
            </button>
          ) : (
            <p className="mt-4 text-[11px] text-zinc-500">
              بمجرد قيام المدير أو قائد الفريق بإنشاء الإيفنت، سيظهر هنا تلقائياً.
            </p>
          )}
        </section>
      ) : (
        <>
          {/* Live Readiness Metrics Strip */}
          <section className="rounded-2xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-[11px] text-zinc-400">جاهزية التشغيل</p>
                  <p className="mt-0.5 text-xl font-extrabold text-[#F4F4F5] sm:text-2xl">
                    <span className="num-ltr inline-block">
                      {progressPercent}%{' '}
                      <span className="text-xs font-normal text-zinc-400">
                        ({completedCount}/{items.length})
                      </span>
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">حضور الفريق (حاضر الآن)</p>
                  <p className="mt-0.5 text-xl font-extrabold text-[#3B82F6] sm:text-2xl">
                    <span className="num-ltr inline-block">
                      {presentTeamCount}
                      <span className="text-xs font-normal text-zinc-400">
                        /{activeTeamUsers.length}
                      </span>
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">حضور المتدربين (التذاكر)</p>
                  <p className="mt-0.5 text-xl font-extrabold text-[#22C55E] sm:text-2xl">
                    <span className="num-ltr inline-block">
                      {checkedInTicketsCount}
                      <span className="text-xs font-normal text-zinc-400">
                        /{activeEventTickets.length}
                      </span>
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">بلاغات طارئة مفتوحة</p>
                  <p className="mt-0.5 text-xl font-extrabold text-[#F59E0B] sm:text-2xl">
                    <span className="num-ltr inline-block">{openIncidentsCount}</span>
                  </p>
                </div>
              </div>

              <div className="w-full sm:w-48">
                <div className="mb-1 flex justify-between text-[10px] text-zinc-400">
                  <span>نسبة الإنجاز</span>
                  <span className="num-ltr font-bold text-[#FF4D94]">{progressPercent}%</span>
                </div>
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

          {/* 5 Operational Tabs */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[#23232F] bg-[#121218] p-1.5">
            {(
              [
                { id: 'operations', label: 'التشغيل والجدول', icon: Clock },
                {
                  id: 'team_attendance',
                  label: `حضور الفريق (${presentTeamCount})`,
                  icon: Users,
                },
                {
                  id: 'tickets',
                  label: `التذاكر والمتدربين (${activeEventTickets.length})`,
                  icon: Ticket,
                },
                { id: 'scanner', label: 'تسجيل الحضور بالمسح', icon: QrCode },
                {
                  id: 'incidents_report',
                  label: `الطوارئ والتقرير AI (${openIncidentsCount})`,
                  icon: ShieldAlert,
                },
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

          {/* TAB 1: Operations, Run-of-Show, Checklist, Zones & Hospitality */}
          {activeTab === 'operations' && (
            <div className="space-y-6">
              {/* Minute-by-Minute Run of Show */}
              <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-3.5">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                      الجدول الزمني المباشر (Run-of-Show)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      متابعة فقرات الإيفنت دقيقة بدقيقة لتوحيد توقيت القاعة والتصوير والاستقبال.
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
                  {runOfShow.length === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-500">
                      لا توجد فقرات زمنية مضافة بعد. اضغط «إضافة فقرة زمنية» لبناء الجدول.
                    </p>
                  ) : (
                    runOfShow.map((slot) => (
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
                    ))
                  )}
                </div>
              </section>

              {/* Checklist + Escalations */}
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
                      {isManager && items.length > 0 && (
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
                    {filteredItems.length === 0 ? (
                      <div className="rounded-xl border border-[#23232F] bg-[#121218] py-10 text-center text-xs text-zinc-500">
                        لا توجد خطوات تحقق مسجلة في هذه المرحلة بعد.
                      </div>
                    ) : (
                      filteredItems.map((item) => {
                        const waUrl = buildWhatsAppEscalationUrl(
                          item.ownerPhone,
                          `تذكير عاجل من غرفة عمليات TEAM OS: يرجى تأكيد إنجاز "${item.title}" الآن.`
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
                      })
                    )}
                  </div>
                </section>

                {/* Rapid Escalations Sidebar */}
                <aside className="min-w-0 xl:col-span-4">
                  <section className="rounded-xl border border-[#EF4444]/35 bg-[#121218] p-5">
                    <div className="flex items-center gap-2 border-b border-[#23232F] pb-3">
                      <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
                      <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                        تصعيد المهام المتأخرة ({escalationTasks.length})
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
                                  لا يوجد رقم هاتف مسجل للعضو.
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

              {/* Zones & Hospitality Grid */}
              <div className="grid gap-6 lg:grid-cols-12">
                <section className="space-y-3 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-6">
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F4F4F5]">
                    <MapPin className="h-4 w-4 text-[#FF4D94]" />
                    <span>المناطق التشغيلية والمعدات ({zones.length})</span>
                  </h3>
                  {zones.length === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-500">
                      لا توجد مناطق تشغيلية مضافة لهذا الإيفنت.
                    </p>
                  ) : (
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
                            {z.equipmentNotes || 'تجهيز المعدات الأساسية'} · الفريق المطلوب:{' '}
                            <span className="num-ltr font-bold text-[#FF4D94]">
                              {z.headcountNeeded}
                            </span>
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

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
                    {hospitality.length === 0 ? (
                      <p className="py-6 text-center text-xs text-zinc-500">
                        لم يتم تسجيل بنود ضيافة أو مشتريات بعد.
                      </p>
                    ) : (
                      hospitality.map((h) => (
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
                      ))
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: Separate Team Attendance (Internal Staff & Interns Check-In / Check-Out) */}
          {activeTab === 'team_attendance' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-4">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#FF4D94]" />
                  <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                    تسجيل حضور/انصراف الفريق السريع
                  </h3>
                </div>
                <p className="text-xs leading-relaxed text-zinc-400">
                  سجل خاص بفريق العمل والمتدربين الداخليين فقط (منفصل تماماً عن تذاكر الضيوف). أدخل كود الهوية الرقمية أو اسم المستخدم لتبديل حالة الدخول والانصراف.
                </p>

                <form onSubmit={handleStaffCodeSubmit} className="space-y-3 text-xs">
                  <div>
                    <label htmlFor="staff-id-input" className="block text-zinc-300">
                      كود الهوية الرقمية أو اسم المستخدم
                    </label>
                    <input
                      id="staff-id-input"
                      type="text"
                      dir="ltr"
                      value={staffCodeInput}
                      onChange={(e) => setStaffCodeInput(e.target.value)}
                      placeholder="IS-OS-2601 or username"
                      className="num-ltr mt-1 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[42px] w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-extrabold text-white"
                  >
                    تسجيل دخول / انصراف العضو
                  </button>
                </form>

                {staffFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl border p-3 text-xs font-semibold ${
                      staffFeedback.ok
                        ? 'border-[#22C55E]/40 bg-[#0D1E14] text-[#86EFAC]'
                        : 'border-[#F59E0B]/45 bg-[#1A140A] text-[#FCD34D]'
                    }`}
                  >
                    {staffFeedback.text}
                  </div>
                )}

                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">حاضرون في الموقع الآن:</span>
                    <span className="num-ltr font-extrabold text-[#22C55E]">
                      {presentTeamCount}
                    </span>
                  </div>
                  <div className="mt-1.5 flex justify-between">
                    <span className="text-zinc-400">تم تسجيل انصرافهم:</span>
                    <span className="num-ltr font-bold text-zinc-300">
                      {teamAttendance.filter((r) => Boolean(r.checkedOutAt)).length}
                    </span>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232F] pb-3">
                  <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                    قائمة أعضاء الفريق والحضور الميداني ({activeTeamUsers.length})
                  </h3>
                </div>

                {activeTeamUsers.length === 0 ? (
                  <p className="py-10 text-center text-xs text-zinc-500">
                    لا توجد حسابات نشطة في الفريق حالياً.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#23232F]">
                    {activeTeamUsers.map((member) => {
                      const rec = teamAttendance.find((r) => r.userId === member.id);
                      const isPresent = Boolean(rec && !rec.checkedOutAt);
                      const hasCheckedOut = Boolean(rec && rec.checkedOutAt);
                      return (
                        <div
                          key={member.id}
                          className="flex flex-col justify-between gap-3 py-3.5 text-xs sm:flex-row sm:items-center"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-bold text-[#F4F4F5]">{member.fullName}</p>
                              {member.internCode && (
                                <span className="num-ltr rounded bg-[#0B0B0F] px-2 py-0.5 text-[10px] font-bold text-[#FF4D94]">
                                  {member.internCode}
                                </span>
                              )}
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                  isPresent
                                    ? 'bg-[#22C55E]/15 text-[#86EFAC]'
                                    : hasCheckedOut
                                    ? 'bg-zinc-700/40 text-zinc-300'
                                    : 'bg-[#23232F] text-zinc-500'
                                }`}
                              >
                                {isPresent
                                  ? 'حاضر الآن'
                                  : hasCheckedOut
                                  ? 'تم الانصراف'
                                  : 'لم يسجل بعد'}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-zinc-400">
                              {member.roleTitle}
                              {member.department ? ` · ${DEPARTMENTS[member.department].shortAr}` : ''}
                              {rec?.checkedInAt && (
                                <>
                                  {' · دخول: '}
                                  <span className="num-ltr text-[#86EFAC]">
                                    {new Date(rec.checkedInAt).toLocaleTimeString('en-GB', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </>
                              )}
                              {rec?.checkedOutAt && (
                                <>
                                  {' · انصراف: '}
                                  <span className="num-ltr text-zinc-300">
                                    {new Date(rec.checkedOutAt).toLocaleTimeString('en-GB', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            {!isPresent ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleTeamMember(member.id, member.fullName, 'check_in')
                                }
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/15 px-3 text-xs font-bold text-[#86EFAC] hover:bg-[#22C55E]/25"
                              >
                                <LogIn className="h-3.5 w-3.5" />
                                <span>تسجيل دخول</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleTeamMember(member.id, member.fullName, 'check_out')
                                }
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 text-xs font-bold text-[#FCD34D] hover:bg-[#F59E0B]/25"
                              >
                                <LogOut className="h-3.5 w-3.5" />
                                <span>تسجيل انصراف</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: Attendee Tickets & CRM Portal (Single + Bulk + Portrait 9x15 ID Cards) */}
          {activeTab === 'tickets' && (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Issue Ticket Panel */}
              <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Ticket className="h-4 w-4 text-[#FF4D94]" />
                    <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                      إصدار تذاكر المتدربين والضيوف
                    </h3>
                  </div>
                </div>

                {/* Single vs Bulk Mode Switcher */}
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#23232F] bg-[#0B0B0F] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setTicketIssueMode('single')}
                    className={`min-h-[34px] rounded-md font-bold ${
                      ticketIssueMode === 'single'
                        ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    تذكرة فردية
                  </button>
                  <button
                    type="button"
                    onClick={() => setTicketIssueMode('bulk')}
                    className={`min-h-[34px] rounded-md font-bold ${
                      ticketIssueMode === 'bulk'
                        ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    إصدار جماعي (CSV)
                  </button>
                </div>

                {ticketIssueMode === 'single' ? (
                  <form onSubmit={handleIssueSingleTicket} className="space-y-3 text-xs">
                    <div>
                      <label className="block text-zinc-300">الاسم الكامل *</label>
                      <input
                        type="text"
                        required
                        value={tFullName}
                        onChange={(e) => setTFullName(e.target.value)}
                        placeholder="مثال: أحمد محمود حسن"
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-zinc-300">رقم الهاتف (للـ CRM فقط)</label>
                        <input
                          type="tel"
                          dir="ltr"
                          value={tPhone}
                          onChange={(e) => setTPhone(e.target.value)}
                          placeholder="010xxxxxxxx"
                          className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                        />
                      </div>
                      <div>
                        <label className="block text-zinc-300">الفئة</label>
                        <select
                          value={tCategory}
                          onChange={(e) => setTCategory(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                        >
                          {TICKET_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-zinc-300">البريد الإلكتروني (للـ CRM فقط)</label>
                      <input
                        type="email"
                        dir="ltr"
                        value={tEmail}
                        onChange={(e) => setTEmail(e.target.value)}
                        placeholder="attendee@example.com"
                        className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-300">ملاحظات إدارية</label>
                      <input
                        type="text"
                        value={tNotes}
                        onChange={(e) => setTNotes(e.target.value)}
                        placeholder="مثال: حجز مبكر / صف أول"
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                      />
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      ملاحظة الخصوصية: يتم حفظ الهاتف والبريد في النظام للتحقق، ولا يُطبعان أبداً على بطاقة الدخول (9×15 سم).
                    </p>
                    <button
                      type="submit"
                      className="min-h-[42px] w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-extrabold text-white"
                    >
                      إصدار التذكرة وتوليد الـ QR
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleIssueBulkTickets} className="space-y-3 text-xs">
                    <div>
                      <label className="block text-zinc-300">الفئة الافتراضية</label>
                      <select
                        value={bulkDefaultCategory}
                        onChange={(e) => setBulkDefaultCategory(e.target.value)}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                      >
                        {TICKET_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-zinc-300">
                        قائمة الحضور (سطر لكل شخص: الاسم، الهاتف، البريد، الفئة)
                      </label>
                      <textarea
                        rows={6}
                        value={bulkRawText}
                        onChange={(e) => setBulkRawText(e.target.value)}
                        placeholder={'أحمد علي, 01012345678, ahmed@mail.com, متدرب\nسلمى حسن, 01122334455, salma@mail.com, VIP'}
                        className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      />
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      عدد السجلات الجاهزة للإصدار:{' '}
                      <strong className="num-ltr text-[#FF4D94]">{bulkParsedPreview.length}</strong>
                    </p>
                    <button
                      type="submit"
                      disabled={bulkParsedPreview.length === 0}
                      className="min-h-[42px] w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-extrabold text-white disabled:opacity-50"
                    >
                      إصدار {bulkParsedPreview.length} تذكرة دفعة واحدة
                    </button>
                  </form>
                )}

                {ticketFeedback && (
                  <div
                    role="status"
                    className={`space-y-2 rounded-xl border p-3 text-xs font-semibold ${
                      ticketFeedback.ok
                        ? 'border-[#22C55E]/40 bg-[#0D1E14] text-[#86EFAC]'
                        : 'border-[#EF4444]/40 bg-[#1A0E10] text-[#FCA5A5]'
                    }`}
                  >
                    <p>{ticketFeedback.text}</p>
                    {ticketFeedback.ticket && (
                      <button
                        type="button"
                        onClick={() => setPreviewTicket(ticketFeedback.ticket!)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#22C55E] px-3 text-[11px] font-extrabold text-[#0B0B0F]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>معاينة وتحميل التذكرة الآن</span>
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* Tickets CRM Directory */}
              <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-3.5">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                      سجل التذاكر وقاعدة بيانات الحضور ({activeEventTickets.length})
                    </h3>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      تم الحضور: <strong className="num-ltr text-[#22C55E]">{checkedInTicketsCount}</strong> · بانتظار الدخول:{' '}
                      <strong className="num-ltr text-zinc-200">
                        {activeEventTickets.length - checkedInTicketsCount}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        value={ticketSearch}
                        onChange={(e) => setTicketSearch(e.target.value)}
                        placeholder="بحث بالاسم أو الرقم التسلسلي..."
                        className="min-h-[36px] w-48 rounded-lg border border-[#23232F] bg-[#0B0B0F] pr-8 pl-3 text-xs text-[#F4F4F5] sm:w-56"
                      />
                    </div>
                    <select
                      aria-label="تصفية حالة التذاكر"
                      value={ticketStatusFilter}
                      onChange={(e) =>
                        setTicketStatusFilter(e.target.value as 'all' | 'issued' | 'checked_in')
                      }
                      className="min-h-[36px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-zinc-200"
                    >
                      <option value="all">كل الحالات</option>
                      <option value="issued">لم يحضر بعد</option>
                      <option value="checked_in">تم تأكيد حضوره</option>
                    </select>
                  </div>
                </div>

                {filteredTickets.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-500">
                    <Ticket className="mx-auto h-8 w-8 text-zinc-600" />
                    <p className="mt-2 font-semibold text-zinc-300">
                      {activeEventTickets.length === 0
                        ? 'لم يتم إصدار أي تذاكر لهذا الإيفنت بعد'
                        : 'لا توجد نتائج مطابقة للبحث'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredTickets.map((ticket) => (
                      <div
                        key={ticket.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-[#F4F4F5]">{ticket.fullName}</p>
                            <span className="num-ltr rounded border border-[#FF4D94]/30 bg-[#121218] px-2 py-0.5 text-[10px] font-extrabold text-[#FF4D94]">
                              {ticket.serialNumber}
                            </span>
                            <span className="rounded bg-[#1A1A26] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                              {ticket.category}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                ticket.status === 'checked_in'
                                  ? 'bg-[#22C55E]/15 text-[#86EFAC]'
                                  : 'bg-[#3B82F6]/15 text-[#93C5FD]'
                              }`}
                            >
                              {ticket.status === 'checked_in' ? 'تم الحضور' : 'صادرة'}
                            </span>
                          </div>

                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                            {ticket.phone && <span className="num-ltr">{ticket.phone}</span>}
                            {ticket.email && <span className="num-ltr">{ticket.email}</span>}
                            {ticket.checkedInAt && (
                              <span className="text-[#86EFAC]">
                                تأكيد الساعة{' '}
                                <span className="num-ltr">
                                  {new Date(ticket.checkedInAt).toLocaleTimeString('en-GB', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewTicket(ticket)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#FF4D94]/40 bg-[#FF4D94]/10 px-3 text-xs font-bold text-[#FF4D94] hover:bg-[#FF4D94]/20"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span>عرض / تحميل التذكرة</span>
                          </button>
                          {isManager && (
                            <button
                              type="button"
                              onClick={() => deleteAttendeeTicket(ticket.id)}
                              title="حذف التذكرة"
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] text-zinc-400 hover:border-[#EF4444]/50 hover:text-[#FCA5A5]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: Live Camera + Serial Two-Step QR Verification Portal */}
          {activeTab === 'scanner' && (
            <QRCheckInScanner
              activeEventId={activeEvent.id}
              activeEventTitle={activeEvent.title}
            />
          )}

          {/* TAB 5: Live Incidents + Post-Event AI Executive Summary */}
          {activeTab === 'incidents_report' && (
            <div className="space-y-6">
              <div className="grid gap-6 lg:grid-cols-12">
                <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-5">
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F4F4F5]">
                    <AlertOctagon className="h-4 w-4 text-[#EF4444]" />
                    <span>تسجيل بلاغ طارئ أو عطل فني</span>
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    البلاغات «الحرجة» ترسل إشعاراً فورياً للمدير العام.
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
                        rows={2}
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
                      لا توجد بلاغات طارئة مسجلة لهذا الإيفنت.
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

              {/* Post-Event AI Summary Report */}
              <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                      التقرير الختامي الآلي ليوم الإيفنت (Post-Event AI Report)
                    </h3>
                    <p className="mt-1 text-xs text-zinc-400">
                      يجمع حضور التذاكر، التزام الجدول الزمني، الميزانية، وسجل الطوارئ في ملخص تنفيذي واحد.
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
                  <div className="py-10 text-center text-xs text-zinc-500">
                    <Sparkles className="mx-auto h-7 w-7 text-zinc-600" />
                    <p className="mt-2 font-semibold text-zinc-300">
                      لم يتم إصدار التقرير الختامي لهذا الإيفنت بعد
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                      <h4 className="font-bold text-[#FF4D94]">الملخص التنفيذي</h4>
                      <p className="mt-1.5 leading-relaxed text-zinc-200">
                        {postReport.headlineAr}
                      </p>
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
                        <h4 className="font-bold text-[#F59E0B]">الطوارئ والميزانية</h4>
                        <ul className="mt-1.5 space-y-1 text-zinc-300">
                          {postReport.incidentsReview.map((item, idx) => (
                            <li key={idx}>• {item}</li>
                          ))}
                        </ul>
                        <p className="mt-2 text-zinc-300">{postReport.budgetSnapshot}</p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#3B82F6]/35 bg-[#0B0B0F] p-4">
                      <h4 className="font-bold text-[#93C5FD]">توصيات الإيفنت القادم</h4>
                      <ol className="mt-2 space-y-1.5 text-zinc-200">
                        {postReport.nextEventImprovements.map((imp, i) => (
                          <li key={i}>
                            <span className="num-ltr ml-1.5 font-bold text-[#FF4D94]">
                              {i + 1}.
                            </span>
                            {imp}
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* CREATE EVENT MODAL (+ AI Event Structuring) */}
      {showCreateEventModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="إنشاء إيفنت جديد"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#23232F] bg-[#121218] p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <div>
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  إنشاء إيفنت جديد
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  أدخل بيانات الإيفنت ويمكنك توليد الجدول الزمني ومهام التحقق والمناطق بالذكاء الاصطناعي.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateEventModal(false)}
                aria-label="إغلاق"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateEventSubmit} className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-zinc-300">اسم الإيفنت *</label>
                  <input
                    type="text"
                    required
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="مثال: ورشة عمل إطلاق الدفعة الجديدة — القاهرة"
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-300">تاريخ الإيفنت *</label>
                  <input
                    type="date"
                    required
                    dir="ltr"
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-300">المكان / القاعة *</label>
                  <input
                    type="text"
                    required
                    value={evVenue}
                    onChange={(e) => setEvVenue(e.target.value)}
                    placeholder="مثال: قاعة المؤتمرات — مدينة نصر"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-300">العدد المتوقع للحضور</label>
                  <input
                    type="number"
                    dir="ltr"
                    min={1}
                    value={evExpected}
                    onChange={(e) => setEvExpected(Number(e.target.value))}
                    className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-zinc-300">
                    وصف ومخرجات الإيفنت (اختياري)
                  </label>
                  <textarea
                    rows={3}
                    value={evBrief}
                    onChange={(e) => setEvBrief(e.target.value)}
                    placeholder="اذكر المحاور، توقيت البداية والنهاية، وأي متطلبات تصوير أو ضيافة..."
                    className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs text-[#F4F4F5]"
                  />
                </div>
              </div>

              {/* AI Event Structuring Section */}
              <div className="rounded-xl border border-[#FF4D94]/30 bg-[#0B0B0F] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 font-bold text-[#FF4D94]">
                      <Sparkles className="h-4 w-4" />
                      <span>هيكلة الإيفنت بالذكاء الاصطناعي</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      يولّد جدولاً زمنياً (Run-of-Show) ومهام تحقق ومناطق تشغيلية قابلة للمراجعة قبل الحفظ.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={aiStructuring}
                    onClick={handleStructureWithAI}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#FF4D94]/50 bg-[#FF4D94]/15 px-3.5 text-xs font-extrabold text-[#FF4D94] hover:bg-[#FF4D94]/25 disabled:opacity-60"
                  >
                    {aiStructuring ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>جاري الهيكلة...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>توليد خطة الإيفنت AI</span>
                      </>
                    )}
                  </button>
                </div>

                {aiStructureError && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EF4444]/40 bg-[#1A0E10] p-3 text-xs text-[#FCA5A5]">
                    <span>{aiStructureError}</span>
                    {aiStructureNeedsKey && currentUser?.role === 'admin' && (
                      <Link
                        to="/admin/settings"
                        onClick={() => setShowCreateEventModal(false)}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-2.5 text-[11px] font-bold text-white"
                      >
                        <KeyRound className="h-3 w-3" />
                        <span>إعداد مفتاح Gemini</span>
                      </Link>
                    )}
                  </div>
                )}

                {(draftRunOfShow.length > 0 ||
                  draftChecklist.length > 0 ||
                  draftZones.length > 0) && (
                  <div className="mt-3 grid gap-2 rounded-lg border border-[#23232F] bg-[#121218] p-3 text-[11px] sm:grid-cols-3">
                    <div className="flex items-center gap-2 text-[#86EFAC]">
                      <Layers className="h-4 w-4 shrink-0" />
                      <span>
                        الجدول الزمني:{' '}
                        <strong className="num-ltr">{draftRunOfShow.length}</strong> فقرات
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[#93C5FD]">
                      <CheckSquare className="h-4 w-4 shrink-0" />
                      <span>
                        قائمة التحقق:{' '}
                        <strong className="num-ltr">{draftChecklist.length}</strong> مهام
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[#FCD34D]">
                      <MapPin className="h-4 w-4 shrink-0" />
                      <span>
                        المناطق التشغيلية:{' '}
                        <strong className="num-ltr">{draftZones.length}</strong> مناطق
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#23232F] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateEventModal(false)}
                  className="min-h-[40px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-4 font-semibold text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-extrabold text-white"
                >
                  إنشاء وتفعيل الإيفنت
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE EVENT CONFIRMATION MODAL */}
      {confirmDeleteEventId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف الإيفنت"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#EF4444]/40 bg-[#121218] p-5 shadow-2xl">
            <div className="flex items-center gap-2.5 text-[#FCA5A5]">
              <Archive className="h-5 w-5 text-[#EF4444]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                تأكيد حذف الإيفنت
              </h3>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">
              هل أنت متأكد من حذف هذا الإيفنت نهائياً؟ سيتم حذف جدول التشغيل، سجلات الحضور، وجميع التذاكر المرتبطة به. يمكنك اختيار «مؤرشف» من القائمة العلوية إذا أردت الاحتفاظ بالسجلات فقط.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteEventId(null)}
                className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-4 text-xs font-semibold text-zinc-300"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteEvent}
                className="min-h-[38px] rounded-lg bg-[#EF4444] px-4 text-xs font-extrabold text-white hover:bg-[#dc2626]"
              >
                تأكيد الحذف النهائي
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PORTRAIT 9cm x 15cm ID TICKET PREVIEW / DOWNLOAD / PRINT MODAL */}
      {previewTicket && (
        <PortraitTicketCard
          ticket={previewTicket}
          onClose={() => setPreviewTicket(null)}
        />
      )}
    </div>
  );
};
