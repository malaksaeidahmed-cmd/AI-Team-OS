import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Megaphone,
  Send,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTeamOS } from '../../context/TeamOSContext';
import {
  DEPARTMENT_LIST,
  type BroadcastScope,
  type DepartmentId,
  type NotificationPriority,
} from '../../types/team';
import { getBroadcastRecipientIds } from '../../utils/notificationLogic';

interface QuickBroadcastModalProps {
  open: boolean;
  onClose: () => void;
}

const QUICK_TEMPLATES: Array<{
  label: string;
  title: string;
  message: string;
  priority: NotificationPriority;
  route: string;
}> = [
  {
    label: 'اجتماع خلال 10 دقائق',
    title: 'تذكير عاجل: الاجتماع سيبدأ بعد 10 دقائق',
    message: 'يرجى الاستعداد والدخول فوراً لمراجعة المهام وموقف الدفعة الأوفلاين.',
    priority: 'urgent',
    route: '/workspace',
  },
  {
    label: 'تحديث مهام اليوم',
    title: 'يرجى تحديث حالة مهامك الآن',
    message: 'برجاء تحديث نسبة الإنجاز أو تسجيل أي عائق (Blocker) قبل نهاية اليوم.',
    priority: 'normal',
    route: '/workspace',
  },
  {
    label: 'تجهيز يوم الإيفنت',
    title: 'تأكيد جاهزية غرفة يوم الإيفنت',
    message: 'يرجى مراجعة خطواتك الميدانية في وضع يوم الإيفنت وتأكيد اكتمال التجهيزات.',
    priority: 'urgent',
    route: '/workspace/event-day',
  },
];

export const QuickBroadcastModal: React.FC<QuickBroadcastModalProps> = ({ open, onClose }) => {
  const { db, currentUser, sendBroadcastNotification } = useTeamOS();
  const [scope, setScope] = useState<BroadcastScope>('all');
  const [department, setDepartment] = useState<DepartmentId>('content');
  const [targetUserId, setTargetUserId] = useState<string>('');
  const [priority, setPriority] = useState<NotificationPriority>('urgent');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [route, setRoute] = useState<string>('/workspace');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeMembers = useMemo(
    () =>
      db.users.filter(
        (u) => u.status === 'active' && u.id !== currentUser?.id && u.role !== 'admin'
      ),
    [currentUser?.id, db.users]
  );

  const effectiveTargetUserId = targetUserId || activeMembers[0]?.id || '';

  const previewRecipientCount = useMemo(
    () =>
      getBroadcastRecipientIds(
        db.users,
        {
          scope,
          department,
          targetUserId: effectiveTargetUserId,
        },
        currentUser?.id
      ).length,
    [currentUser?.id, db.users, department, effectiveTargetUserId, scope]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = sendBroadcastNotification({
      scope,
      department: scope === 'department' ? department : undefined,
      targetUserId: scope === 'user' ? effectiveTargetUserId : undefined,
      title,
      message,
      priority,
      route: route || undefined,
    });

    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'تعذر إرسال التنبيه.' });
      return;
    }

    setTitle('');
    setMessage('');
    setFeedback({
      type: 'ok',
      text: `تم إرسال التنبيه الفوري بنجاح إلى ${res.count} عضو.`,
    });
    window.setTimeout(() => {
      setFeedback(null);
      onClose();
    }, 900);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4">
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="إرسال تنبيه عاجل للفريق"
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-[#23232F] bg-[#121218] p-4 pb-6 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#F4F4F5]">
                    إرسال تنبيه فوري للفريق
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    يظهر فوراً كـ Pop-up وفي شريط إشعارات الموبايل والكمبيوتر
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق نافذة إرسال التنبيه"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {/* Quick Templates */}
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-zinc-400">
                  قوالب سريعة (اضغط للتعبئة):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setTitle(tpl.title);
                        setMessage(tpl.message);
                        setPriority(tpl.priority);
                        setRoute(tpl.route);
                      }}
                      className="rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-[#FF4D94]/50 hover:text-[#FF4D94]"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Scope */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  المستلمون
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'all' as const, label: 'الفريق بالكامل' },
                    { id: 'department' as const, label: 'قسم محدد' },
                    { id: 'user' as const, label: 'عضو محدد' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setScope(opt.id)}
                      className={`min-h-[40px] rounded-xl border px-2 text-xs font-semibold transition-colors ${
                        scope === opt.id
                          ? 'border-[#FF4D94] bg-[#E11D84]/15 text-[#FF4D94]'
                          : 'border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {scope === 'department' && (
                  <select
                    aria-label="اختر القسم المستهدف"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as DepartmentId)}
                    className="mt-2.5 h-11 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  >
                    {DEPARTMENT_LIST.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nameAr}
                      </option>
                    ))}
                  </select>
                )}

                {scope === 'user' && (
                  <select
                    aria-label="اختر العضو المستهدف"
                    value={effectiveTargetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    className="mt-2.5 h-11 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  >
                    {activeMembers.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.fullName} (@{member.username})
                      </option>
                    ))}
                  </select>
                )}

                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <Users className="h-3.5 w-3.5 text-[#FF4D94]" />
                  <span>
                    سيصل التنبيه فورياً إلى{' '}
                    <strong className="num-ltr text-[#F4F4F5]">{previewRecipientCount}</strong> عضو
                    نشط
                  </span>
                </p>
              </div>

              {/* Priority Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPriority('normal')}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    priority === 'normal'
                      ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#60A5FA]'
                      : 'border-[#23232F] bg-[#0B0B0F] text-zinc-400'
                  }`}
                >
                  <Megaphone className="h-3.5 w-3.5" />
                  <span>تنبيه عادي</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPriority('urgent')}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    priority === 'urgent'
                      ? 'border-[#EF4444] bg-[#EF4444]/15 text-[#FCA5A5]'
                      : 'border-[#23232F] bg-[#0B0B0F] text-zinc-400'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>عاجل (صوت مميز)</span>
                </button>
              </div>

              {/* Title & Message */}
              <div>
                <label
                  htmlFor="broadcast-title"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  عنوان التنبيه
                </label>
                <input
                  id="broadcast-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: اجتماع مراجعة عاجل خلال 10 دقائق"
                  className="h-11 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="broadcast-message"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  نص الرسالة
                </label>
                <textarea
                  id="broadcast-message"
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="اكتب التفاصيل المطلوبة بوضوح..."
                  className="w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
                />
              </div>

              {/* Optional Destination Route */}
              <div>
                <label
                  htmlFor="broadcast-route"
                  className="mb-1.5 block text-xs font-semibold text-zinc-300"
                >
                  الصفحة التي تفتح عند الضغط على الإشعار
                </label>
                <select
                  id="broadcast-route"
                  value={route}
                  onChange={(e) => setRoute(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                >
                  <option value="/workspace">مهامي اليومية (مساحة العمل)</option>
                  <option value="/workspace/event-day">وضع يوم الإيفنت</option>
                  <option value="/workspace/sops">قوالب وإجراءات SOP</option>
                  <option value="">الصفحة الرئيسية فقط</option>
                </select>
              </div>

              {feedback && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                    feedback.type === 'ok'
                      ? 'border-[#22C55E]/40 bg-[#0D1E14] text-[#4ADE80]'
                      : 'border-[#EF4444]/40 bg-[#1F0F13] text-[#FCA5A5]'
                  }`}
                >
                  {feedback.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl border border-[#23232F] bg-[#0B0B0F] px-4 text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={previewRecipientCount === 0}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>إرسال التنبيه الفوري</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
