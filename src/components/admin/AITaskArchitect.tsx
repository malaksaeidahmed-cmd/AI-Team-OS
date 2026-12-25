import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  type DepartmentId,
  type DraftTask,
  type TaskPriority,
} from '../../types/team';

const EXAMPLE_BRIEFS = [
  'إطلاق حملة التسجيل للدبلومة أوفلاين الأسبوع الجاي وتجهيز قاعة الافتتاح لـ 35 متدرب',
  'تنظيم ورشة مجانية تعريفية يوم السبت القادم لتحويل الحضور لحجوزات في الدفعة الجديدة',
  'حملة عرض الحجز المبكر لمدة 5 أيام مع تصوير شهادات خريجي الدفعة السابقة',
];

export const AITaskArchitect: React.FC = () => {
  const { db, currentUser, dispatchDraftTasks } = useTeamOS();
  const [brief, setBrief] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsApiKey, setNeedsApiKey] = useState(false);
  const [planSummary, setPlanSummary] = useState('');
  const [drafts, setDrafts] = useState<DraftTask[]>([]);
  const [dispatchedCount, setDispatchedCount] = useState<number | null>(null);

  const activeEmployees = db.users.filter((u) => u.role === 'employee' && u.status === 'active');

  const handleGenerate = async () => {
    if (brief.trim().length < 6) {
      setError('يرجى كتابة فكرة أو هدف الحملة بشكل واضح (6 أحرف على الأقل).');
      setNeedsApiKey(false);
      return;
    }
    setError('');
    setNeedsApiKey(false);
    setDispatchedCount(null);
    setLoading(true);
    try {
      const result = await aiService.generateTaskPlan(brief);
      const mappedWithAssignees = result.tasks.map((d) => {
        const defaultMember = activeEmployees.find((e) => e.department === d.department);
        return {
          ...d,
          assigneeId: defaultMember?.id || null,
        };
      });
      setPlanSummary(result.planSummary);
      setDrafts(mappedWithAssignees);
    } catch (err) {
      setNeedsApiKey(isApiKeyConfigError(err));
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر توليد خطة المهام حالياً. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setLoading(false);
    }
  };

  const updateDraft = <K extends keyof DraftTask>(id: string, key: K, value: DraftTask[K]) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updated = { ...d, [key]: value };
        if (key === 'department') {
          const deptMember = activeEmployees.find((e) => e.department === value);
          updated.assigneeId = deptMember?.id || null;
        }
        return updated;
      })
    );
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const addManualDraft = () => {
    const today = new Date().toISOString().slice(0, 10);
    setDrafts((prev) => [
      ...prev,
      {
        id: `draft-manual-${Date.now()}`,
        title: 'مهمة إضافية جديدة',
        description: '',
        department: 'content',
        assigneeId: activeEmployees.find((e) => e.department === 'content')?.id || null,
        priority: 'medium',
        deadline: today,
        estimatedHours: 2,
        definitionOfDone: 'تسليم المخرج النهائي ومراجعته.',
      },
    ]);
  };

  const handleApproveAndDispatch = () => {
    const validDrafts = drafts.filter((d) => d.title.trim().length > 0);
    if (validDrafts.length === 0) {
      setError('أضف مهمة واحدة صالحة على الأقل قبل الاعتماد والتوزيع.');
      return;
    }
    const count = dispatchDraftTasks(validDrafts);
    setDispatchedCount(count);
    setDrafts([]);
    setPlanSummary('');
    setBrief('');
  };

  return (
    <div className="space-y-6">
      {/* Input Architect Card */}
      <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF4D94]">
              <Sparkles className="h-4 w-4" />
              <span>مهندس المهام بالذكاء الاصطناعي</span>
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
              حوّل أي فكرة أو حملة إلى خطة مهام موزعة على الفريق
            </h2>
            <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
              اكتب الهدف أو الحملة في سطرين، وسيقوم Gemini بتقسيمها إلى مهام واضحة بمعايير إنجاز ومواعيد تسليم لكل قسم.
            </p>
          </div>
        </div>

        <div className="mt-5">
          <label htmlFor="architect-brief" className="block text-xs font-medium text-zinc-300">
            وصف الحملة أو الهدف المطلوب
          </label>
          <textarea
            id="architect-brief"
            rows={4}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="مثال: إطلاق حملة التسجيل للدبلومة أوفلاين الأسبوع الجاي وتجهيز قاعة الافتتاح..."
            className="mt-2 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 text-sm leading-relaxed text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
          />

          {/* Quick Example Buttons */}
          <div className="mt-3 space-y-1.5">
            <span className="block text-[11px] text-zinc-500">أمثلة جاهزة (اضغط للتعبئة):</span>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {EXAMPLE_BRIEFS.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setBrief(ex);
                    setError('');
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 py-2 text-right text-xs leading-relaxed text-zinc-300 transition-colors hover:border-[#FF4D94]/50 hover:text-white sm:w-auto sm:max-w-xs"
                >
                  <span className="line-clamp-2">{ex}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5 text-xs text-[#FCA5A5]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <div className="space-y-1">
                <p>{error}</p>
                {needsApiKey && currentUser?.role !== 'admin' && (
                  <p className="text-[11px] text-zinc-300">
                    يرجى التواصل مع المدير العام لإدخال مفتاح Gemini API من صفحة الإعدادات.
                  </p>
                )}
              </div>
            </div>
            {needsApiKey && currentUser?.role === 'admin' && (
              <Link
                to="/admin/settings"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3.5 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>إدخال المفتاح في الإعدادات</span>
              </Link>
            )}
          </div>
        )}

        {dispatchedCount !== null && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 p-3.5 text-xs text-[#86EFAC]"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
              <span>
                تم اعتماد وتوزيع <strong className="num-ltr text-white">{dispatchedCount}</strong> مهام بنجاح وإرسال الإشعارات لجميع الأعضاء.
              </span>
            </div>
            <Link
              to="/admin/board"
              className="font-bold text-[#FF4D94] hover:underline whitespace-nowrap"
            >
              عرض لوحة المهام
            </Link>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <span className="text-xs text-zinc-500">
            يتم توزيع المهام تلقائياً على المسارات الخمسة مع إمكانية التعديل الكامل قبل النشر.
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={handleGenerate}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-sm font-bold text-white transition-colors hover:from-[#FF0080] hover:to-[#FF8C00] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap sm:w-auto sm:px-6"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري تحليل الهدف وتوليد الخطة...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>توليد خطة المهام بالذكاء الاصطناعي</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="animate-pulse rounded-xl border border-[#23232F] bg-[#121218] p-5"
            >
              <div className="h-4 w-2/3 rounded bg-zinc-800" />
              <div className="mt-3 h-3 w-full rounded bg-zinc-900" />
              <div className="mt-2 h-3 w-4/5 rounded bg-zinc-900" />
              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="h-9 rounded bg-zinc-900" />
                <div className="h-9 rounded bg-zinc-900" />
                <div className="h-9 rounded bg-zinc-900" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Review & Approval Mode */}
      {!loading && drafts.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FF4D94]/30 bg-[#1A121C] px-5 py-4">
            <div className="max-w-2xl">
              <p className="text-xs font-bold text-[#FF4D94]">
                وضع المراجعة والاعتماد ({drafts.length} مهام مقترحة)
              </p>
              {planSummary && (
                <p className="mt-1 text-sm text-[#F4F4F5]">{planSummary}</p>
              )}
            </div>
            <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
              <button
                type="button"
                onClick={addManualDraft}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3.5 text-xs font-semibold text-zinc-200 hover:border-zinc-600 sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة مهمة للخطة</span>
              </button>
              <button
                type="button"
                onClick={handleApproveAndDispatch}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-extrabold text-white hover:from-[#FF0080] hover:to-[#FF8C00] sm:w-auto"
              >
                <Send className="h-4 w-4" />
                <span>اعتماد وتوزيع على الفريق</span>
              </button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {drafts.map((draft, idx) => (
              <article
                key={draft.id}
                className="rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="num-ltr text-xs font-bold text-[#FF4D94]">
                    #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeDraft(draft.id)}
                    aria-label={`حذف المهمة المقترحة ${draft.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-[#1A1A1F] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-2 space-y-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400">عنوان المهمة</label>
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => updateDraft(draft.id, 'title', e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm font-semibold text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400">الوصف التنفيذي</label>
                    <textarea
                      rows={2}
                      value={draft.description}
                      onChange={(e) => updateDraft(draft.id, 'description', e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-2.5 text-xs leading-relaxed text-zinc-200 focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400">القسم / المسار</label>
                      <select
                        value={draft.department}
                        onChange={(e) =>
                          updateDraft(draft.id, 'department', e.target.value as DepartmentId)
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      >
                        {DEPARTMENT_LIST.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nameAr}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400">تعيين للعضو</label>
                      <select
                        value={draft.assigneeId || ''}
                        onChange={(e) =>
                          updateDraft(draft.id, 'assigneeId', e.target.value || null)
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      >
                        <option value="">غير مُسند</option>
                        {activeEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.fullName} ({emp.username})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400">الأولوية</label>
                      <select
                        value={draft.priority}
                        onChange={(e) =>
                          updateDraft(draft.id, 'priority', e.target.value as TaskPriority)
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      >
                        <option value="low">منخفضة</option>
                        <option value="medium">متوسطة</option>
                        <option value="high">عالية</option>
                        <option value="urgent">عاجلة</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400">الساعات</label>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        dir="ltr"
                        value={draft.estimatedHours}
                        onChange={(e) =>
                          updateDraft(draft.id, 'estimatedHours', Number(e.target.value) || 1)
                        }
                        className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[11px] text-zinc-400">الموعد النهائي</label>
                      <input
                        type="date"
                        dir="ltr"
                        value={draft.deadline}
                        onChange={(e) => updateDraft(draft.id, 'deadline', e.target.value)}
                        className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400">
                      معيار الإنجاز والمخرج المطلوب (Definition of Done)
                    </label>
                    <input
                      type="text"
                      value={draft.definitionOfDone}
                      onChange={(e) => updateDraft(draft.id, 'definitionOfDone', e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-zinc-200 focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
