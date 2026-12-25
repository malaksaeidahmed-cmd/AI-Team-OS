import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Copy, PlusCircle, Search } from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import { DEPARTMENTS } from '../../types/team';

export const EmployeeSOPs: React.FC = () => {
  const { db, currentUser, applySOPToTask } = useTeamOS();
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedMsg, setAppliedMsg] = useState('');

  if (!currentUser) return null;

  const activeTasks = useMemo(
    () =>
      db.tasks.filter(
        (t) =>
          t.assigneeId === currentUser.id &&
          t.status !== 'completed'
      ),
    [db.tasks, currentUser.id]
  );

  const sortedSOPs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...db.sopTemplates]
      .filter((s) => {
        if (!q) return true;
        return `${s.title} ${s.items.join(' ')}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aMine = a.department === currentUser.department ? 1 : 0;
        const bMine = b.department === currentUser.department ? 1 : 0;
        return bMine - aMine;
      });
  }, [db.sopTemplates, search, currentUser.department]);

  const handleCopy = async (id: string, title: string, items: string[]) => {
    const text = `${title}\n${items.map((it, idx) => `${idx + 1}. ${it}`).join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            قوالب إجراءات التشغيل وقوائم التحقق (SOP)
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            قوائم مرجعية جاهزة لضمان أعلى جودة تنفيذ قبل كل محاضرة أو نشر أو مكالمة مبيعات.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في قوالب SOP..."
            aria-label="بحث في القوالب"
            className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#121218] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
          />
        </div>
      </div>

      {appliedMsg && (
        <div
          role="status"
          className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-3 text-xs text-[#86EFAC]"
        >
          {appliedMsg}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {sortedSOPs.map((sop) => {
          const isMyDept = sop.department === currentUser.department;
          return (
            <article
              key={sop.id}
              className="flex flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={isMyDept ? 'font-bold text-[#FF4D94]' : 'text-zinc-400'}>
                    {sop.department === 'all' ? 'عام للفريق' : DEPARTMENTS[sop.department].nameAr}
                  </span>
                  <span className="num-ltr text-zinc-500">{sop.items.length} خطوات</span>
                </div>

                <h3 className="mt-2 flex items-center gap-2 font-display text-base font-bold text-[#F4F4F5]">
                  <BookOpen className="h-4 w-4 shrink-0 text-[#FF4D94]" />
                  <span>{sop.title}</span>
                </h3>

                <ol className="mt-3.5 space-y-2 text-xs text-zinc-300">
                  {sop.items.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      <span className="num-ltr ml-1.5 font-semibold text-zinc-500">{idx + 1}.</span>
                      {item}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#23232F] pt-4">
                <button
                  type="button"
                  onClick={() => handleCopy(sop.id, sop.title, sop.items)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94] hover:text-[#FF4D94]"
                >
                  {copiedId === sop.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>نسخ القائمة</span>
                    </>
                  )}
                </button>

                {activeTasks.length > 0 && (
                  <div className="flex flex-1 items-center gap-1.5">
                    <PlusCircle className="h-3.5 w-3.5 shrink-0 text-[#FF4D94]" />
                    <select
                      aria-label={`إضافة قالب ${sop.title} إلى مهمة`}
                      defaultValue=""
                      onChange={(e) => {
                        const tid = e.target.value;
                        if (!tid) return;
                        applySOPToTask(tid, sop.id);
                        const taskName = activeTasks.find((t) => t.id === tid)?.title || '';
                        setAppliedMsg(`تمت إضافة خطوات "${sop.title}" إلى مهمة "${taskName}".`);
                        e.target.value = '';
                      }}
                      className="min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-zinc-300"
                    >
                      <option value="">إدراج داخل مهمة نشطة...</option>
                      {activeTasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
