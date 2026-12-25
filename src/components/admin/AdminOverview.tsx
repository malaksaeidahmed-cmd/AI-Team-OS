import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  Clock,
  MessageSquareText,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  type DepartmentId,
  type TaskStatus,
} from '../../types/team';
import { computeTeamKPIs } from '../../utils/analytics';
import { filterTasks, formatDeadlineCountdown } from '../../utils/taskLogic';

export const AdminOverview: React.FC = () => {
  const { db } = useTeamOS();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');

  const kpis = useMemo(
    () => computeTeamKPIs(db.tasks, db.users, db.checkIns),
    [db.tasks, db.users, db.checkIns]
  );

  const filteredTasks = useMemo(
    () =>
      filterTasks(db.tasks, {
        search,
        department: deptFilter,
        status: statusFilter,
      }),
    [db.tasks, search, deptFilter, statusFilter]
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayCheckIns = useMemo(
    () => db.checkIns.filter((c) => c.date === todayStr).slice(0, 5),
    [db.checkIns, todayStr]
  );

  const getUserName = (id: string | null) => {
    if (!id) return 'غير مُسند';
    return db.users.find((u) => u.id === id)?.fullName || 'عضو غير معروف';
  };

  const kpiCards = [
    {
      label: 'إجمالي المهام',
      value: String(kpis.totalTasks),
      sub: `${kpis.inReviewTasks} بانتظار المراجعة`,
      accent: false,
    },
    {
      label: 'نسبة الإنجاز',
      value: `${kpis.completedPercent}%`,
      sub: `${kpis.completedTasks} من ${kpis.totalTasks} مكتملة`,
      accent: true,
    },
    {
      label: 'مهام متأخرة',
      value: String(kpis.overdueTasks),
      sub: kpis.overdueTasks > 0 ? 'تحتاج متابعة فورية' : 'الجدول منتظم بالكامل',
      danger: kpis.overdueTasks > 0,
    },
    {
      label: 'أعضاء الفريق النشطون',
      value: String(kpis.activeMembers),
      sub: 'عبر 5 مسارات تشغيل',
      accent: false,
    },
    {
      label: 'متوسط أداء الفريق',
      value: `${kpis.avgPerformanceScore}/100`,
      sub: `متوسط الجودة ${kpis.avgStarRating} / 5`,
      accent: false,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-400">{db.settings.diplomaBatchName}</p>
          <h2 className="mt-1 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            نظرة عامة على التشغيل اليومي
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/admin/board"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#1F1F23] bg-[#0E0E10] px-4 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-zinc-700 whitespace-nowrap"
          >
            <span>مراجعة التسليمات ({kpis.inReviewTasks})</span>
            <ArrowUpLeft className="h-3.5 w-3.5" />
          </Link>
          <Link
            to="/admin/architect"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#CCFF00] px-4 text-xs font-bold text-[#050505] transition-colors hover:bg-[#d6ff33] whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            <span>تخطيط حملة بالذكاء الاصطناعي</span>
          </Link>
        </div>
      </div>

      {/* Live KPIs Grid */}
      <section aria-label="مؤشرات الأداء الرئيسية" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="flex flex-col justify-between rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-4"
          >
            <span className="text-xs font-medium text-zinc-400">{kpi.label}</span>
            <p
              className={`num-ltr mt-3 text-2xl font-extrabold sm:text-3xl ${
                kpi.accent
                  ? 'text-[#CCFF00]'
                  : kpi.danger
                  ? 'text-[#EF4444]'
                  : 'text-[#F4F4F5]'
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-2 text-[11px] text-zinc-500">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* Main 2-Column Operations Area */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Tasks Table & Quick Filters (8 cols) */}
        <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-4 sm:p-5 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1F23] pb-4">
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              سجل المهام السريع
              <span className="num-ltr mr-2 text-xs font-medium text-zinc-400">
                ({filteredTasks.length})
              </span>
            </h3>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث في المهام..."
                aria-label="بحث في المهام"
                className="min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#CCFF00] focus:outline-none"
              />
            </div>
          </div>

          {/* Interactive Department Filter Bar */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDeptFilter('all')}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                deptFilter === 'all'
                  ? 'bg-[#CCFF00] font-bold text-[#050505]'
                  : 'bg-[#16161A] text-zinc-400 hover:text-white'
              }`}
            >
              كل المسارات
            </button>
            {DEPARTMENT_LIST.map((dept) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => setDeptFilter(dept.id)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  deptFilter === dept.id
                    ? 'bg-[#CCFF00] font-bold text-[#050505]'
                    : 'bg-[#16161A] text-zinc-400 hover:text-white'
                }`}
              >
                {dept.shortAr}
              </button>
            ))}
          </div>

          {/* Interactive Status Filter Bar */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-b border-[#1F1F23] pb-3.5">
            {(['all', 'todo', 'in_progress', 'in_review', 'needs_revision', 'completed'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-zinc-800 text-[#F4F4F5]'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {st === 'all' ? 'جميع الحالات' : TASK_STATUS_META[st].labelAr}
                </button>
              )
            )}
          </div>

          {/* Task Rows */}
          <div className="mt-2 divide-y divide-[#1F1F23]">
            {filteredTasks.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-zinc-300">لا توجد مهام مطابقة للفلاتر الحالية</p>
                <p className="mt-1 text-xs text-zinc-500">جرّب تغيير القسم أو الحالة أو إنشاء خطة جديدة.</p>
              </div>
            ) : (
              filteredTasks.slice(0, 8).map((task) => {
                const statusMeta = TASK_STATUS_META[task.status];
                const priorityMeta = TASK_PRIORITY_META[task.priority];
                const countdown = formatDeadlineCountdown(task.deadline, task.status);
                return (
                  <div
                    key={task.id}
                    className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#F4F4F5]">{task.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                        <span>{DEPARTMENTS[task.department].shortAr}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getUserName(task.assigneeId)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={priorityMeta.textClass}>أولوية {priorityMeta.labelAr}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="text-right sm:text-left">
                        <p className={`text-xs font-semibold ${statusMeta.textClass}`}>
                          {statusMeta.labelAr}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] ${
                            countdown.isLate ? 'font-semibold text-[#EF4444]' : 'text-zinc-500'
                          }`}
                        >
                          {countdown.text}
                        </p>
                      </div>
                      <Link
                        to="/admin/board"
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-[#1F1F23] px-3 text-xs font-medium text-zinc-300 hover:border-[#CCFF00]/50 hover:text-[#CCFF00] whitespace-nowrap"
                      >
                        فتح
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right/Secondary Column: Activity Feed & Daily Check-ins (4 cols) */}
        <div className="space-y-6 xl:col-span-4">
          {/* Activity Feed */}
          <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-[#1F1F23] pb-3.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#CCFF00]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">آخر تحديثات الفريق</h3>
              </div>
              <span className="num-ltr text-[11px] text-zinc-500">{db.activities.length} نشاط</span>
            </div>

            <div className="mt-3 divide-y divide-[#1F1F23]">
              {db.activities.slice(0, 6).map((act) => (
                <div key={act.id} className="py-3 first:pt-1 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-[#F4F4F5]">{act.actorName}</p>
                    <span className="num-ltr text-[10px] text-zinc-500">
                      {new Date(act.timestamp).toLocaleTimeString('en-GB', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#CCFF00]">{act.action}</p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">{act.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Daily Standups Summary */}
          <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-[#1F1F23] pb-3.5">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-[#3B82F6]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">متابعات اليوم (Check-ins)</h3>
              </div>
              <span className="num-ltr text-[11px] text-zinc-500">{todayCheckIns.length} اليوم</span>
            </div>

            {todayCheckIns.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                لم يسجل أي عضو متابعته اليومية بعد.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[#1F1F23]">
                {todayCheckIns.map((chk) => (
                  <div key={chk.id} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#F4F4F5]">{getUserName(chk.userId)}</p>
                      <span className="num-ltr text-[10px] text-zinc-500">{chk.date}</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-300">
                      <span className="text-[#22C55E]">أُنجز:</span> {chk.doneToday}
                    </p>
                    {chk.blockers && chk.blockers !== 'لا يوجد.' && chk.blockers !== 'لا يوجد عوائق.' && (
                      <p className="mt-1 flex items-start gap-1 text-xs text-[#F59E0B]">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>عائق: {chk.blockers}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Quick Operations Jump */}
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/admin/team"
              className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[#1F1F23] bg-[#0E0E10] px-4 py-3 transition-colors hover:border-[#CCFF00]/50"
            >
              <Users className="h-4 w-4 text-[#CCFF00]" />
              <span className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">إدارة الفريق</span>
            </Link>
            <Link
              to="/admin/analytics"
              className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[#1F1F23] bg-[#0E0E10] px-4 py-3 transition-colors hover:border-[#CCFF00]/50"
            >
              <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
              <span className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">التقرير التنفيذي</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Subtle overdue alert footer if any */}
      {kpis.overdueTasks > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EF4444]/30 bg-[#180C0D] px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-[#FCA5A5]">
            <Clock className="h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>
              يوجد حالياً <strong className="num-ltr text-white">{kpis.overdueTasks}</strong> مهمة متجاوزة للموعد النهائي وتحتاج إعادة جدولة أو مراجعة.
            </span>
          </div>
          <Link
            to="/admin/board"
            className="font-semibold text-[#CCFF00] hover:underline whitespace-nowrap"
          >
            الانتقال للوحة المهام
          </Link>
        </div>
      )}
    </div>
  );
};
