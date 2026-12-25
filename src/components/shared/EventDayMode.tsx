import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckSquare,
  Clock,
  MessageCircle,
  Plus,
  RotateCcw,
  Square,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useTeamOS } from '../../context/TeamOSContext';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  type DepartmentId,
  type EventPhase,
} from '../../types/team';
import { buildWhatsAppEscalationUrl, isTaskOverdue } from '../../utils/taskLogic';

const PHASE_META: Record<EventPhase, { labelAr: string; timeHintAr: string }> = {
  pre_event: { labelAr: 'قبل وصول المتدربين', timeHintAr: 'تجهيز القاعة والتقنيات' },
  doors_open: { labelAr: 'فتح القاعة والاستقبال', timeHintAr: 'تسجيل الحضور والـ QR' },
  live_session: { labelAr: 'أثناء المحاضرة والورشة', timeHintAr: 'التصوير والتوثيق المباشر' },
  wrap_up: { labelAr: 'ختام اليوم التدريبي', timeHintAr: 'التقييم والتاسك العملي' },
};

const PHASES: EventPhase[] = ['pre_event', 'doors_open', 'live_session', 'wrap_up'];

export const EventDayMode: React.FC = () => {
  const {
    db,
    currentUser,
    toggleEventChecklistItem,
    addEventChecklistItem,
    resetEventChecklist,
  } = useTeamOS();

  const [phaseFilter, setPhaseFilter] = useState<EventPhase | 'all'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPhase, setNewPhase] = useState<EventPhase>('pre_event');
  const [newDept, setNewDept] = useState<DepartmentId>('logistics_events');
  const [newOwner, setNewOwner] = useState(currentUser?.fullName || '');
  const [newCritical, setNewCritical] = useState(true);

  const isManager = currentUser?.role === 'admin' || currentUser?.role === 'team_lead';

  const items = db.eventChecklist;
  const completedCount = items.filter((i) => i.checked).length;
  const progressPercent =
    items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const filteredItems = useMemo(
    () =>
      phaseFilter === 'all' ? items : items.filter((item) => item.phase === phaseFilter),
    [items, phaseFilter]
  );

  // Overdue or Blocked tasks needing instant WhatsApp escalation on Event Day
  const escalationTasks = useMemo(
    () =>
      db.tasks.filter(
        (t) => t.status !== 'completed' && (isTaskOverdue(t) || Boolean(t.blocked))
      ),
    [db.tasks]
  );

  const handleAdd = (e: React.FormEvent) => {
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

  return (
    <div className="space-y-6">
      {/* Event Day Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FF4D94]">
            <CalendarCheck2 className="h-4 w-4" />
            <span>غرفة عمليات اليوم الميداني الأوفلاين</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            وضع يوم الإيفنت (Day-of-Event Mode)
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            تأكيد خطوات تشغيل القاعة بالوقت الفعلي (Timestamped) مع تصعيد فوري عبر واتساب للمهام المتأخرة أو المحظورة.
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          {isManager && (
            <button
              type="button"
              onClick={resetEventChecklist}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-zinc-300 hover:border-zinc-600 hover:text-white whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>تصفير اليوم</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3.5 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap ${
              !isManager ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>إضافة خطوة ميدانية</span>
          </button>
        </div>
      </div>

      {/* Live Readiness Progress Bar Card */}
      <section className="rounded-2xl border border-[#23232F] bg-[#121218] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-zinc-400">جاهزية يوم المحاضرة الأوفلاين</p>
            <p className="mt-1 flex flex-wrap items-baseline gap-2">
              <span className="num-ltr text-3xl font-extrabold text-[#F4F4F5]">
                {progressPercent}%
              </span>
              <span className="text-xs font-medium text-zinc-400">
                (<span className="num-ltr">{completedCount}</span> من{' '}
                <span className="num-ltr">{items.length}</span> خطوة مكتملة)
              </span>
            </p>
          </div>
          <span
            className={`text-xs font-bold ${
              progressPercent === 100
                ? 'text-[#22C55E]'
                : progressPercent >= 60
                ? 'text-[#FF4D94]'
                : 'text-[#F59E0B]'
            }`}
          >
            {progressPercent === 100
              ? 'القاعة جاهزة 100% لاستقبال المتدربين'
              : 'جاري استكمال تجهيزات التشغيل'}
          </span>
        </div>

        <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-[#23232F]">
          <motion.div
            initial={false}
            animate={{ width: `${progressPercent}%` }}
            transition={{ duration: 0.35 }}
            className="h-full rounded-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00]"
          />
        </div>
      </section>

      {/* Quick Add Item Form */}
      {showAddForm && (
        <form
          onSubmit={handleAdd}
          className="space-y-3 rounded-xl border border-[#23232F] bg-[#121218] p-4 text-xs"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="عنوان الخطوة الميدانية (مثال: تجهيز مشترك كهرباء للصف الأول)"
              className="min-h-[42px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:col-span-2"
            />
            <select
              value={newPhase}
              onChange={(e) => setNewPhase(e.target.value as EventPhase)}
              className="min-h-[42px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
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
              className="min-h-[42px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
            >
              {DEPARTMENT_LIST.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nameAr}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <input
                type="text"
                value={newOwner}
                onChange={(e) => setNewOwner(e.target.value)}
                placeholder="المسؤول عن الخطوة"
                className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] sm:w-auto"
              />
              <label className="inline-flex items-center gap-2 text-zinc-300">
                <input
                  type="checkbox"
                  checked={newCritical}
                  onChange={(e) => setNewCritical(e.target.checked)}
                  className="h-4 w-4 accent-[#FF4D94]"
                />
                <span>خطوة حرجة لبدء المحاضرة</span>
              </label>
            </div>
            <button
              type="submit"
              className="min-h-[42px] w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white sm:w-auto"
            >
              إضافة للقائمة
            </button>
          </div>
        </form>
      )}

      {/* Main 2-Column Layout: Checklist + Rapid WhatsApp Escalations */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Timestamped Event Checklist (8 cols) */}
        <section className="min-w-0 space-y-4 xl:col-span-8">
          {/* Phase Filter Tabs */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
            <button
              type="button"
              onClick={() => setPhaseFilter('all')}
              className={`min-h-[36px] shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                phaseFilter === 'all'
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                  : 'bg-[#121218] text-zinc-400 hover:text-white'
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
                  className={`min-h-[36px] shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    phaseFilter === phase
                      ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                      : 'bg-[#121218] text-zinc-400 hover:text-white'
                  }`}
                >
                  {PHASE_META[phase].labelAr}{' '}
                  <span className="num-ltr opacity-80">
                    ({pDone}/{pItems.length})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5">
            {filteredItems.map((item) => {
              const waUrl = buildWhatsAppEscalationUrl(
                item.ownerPhone,
                `تذكير عاجل من غرفة عمليات TEAM OS (يوم الإيفنت): يرجى تأكيد إنجاز "${item.title}" الآن.`
              );
              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-center ${
                    item.checked
                      ? 'border-[#22C55E]/30 bg-[#0F1712]'
                      : item.isCritical
                      ? 'border-[#2B2B3A] bg-[#121218]'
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
                        className={`text-sm font-semibold leading-snug ${
                          item.checked ? 'text-zinc-400 line-through' : 'text-[#F4F4F5]'
                        }`}
                      >
                        {item.title}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-400">
                        <span>{DEPARTMENTS[item.department].shortAr}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.ownerName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{PHASE_META[item.phase].labelAr}</span>
                        {item.isCritical && !item.checked && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-bold text-[#EF4444]">حرج</span>
                          </>
                        )}
                      </div>
                      {item.checked && item.checkedAt && (
                        <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#22C55E]">
                          <Clock className="h-3 w-3" />
                          <span>
                            تم التأكيد بواسطة {item.checkedBy || 'الفريق'} الساعة{' '}
                            <span className="num-ltr">
                              {new Date(item.checkedAt).toLocaleTimeString('en-GB', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </span>
                        </p>
                      )}
                    </div>
                  </button>

                  {!item.checked && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-3 text-xs font-semibold text-[#86EFAC] transition-colors hover:bg-[#22C55E]/20 whitespace-nowrap sm:w-auto"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>تنبيه واتساب</span>
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Rapid Overdue & Blocked WhatsApp Escalations (4 cols) */}
        <aside className="min-w-0 space-y-4 xl:col-span-4">
          <section className="rounded-xl border border-[#EF4444]/35 bg-[#121218] p-5">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
                <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                  تصعيد فوري عبر واتساب ({escalationTasks.length})
                </h3>
              </div>
            </div>

            {escalationTasks.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                ممتاز! لا توجد مهام متأخرة أو محظورة تتطلب تصعيداً الآن.
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {escalationTasks.map((task) => {
                  const assignee = db.users.find((u) => u.id === task.assigneeId);
                  const waLink = buildWhatsAppEscalationUrl(
                    assignee?.profile?.phone,
                    `تصعيد عاجل من TEAM OS (${db.settings.diplomaBatchName}): المهمة "${task.title}" ${
                      task.blocked
                        ? `محظورة بسبب: ${task.blockerReason}`
                        : `متجاوزة للموعد النهائي (${task.deadline})`
                    }. يرجى التحديث فوراً.`
                  );
                  return (
                    <div
                      key={task.id}
                      className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#EF4444]">
                          {task.blocked ? 'محظورة (Blocked)' : `متأخرة (${task.deadline})`}
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {DEPARTMENTS[task.department].shortAr}
                        </span>
                      </div>
                      <p className="mt-1.5 font-semibold text-[#F4F4F5]">{task.title}</p>
                      <p className="mt-1 text-[11px] text-zinc-400">
                        المسؤول: {assignee?.fullName || 'غير مُسند'}
                      </p>
                      {task.blocked && task.blockerReason && (
                        <p className="mt-1.5 text-[11px] text-[#FCA5A5]">
                          السبب: {task.blockerReason}
                        </p>
                      )}
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#22C55E] px-3 text-xs font-extrabold text-[#0B0B0F] transition-colors hover:bg-[#16a34a]"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>تصعيد فوري على واتساب (wa.me)</span>
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};
