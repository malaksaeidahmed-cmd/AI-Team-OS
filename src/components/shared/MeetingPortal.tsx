import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Hand,
  KeyRound,
  LayoutGrid,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  MonitorUp,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PhoneOff,
  Pin,
  PinOff,
  Plus,
  Radio,
  Save,
  Send,
  Sparkles,
  Trash2,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  type DepartmentId,
  type DraftTask,
  type MeetingRecord,
  type TaskPriority,
} from '../../types/team';
import {
  buildJitsiExternalUrl,
  buildMeetingPortalInviteUrl,
  buildMeetingWhatsAppInviteUrl,
  formatJitsiDisplayName,
  isUserInvitedToMeeting,
} from '../../utils/meetingLogic';

interface JitsiExternalAPIInstance {
  executeCommand: (command: string, ...args: unknown[]) => void;
  addListener: (event: string, listener: (...args: unknown[]) => void) => void;
  dispose: () => void;
}

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (
      domain: string,
      options: Record<string, unknown>
    ) => JitsiExternalAPIInstance;
  }
}

let jitsiScriptPromise: Promise<boolean> | null = null;

function loadJitsiExternalApiScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.JitsiMeetExternalAPI) return Promise.resolve(true);
  if (jitsiScriptPromise) return jitsiScriptPromise;

  jitsiScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://meet.jit.si/external_api.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.JitsiMeetExternalAPI)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://meet.jit.si/external_api.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.JitsiMeetExternalAPI));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return jitsiScriptPromise;
}

export const MeetingPortal: React.FC = () => {
  const { meetingId: routeMeetingId } = useParams<{ meetingId?: string }>();
  const navigate = useNavigate();
  const {
    db,
    currentUser,
    createMeeting,
    updateMeeting,
    pinMeetingToBanner,
    unpinAnnouncement,
    startInstantMeeting,
    joinMeetingAttendance,
    updateMeetingNotes,
    toggleMeetingLinkedTask,
    endMeeting,
    saveMeetingAISummary,
    markMeetingSummaryDispatched,
    deleteMeeting,
    dispatchDraftTasks,
  } = useTeamOS();

  const canManage = currentUser?.role === 'admin' || currentUser?.role === 'team_lead';
  const basePath = canManage ? '/admin/meet' : '/workspace/meet';

  // Active screen state
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    routeMeetingId || null
  );
  const [inCall, setInCall] = useState(false);
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [sideTab, setSideTab] = useState<'tasks' | 'notes' | 'attendance'>('tasks');

  // Jitsi API refs & local toggle states
  const jitsiMountRef = useRef<HTMLDivElement | null>(null);
  const jitsiApiRef = useRef<JitsiExternalAPIInstance | null>(null);
  const [jitsiState, setJitsiState] = useState<'idle' | 'loading' | 'ready' | 'fallback'>('idle');
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [tileView, setTileView] = useState(true);

  // Live notes editor state
  const [notesDraft, setNotesDraft] = useState('');
  const [notesSavedHint, setNotesSavedHint] = useState('');

  // Feedback toast
  const [toastMsg, setToastMsg] = useState('');

  // Schedule / Edit Meeting Modal
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [schedTime, setSchedTime] = useState('20:00');
  const [schedDept, setSchedDept] = useState<DepartmentId | 'all'>('all');
  const [schedProjectId, setSchedProjectId] = useState('');
  const [schedAgendaText, setSchedAgendaText] = useState('');
  const [schedInviteAll, setSchedInviteAll] = useState(true);
  const [schedInvitedIds, setSchedInvitedIds] = useState<string[]>([]);

  // Delete Meeting Confirmation Modal
  const [deleteConfirmMeeting, setDeleteConfirmMeeting] = useState<MeetingRecord | null>(null);

  // Instant Meeting Quick Prompt
  const [showInstantModal, setShowInstantModal] = useState(false);
  const [instantTitle, setInstantTitle] = useState('اجتماع تشغيلي فوري — TEAM OS');
  const [instantDept, setInstantDept] = useState<DepartmentId | 'all'>('all');

  // AI Post-Meeting Summary state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiNeedsKey, setAiNeedsKey] = useState(false);
  const [editableDrafts, setEditableDrafts] = useState<DraftTask[]>([]);
  const [dispatchSuccess, setDispatchSuccess] = useState('');

  useEffect(() => {
    if (routeMeetingId) {
      setSelectedMeetingId(routeMeetingId);
    }
  }, [routeMeetingId]);

  const meetings = useMemo(() => {
    const all = db.meetings || [];
    if (!currentUser) return [];
    return all.filter((m) => isUserInvitedToMeeting(m, currentUser));
  }, [db.meetings, currentUser]);

  const liveMeetings = useMemo(
    () => meetings.filter((m) => m.status === 'live'),
    [meetings]
  );
  const scheduledMeetings = useMemo(
    () =>
      meetings
        .filter((m) => m.status === 'scheduled')
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
    [meetings]
  );
  const archivedMeetings = useMemo(
    () =>
      meetings
        .filter((m) => m.status === 'ended')
        .sort((a, b) => (b.endedAt || b.createdAt).localeCompare(a.endedAt || a.createdAt)),
    [meetings]
  );

  const selectedMeeting: MeetingRecord | null = useMemo(
    () => (db.meetings || []).find((m) => m.id === selectedMeetingId) || null,
    [db.meetings, selectedMeetingId]
  );

  // Sync notes draft & editable drafts when selected meeting changes
  useEffect(() => {
    if (selectedMeeting) {
      setNotesDraft(selectedMeeting.liveNotes || '');
      if (selectedMeeting.aiSummary?.draftTasks) {
        setEditableDrafts(selectedMeeting.aiSummary.draftTasks);
      } else {
        setEditableDrafts([]);
      }
      setAiError('');
      setDispatchSuccess('');
    }
  }, [selectedMeeting?.id, selectedMeeting?.aiSummary?.generatedAt]);

  // Keep notes synced if another teammate updates them while we are not actively typing
  useEffect(() => {
    if (selectedMeeting && selectedMeeting.liveNotes !== notesDraft && !notesSavedHint) {
      setNotesDraft(selectedMeeting.liveNotes || '');
    }
  }, [selectedMeeting?.liveNotes]);

  // Mount & clean up Jitsi Meet External API when inCall === true
  useEffect(() => {
    if (!inCall || !selectedMeeting || !currentUser) {
      if (jitsiApiRef.current) {
        try {
          jitsiApiRef.current.dispose();
        } catch {
          // ignore
        }
        jitsiApiRef.current = null;
      }
      setJitsiState('idle');
      return;
    }

    let cancelled = false;
    setJitsiState('loading');

    loadJitsiExternalApiScript().then((loaded) => {
      if (cancelled) return;
      if (!loaded || !window.JitsiMeetExternalAPI || !jitsiMountRef.current) {
        setJitsiState('fallback');
        return;
      }

      try {
        jitsiMountRef.current.innerHTML = '';
        const api = new window.JitsiMeetExternalAPI('meet.jit.si', {
          roomName: selectedMeeting.roomName,
          parentNode: jitsiMountRef.current,
          width: '100%',
          height: '100%',
          userInfo: {
            displayName: formatJitsiDisplayName(currentUser),
            email: currentUser.profile?.email || undefined,
          },
          configOverwrite: {
            prejoinPageEnabled: false,
            startWithAudioMuted: false,
            startWithVideoMuted: false,
            disableDeepLinking: true,
            disableThirdPartyRequests: true,
            defaultLanguage: 'ar',
          },
          interfaceConfigOverwrite: {
            SHOW_JITSI_WATERMARK: false,
            SHOW_WATERMARK_FOR_GUESTS: false,
            SHOW_CHROME_EXTENSION_BANNER: false,
            DEFAULT_BACKGROUND: '#0B0B0F',
            TOOLBAR_BUTTONS: [
              'microphone',
              'camera',
              'desktop',
              'raisehand',
              'participants-pane',
              'tileview',
              'chat',
              'fullscreen',
            ],
          },
        });

        jitsiApiRef.current = api;
        setJitsiState('ready');

        api.addListener('audioMuteStatusChanged', (payload: unknown) => {
          const muted = Boolean((payload as { muted?: boolean })?.muted);
          setAudioMuted(muted);
        });
        api.addListener('videoMuteStatusChanged', (payload: unknown) => {
          const muted = Boolean((payload as { muted?: boolean })?.muted);
          setVideoMuted(muted);
        });
        api.addListener('readyToClose', () => {
          setInCall(false);
        });
      } catch {
        setJitsiState('fallback');
      }
    });

    return () => {
      cancelled = true;
      if (jitsiApiRef.current) {
        try {
          jitsiApiRef.current.dispose();
        } catch {
          // ignore
        }
        jitsiApiRef.current = null;
      }
    };
  }, [inCall, selectedMeeting?.id, selectedMeeting?.roomName, currentUser?.id]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  const handleCopyInvite = async (meeting: MeetingRecord) => {
    const link = buildMeetingPortalInviteUrl(meeting.id);
    try {
      await navigator.clipboard.writeText(link);
      showToast('تم نسخ رابط الدعوة إلى الحافظة بنجاح.');
    } catch {
      showToast(`رابط الدعوة: ${link}`);
    }
  };

  const handleEnterRoom = (meeting: MeetingRecord) => {
    joinMeetingAttendance(meeting.id);
    setSelectedMeetingId(meeting.id);
    setInCall(true);
    setSidePanelOpen(typeof window !== 'undefined' ? window.innerWidth >= 1024 : true);
    showToast('تم تسجيل حضورك تلقائياً والانضمام لقاعة الاجتماع.');
  };

  const handleLeaveCall = () => {
    setInCall(false);
  };

  const handleEndMeetingForAll = () => {
    if (!selectedMeeting) return;
    updateMeetingNotes(selectedMeeting.id, notesDraft);
    endMeeting(selectedMeeting.id);
    setInCall(false);
    showToast('تم إنهاء الاجتماع للجميع وحفظه في الأرشيف جاهزاً للتلخيص الذكي.');
  };

  const handleStartInstant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!instantTitle.trim()) return;
    const created = startInstantMeeting({
      title: instantTitle.trim(),
      department: instantDept,
      agenda: ['متابعة سريعة للمستجدات التشغيلية', 'مراجعة المهام العاجلة والعوائق'],
    });
    setShowInstantModal(false);
    if (created) {
      setSelectedMeetingId(created.id);
      navigate(`${basePath}/${created.id}`, { replace: true });
      showToast('تم إطلاق الاجتماع الفوري وإرسال تنبيه مباشر للفريق!');
    }
  };

  const openCreateScheduleModal = () => {
    setEditingMeetingId(null);
    setSchedTitle('');
    setSchedDate(new Date().toISOString().slice(0, 10));
    setSchedTime('20:00');
    setSchedDept('all');
    setSchedProjectId('');
    setSchedAgendaText('');
    setSchedInviteAll(true);
    setSchedInvitedIds([]);
    setShowScheduleModal(true);
  };

  const openEditMeetingModal = (m: MeetingRecord) => {
    setEditingMeetingId(m.id);
    setSchedTitle(m.title);
    const dt = new Date(m.scheduledAt);
    if (!Number.isNaN(dt.getTime())) {
      setSchedDate(dt.toISOString().slice(0, 10));
      setSchedTime(
        `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
      );
    }
    setSchedDept(m.department || 'all');
    setSchedProjectId(m.projectId || '');
    setSchedAgendaText(m.agenda.join('\n'));
    setSchedInviteAll(m.invitedUserIds.length === 0 || m.invitedUserIds.includes('all'));
    setSchedInvitedIds(m.invitedUserIds.filter((id) => id !== 'all'));
    setShowScheduleModal(true);
  };

  const isMeetingPinned = (meetingId: string) =>
    Boolean(db.announcement?.isActive && db.announcement.linkUrl?.includes(meetingId));

  const handleTogglePinMeeting = (meeting: MeetingRecord) => {
    if (!canManage) return;
    if (isMeetingPinned(meeting.id)) {
      unpinAnnouncement();
      showToast('تم إلغاء تثبيت الاجتماع من الشريط العلوي.');
    } else {
      pinMeetingToBanner(meeting.id);
      showToast(`تم تثبيت "${meeting.title}" في الشريط العلوي للفريق.`);
    }
  };

  const handleConfirmDeleteMeeting = () => {
    if (!deleteConfirmMeeting) return;
    const deletedId = deleteConfirmMeeting.id;
    const deletedTitle = deleteConfirmMeeting.title;
    deleteMeeting(deletedId);
    setDeleteConfirmMeeting(null);
    if (selectedMeetingId === deletedId) {
      setSelectedMeetingId(null);
      setInCall(false);
      navigate(basePath, { replace: true });
    }
    showToast(`تم حذف الاجتماع "${deletedTitle}" نهائياً.`);
  };

  const handleScheduleMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim()) return;
    const agenda = schedAgendaText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const isoDate = new Date(`${schedDate}T${schedTime || '20:00'}:00`).toISOString();

    if (editingMeetingId) {
      updateMeeting(editingMeetingId, {
        title: schedTitle.trim(),
        scheduledAt: isoDate,
        agenda: agenda.length > 0 ? agenda : ['مراجعة خطة العمل والمخرجات'],
        department: schedDept,
        projectId: schedProjectId || undefined,
      });
      setEditingMeetingId(null);
      setShowScheduleModal(false);
      showToast('تم تحديث تفاصيل الاجتماع ومزامنتها بنجاح.');
      return;
    }

    const created = createMeeting({
      title: schedTitle.trim(),
      scheduledAt: isoDate,
      agenda: agenda.length > 0 ? agenda : ['مراجعة خطة العمل والمخرجات'],
      department: schedDept,
      projectId: schedProjectId || undefined,
      invitedUserIds: schedInviteAll ? ['all'] : schedInvitedIds,
    });
    setSchedTitle('');
    setSchedAgendaText('');
    setShowScheduleModal(false);
    if (created) {
      setSelectedMeetingId(created.id);
      showToast('تمت جدولة الاجتماع ومزامنته مع تقويم الفريق وإشعاراته.');
    }
  };

  const handleSaveNotes = () => {
    if (!selectedMeeting) return;
    updateMeetingNotes(selectedMeeting.id, notesDraft);
    setNotesSavedHint('تم الحفظ في السحابة');
    setTimeout(() => setNotesSavedHint(''), 2000);
  };

  const runJitsiCmd = (cmd: string) => {
    if (!jitsiApiRef.current) return;
    jitsiApiRef.current.executeCommand(cmd);
    if (cmd === 'toggleAudio') setAudioMuted((v) => !v);
    if (cmd === 'toggleVideo') setVideoMuted((v) => !v);
    if (cmd === 'toggleRaiseHand') setHandRaised((v) => !v);
    if (cmd === 'toggleTileView') setTileView((v) => !v);
  };

  const handleGenerateAISummary = async () => {
    if (!selectedMeeting) return;
    setAiError('');
    setAiNeedsKey(false);
    setAiLoading(true);
    try {
      const notesSource =
        notesDraft.trim() ||
        selectedMeeting.liveNotes.trim() ||
        `أجندة الاجتماع: ${selectedMeeting.agenda.join(' — ')}`;
      const res = await aiService.extractTasksFromMeetingNotes({
        meetingTitle: selectedMeeting.title,
        agenda: selectedMeeting.agenda,
        notes: notesSource,
        teamMembers: db.users.filter((u) => u.status === 'active'),
      });
      saveMeetingAISummary(selectedMeeting.id, {
        executiveSummary: res.executiveSummary,
        decisions: res.decisions,
        draftTasks: res.tasks,
        generatedAt: new Date().toISOString(),
        dispatchedToTasks: false,
      });
      setEditableDrafts(res.tasks);
    } catch (err) {
      setAiNeedsKey(isApiKeyConfigError(err));
      setAiError(
        err instanceof Error ? err.message : 'تعذر تحليل ملاحظات الاجتماع حالياً.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleDispatchMeetingDrafts = () => {
    if (!selectedMeeting || editableDrafts.length === 0) return;
    dispatchDraftTasks(editableDrafts);
    markMeetingSummaryDispatched(selectedMeeting.id);
    setDispatchSuccess(`تم اعتماد وإرسال ${editableDrafts.length} مهمة مباشرة إلى لوحة المهام!`);
  };

  const employees = useMemo(
    () => db.users.filter((u) => u.status === 'active' && u.role !== 'admin'),
    [db.users]
  );

  // =========================================================================
  // VIEW C: ACTIVE EMBEDDED VIDEO ROOM + COLLAPSIBLE IN-MEETING SIDE PANEL
  // =========================================================================
  if (inCall && selectedMeeting) {
    const jitsiUrl = buildJitsiExternalUrl(selectedMeeting.roomName);
    const linkedTasks = db.tasks.filter((t) => selectedMeeting.linkedTaskIds.includes(t.id));
    const openTasks = db.tasks.filter((t) => t.status !== 'completed');

    return (
      <div className="space-y-3">
        {/* Top Room Control Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#23232F] bg-[#121218] px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#22C55E]/15 px-2.5 py-1 text-[11px] font-extrabold text-[#4ADE80]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#22C55E]" />
              مباشر الآن
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-bold text-[#F4F4F5] sm:text-base">
                {selectedMeeting.title}
              </h2>
              <p className="num-ltr truncate text-[10px] text-zinc-400">
                Room: {selectedMeeting.roomName} · الحضور: {selectedMeeting.attendees.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyInvite(selectedMeeting)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]"
            >
              <Copy className="h-3.5 w-3.5 text-[#FF4D94]" />
              <span>نسخ الدعوة</span>
            </button>
            <a
              href={jitsiUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#3B82F6] hover:text-[#93C5FD]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>فتح في نافذة خارجية</span>
            </a>
            <button
              type="button"
              onClick={() => setSidePanelOpen((v) => !v)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#FF4D94]/40 bg-[#FF4D94]/10 px-3 text-xs font-bold text-[#FF4D94]"
            >
              {sidePanelOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
              <span>لوحة الأدوات</span>
            </button>
          </div>
        </div>

        {toastMsg && (
          <div className="rounded-xl border border-[#22C55E]/40 bg-[#0D1E14] px-4 py-2 text-xs text-[#86EFAC]">
            {toastMsg}
          </div>
        )}

        {/* Main Video Stage + Collapsible Productivity Side Panel */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Embedded Jitsi Video Container */}
          <div
            className={`flex flex-col overflow-hidden rounded-2xl border border-[#23232F] bg-[#0B0B0F] ${
              sidePanelOpen ? 'lg:col-span-8' : 'lg:col-span-12'
            }`}
          >
            <div className="relative h-[54vh] min-h-[360px] w-full bg-[#07070A] sm:h-[62vh]">
              <div ref={jitsiMountRef} className="h-full w-full" />

              {jitsiState === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0B0F]/95 text-xs text-zinc-300">
                  <Loader2 className="h-8 w-8 animate-spin text-[#FF4D94]" />
                  <p className="mt-3 font-bold">جاري تجهيز قاعة الفيديو الآمنة (TEAM OS Meet)...</p>
                  <p className="num-ltr mt-1 text-[11px] text-zinc-500">{selectedMeeting.roomName}</p>
                </div>
              )}

              {jitsiState === 'fallback' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0B0F] p-6 text-center">
                  <Video className="h-10 w-10 text-[#FF4D94]" />
                  <h3 className="mt-3 font-display text-base font-bold text-[#F4F4F5]">
                    تم تجهيز الغرفة — استخدم الرابط المباشر للانضمام
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
                    في حال منع المتصفح صلاحيات الكاميرا أو المايك داخل الإطار المدمج، يمكنك فتح غرفة الاجتماع مباشرة في نافذة جديدة مع إبقاء لوحة الملاحظات والمهام مفتوحة هنا.
                  </p>
                  <a
                    href={jitsiUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-extrabold text-white"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>فتح قاعة Jitsi Meet في نافذة خارجية</span>
                  </a>
                </div>
              )}
            </div>

            {/* Sleek Custom Dark Meeting Control Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#23232F] bg-[#121218] px-3 py-3 sm:px-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => runJitsiCmd('toggleAudio')}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                    audioMuted
                      ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#FCA5A5]'
                      : 'border-[#23232F] bg-[#0B0B0F] text-zinc-200 hover:border-[#FF4D94]'
                  }`}
                >
                  {audioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  <span className="hidden sm:inline">{audioMuted ? 'فك الكتم' : 'المايك'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => runJitsiCmd('toggleVideo')}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                    videoMuted
                      ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#FCA5A5]'
                      : 'border-[#23232F] bg-[#0B0B0F] text-zinc-200 hover:border-[#FF4D94]'
                  }`}
                >
                  {videoMuted ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  <span className="hidden sm:inline">{videoMuted ? 'تشغيل الكاميرا' : 'الكاميرا'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => runJitsiCmd('toggleShareScreen')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]"
                >
                  <MonitorUp className="h-4 w-4" />
                  <span className="hidden md:inline">مشاركة الشاشة</span>
                </button>
                <button
                  type="button"
                  onClick={() => runJitsiCmd('toggleRaiseHand')}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                    handRaised
                      ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FCD34D]'
                      : 'border-[#23232F] bg-[#0B0B0F] text-zinc-200 hover:border-[#FF4D94]'
                  }`}
                >
                  <Hand className="h-4 w-4" />
                  <span className="hidden md:inline">رفع اليد</span>
                </button>
                <button
                  type="button"
                  onClick={() => runJitsiCmd('toggleParticipantsPane')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]"
                >
                  <Users className="h-4 w-4" />
                  <span className="hidden xl:inline">المشاركون</span>
                </button>
                <button
                  type="button"
                  onClick={() => runJitsiCmd('toggleTileView')}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                    tileView
                      ? 'border-[#FF4D94]/50 bg-[#FF4D94]/10 text-[#FF4D94]'
                      : 'border-[#23232F] bg-[#0B0B0F] text-zinc-200'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span className="hidden xl:inline">شبكة</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {canManage && selectedMeeting.status !== 'ended' && (
                  <button
                    type="button"
                    onClick={handleEndMeetingForAll}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-3 text-xs font-bold text-[#FCD34D] hover:bg-[#F59E0B]/25"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>إنهاء وتلخيص AI</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLeaveCall}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#EF4444] px-4 text-xs font-extrabold text-white hover:bg-[#dc2626]"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span>مغادرة الاجتماع</span>
                </button>
              </div>
            </div>
          </div>

          {/* In-Meeting Productivity Side Panel (3 Live Tabs) */}
          {sidePanelOpen && (
            <aside className="flex h-[54vh] min-h-[380px] flex-col rounded-2xl border border-[#23232F] bg-[#121218] sm:h-[62vh] lg:col-span-4">
              <div className="grid grid-cols-3 gap-1 border-b border-[#23232F] p-2">
                {(
                  [
                    { id: 'tasks', label: `المهام (${linkedTasks.length})`, icon: ClipboardList },
                    { id: 'notes', label: 'الملاحظات', icon: FileText },
                    {
                      id: 'attendance',
                      label: `الحضور (${selectedMeeting.attendees.length})`,
                      icon: Users,
                    },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSideTab(t.id)}
                      className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors ${
                        sideTab === t.id
                          ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                          : 'bg-[#0B0B0F] text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 overflow-y-auto p-3.5 text-xs">
                {/* Side Tab 1: Linked Tasks */}
                {sideTab === 'tasks' && (
                  <div className="space-y-3">
                    {linkedTasks.length === 0 ? (
                      <p className="py-4 text-center text-zinc-500">
                        لا توجد مهام مرتبطة بهذا الاجتماع بعد.
                      </p>
                    ) : (
                      linkedTasks.map((task) => {
                        const st = TASK_STATUS_META[task.status];
                        const pr = TASK_PRIORITY_META[task.priority];
                        const owner =
                          db.users.find((u) => u.id === task.assigneeId)?.fullName || 'غير مُسند';
                        return (
                          <div
                            key={task.id}
                            className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-bold text-[#F4F4F5]">{task.title}</p>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => toggleMeetingLinkedTask(selectedMeeting.id, task.id)}
                                  className="text-[10px] text-zinc-500 hover:text-[#EF4444]"
                                >
                                  فصل
                                </button>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] text-zinc-400">
                              {owner} · <span className={st.textClass}>{st.labelAr}</span> ·{' '}
                              <span className={pr.textClass}>{pr.labelAr}</span>
                            </p>
                          </div>
                        );
                      })
                    )}

                    {canManage && openTasks.length > 0 && (
                      <div className="border-t border-[#23232F] pt-3">
                        <p className="mb-2 text-[11px] font-semibold text-zinc-400">
                          ربط مهمة مفتوحة بالاجتماع:
                        </p>
                        <div className="max-h-40 space-y-1.5 overflow-y-auto">
                          {openTasks
                            .filter((t) => !selectedMeeting.linkedTaskIds.includes(t.id))
                            .slice(0, 8)
                            .map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => toggleMeetingLinkedTask(selectedMeeting.id, t.id)}
                                className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 py-2 text-right text-[11px] text-zinc-300 hover:border-[#FF4D94]"
                              >
                                <span className="truncate">{t.title}</span>
                                <Plus className="h-3.5 w-3.5 shrink-0 text-[#FF4D94]" />
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Side Tab 2: Live Firestore-Synced Meeting Notes */}
                {sideTab === 'notes' && (
                  <div className="flex h-full flex-col space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-zinc-200">ملاحظات وقرارات الاجتماع الحية</span>
                      {notesSavedHint && (
                        <span className="text-[10px] font-bold text-[#22C55E]">
                          ✓ {notesSavedHint}
                        </span>
                      )}
                    </div>
                    <textarea
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      readOnly={!canManage}
                      placeholder="دوّن أهم القرارات، التكليفات، والمواعيد المتفق عليها أثناء الاجتماع... (ستُستخدم لاحقاً للتحويل التلقائي لمهام بالذكاء الاصطناعي)"
                      className="min-h-[220px] flex-1 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3 text-xs leading-relaxed text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                    />
                    {canManage ? (
                      <button
                        type="button"
                        onClick={handleSaveNotes}
                        className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>حفظ ومزامنة الملاحظات الآن</span>
                      </button>
                    ) : (
                      <p className="text-[11px] text-zinc-500">
                        تُحدّث الملاحظات مباشرة من قائد الاجتماع في الوقت الفعلي.
                      </p>
                    )}
                  </div>
                )}

                {/* Side Tab 3: Auto-Recorded Attendance Tracker */}
                {sideTab === 'attendance' && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-zinc-400">
                      يسجل النظام وقت انضمام كل عضو تلقائياً في قاعدة البيانات فور دخوله القاعة:
                    </p>
                    {selectedMeeting.attendees.length === 0 ? (
                      <p className="py-6 text-center text-zinc-500">لا يوجد حضور مسجل بعد.</p>
                    ) : (
                      selectedMeeting.attendees.map((att) => (
                        <div
                          key={att.userId}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3 py-2.5"
                        >
                          <div>
                            <p className="font-bold text-[#F4F4F5]">{att.fullName}</p>
                            <p className="text-[10px] text-zinc-400">
                              {att.role === 'admin'
                                ? 'المدير العام'
                                : att.role === 'team_lead'
                                ? 'قائد فريق'
                                : 'عضو فريق'}
                            </p>
                          </div>
                          <span className="num-ltr rounded-md bg-[#22C55E]/15 px-2 py-1 text-[10px] font-bold text-[#86EFAC]">
                            دخل{' '}
                            {new Date(att.joinedAt).toLocaleTimeString('en-GB', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW B: PRE-JOIN LOBBY OR ENDED MEETING ARCHIVE + AI SUMMARY
  // =========================================================================
  if (selectedMeeting) {
    const isEnded = selectedMeeting.status === 'ended';
    const isLive = selectedMeeting.status === 'live';
    const jitsiUrl = buildJitsiExternalUrl(selectedMeeting.roomName);
    const waInviteUrl = buildMeetingWhatsAppInviteUrl(selectedMeeting);
    const linkedTasks = db.tasks.filter((t) => selectedMeeting.linkedTaskIds.includes(t.id));

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedMeetingId(null);
              navigate(basePath, { replace: true });
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-zinc-300 hover:border-[#FF4D94] hover:text-white"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة إلى بوابة الاجتماعات</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && !isEnded && (
              <button
                type="button"
                onClick={() => handleTogglePinMeeting(selectedMeeting)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${
                  isMeetingPinned(selectedMeeting.id)
                    ? 'border-[#FF4D94] bg-[#FF4D94]/15 text-[#FF4D94]'
                    : 'border-[#23232F] bg-[#121218] text-zinc-200 hover:border-[#FF4D94]'
                }`}
              >
                {isMeetingPinned(selectedMeeting.id) ? (
                  <>
                    <PinOff className="h-3.5 w-3.5" />
                    <span>إلغاء التثبيت</span>
                  </>
                ) : (
                  <>
                    <Pin className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>تثبيت في الشريط العلوي</span>
                  </>
                )}
              </button>
            )}
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => openEditMeetingModal(selectedMeeting)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#FF4D94]" />
                  <span>تعديل</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmMeeting(selectedMeeting)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#EF4444]/35 bg-[#1A0E10] px-3 text-xs font-semibold text-[#FCA5A5] hover:border-[#EF4444]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => handleCopyInvite(selectedMeeting)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]"
            >
              <Copy className="h-3.5 w-3.5 text-[#FF4D94]" />
              <span>نسخ رابط الدعوة</span>
            </button>
            <a
              href={waInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-3 text-xs font-bold text-[#86EFAC] hover:bg-[#22C55E]/20"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>مشاركة على واتساب</span>
            </a>
          </div>
        </div>

        {toastMsg && (
          <div className="rounded-xl border border-[#22C55E]/40 bg-[#0D1E14] px-4 py-2.5 text-xs text-[#86EFAC]">
            {toastMsg}
          </div>
        )}

        {/* Pre-Join Lobby Hero Card */}
        <section className="rounded-2xl border border-[#23232F] bg-gradient-to-bl from-[#1A1120] via-[#121218] to-[#121218] p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold ${
                    isLive
                      ? 'bg-[#22C55E]/15 text-[#4ADE80]'
                      : isEnded
                      ? 'bg-zinc-800 text-zinc-300'
                      : 'bg-[#3B82F6]/15 text-[#93C5FD]'
                  }`}
                >
                  {isLive && <span className="h-2 w-2 animate-pulse rounded-full bg-[#22C55E]" />}
                  {isLive ? 'اجتماع مباشر الآن' : isEnded ? 'اجتماع منتهٍ (أرشيف)' : 'اجتماع مجدول'}
                </span>
                <span className="text-xs text-zinc-400">
                  {!selectedMeeting.department || selectedMeeting.department === 'all'
                    ? 'جميع الأقسام'
                    : DEPARTMENTS[selectedMeeting.department].nameAr}
                </span>
              </div>
              <h2 className="font-display text-xl font-extrabold text-[#F4F4F5] sm:text-2xl">
                {selectedMeeting.title}
              </h2>
              <p className="text-xs text-zinc-400">
                المنظّم: <strong className="text-zinc-200">{selectedMeeting.createdByName}</strong> ·
                الموعد:{' '}
                <span className="num-ltr text-zinc-200">
                  {new Date(selectedMeeting.scheduledAt).toLocaleString('en-GB', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>{' '}
                · الغرفة:{' '}
                <span className="num-ltr text-[#FF4D94]">{selectedMeeting.roomName}</span>
              </p>
            </div>

            {!isEnded && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleEnterRoom(selectedMeeting)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-6 text-sm font-extrabold text-white shadow-lg shadow-[#E11D84]/25 hover:from-[#FF0080] hover:to-[#FF8C00]"
                >
                  <Video className="h-4 w-4" />
                  <span>انضمام للاجتماع الآن</span>
                </button>
                <a
                  href={jitsiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-[#23232F] bg-[#0B0B0F] px-4 text-xs font-semibold text-zinc-200 hover:border-zinc-500"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>فتح في تبويب خارجي</span>
                </a>
              </div>
            )}
          </div>

          <div className="mt-6 grid gap-5 border-t border-[#23232F] pt-5 md:grid-cols-3">
            {/* Agenda */}
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
              <h3 className="text-xs font-bold text-[#FF4D94]">أجندة الاجتماع</h3>
              <ol className="mt-2.5 space-y-1.5 text-xs text-zinc-200">
                {selectedMeeting.agenda.map((point, idx) => (
                  <li key={idx} className="leading-relaxed">
                    <span className="num-ltr ml-1.5 font-bold text-zinc-500">{idx + 1}.</span>
                    {point}
                  </li>
                ))}
              </ol>
            </div>

            {/* Attendance */}
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
              <h3 className="text-xs font-bold text-[#22C55E]">
                الحضور المسجّل ({selectedMeeting.attendees.length})
              </h3>
              {selectedMeeting.attendees.length === 0 ? (
                <p className="mt-2.5 text-xs text-zinc-500">
                  سيُسجل حضور كل عضو تلقائياً بمجرد الضغط على «انضمام للاجتماع الآن».
                </p>
              ) : (
                <ul className="mt-2.5 space-y-1.5 text-xs">
                  {selectedMeeting.attendees.map((a) => (
                    <li key={a.userId} className="flex items-center justify-between text-zinc-200">
                      <span>{a.fullName}</span>
                      <span className="num-ltr text-[10px] text-zinc-500">
                        {new Date(a.joinedAt).toLocaleTimeString('en-GB', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Linked Tasks */}
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
              <h3 className="text-xs font-bold text-[#3B82F6]">
                المهام المرتبطة ({linkedTasks.length})
              </h3>
              {linkedTasks.length === 0 ? (
                <p className="mt-2.5 text-xs text-zinc-500">لا توجد مهام مرتبطة بعد.</p>
              ) : (
                <ul className="mt-2.5 space-y-1.5 text-xs text-zinc-300">
                  {linkedTasks.map((t) => (
                    <li key={t.id} className="truncate">
                      • {t.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Live Notes + AI Post-Meeting Summary & Auto-Task Conversion */}
        <section className="space-y-4 rounded-2xl border border-[#23232F] bg-[#121218] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-4">
            <div>
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F4F4F5]">
                <Sparkles className="h-4 w-4 text-[#FF4D94]" />
                <span>محضر الاجتماع والتلخيص الذكي والتحويل لمهام</span>
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                دوّن أو راجع ملاحظات الاجتماع، ثم اضغط «تلخيص وتحويل لمهام بالذكاء الاصطناعي» لاستخراج القرارات ومسودات المهام القابلة للتعديل قبل النشر.
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleGenerateAISummary}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-extrabold text-white disabled:opacity-60"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري التلخيص واستخراج المهام...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>تلخيص وتحويل لمهام بالذكاء الاصطناعي</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="lobby-notes" className="font-semibold text-zinc-300">
                ملاحظات الاجتماع (Live Notes — متزامنة سحابياً)
              </label>
              {canManage && (
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  className="inline-flex items-center gap-1 font-semibold text-[#FF4D94] hover:underline"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{notesSavedHint || 'حفظ الملاحظات'}</span>
                </button>
              )}
            </div>
            <textarea
              id="lobby-notes"
              rows={4}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              readOnly={!canManage}
              placeholder="اكتب أو الصق ملاحظات الاجتماع هنا..."
              className="w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs leading-relaxed text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
            />
          </div>

          {aiError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EF4444]/40 bg-[#180C0D] p-4 text-xs text-[#FCA5A5]">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 text-[#EF4444]" />
                {aiError}
              </span>
              {aiNeedsKey && currentUser?.role === 'admin' && (
                <Link
                  to="/admin/settings"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 font-bold text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>إدخال مفتاح Gemini</span>
                </Link>
              )}
            </div>
          )}

          {selectedMeeting.aiSummary && (
            <div className="space-y-4 border-t border-[#23232F] pt-4 text-xs">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="font-bold text-[#FF4D94]">الملخص التنفيذي للاجتماع</h4>
                  <p className="mt-1.5 leading-relaxed text-zinc-200">
                    {selectedMeeting.aiSummary.executiveSummary}
                  </p>
                </div>
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="font-bold text-[#22C55E]">أهم القرارات المعتمدة</h4>
                  <ul className="mt-1.5 space-y-1 text-zinc-200">
                    {selectedMeeting.aiSummary.decisions.map((d, i) => (
                      <li key={i}>• {d}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Editable Draft Tasks requiring Admin Approval */}
              <div className="space-y-3 rounded-xl border border-[#FF4D94]/35 bg-[#0B0B0F] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-[#F4F4F5]">
                    مسودات المهام المستخرجة ({editableDrafts.length}) — قابلة للتعديل قبل النشر
                  </h4>
                  {canManage && editableDrafts.length > 0 && !selectedMeeting.aiSummary.dispatchedToTasks && (
                    <button
                      type="button"
                      onClick={handleDispatchMeetingDrafts}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#22C55E] px-4 text-xs font-extrabold text-[#0B0B0F] hover:bg-[#16a34a]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>اعتماد وإرسال للفريق ({editableDrafts.length})</span>
                    </button>
                  )}
                  {selectedMeeting.aiSummary.dispatchedToTasks && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#22C55E]/15 px-2.5 py-1 text-[11px] font-bold text-[#86EFAC]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>تم اعتماد المهام وإرسالها للوحة المهام</span>
                    </span>
                  )}
                </div>

                {dispatchSuccess && (
                  <p className="rounded-lg bg-[#0D1E14] px-3 py-2 font-bold text-[#86EFAC]">
                    {dispatchSuccess}
                  </p>
                )}

                <div className="space-y-2.5">
                  {editableDrafts.map((draft, idx) => (
                    <div
                      key={draft.id}
                      className="grid gap-2 rounded-lg border border-[#23232F] bg-[#121218] p-3 sm:grid-cols-12"
                    >
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => {
                          const next = [...editableDrafts];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setEditableDrafts(next);
                        }}
                        className="min-h-[36px] rounded-md border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs font-semibold text-white sm:col-span-5"
                      />
                      <select
                        value={draft.assigneeId || ''}
                        onChange={(e) => {
                          const next = [...editableDrafts];
                          next[idx] = { ...next[idx], assigneeId: e.target.value || null };
                          setEditableDrafts(next);
                        }}
                        className="min-h-[36px] rounded-md border border-[#23232F] bg-[#0B0B0F] px-2 text-xs text-zinc-200 sm:col-span-3"
                      >
                        <option value="">غير مُسند</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.fullName}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        dir="ltr"
                        value={draft.deadline}
                        onChange={(e) => {
                          const next = [...editableDrafts];
                          next[idx] = { ...next[idx], deadline: e.target.value };
                          setEditableDrafts(next);
                        }}
                        className="num-ltr min-h-[36px] rounded-md border border-[#23232F] bg-[#0B0B0F] px-2 text-xs text-zinc-200 sm:col-span-2"
                      />
                      <select
                        value={draft.priority}
                        onChange={(e) => {
                          const next = [...editableDrafts];
                          next[idx] = { ...next[idx], priority: e.target.value as TaskPriority };
                          setEditableDrafts(next);
                        }}
                        className="min-h-[36px] rounded-md border border-[#23232F] bg-[#0B0B0F] px-2 text-xs text-zinc-200 sm:col-span-2"
                      >
                        <option value="low">منخفضة</option>
                        <option value="medium">متوسطة</option>
                        <option value="high">عالية</option>
                        <option value="urgent">عاجلة</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // VIEW A: TEAM OS MEET HUB (LIVE NOW, UPCOMING, ARCHIVE, INSTANT & SCHEDULE)
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#FF4D94]">
            <Video className="h-4 w-4" />
            <span>TEAM OS Meet — بوابة الاجتماعات المدمجة</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            بوابة اجتماعات الفريق والتلخيص الذكي
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            غرف فيديو مجانية ومؤمّنة داخل النظام مع حضور تلقائي، ملاحظات متزامنة لحظياً، وتحويل مباشر لمهام بالذكاء الاصطناعي.
          </p>
        </div>

        {canManage && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={openCreateScheduleModal}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#23232F] bg-[#121218] px-4 text-xs font-bold text-[#F4F4F5] hover:border-[#FF4D94] whitespace-nowrap sm:flex-none"
            >
              <Calendar className="h-4 w-4 text-[#FF4D94]" />
              <span>جدولة اجتماع</span>
            </button>
            <button
              type="button"
              onClick={() => setShowInstantModal(true)}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-extrabold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap sm:flex-none"
            >
              <Radio className="h-4 w-4" />
              <span>اجتماع فوري الآن</span>
            </button>
          </div>
        )}
      </div>

      {toastMsg && (
        <div className="rounded-xl border border-[#22C55E]/40 bg-[#0D1E14] px-4 py-2.5 text-xs text-[#86EFAC]">
          {toastMsg}
        </div>
      )}

      {/* LIVE NOW MEETINGS */}
      {liveMeetings.length > 0 && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#4ADE80]">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#22C55E]" />
            <span>اجتماعات مباشرة الآن ({liveMeetings.length})</span>
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            {liveMeetings.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-2xl border border-[#22C55E]/45 bg-gradient-to-bl from-[#0F1E16] via-[#121218] to-[#121218] p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#22C55E]/15 px-2.5 py-1 text-[10px] font-extrabold text-[#4ADE80]">
                      LIVE NOW
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      الحضور الآن: <strong className="num-ltr text-white">{m.attendees.length}</strong>
                    </span>
                  </div>
                  <h4 className="mt-2.5 font-display text-base font-bold text-[#F4F4F5]">
                    {m.title}
                  </h4>
                  <p className="mt-1 text-xs text-zinc-400">
                    بقيادة {m.createdByName} ·{' '}
                    {!m.department || m.department === 'all'
                      ? 'جميع الأقسام'
                      : DEPARTMENTS[m.department].nameAr}
                  </p>
                  {m.agenda.length > 0 && (
                    <p className="mt-2 line-clamp-2 text-xs text-zinc-300">
                      الأجندة: {m.agenda.join(' • ')}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#23232F] pt-3.5">
                  <button
                    type="button"
                    onClick={() => setSelectedMeetingId(m.id)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-extrabold text-white"
                  >
                    <Video className="h-4 w-4" />
                    <span>دخول القاعة الآن</span>
                  </button>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleTogglePinMeeting(m)}
                        aria-label={isMeetingPinned(m.id) ? 'إلغاء تثبيت الاجتماع' : 'تثبيت في الشريط العلوي'}
                        title={isMeetingPinned(m.id) ? 'إلغاء التثبيت' : 'تثبيت في الشريط العلوي'}
                        className={`flex h-[40px] w-[40px] items-center justify-center rounded-lg border ${
                          isMeetingPinned(m.id)
                            ? 'border-[#FF4D94] bg-[#FF4D94]/15 text-[#FF4D94]'
                            : 'border-[#23232F] bg-[#0B0B0F] text-zinc-300 hover:border-[#FF4D94]'
                        }`}
                      >
                        {isMeetingPinned(m.id) ? (
                          <PinOff className="h-4 w-4" />
                        ) : (
                          <Pin className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmMeeting(m)}
                        aria-label={`حذف اجتماع ${m.title}`}
                        title="حذف الاجتماع"
                        className="flex h-[40px] w-[40px] items-center justify-center rounded-lg border border-[#EF4444]/35 bg-[#1A0E10] text-[#FCA5A5] hover:border-[#EF4444]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyInvite(m)}
                    aria-label="نسخ رابط الدعوة"
                    className="flex h-[40px] w-[40px] items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-300 hover:border-[#FF4D94]"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <a
                    href={buildMeetingWhatsAppInviteUrl(m)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="مشاركة على واتساب"
                    className="flex h-[40px] w-[40px] items-center justify-center rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 text-[#86EFAC]"
                  >
                    <MessageCircle className="h-4 w-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Clean Empty State when 0 meetings exist */}
      {meetings.length === 0 && (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#23232F] bg-[#121218] px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#23232F] bg-[#0B0B0F] text-[#FF4D94]">
            <Video className="h-7 w-7" />
          </div>
          <h3 className="mt-4 font-display text-base font-bold text-[#F4F4F5]">
            لا توجد اجتماعات مجدولة أو نشطة حالياً
          </h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
            {canManage
              ? 'ابدأ باجتماع فوري الآن أو جدولة اجتماع قادم مع إمكانية تثبيته في الشريط العلوي للفريق وتلخيص محضره تلقائياً.'
              : 'عندما يقوم المدير أو قائد الفريق بجدولة أو إطلاق اجتماع جديد، سيظهر هنا فوراً للانضمام بنقرة واحدة.'}
          </p>
        </section>
      )}

      {/* UPCOMING SCHEDULED MEETINGS */}
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F4F4F5]">
          <Clock className="h-4 w-4 text-[#FF4D94]" />
          <span>الاجتماعات القادمة المجدولة ({scheduledMeetings.length})</span>
        </h3>
        {scheduledMeetings.length === 0 ? (
          <div className="rounded-xl border border-[#23232F] bg-[#121218] py-10 text-center text-xs text-zinc-500">
            لا توجد اجتماعات مجدولة قادمة حالياً.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {scheduledMeetings.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="num-ltr rounded-md border border-[#3B82F6]/35 bg-[#3B82F6]/10 px-2 py-0.5 text-[11px] font-bold text-[#93C5FD]">
                      {new Date(m.scheduledAt).toLocaleString('en-GB', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePinMeeting(m)}
                          aria-label={isMeetingPinned(m.id) ? 'إلغاء التثبيت' : 'تثبيت في الشريط العلوي'}
                          title={isMeetingPinned(m.id) ? 'إلغاء التثبيت' : 'تثبيت في الشريط العلوي'}
                          className={`rounded-md p-1 ${
                            isMeetingPinned(m.id)
                              ? 'bg-[#FF4D94]/15 text-[#FF4D94]'
                              : 'text-zinc-500 hover:text-[#FF4D94]'
                          }`}
                        >
                          {isMeetingPinned(m.id) ? (
                            <PinOff className="h-3.5 w-3.5" />
                          ) : (
                            <Pin className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditMeetingModal(m)}
                          aria-label={`تعديل اجتماع ${m.title}`}
                          title="تعديل الاجتماع"
                          className="rounded-md p-1 text-zinc-500 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmMeeting(m)}
                          aria-label={`حذف اجتماع ${m.title}`}
                          title="حذف الاجتماع"
                          className="rounded-md p-1 text-zinc-500 hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <h4 className="mt-2.5 font-display text-sm font-bold text-[#F4F4F5]">
                    {m.title}
                  </h4>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    المنظّم: {m.createdByName} ·{' '}
                    {!m.department || m.department === 'all'
                      ? 'كل الفريق'
                      : DEPARTMENTS[m.department].nameAr}
                  </p>
                  <ul className="mt-2.5 space-y-1 text-[11px] text-zinc-300">
                    {m.agenda.slice(0, 3).map((pt, i) => (
                      <li key={i} className="truncate">
                        • {pt}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#23232F] pt-3">
                  <button
                    type="button"
                    onClick={() => setSelectedMeetingId(m.id)}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#FF4D94]/50 bg-[#FF4D94]/10 px-3 text-xs font-bold text-[#FF4D94] hover:bg-[#FF4D94]/20"
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>معاينة وانضمام (Lobby)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyInvite(m)}
                    className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-300 hover:border-[#FF4D94]"
                    title="نسخ رابط الدعوة"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href={buildMeetingWhatsAppInviteUrl(m)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 text-[#86EFAC]"
                    title="مشاركة على واتساب"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* PAST MEETINGS ARCHIVE & AI SUMMARIES */}
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#F4F4F5]">
          <FileText className="h-4 w-4 text-zinc-400" />
          <span>أرشيف الاجتماعات السابقة والتلخيص الذكي ({archivedMeetings.length})</span>
        </h3>
        {archivedMeetings.length === 0 ? (
          <div className="rounded-xl border border-[#23232F] bg-[#121218] py-8 text-center text-xs text-zinc-500">
            ستظهر الاجتماعات المنتهية هنا لتلخيصها وتحويل قراراتها لمهام.
          </div>
        ) : (
          <div className="space-y-2.5">
            {archivedMeetings.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-sm font-bold text-[#F4F4F5]">{m.title}</h4>
                    {m.aiSummary && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#22C55E]/15 px-2 py-0.5 text-[10px] font-bold text-[#86EFAC]">
                        <Check className="h-3 w-3" />
                        ملخص AI جاهز
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    المنظّم: {m.createdByName} · الحضور:{' '}
                    <span className="num-ltr">{m.attendees.length}</span> · التاريخ:{' '}
                    <span className="num-ltr">
                      {new Date(m.endedAt || m.scheduledAt).toLocaleDateString('en-GB')}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMeetingId(m.id)}
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>فتح المحضر والتلخيص AI</span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmMeeting(m)}
                      aria-label={`حذف اجتماع ${m.title}`}
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-[#EF4444]/30 bg-[#1A0E10] text-[#FCA5A5] hover:border-[#EF4444]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Instant Meeting Modal */}
      {showInstantModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#23232F] bg-[#121218] p-6">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F4F4F5]">
                <Radio className="h-4 w-4 text-[#FF4D94]" />
                <span>بدء اجتماع فوري الآن</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowInstantModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleStartInstant} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block text-zinc-300">عنوان الاجتماع *</label>
                <input
                  type="text"
                  required
                  value={instantTitle}
                  onChange={(e) => setInstantTitle(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-300">دعوة وتنبيه</label>
                <select
                  value={instantDept}
                  onChange={(e) => setInstantDept(e.target.value as DepartmentId | 'all')}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-white"
                >
                  <option value="all">جميع أعضاء الفريق (تنبيه عام)</option>
                  {DEPARTMENT_LIST.map((d) => (
                    <option key={d.id} value={d.id}>
                      قسم {d.nameAr} فقط
                    </option>
                  ))}
                </select>
              </div>
              <p className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-[11px] text-zinc-400">
                سيتم تحديث شريط الإعلان العلوي وإرسال إشعار فوري منبثق للأعضاء المدعوين للانضمام بنقرة واحدة.
              </p>
              <div className="flex justify-end gap-2 border-t border-[#23232F] pt-3">
                <button
                  type="button"
                  onClick={() => setShowInstantModal(false)}
                  className="min-h-[38px] rounded-lg border border-[#23232F] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-extrabold text-white"
                >
                  إطلاق الغرفة الآن
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Schedule Future Meeting Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#23232F] bg-[#121218] p-6">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                {editingMeetingId ? 'تعديل تفاصيل الاجتماع' : 'جدولة اجتماع جديد للفريق'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowScheduleModal(false);
                  setEditingMeetingId(null);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleScheduleMeeting} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block text-zinc-300">عنوان الاجتماع *</label>
                <input
                  type="text"
                  required
                  value={schedTitle}
                  onChange={(e) => setSchedTitle(e.target.value)}
                  placeholder="مثال: مراجعة خطة محتوى الأسبوع القادم"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300">التاريخ</label>
                  <input
                    type="date"
                    dir="ltr"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-300">الساعة</label>
                  <input
                    type="time"
                    dir="ltr"
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                    className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300">القسم</label>
                  <select
                    value={schedDept}
                    onChange={(e) => setSchedDept(e.target.value as DepartmentId | 'all')}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-white"
                  >
                    <option value="all">جميع الأقسام</option>
                    {DEPARTMENT_LIST.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-300">المشروع المرتبط</label>
                  <select
                    value={schedProjectId}
                    onChange={(e) => setSchedProjectId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-white"
                  >
                    <option value="">عام</option>
                    {(db.projects || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-zinc-300">نقاط الأجندة (كل نقطة في سطر)</label>
                <textarea
                  rows={3}
                  value={schedAgendaText}
                  onChange={(e) => setSchedAgendaText(e.target.value)}
                  placeholder={'مراجعة مخرجات الأسبوع\nحسم العوائق والمواعيد\nتوزيع مهام الإيفنت'}
                  className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-2.5 text-white"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3">
                <label className="flex cursor-pointer items-center gap-2 text-zinc-200">
                  <input
                    type="checkbox"
                    checked={schedInviteAll}
                    onChange={(e) => setSchedInviteAll(e.target.checked)}
                    className="h-4 w-4 accent-[#E11D84]"
                  />
                  <span>دعوة جميع أعضاء الفريق</span>
                </label>
                {!schedInviteAll && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {employees.map((emp) => {
                      const picked = schedInvitedIds.includes(emp.id);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() =>
                            setSchedInvitedIds((prev) =>
                              picked ? prev.filter((id) => id !== emp.id) : [...prev, emp.id]
                            )
                          }
                          className={`rounded-md border px-2 py-1 text-[11px] ${
                            picked
                              ? 'border-[#FF4D94] bg-[#FF4D94]/15 text-[#FF4D94]'
                              : 'border-[#23232F] bg-[#121218] text-zinc-400'
                          }`}
                        >
                          {picked ? '✓ ' : '+ '}
                          {emp.fullName}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-[#23232F] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowScheduleModal(false);
                    setEditingMeetingId(null);
                  }}
                  className="min-h-[38px] rounded-lg border border-[#23232F] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white"
                >
                  {editingMeetingId ? 'حفظ التعديلات' : 'حفظ وجدولة الاجتماع'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Meeting Confirmation Modal */}
      {canManage && deleteConfirmMeeting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف الاجتماع"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#EF4444]/40 bg-[#121218] p-5 shadow-2xl">
            <div className="flex items-center gap-2.5 text-[#FCA5A5]">
              <Trash2 className="h-5 w-5 text-[#EF4444]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                تأكيد حذف الاجتماع
              </h3>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">
              هل أنت متأكد من حذف الاجتماع <strong className="text-white">«{deleteConfirmMeeting.title}»</strong> نهائياً؟ سيتم إزالته من التقويم والأرشيف ولن يتمكن الأعضاء من الدخول إليه.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmMeeting(null)}
                className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-4 text-xs font-semibold text-zinc-300"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteMeeting}
                className="min-h-[38px] rounded-lg bg-[#EF4444] px-4 text-xs font-extrabold text-white hover:bg-[#dc2626]"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
