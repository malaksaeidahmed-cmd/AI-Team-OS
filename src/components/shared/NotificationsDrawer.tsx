import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowUpLeft,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  KeyRound,
  Megaphone,
  MessageCircle,
  Moon,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { ESCALATION_TIER_META } from '../../utils/operationsLogic';
import {
  getNotificationEnvironment,
  getStoredFcmVapidKey,
  playNotificationChime,
  registerFcmPushToken,
  requestOSNotificationPermission,
  saveFcmVapidKey,
} from '../../services/notificationService';
import type { AppNotification } from '../../types/team';
import {
  filterNotificationsByTab,
  formatNotificationRelativeTimeAr,
  isUrgentNotification,
  resolveNotificationRoute,
  type NotificationFilterTab,
} from '../../utils/notificationLogic';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenBroadcast?: () => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  onClose,
  onOpenBroadcast,
}) => {
  const {
    db,
    currentUser,
    storageMode,
    userNotifications,
    unreadNotificationsCount,
    notificationPrefs,
    markNotificationRead,
    markAllNotificationsRead,
    clearReadNotifications,
    updateNotificationPrefs,
    triggerTestNotification,
    runEscalationEngine,
  } = useTeamOS();
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<'feed' | 'escalations' | 'prefs'>('feed');
  const [filterTab, setFilterTab] = useState<NotificationFilterTab>('all');
  const [env, setEnv] = useState(() => getNotificationEnvironment());
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'ok' | 'info' | 'err';
    text: string;
  } | null>(null);
  const [vapidInput, setVapidInput] = useState(() => getStoredFcmVapidKey());
  const [fcmLoading, setFcmLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setViewMode('feed');
      setEnv(getNotificationEnvironment());
    }
  }, [open]);

  const isManager = currentUser?.role === 'admin' || currentUser?.role === 'team_lead';
  const readCount = useMemo(
    () => userNotifications.filter((n) => n.read).length,
    [userNotifications]
  );
  const urgentCount = useMemo(
    () => userNotifications.filter((n) => !n.read && (isUrgentNotification(n) || n.type === 'deadline')).length,
    [userNotifications]
  );

  const filteredNotifications = useMemo(
    () => filterNotificationsByTab(userNotifications, filterTab),
    [filterTab, userNotifications]
  );

  const handleRequestPermission = async () => {
    setStatusFeedback(null);
    const perm = await requestOSNotificationPermission();
    setEnv(getNotificationEnvironment());
    if (perm === 'granted') {
      updateNotificationPrefs({ osNotifications: true });
      setStatusFeedback({
        type: 'ok',
        text: 'تم تفعيل إشعارات شريط التنبيهات بنجاح! اضغط «اختبار الإشعار» للتجربة.',
      });
    } else if (perm === 'denied') {
      setStatusFeedback({
        type: 'err',
        text: 'تم رفض الإذن من المتصفح. يمكنك تفعيل الإشعارات يدوياً من إعدادات الموقع (أيقونة القفل).',
      });
    } else {
      setStatusFeedback({
        type: 'info',
        text: 'لم يتم اتخاذ قرار بعد — اضغط مرة أخرى للسماح بإشعارات الجهاز.',
      });
    }
  };

  const handleTestNow = async () => {
    setStatusFeedback(null);
    const res = await triggerTestNotification();
    setEnv(getNotificationEnvironment());
    setStatusFeedback({
      type: 'ok',
      text: res.osDelivered
        ? 'تم إرسال إشعار منبثق (Pop-up) + إشعار في شريط إشعارات جهازك بنجاح!'
        : 'تم إرسال الإشعار المنبثق داخل التطبيق. فعّل «إشعارات الجهاز» ليظهر في شريط الإشعارات أيضاً.',
    });
  };

  const handleRegisterFcm = async () => {
    if (!currentUser) return;
    setFcmLoading(true);
    setStatusFeedback(null);
    saveFcmVapidKey(vapidInput);
    const res = await registerFcmPushToken(currentUser.id);
    setFcmLoading(false);
    setStatusFeedback({
      type: res.ok ? 'ok' : 'err',
      text: res.message,
    });
  };

  const handleNotificationClick = (item: AppNotification) => {
    markNotificationRead(item.id);
    if (currentUser) {
      const targetRoute = resolveNotificationRoute(item, currentUser.role);
      onClose();
      navigate(targetRoute);
    }
  };

  const renderIcon = (item: AppNotification) => {
    switch (item.type) {
      case 'approved':
        return <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />;
      case 'revision':
        return <RotateCcw className="h-4 w-4 text-[#F59E0B]" />;
      case 'submission':
        return <Send className="h-4 w-4 text-[#3B82F6]" />;
      case 'task_assigned':
        return <ClipboardList className="h-4 w-4 text-[#FF4D94]" />;
      case 'blocked':
      case 'escalation':
        return <AlertOctagon className="h-4 w-4 text-[#EF4444]" />;
      case 'deadline':
        return <Clock className="h-4 w-4 text-[#F59E0B]" />;
      case 'broadcast':
        return <Megaphone className="h-4 w-4 text-[#FF4D94]" />;
      default:
        return <Bell className="h-4 w-4 text-zinc-400" />;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="no-print fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
          <button
            type="button"
            aria-label="إغلاق لوحة الإشعارات"
            onClick={onClose}
            className="flex-1 cursor-default"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="مركز الإشعارات والتنبيهات"
            initial={{ x: -340, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -340, opacity: 0.6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="flex h-full w-full max-w-md flex-col border-r border-[#23232F] bg-[#121218]"
          >
            {/* Header */}
            <div className="border-b border-[#23232F] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-[#F4F4F5]">
                    مركز الإشعارات والتنبيهات
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    لديك{' '}
                    <span className="num-ltr font-bold text-[#FF4D94]">
                      {unreadNotificationsCount}
                    </span>{' '}
                    إشعار غير مقروء
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {isManager && onOpenBroadcast && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenBroadcast();
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-2.5 text-[11px] font-bold text-white hover:opacity-95 whitespace-nowrap"
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      <span>تنبيه عاجل</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="إغلاق"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* View Mode Switcher (Feed vs Escalations vs Preferences) */}
              <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('feed')}
                  className={`flex min-h-[36px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    viewMode === 'feed'
                      ? 'bg-[#1A1A26] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5 text-[#FF4D94]" />
                  <span>التنبيهات</span>
                  {unreadNotificationsCount > 0 && (
                    <span className="num-ltr rounded-full bg-[#E11D84]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#FF4D94]">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('escalations')}
                  className={`flex min-h-[36px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    viewMode === 'escalations'
                      ? 'bg-[#1A1A26] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B]" />
                  <span>التصعيدات</span>
                  {(db.escalationLogs?.length || 0) > 0 && (
                    <span className="num-ltr rounded-full bg-[#F59E0B]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FCD34D]">
                      {db.escalationLogs.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('prefs')}
                  className={`flex min-h-[36px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    viewMode === 'prefs'
                      ? 'bg-[#1A1A26] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#FF4D94]" />
                  <span>التفضيلات</span>
                </button>
              </div>
            </div>

            {statusFeedback && (
              <div
                role="status"
                className={`mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                  statusFeedback.type === 'ok'
                    ? 'border-[#22C55E]/40 bg-[#0D1E14] text-[#4ADE80]'
                    : statusFeedback.type === 'err'
                    ? 'border-[#EF4444]/40 bg-[#1F0F13] text-[#FCA5A5]'
                    : 'border-[#3B82F6]/40 bg-[#0F172A] text-[#93C5FD]'
                }`}
              >
                <span className="leading-relaxed">{statusFeedback.text}</span>
                <button
                  type="button"
                  onClick={() => setStatusFeedback(null)}
                  aria-label="إخفاء الرسالة"
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {viewMode === 'feed' ? (
              <>
                {/* OS Permission Mini-Prompt inside Drawer */}
                {env.permission !== 'granted' && (
                  <div className="mx-4 mt-3 rounded-xl border border-[#FF4D94]/35 bg-[#1A121C] p-3">
                    <div className="flex items-start gap-2.5">
                      <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D94]" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[#F4F4F5]">
                          {env.needsIOSInstall
                            ? 'تثبيت التطبيق مطلوب لإشعارات الآيفون'
                            : 'فعّل شريط إشعارات الموبايل والكمبيوتر'}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                          {env.needsIOSInstall
                            ? 'في Safari اضغط المشاركة (Share) ← إضافة إلى الشاشة الرئيسية، ثم افتح التطبيق وفعّل الإشعارات.'
                            : 'لتصلك تنبيهات المهام والعوائق حتى لو التطبيق في الخلفية أو تبويب آخر.'}
                        </p>
                        {!env.needsIOSInstall && env.isSupported && (
                          <button
                            type="button"
                            onClick={handleRequestPermission}
                            className="mt-2 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 text-[11px] font-bold text-white"
                          >
                            <BellRing className="h-3.5 w-3.5" />
                            <span>تفعيل إشعارات الجهاز الآن</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Filter Tabs + Quick Actions */}
                <div className="border-b border-[#23232F] px-4 py-2.5">
                  <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(
                      [
                        { id: 'all', label: `الكل (${userNotifications.length})` },
                        { id: 'unread', label: `غير مقروء (${unreadNotificationsCount})` },
                        { id: 'tasks', label: 'المهام' },
                        { id: 'urgent', label: urgentCount > 0 ? `عاجل (${urgentCount})` : 'عاجل وعوائق' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilterTab(tab.id)}
                        className={`min-h-[32px] shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          filterTab === tab.id
                            ? 'border-[#FF4D94]/60 bg-[#E11D84]/15 text-[#FF4D94]'
                            : 'border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {unreadNotificationsCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-[#FF4D94]"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          <span>تحديد الكل كمقروء</span>
                        </button>
                      )}
                      {readCount > 0 && (
                        <button
                          type="button"
                          onClick={clearReadNotifications}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-[#FCA5A5]"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>مسح المقروء</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleTestNow}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF4D94] hover:underline"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>اختبار إشعار الآن</span>
                    </button>
                  </div>
                </div>

                {/* Notifications List */}
                <div className="flex-1 divide-y divide-[#23232F] overflow-y-auto">
                  {filteredNotifications.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                      <Bell className="h-8 w-8 text-zinc-600" />
                      <p className="mt-3 text-sm font-medium text-zinc-300">
                        {filterTab === 'unread'
                          ? 'كل التنبيهات مقروءة بالكامل'
                          : 'لا توجد إشعارات في هذا التصنيف'}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        ستظهر هنا تنبيهات المهام والتسليمات والمواعيد والتنبيهات العاجلة فور حدوثها.
                      </p>
                    </div>
                  ) : (
                    filteredNotifications.map((item) => {
                      const urgent = isUrgentNotification(item);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNotificationClick(item)}
                          className={`flex w-full items-start gap-3 px-4 py-3.5 text-right transition-colors hover:bg-[#181822] sm:px-5 ${
                            !item.read
                              ? urgent
                                ? 'bg-[#1D1014]'
                                : 'bg-[#1A121C]'
                              : ''
                          }`}
                        >
                          <div
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                              urgent
                                ? 'border-[#EF4444]/40 bg-[#EF4444]/15'
                                : 'border-[#23232F] bg-[#0B0B0F]'
                            }`}
                          >
                            {renderIcon(item)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-bold text-[#F4F4F5] sm:text-sm">
                                {item.title}
                              </p>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {urgent && (
                                  <span className="rounded bg-[#EF4444]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FCA5A5]">
                                    عاجل
                                  </span>
                                )}
                                {!item.read && (
                                  <span className="h-2 w-2 rounded-full bg-[#FF4D94]" />
                                )}
                              </div>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                              {item.message}
                            </p>
                            <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-zinc-500">
                                {formatNotificationRelativeTimeAr(item.createdAt)}
                                {item.senderName ? ` · ${item.senderName}` : ''}
                              </span>
                              <span className="inline-flex items-center gap-0.5 font-semibold text-[#FF4D94]">
                                <span>فتح</span>
                                <ArrowUpLeft className="h-3 w-3" />
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : viewMode === 'escalations' ? (
              /* MULTI-LEVEL ESCALATION ENGINE PANEL */
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-8 sm:px-5">
                <div className="rounded-xl border border-[#F59E0B]/35 bg-[#0B0B0F] p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-bold text-[#FCD34D]">
                      <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
                      <span>محرك التصعيد الذكي متعدد المستويات</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const res = runEscalationEngine();
                        setStatusFeedback({
                          type: 'ok',
                          text:
                            res.createdCount > 0
                              ? `تم فحص جميع المهام وإصدار ${res.createdCount} تنبيه تصعيد جديد بدون تكرار.`
                              : 'تم الفحص — لا توجد تصعيدات جديدة مطلوبة حالياً (التكرار محمي).',
                        });
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-2.5 text-[11px] font-bold text-white"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>فحص التصعيدات الآن</span>
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                    يفحص المواعيد والعوائق وفق 4 مستويات مع منع التكرار واستخدام رقم الهاتف الموثّق في ملف العضو فقط.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    {(['pre_deadline', 'at_deadline', 'team_lead_30m', 'admin_critical'] as const).map(
                      (tier) => (
                        <div
                          key={tier}
                          className="rounded-lg border border-[#23232F] bg-[#121218] p-2 text-[10px]"
                        >
                          <p className="font-bold text-zinc-200">
                            {ESCALATION_TIER_META[tier].labelAr}
                          </p>
                          <p className="num-ltr mt-0.5 text-zinc-500">
                            المستوى #{ESCALATION_TIER_META[tier].order}
                          </p>
                        </div>
                      )
                    )}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold text-zinc-300">
                    سجل تسليم التصعيدات ({db.escalationLogs?.length || 0})
                  </h3>
                  {(db.escalationLogs?.length || 0) === 0 ? (
                    <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] py-10 text-center text-xs text-zinc-500">
                      لم تُسجل تصعيدات بعد. اضغط «فحص التصعيدات الآن» لتشغيل التقييم.
                    </div>
                  ) : (
                    db.escalationLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#F4F4F5]">{log.taskTitle}</span>
                          <span className="rounded bg-[#F59E0B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#FCD34D]">
                            {ESCALATION_TIER_META[log.tier]?.labelAr || log.tier}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-zinc-300">
                          {log.reasonAr}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500">
                          <span>المستلم: {log.recipientName}</span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded border border-[#23232F] bg-[#121218] px-1.5 py-0.5 text-[10px] text-zinc-300">
                              In-App: {log.channels.inApp === 'sent' ? 'تم' : 'تخطي'}
                            </span>
                            <span className="rounded border border-[#23232F] bg-[#121218] px-1.5 py-0.5 text-[10px] text-zinc-300">
                              WhatsApp: {log.channels.whatsapp === 'ready' ? 'موثق' : 'لا يوجد رقم'}
                            </span>
                            {log.whatsappUrl && (
                              <a
                                href={log.whatsappUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded bg-[#22C55E]/15 px-2 py-0.5 font-bold text-[#86EFAC] hover:bg-[#22C55E]/25"
                              >
                                <MessageCircle className="h-3 w-3" />
                                <span>إرسال واتساب</span>
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              /* PREFERENCES & TESTING PANEL */
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-8 sm:px-5">
                {/* Device Status & Live Test Card */}
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-[#FF4D94]" />
                      <h3 className="text-xs font-bold text-[#F4F4F5]">
                        حالة إشعارات هذا الجهاز
                      </h3>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        env.permission === 'granted'
                          ? 'bg-[#22C55E]/15 text-[#4ADE80]'
                          : env.permission === 'denied'
                          ? 'bg-[#EF4444]/15 text-[#FCA5A5]'
                          : 'bg-[#F59E0B]/15 text-[#FCD34D]'
                      }`}
                    >
                      {env.permission === 'granted'
                        ? 'مفعّل'
                        : env.permission === 'denied'
                        ? 'محظور من المتصفح'
                        : env.permission === 'unsupported'
                        ? 'غير مدعوم'
                        : 'بانتظار السماح'}
                    </span>
                  </div>

                  <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                    {env.needsIOSInstall
                      ? 'على الآيفون (iOS): ثبّت التطبيق أولاً عبر Share ← Add to Home Screen لظهور الإشعارات في شريط الإشعارات.'
                      : 'عند التفعيل ستصلك الإشعارات فوراً داخل التطبيق وفي شريط إشعارات الموبايل والكمبيوتر مع عداد الأيقونة.'}
                  </p>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {env.permission !== 'granted' && env.isSupported && !env.needsIOSInstall && (
                      <button
                        type="button"
                        onClick={handleRequestPermission}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 text-xs font-bold text-white"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        <span>تفعيل شريط الإشعارات</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleTestNow}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#FF4D94]/45 bg-[#1A121C] px-3 text-xs font-semibold text-[#FF4D94] hover:bg-[#E11D84]/20 ${
                        env.permission === 'granted' || env.needsIOSInstall ? 'sm:col-span-2' : ''
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>اختبار الإشعار الآن</span>
                    </button>
                  </div>
                </div>

                {/* Delivery Channels */}
                <div className="space-y-2 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5">
                  <h3 className="text-xs font-bold text-[#F4F4F5]">قنوات التنبيه</h3>

                  <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 py-1">
                    <span className="flex items-center gap-2 text-xs text-zinc-200">
                      <Bell className="h-4 w-4 text-[#FF4D94]" />
                      <span>إشعارات منبثقة (Pop-up داخل التطبيق)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={notificationPrefs.inAppPopups}
                      onChange={(e) => updateNotificationPrefs({ inAppPopups: e.target.checked })}
                      className="h-4 w-4 accent-[#E11D84]"
                    />
                  </label>

                  <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 border-t border-[#23232F]/70 py-1">
                    <span className="flex items-center gap-2 text-xs text-zinc-200">
                      <BellRing className="h-4 w-4 text-[#FF4D94]" />
                      <span>شريط إشعارات الموبايل والكمبيوتر</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={notificationPrefs.osNotifications}
                      onChange={(e) =>
                        updateNotificationPrefs({ osNotifications: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#E11D84]"
                    />
                  </label>

                  <div className="flex min-h-[40px] items-center justify-between gap-3 border-t border-[#23232F]/70 py-1">
                    <label className="flex flex-1 cursor-pointer items-center gap-2 text-xs text-zinc-200">
                      {notificationPrefs.soundEnabled ? (
                        <Volume2 className="h-4 w-4 text-[#FF4D94]" />
                      ) : (
                        <VolumeX className="h-4 w-4 text-zinc-500" />
                      )}
                      <span>صوت التنبيه الفوري</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => playNotificationChime('standard')}
                        className="rounded-md border border-[#23232F] px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:border-[#FF4D94]/50 hover:text-[#FF4D94]"
                      >
                        معاينة
                      </button>
                      <input
                        type="checkbox"
                        aria-label="تفعيل صوت التنبيه"
                        checked={notificationPrefs.soundEnabled}
                        onChange={(e) =>
                          updateNotificationPrefs({ soundEnabled: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#E11D84]"
                      />
                    </div>
                  </div>

                  <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3 border-t border-[#23232F]/70 py-1">
                    <span className="flex items-center gap-2 text-xs text-zinc-200">
                      <Vibrate className="h-4 w-4 text-[#FF4D94]" />
                      <span>اهتزاز خفيف على الموبايل</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={notificationPrefs.vibrationEnabled}
                      onChange={(e) =>
                        updateNotificationPrefs({ vibrationEnabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#E11D84]"
                    />
                  </label>
                </div>

                {/* Quiet Hours */}
                <div className="space-y-3 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5">
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-bold text-[#F4F4F5]">
                      <Moon className="h-4 w-4 text-[#FF4D94]" />
                      <span>ساعات الهدوء (عدم الإزعاج)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={notificationPrefs.quietHoursEnabled}
                      onChange={(e) =>
                        updateNotificationPrefs({ quietHoursEnabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#E11D84]"
                    />
                  </label>

                  {notificationPrefs.quietHoursEnabled && (
                    <div className="space-y-2.5 border-t border-[#23232F]/70 pt-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] text-zinc-400">من الساعة</label>
                          <input
                            type="time"
                            value={notificationPrefs.quietStart}
                            onChange={(e) =>
                              updateNotificationPrefs({ quietStart: e.target.value })
                            }
                            className="num-ltr h-10 w-full rounded-lg border border-[#23232F] bg-[#121218] px-2.5 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-zinc-400">إلى الساعة</label>
                          <input
                            type="time"
                            value={notificationPrefs.quietEnd}
                            onChange={(e) => updateNotificationPrefs({ quietEnd: e.target.value })}
                            className="num-ltr h-10 w-full rounded-lg border border-[#23232F] bg-[#121218] px-2.5 text-xs text-white"
                          />
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-zinc-300">
                        <span>السماح للعوائق والتنبيهات العاجلة بتجاوز الهدوء</span>
                        <input
                          type="checkbox"
                          checked={notificationPrefs.allowUrgentInQuietHours}
                          onChange={(e) =>
                            updateNotificationPrefs({
                              allowUrgentInQuietHours: e.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-[#E11D84]"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Categories */}
                <div className="space-y-2 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5">
                  <h3 className="text-xs font-bold text-[#F4F4F5]">أنواع التنبيهات المفعّلة</h3>
                  {(
                    [
                      { key: 'tasks', label: 'المهام الجديدة والتسليمات' },
                      { key: 'reviews', label: 'الاعتمادات وطلبات التعديل' },
                      { key: 'blockers', label: 'العوائق (Blockers) والتصعيدات' },
                      { key: 'deadlines', label: 'تذكيرات المواعيد النهائية الذكية' },
                      { key: 'broadcasts', label: 'تنبيهات الإدارة العاجلة' },
                    ] as const
                  ).map((cat) => (
                    <label
                      key={cat.key}
                      className="flex min-h-[36px] cursor-pointer items-center justify-between gap-2 text-xs text-zinc-300"
                    >
                      <span>{cat.label}</span>
                      <input
                        type="checkbox"
                        checked={notificationPrefs.categories[cat.key]}
                        onChange={(e) =>
                          updateNotificationPrefs((prev) => ({
                            ...prev,
                            categories: {
                              ...prev.categories,
                              [cat.key]: e.target.checked,
                            },
                          }))
                        }
                        className="h-4 w-4 accent-[#E11D84]"
                      />
                    </label>
                  ))}
                </div>

                {/* Optional Advanced FCM Web Push (for Closed-App Background Push) */}
                <div className="space-y-2.5 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#FF4D94]" />
                    <h3 className="text-xs font-bold text-[#F4F4F5]">
                      إشعارات الخلفية المغلقة (FCM Web Push — اختياري)
                    </h3>
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-400">
                    {storageMode === 'firestore'
                      ? 'لو أضفت مفتاح Web Push (VAPID Key) من Firebase Cloud Messaging، سيتم ربط هذا الجهاز لاستقبال إشعارات Push حتى عند إغلاق المتصفح.'
                      : 'يتطلب تفعيل مفاتيح Firebase السحابية أولاً للعمل عبر الأجهزة.'}
                  </p>
                  {storageMode === 'firestore' && (
                    <>
                      <input
                        type="text"
                        value={vapidInput}
                        onChange={(e) => setVapidInput(e.target.value)}
                        placeholder="أدخل مفتاح VAPID Public Key (أو عبر VITE_FIREBASE_VAPID_KEY)"
                        className="num-ltr h-10 w-full rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-zinc-200 placeholder:text-zinc-600"
                      />
                      <button
                        type="button"
                        disabled={fcmLoading}
                        onClick={handleRegisterFcm}
                        className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]/50 hover:text-[#FF4D94] disabled:opacity-50"
                      >
                        {fcmLoading ? (
                          <span>جاري ربط الجهاز...</span>
                        ) : (
                          <>
                            <BellOff className="hidden h-3.5 w-3.5" />
                            <BellRing className="h-3.5 w-3.5" />
                            <span>ربط هذا الجهاز بـ FCM Push</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
