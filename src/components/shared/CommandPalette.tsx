import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  Kanban,
  LayoutDashboard,
  Megaphone,
  Search,
  Settings,
  Sparkles,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { DEPARTMENTS, TASK_STATUS_META } from '../../types/team';

interface CommandItem {
  id: string;
  group: 'إجراءات سريعة' | 'المهام' | 'أعضاء الفريق' | 'قوالب SOP';
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenBroadcast?: () => void;
  onOpenNotifications?: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onOpenBroadcast,
  onOpenNotifications,
}) => {
  const { db, currentUser, triggerTestNotification } = useTeamOS();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  const isManager = currentUser?.role === 'admin' || currentUser?.role === 'team_lead';
  const isAdmin = currentUser?.role === 'admin';

  const items = useMemo<CommandItem[]>(() => {
    if (!currentUser) return [];
    const list: CommandItem[] = [];

    if (isManager) {
      list.push(
        {
          id: 'nav-overview',
          group: 'إجراءات سريعة',
          title: 'مركز القيادة (Command Center)',
          subtitle: 'الملخص الصباحي، مؤشرات الأداء، خريطة الأحمال، والـ Leaderboard',
          icon: LayoutDashboard,
          onSelect: () => navigate('/admin'),
        },
        {
          id: 'nav-architect',
          group: 'إجراءات سريعة',
          title: 'تخطيط حملة بالذكاء الاصطناعي (AI Task Architect)',
          subtitle: 'توليد مهام موزعة على المسارات الخمسة من فكرة واحدة',
          icon: Sparkles,
          onSelect: () => navigate('/admin/architect'),
        },
        {
          id: 'nav-board',
          group: 'إجراءات سريعة',
          title: 'لوحة المهام والجدول الزمني (Kanban / Timeline)',
          subtitle: 'مراجعة التسليمات، تعديل المواعيد، ومتابعة الاعتماديات',
          icon: Kanban,
          onSelect: () => navigate('/admin/board'),
        },
        {
          id: 'nav-meet',
          group: 'إجراءات سريعة',
          title: 'بوابة الاجتماعات (TEAM OS Meet)',
          subtitle: 'غرف الفيديو المدمجة، اجتماع فوري، الملاحظات الحية، والتلخيص الذكي',
          icon: Video,
          onSelect: () => navigate('/admin/meet'),
        },
        {
          id: 'nav-knowledge',
          group: 'إجراءات سريعة',
          title: 'مركز المعرفة وإجراءات SOP (AI Search)',
          subtitle: 'البحث الذكي الموثّق في الأدلة التشغيلية والقوالب وسياسات العمل',
          icon: BookOpen,
          onSelect: () => navigate('/admin/knowledge'),
        },
        {
          id: 'nav-event',
          group: 'إجراءات سريعة',
          title: 'وضع يوم الإيفنت 2.0 (Event Ops)',
          subtitle: 'Run-of-Show، حضور QR، المناطق، الطوارئ، والتقرير الختامي AI',
          icon: CalendarCheck2,
          onSelect: () => navigate('/admin/event-day'),
        },
        {
          id: 'nav-analytics',
          group: 'إجراءات سريعة',
          title: 'التحليلات والتقرير التنفيذي (PDF + AI)',
          subtitle: 'تقييم 30/40/30، الرسوم البيانية، وتصدير التقرير للطباعة',
          icon: BarChart3,
          onSelect: () => navigate('/admin/analytics'),
        },
        {
          id: 'nav-team',
          group: 'إجراءات سريعة',
          title: 'إدارة الفريق والبطاقات الرقمية',
          subtitle: 'عرض ملفات الأعضاء، نقاط XP، والبطاقات الرقمية',
          icon: Users,
          onSelect: () => navigate('/admin/team'),
        }
      );
      if (isAdmin) {
        list.push({
          id: 'nav-settings',
          group: 'إجراءات سريعة',
          title: 'الإعدادات، سجل التدقيق (Audit Log)، و Google Sheets',
          subtitle: 'النسخ الاحتياطي JSON، ربط Webhook، ومراجعة سجل الأمان',
          icon: Settings,
          onSelect: () => navigate('/admin/settings'),
        });
      }
    } else {
      list.push(
        {
          id: 'emp-tasks',
          group: 'إجراءات سريعة',
          title: 'مساحة مهامي اليومية',
          subtitle: 'تنفيذ المهام، الفحص الذكي قبل التسليم، والتبليغ عن العوائق',
          icon: ClipboardCheck,
          onSelect: () => navigate('/workspace'),
        },
        {
          id: 'emp-meet',
          group: 'إجراءات سريعة',
          title: 'بوابة الاجتماعات (TEAM OS Meet)',
          subtitle: 'انضم للاجتماعات المباشرة والمجدولة مع تسجيل حضور تلقائي',
          icon: Video,
          onSelect: () => navigate('/workspace/meet'),
        },
        {
          id: 'emp-event',
          group: 'إجراءات سريعة',
          title: 'وضع يوم الإيفنت (Event Day Checklist)',
          subtitle: 'تأكيد خطوات التشغيل الميداني الأوفلاين بالوقت الفعلي',
          icon: CalendarCheck2,
          onSelect: () => navigate('/workspace/event-day'),
        },
        {
          id: 'emp-progress',
          group: 'إجراءات سريعة',
          title: 'بطاقة الأداء، شارات XP، وبطاقة المتدرب الرقمية QR',
          subtitle: 'مؤشر التعيين 30/40/30 وبطاقة الحضور الأوفلاين',
          icon: BarChart3,
          onSelect: () => navigate('/workspace/progress'),
        },
        {
          id: 'emp-sops',
          group: 'إجراءات سريعة',
          title: 'مكتبة قوالب وإجراءات التشغيل (SOP)',
          subtitle: 'أدلة العمل القياسية لكل مسار',
          icon: BookOpen,
          onSelect: () => navigate('/workspace/sops'),
        }
      );
    }

    if (onOpenBroadcast) {
      list.push({
        id: 'action-broadcast',
        group: 'إجراءات سريعة',
        title: 'إرسال تنبيه عاجل فوري للفريق (Broadcast)',
        subtitle: 'يصل فوراً كـ Pop-up وفي شريط إشعارات الموبايل والكمبيوتر',
        icon: Megaphone,
        onSelect: () => onOpenBroadcast(),
      });
    }

    if (onOpenNotifications) {
      list.push({
        id: 'action-notif-center',
        group: 'إجراءات سريعة',
        title: 'مركز الإشعارات وتفضيلات التنبيه',
        subtitle: 'إدارة إشعارات الجهاز، الصوت، ساعات الهدوء، والاختبار الفوري',
        icon: BellRing,
        onSelect: () => onOpenNotifications(),
      });
    }

    list.push({
      id: 'action-test-notif',
      group: 'إجراءات سريعة',
      title: 'اختبار الإشعار الفوري الآن',
      subtitle: 'تجربة الـ Pop-up وصوت التنبيه وشريط إشعارات الجهاز',
      icon: BellRing,
      onSelect: () => {
        void triggerTestNotification();
      },
    });

    // Tasks
    const visibleTasks = isManager
      ? db.tasks
      : db.tasks.filter((t) => t.assigneeId === currentUser.id);
    visibleTasks.forEach((task) => {
      list.push({
        id: `task-${task.id}`,
        group: 'المهام',
        title: task.title,
        subtitle: `${DEPARTMENTS[task.department].shortAr} · ${TASK_STATUS_META[task.status].labelAr} · ${task.deadline}`,
        icon: Kanban,
        onSelect: () => navigate(isManager ? '/admin/board' : '/workspace'),
      });
    });

    // Team Members (Managers)
    if (isManager) {
      db.users
        .filter((u) => u.role !== 'admin')
        .forEach((user) => {
          list.push({
            id: `user-${user.id}`,
            group: 'أعضاء الفريق',
            title: user.fullName,
            subtitle: `${user.roleTitle} · @${user.username}${user.internCode ? ` · ${user.internCode}` : ''}`,
            icon: Users,
            onSelect: () => navigate('/admin/team'),
          });
        });
    }

    // SOP Templates
    db.sopTemplates.forEach((sop) => {
      list.push({
        id: `sop-${sop.id}`,
        group: 'قوالب SOP',
        title: sop.title,
        subtitle: `${sop.department === 'all' ? 'لجميع الأقسام' : DEPARTMENTS[sop.department].shortAr} · ${sop.items.length} خطوات`,
        icon: BookOpen,
        onSelect: () => navigate(isManager ? '/admin/knowledge' : '/workspace/sops'),
      });
    });

    return list;
  }, [currentUser, db.tasks, db.users, db.sopTemplates, isManager, isAdmin, navigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items
      .filter((item) =>
        `${item.title} ${item.subtitle} ${item.group}`.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [items, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      filtered[activeIdx].onSelect();
      onClose();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-16 backdrop-blur-sm sm:pt-24"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            role="dialog"
            aria-modal="true"
            aria-label="لوحة الأوامر والبحث السريع"
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#2B2B3A] bg-[#121218] shadow-2xl"
          >
            {/* Search Input Header */}
            <div className="flex items-center gap-3 border-b border-[#23232F] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[#FF4D94]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث عن مهمة، عضو، قالب SOP، أو إجراء ذكي..."
                className="w-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق البحث السريع"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-[#181822] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Results List */}
            <div className="max-h-[62vh] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  لا توجد نتائج مطابقة لـ «{query}». جرّب البحث باسم عضو أو مسار أو إجراء.
                </div>
              ) : (
                <div className="space-y-1">
                  {filtered.map((item, idx) => {
                    const Icon = item.icon;
                    const isSelected = idx === activeIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => {
                          item.onSelect();
                          onClose();
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-right transition-colors ${
                          isSelected
                            ? 'bg-gradient-to-l from-[#E11D84]/20 to-[#FF6B00]/15 text-white'
                            : 'text-zinc-300 hover:bg-[#181822]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                              isSelected
                                ? 'border-[#FF4D94]/50 bg-[#0B0B0F] text-[#FF4D94]'
                                : 'border-[#23232F] bg-[#0B0B0F] text-zinc-400'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[#F4F4F5]">{item.title}</p>
                            <p className="truncate text-[11px] text-zinc-400">{item.subtitle}</p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[10px] font-semibold text-zinc-500">
                          {item.group}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Keyboard Footer */}
            <div className="flex items-center justify-between border-t border-[#23232F] bg-[#0B0B0F] px-4 py-2 text-[11px] text-zinc-500">
              <span>التنقل بالأسهم ↑↓ · فتح عبر Enter</span>
              <span className="num-ltr">ESC للإغلاق</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
