import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  type DepartmentId,
  type KnowledgeCategory,
} from '../../types/team';
import { retrieveRelevantSOPs } from '../../utils/operationsLogic';

interface KnowledgeRAGAnswer {
  answerAr: string;
  citedTitles: string[];
  foundInDocs: boolean;
}

const CATEGORY_META: Record<KnowledgeCategory, { labelAr: string; badgeClass: string }> = {
  sop: {
    labelAr: 'إجراء تشغيل (SOP)',
    badgeClass: 'border-[#E11D84]/40 bg-[#E11D84]/10 text-[#FF4D94]',
  },
  template: {
    labelAr: 'قالب جاهز',
    badgeClass: 'border-[#3B82F6]/40 bg-[#3B82F6]/10 text-[#93C5FD]',
  },
  policy: {
    labelAr: 'سياسة عمل وحوكمة',
    badgeClass: 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FCD34D]',
  },
};

export const KnowledgeCenter: React.FC = () => {
  const { db, currentUser, saveSOPTemplate, deleteSOPTemplate } = useTeamOS();
  const canManage = currentUser?.role === 'admin' || currentUser?.role === 'team_lead';

  // AI RAG Search State
  const [ragQuery, setRagQuery] = useState('');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragResult, setRagResult] = useState<KnowledgeRAGAnswer | null>(null);
  const [ragLocalMatches, setRagLocalMatches] = useState<ReturnType<typeof retrieveRelevantSOPs>>([]);
  const [ragError, setRagError] = useState('');
  const [ragNeedsKey, setRagNeedsKey] = useState(false);

  // Filter State
  const [searchFilter, setSearchFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [catFilter, setCatFilter] = useState<KnowledgeCategory | 'all'>('all');

  // Create SOP Modal State
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDept, setNewDept] = useState<DepartmentId>('content');
  const [newCat, setNewCat] = useState<KnowledgeCategory>('sop');
  const [newSummary, setNewSummary] = useState('');
  const [newItemsText, setNewItemsText] = useState('');
  const [newTagsText, setNewTagsText] = useState('');

  const filteredSops = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return db.sopTemplates.filter((sop) => {
      if (deptFilter !== 'all' && sop.department !== deptFilter) return false;
      const effectiveCat = sop.category || 'sop';
      if (catFilter !== 'all' && effectiveCat !== catFilter) return false;
      if (!q) return true;
      const haystack = [
        sop.title,
        sop.summary || '',
        ...(sop.tags || []),
        ...sop.items,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [db.sopTemplates, deptFilter, catFilter, searchFilter]);

  const handleAskRAG = async (e?: React.FormEvent, presetQuestion?: string) => {
    e?.preventDefault();
    const q = (presetQuestion ?? ragQuery).trim();
    if (!q) return;
    if (presetQuestion) setRagQuery(presetQuestion);

    setRagError('');
    setRagNeedsKey(false);
    setRagResult(null);

    // Deterministic retrieval first — guarantees instant local matches even without an API key
    const matches = retrieveRelevantSOPs(q, db.sopTemplates, 4);
    setRagLocalMatches(matches);

    setRagLoading(true);
    try {
      const answer = await aiService.askKnowledgeBaseRAG({
        question: q,
        matchedDocs: matches.map((m) => m.doc),
      });
      setRagResult(answer);
    } catch (err) {
      setRagNeedsKey(isApiKeyConfigError(err));
      setRagError(
        err instanceof Error
          ? err.message
          : 'تعذر تشغيل الإجابة الذكية حالياً. يمكنك مراجعة الإجراءات المطابقة أدناه.'
      );
    } finally {
      setRagLoading(false);
    }
  };

  const handleCreateSop = (e: React.FormEvent) => {
    e.preventDefault();
    const items = newItemsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!newTitle.trim() || items.length === 0) return;

    saveSOPTemplate({
      title: newTitle.trim(),
      department: newDept,
      category: newCat,
      summary: newSummary.trim() || undefined,
      items,
      tags: newTagsText
        .split(/[،,]/)
        .map((t) => t.trim())
        .filter(Boolean),
    });

    setNewTitle('');
    setNewSummary('');
    setNewItemsText('');
    setNewTagsText('');
    setShowCreate(false);
  };

  const quickQuestions = [
    'إزاي بنجهز تقرير الحملة الإعلانية؟',
    'ما هي سياسة التصعيد عند تأخر مهمة حرجة؟',
    'ما خطوات تجهيز قاعة الإيفنت الأوفلاين؟',
    'إزاي نراجع ريلز ومونتاج قبل النشر؟',
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            مركز المعرفة وإجراءات التشغيل (Knowledge & SOP Center)
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            مرجعك التشغيلي الموحد لإجراءات SOP، القوالب الجاهزة، سياسات العمل، والبحث الذكي الموثّق بالمصادر.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة إجراء أو قالب</span>
          </button>
        )}
      </div>

      {/* AI RAG Knowledge Search Hero Box */}
      <section className="rounded-2xl border border-[#FF4D94]/35 bg-gradient-to-bl from-[#18111E] via-[#121218] to-[#121218] p-4 sm:p-6">
        <div className="flex items-center gap-2 text-xs font-bold text-[#FF4D94]">
          <Sparkles className="h-4 w-4" />
          <span>البحث الذكي الموثّق في مركز المعرفة (AI SOP Search — RAG)</span>
        </div>
        <p className="mt-1 text-xs text-zinc-300">
          اسأل بأي صيغة عربية، وسيجيبك النظام بناءً على ملفات التشغيل المعتمدة مع ذكر اسم الإجراء المرجعي بالضبط.
        </p>

        <form onSubmit={(e) => handleAskRAG(e)} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={ragQuery}
              onChange={(e) => setRagQuery(e.target.value)}
              placeholder="مثال: إزاي بنجهز تقرير الحملة الإعلانية؟"
              aria-label="اسأل مركز المعرفة"
              className="min-h-[44px] w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] py-2 pr-10 pl-3 text-sm text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={ragLoading || !ragQuery.trim()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-extrabold text-white hover:from-[#FF0080] hover:to-[#FF8C00] disabled:opacity-60 whitespace-nowrap"
          >
            {ragLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري البحث في الأدلة...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>اسأل مركز المعرفة</span>
              </>
            )}
          </button>
        </form>

        {/* Quick Sample Questions */}
        <div className="mt-3 flex flex-wrap gap-2">
          {quickQuestions.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleAskRAG(undefined, q)}
              className="rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1.5 text-[11px] text-zinc-300 transition-colors hover:border-[#FF4D94]/50 hover:text-white"
            >
              {q}
            </button>
          ))}
        </div>

        {/* RAG Answer Output */}
        {ragResult && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#22C55E]/35 bg-[#0B0B0F] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#22C55E]">
                <CheckCircle2 className="h-4 w-4" />
                <span>الإجابة الموثّقة من أدلة التشغيل</span>
              </span>
              <span className="text-[11px] text-zinc-400">
                {ragResult.foundInDocs ? 'مطابق لأدلة التشغيل المعتمدة' : 'تطابق جزئي'}
              </span>
            </div>
            <p className="whitespace-pre-line leading-relaxed text-zinc-200">{ragResult.answerAr}</p>

            {ragResult.citedTitles.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[#23232F] pt-3">
                <span className="text-[11px] font-semibold text-zinc-400">المصادر المعتمدة:</span>
                {ragResult.citedTitles.map((title) => (
                  <span
                    key={title}
                    className="inline-flex items-center gap-1 rounded-md border border-[#FF4D94]/40 bg-[#FF4D94]/10 px-2.5 py-1 text-[11px] font-bold text-[#FF4D94]"
                  >
                    <BookOpen className="h-3 w-3" />
                    {title}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Deterministic Local Matches (shown even if AI key missing or alongside error) */}
        {ragError && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#EF4444]/40 bg-[#180C0D] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[#FCA5A5]">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
                <span>{ragError}</span>
              </span>
              {ragNeedsKey && currentUser?.role === 'admin' && (
                <Link
                  to="/admin/settings"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 text-[11px] font-bold text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>إدخال المفتاح في الإعدادات</span>
                </Link>
              )}
            </div>

            {ragLocalMatches.length > 0 && (
              <div className="border-t border-[#23232F] pt-3">
                <p className="font-bold text-zinc-200">
                  أقرب إجراءات SOP مطابقة في قاعدة المعرفة المحلية:
                </p>
                <div className="mt-2 space-y-2">
                  {ragLocalMatches.map(({ doc }) => (
                    <div
                      key={doc.id}
                      className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3"
                    >
                      <p className="font-bold text-[#FF4D94]">{doc.title}</p>
                      <ul className="mt-1.5 space-y-1 text-zinc-300">
                        {doc.items.slice(0, 4).map((it, idx) => (
                          <li key={idx}>• {it}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Filter Bar */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-[#23232F] bg-[#121218] p-3.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="تصفية الإجراءات والقوالب بالاسم أو الكلمة المفتاحية..."
            className="min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-1.5 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            aria-label="تصفية حسب التصنيف"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as KnowledgeCategory | 'all')}
            className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
          >
            <option value="all">جميع التصنيفات</option>
            <option value="sop">إجراءات SOP</option>
            <option value="template">قوالب جاهزة</option>
            <option value="policy">سياسات العمل</option>
          </select>

          <select
            aria-label="تصفية حسب القسم"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as DepartmentId | 'all')}
            className="min-h-[38px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
          >
            <option value="all">جميع الأقسام</option>
            {DEPARTMENT_LIST.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nameAr}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SOP / Templates / Policies Grid */}
      {filteredSops.length === 0 ? (
        <div className="rounded-xl border border-[#23232F] bg-[#121218] py-12 text-center text-xs text-zinc-500">
          لا توجد إجراءات أو قوالب مطابقة لمعايير التصفية الحالية.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredSops.map((sop) => {
            const cat = sop.category || 'sop';
            const catMeta = CATEGORY_META[cat];
            const Icon = cat === 'policy' ? Shield : cat === 'template' ? FileCheck2 : BookOpen;
            return (
              <article
                key={sop.id}
                className="flex flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${catMeta.badgeClass}`}
                      >
                        <Icon className="h-3 w-3" />
                        {catMeta.labelAr}
                      </span>
                      <span className="text-[11px] font-medium text-zinc-400">
                        {sop.department === 'all' ? 'جميع الأقسام' : DEPARTMENTS[sop.department].nameAr}
                      </span>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => deleteSOPTemplate(sop.id)}
                        aria-label={`حذف ${sop.title}`}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-[#180C0D] hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <h3 className="mt-2.5 font-display text-sm font-bold text-[#F4F4F5]">
                    {sop.title}
                  </h3>
                  {sop.summary && (
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">{sop.summary}</p>
                  )}

                  <ol className="mt-3 space-y-1.5 border-t border-[#23232F] pt-3 text-xs text-zinc-200">
                    {sop.items.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="num-ltr mt-0.5 text-[10px] font-bold text-[#FF4D94]">
                          {idx + 1}.
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {sop.tags && sop.tags.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#23232F] pt-3">
                    {sop.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-[#23232F] bg-[#0B0B0F] px-2 py-0.5 text-[10px] text-zinc-400"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Create SOP Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#23232F] bg-[#121218] p-6">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-4">
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                إضافة إجراء تشغيل أو قالب جديد
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSop} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block text-zinc-300">العنوان *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثال: دليل تسليم تصميمات البانر الأوفلاين"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300">القسم</label>
                  <select
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value as DepartmentId)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  >
                    {DEPARTMENT_LIST.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-300">التصنيف</label>
                  <select
                    value={newCat}
                    onChange={(e) => setNewCat(e.target.value as KnowledgeCategory)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  >
                    <option value="sop">إجراء تشغيل (SOP)</option>
                    <option value="template">قالب جاهز</option>
                    <option value="policy">سياسة عمل</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-zinc-300">ملخص قصير</label>
                <input
                  type="text"
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="متى ولماذا نستخدم هذا الدليل؟"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
              </div>

              <div>
                <label className="block text-zinc-300">الخطوات التنفيذية (كل خطوة في سطر) *</label>
                <textarea
                  rows={5}
                  required
                  value={newItemsText}
                  onChange={(e) => setNewItemsText(e.target.value)}
                  placeholder={'الخطوة الأولى...\nالخطوة الثانية...\nالخطوة الثالثة...'}
                  className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs text-[#F4F4F5]"
                />
              </div>

              <div>
                <label className="block text-zinc-300">كلمات مفتاحية للبحث (مفصولة بفاصلة)</label>
                <input
                  type="text"
                  value={newTagsText}
                  onChange={(e) => setNewTagsText(e.target.value)}
                  placeholder="تقرير، حملة، إعلانات، مبيعات"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-[#23232F] pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="min-h-[38px] rounded-lg border border-[#23232F] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white"
                >
                  حفظ في مركز المعرفة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
