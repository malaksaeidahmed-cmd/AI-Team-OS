import React from 'react';
import { Bell, CheckCheck, CheckCircle2, ClipboardList, RotateCcw, Send, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTeamOS } from '../../context/TeamOSContext';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({ open, onClose }) => {
  const { userNotifications, unreadNotificationsCount, markNotificationRead, markAllNotificationsRead } =
    useTeamOS();

  const renderIcon = (type: string) => {
    switch (type) {
      case 'approved':
        return <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />;
      case 'revision':
        return <RotateCcw className="h-4 w-4 text-[#EF4444]" />;
      case 'submission':
        return <Send className="h-4 w-4 text-[#3B82F6]" />;
      case 'task_assigned':
        return <ClipboardList className="h-4 w-4 text-[#CCFF00]" />;
      default:
        return <Bell className="h-4 w-4 text-zinc-400" />;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
          <button
            type="button"
            aria-label="إغلاق لوحة الإشعارات"
            onClick={onClose}
            className="flex-1 cursor-default"
          />
          <motion.aside
            initial={{ x: -320, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -320, opacity: 0.6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="flex h-full w-full max-w-md flex-col border-r border-[#1F1F23] bg-[#0E0E10]"
          >
            <div className="flex items-center justify-between border-b border-[#1F1F23] px-5 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#F4F4F5]">الإشعارات والتنبيهات</h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  لديك <span className="num-ltr text-[#CCFF00]">{unreadNotificationsCount}</span> إشعار غير مقروء
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#1F1F23] px-2.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>تحديد الكل كمقروء</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 divide-y divide-[#1F1F23] overflow-y-auto">
              {userNotifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <Bell className="h-8 w-8 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-300">لا توجد إشعارات حالياً</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    ستظهر هنا تنبيهات المهام الجديدة والتسليمات وطلبات التعديل فور حدوثها.
                  </p>
                </div>
              ) : (
                userNotifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => markNotificationRead(item.id)}
                    className={`flex w-full items-start gap-3 px-5 py-4 text-right transition-colors hover:bg-[#141418] ${
                      !item.read ? 'bg-[#12140D]' : ''
                    }`}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#16161A]">
                      {renderIcon(item.type)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[#F4F4F5]">{item.title}</p>
                        {!item.read && (
                          <span className="text-[11px] font-semibold text-[#CCFF00]">جديد</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-400">{item.message}</p>
                      <p className="num-ltr mt-1.5 text-[11px] text-zinc-500">
                        {new Date(item.createdAt).toLocaleString('en-GB', {
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
