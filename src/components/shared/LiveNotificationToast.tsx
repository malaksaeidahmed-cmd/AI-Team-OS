import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  ArrowUpLeft,
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  Megaphone,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import type { AppNotification } from '../../types/team';
import { isUrgentNotification, resolveNotificationRoute } from '../../utils/notificationLogic';

interface SingleToastProps {
  notification: AppNotification;
  onDismiss: (id: string) => void;
  onOpen: (notification: AppNotification) => void;
}

const SingleLiveToast: React.FC<SingleToastProps> = ({ notification, onDismiss, onOpen }) => {
  const [paused, setPaused] = useState(false);
  const urgent = isUrgentNotification(notification);
  const durationMs = urgent ? 10000 : 6500;

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      onDismiss(notification.id);
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, notification.id, onDismiss, paused]);

  const accentStyle = (() => {
    if (urgent || notification.type === 'blocked' || notification.type === 'escalation') {
      return {
        bar: 'bg-[#EF4444]',
        border: 'border-[#EF4444]/60',
        iconBg: 'bg-[#EF4444]/15 text-[#F87171]',
        badge: 'bg-[#EF4444]/20 text-[#FCA5A5]',
        badgeText: 'عاجل',
      };
    }
    if (notification.type === 'approved') {
      return {
        bar: 'bg-[#22C55E]',
        border: 'border-[#22C55E]/45',
        iconBg: 'bg-[#22C55E]/15 text-[#4ADE80]',
        badge: 'bg-[#22C55E]/15 text-[#4ADE80]',
        badgeText: 'تم',
      };
    }
    if (notification.type === 'deadline' || notification.type === 'revision') {
      return {
        bar: 'bg-[#F59E0B]',
        border: 'border-[#F59E0B]/50',
        iconBg: 'bg-[#F59E0B]/15 text-[#FBBF24]',
        badge: 'bg-[#F59E0B]/15 text-[#FCD34D]',
        badgeText: notification.type === 'deadline' ? 'موعد' : 'تعديل',
      };
    }
    return {
      bar: 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00]',
      border: 'border-[#FF4D94]/45',
      iconBg: 'bg-[#E11D84]/15 text-[#FF4D94]',
      badge: 'bg-[#E11D84]/15 text-[#FF4D94]',
      badgeText: 'تنبيه',
    };
  })();

  const renderIcon = () => {
    switch (notification.type) {
      case 'blocked':
      case 'escalation':
        return <AlertOctagon className="h-4 w-4" />;
      case 'approved':
        return <CheckCircle2 className="h-4 w-4" />;
      case 'revision':
        return <RotateCcw className="h-4 w-4" />;
      case 'submission':
        return <Send className="h-4 w-4" />;
      case 'task_assigned':
        return <ClipboardList className="h-4 w-4" />;
      case 'deadline':
        return <Clock className="h-4 w-4" />;
      case 'broadcast':
        return <Megaphone className="h-4 w-4" />;
      default:
        return <Bell className="h-4 w-4" />;
    }
  };

  return (
    <motion.div
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      initial={{ opacity: 0, y: -18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -14 }}
      transition={{ duration: 0.2 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-2xl border ${accentStyle.border} bg-[#121218] shadow-2xl shadow-black/85`}
    >
      {/* Top gradient/color accent bar */}
      <div className={`h-1 w-full ${accentStyle.bar}`} />

      <div className="flex items-start gap-3 p-3.5">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accentStyle.iconBg}`}
        >
          {renderIcon()}
        </div>

        <button
          type="button"
          onClick={() => onOpen(notification)}
          className="min-w-0 flex-1 text-right focus:outline-none"
        >
          <div className="flex items-center gap-2">
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${accentStyle.badge}`}>
              {accentStyle.badgeText}
            </span>
            <p className="truncate text-xs font-bold text-[#F4F4F5] sm:text-sm">
              {notification.title}
            </p>
          </div>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-300">
            {notification.message}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate text-zinc-500">
              {notification.senderName ? `من: ${notification.senderName}` : 'إسلام سعيد | TEAM OS'}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#FF4D94]">
              <span>عرض التفاصيل</span>
              <ArrowUpLeft className="h-3 w-3" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onDismiss(notification.id)}
          aria-label="إغلاق التنبيه المنبثق"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#1E1E2A] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Static crisp bottom accent bar */}
      <div className={`h-[2px] w-full opacity-55 ${accentStyle.bar}`} />
    </motion.div>
  );
};

export const LiveNotificationToast: React.FC = () => {
  const { currentUser, livePopups, dismissLivePopup, markNotificationRead } = useTeamOS();
  const navigate = useNavigate();

  // Listen for Service Worker notificationclick deep-link messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; route?: string; notificationId?: string }
        | undefined;
      if (!data || data.type !== 'TEAMOS_NOTIFICATION_CLICK') return;
      if (data.notificationId) {
        markNotificationRead(data.notificationId);
      }
      if (data.route && data.route.startsWith('/')) {
        navigate(data.route);
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [markNotificationRead, navigate]);

  if (!currentUser || livePopups.length === 0) return null;

  const handleOpen = (notification: AppNotification) => {
    markNotificationRead(notification.id);
    dismissLivePopup(notification.id);
    const route = resolveNotificationRoute(notification, currentUser.role);
    navigate(route);
  };

  return (
    <div
      aria-label="الإشعارات الفورية المنبثقة"
      className="no-print pointer-events-none fixed top-[62px] right-3 left-3 z-[60] flex flex-col gap-2.5 sm:top-[72px] sm:right-auto sm:left-1/2 sm:w-[420px] sm:-translate-x-1/2"
    >
      <AnimatePresence>
        {livePopups.map((notif) => (
          <SingleLiveToast
            key={notif.id}
            notification={notif}
            onDismiss={dismissLivePopup}
            onOpen={handleOpen}
          />
        ))}
      </AnimatePresence>
    </div>
  );
};
