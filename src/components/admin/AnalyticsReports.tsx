import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  FileText,
  KeyRound,
  Loader2,
  Printer,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  computeDeliveryBreakdown,
  computeDepartmentWorkload,
  computeMemberEvaluation,
  computeTeamKPIs,
} from '../../utils/analytics';
import { BrandLogo } from '../shared/BrandLogo';

export const AnalyticsReports: React.FC = () => {
  const { db, currentUser, saveExecutiveReport } = useTeamOS();
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [needsApiKey, setNeedsApiKey] = useState(false);

  const employees = useMemo(
    () => db.users.filter((u) => u.role === 'employee'),
    [db.users]
  );

  const kpis = useMemo(
    () => computeTeamKPIs(db.tasks, db.users, db.checkIns),
    [db.tasks, db.users, db.checkIns]
  );

  const memberEvaluations = useMemo(
    () => employees.map((emp) => computeMemberEvaluation(emp, db.tasks, db.checkIns)),
    [employees, db.tasks, db.checkIns]
  );

  const deptWorkload = useMemo(() => computeDepartmentWorkload(db.tasks), [db.tasks]);
  const deliveryBreakdown = useMemo(() => computeDeliveryBreakdown(db.tasks), [db.tasks]);

  const deliveryPieData = [
    { name: 'في الموعد', value: deliveryBreakdown.onTime, color: '#22C55E' },
    { name: 'قيد العمل بالموعد', value: deliveryBreakdown.onTrackOpen, color: '#3B82F6' },
    { name: 'مكتمل متأخر', value: deliveryBreakdown.lateCompleted, color: '#F59E0B' },
    { name: 'متأخر مفتوح', value: deliveryBreakdown.overdueOpen, color: '#EF4444' },
  ].filter((d) => d.value > 0);

  const completionChartData = memberEvaluations.map((ev) => ({
    name: ev.fullName.split(' ')[0],
    completionRate: ev.completionRate,
    overallScore: ev.overallScore,
  }));

  const qualityChartData = memberEvaluations.map((ev) => ({
    name: ev.fullName.split(' ')[0],
    avgRating: ev.avgRating,
  }));

  const latestReport = db.reports[0] || null;
  const reportCode = useMemo(() => {
    if (latestReport) {
      return `IS-REP-${latestReport.id.replace(/\D/g, '').slice(-6) || '2601'}`;
    }
    return `IS-REP-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;
  }, [latestReport]);

  const handleGenerateReport = async () => {
    setError('');
    setNeedsApiKey(false);
    setGenerating(true);
    try {
      const report = await aiService.generateExecutiveReport({
        batchName: db.settings.diplomaBatchName,
        kpis,
        memberEvaluations,
        departmentWorkload: deptWorkload,
        deliveryBreakdown,
      });
      saveExecutiveReport(report);
    } catch (err) {
      setNeedsApiKey(isApiKeyConfigError(err));
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر توليد التقرير التنفيذي حالياً. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Executive Branded Print-Only PDF Cover Header */}
      <header className="print-only hidden border-b-2 border-[#E11D84] pb-4 mb-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo variant="horizontal" linkToSite={false} />
            <div>
              <p className="text-sm font-extrabold text-black">
                إسلام سعيد | TEAM OS — islamsaeid.me
              </p>
              <p className="text-xs text-zinc-700">{db.settings.diplomaBatchName}</p>
            </div>
          </div>
          <div className="text-left text-xs text-zinc-700">
            <p className="num-ltr font-bold">Report ID: {reportCode}</p>
            <p className="num-ltr">
              Issued: {new Date().toLocaleDateString('en-GB')}
            </p>
          </div>
        </div>
      </header>

      {/* Top Action Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            تحليلات الأداء والتقرير التنفيذي الذكي
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            تقييم موضوعي مبني على إطار <span className="num-ltr text-[#FF4D94]">30%</span> التزام ·{' '}
            <span className="num-ltr text-[#FF4D94]">40%</span> جودة ·{' '}
            <span className="num-ltr text-[#FF4D94]">30%</span> مبادرة لاتخاذ قرار التعيين بعد 3 أشهر.
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#23232F] bg-[#121218] px-4 text-xs font-semibold text-[#F4F4F5] hover:border-zinc-600 whitespace-nowrap sm:w-auto"
          >
            <Printer className="h-4 w-4" />
            <span>طباعة / حفظ كـ PDF</span>
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateReport}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-extrabold text-white hover:from-[#FF0080] hover:to-[#FF8C00] disabled:opacity-60 whitespace-nowrap sm:min-h-[42px] sm:w-auto"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري تحليل بيانات الفريق...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>توليد التقرير التنفيذي بالذكاء الاصطناعي</span>
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-xs text-[#FCA5A5]"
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

      {/* 4 Recharts Analytics Cards */}
      <div className="no-print grid gap-5 lg:grid-cols-2">
        {/* Chart 1: Completion Rate per Member */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
              نسبة الإنجاز والأداء العام لكل عضو (%)
            </h3>
            <span className="text-[11px] text-[#FF4D94]">التدرج الوردي: الأداء العام</span>
          </div>
          <div className="h-60 w-full sm:h-64" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={completionChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="brandBarGradVertical" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FF0080" />
                    <stop offset="100%" stopColor="#FF6B00" />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#23232F" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" stroke="#71717A" fontSize={12} />
                <YAxis stroke="#71717A" fontSize={11} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#121218',
                    borderColor: '#2B2B3A',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#F4F4F5',
                  }}
                />
                <Bar
                  dataKey="overallScore"
                  name="الأداء العام %"
                  fill="url(#brandBarGradVertical)"
                  radius={[6, 6, 0, 0]}
                />
                <Bar dataKey="completionRate" name="نسبة الإنجاز %" fill="#3B82F6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 2: On-time vs Late Delivery */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
              الالتزام بالمواعيد (في الموعد مقابل المتأخر)
            </h3>
            <span className="num-ltr text-[11px] text-zinc-500">{db.tasks.length} مهمة</span>
          </div>
          <div className="grid min-h-[16rem] items-center gap-4 sm:h-64 sm:grid-cols-2">
            <div className="h-52 w-full sm:h-56" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deliveryPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {deliveryPieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#121218',
                      borderColor: '#2B2B3A',
                      borderRadius: 10,
                      fontSize: 12,
                      color: '#F4F4F5',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3">
              {deliveryPieData.map((d) => (
                <div key={d.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-xs"
                      style={{ backgroundColor: d.color }}
                    />
                    <span className="text-zinc-300">{d.name}</span>
                  </div>
                  <span className="num-ltr font-bold text-[#F4F4F5]">{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Chart 3: Department Workload Distribution */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
              توزيع ضغط المهام على المسارات الخمسة
            </h3>
            <span className="text-[11px] text-zinc-500">مكتملة · نشطة · انتظار · متأخرة</span>
          </div>
          <div className="h-60 w-full sm:h-64" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptWorkload} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid stroke="#23232F" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="shortAr" stroke="#71717A" fontSize={11} interval={0} />
                <YAxis stroke="#71717A" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#121218',
                    borderColor: '#2B2B3A',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#F4F4F5',
                  }}
                />
                <Bar dataKey="completed" stackId="a" name="مكتملة" fill="#22C55E" />
                <Bar dataKey="inProgress" stackId="a" name="قيد التنفيذ والمراجعة" fill="#F59E0B" />
                <Bar dataKey="todo" stackId="a" name="قيد الانتظار" fill="#52525B" />
                <Bar dataKey="overdue" stackId="a" name="متأخرة" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 4: Average Quality Rating */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
              متوسط تقييم الجودة لكل عضو (من 5 نجوم)
            </h3>
            <span className="num-ltr text-[11px] text-[#FF4D94]">المتوسط العام {kpis.avgStarRating}/5</span>
          </div>
          <div className="h-60 w-full sm:h-64" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={qualityChartData}
                layout="vertical"
                margin={{ top: 8, right: 16, left: 10, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="brandBarGradHorizontal" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#E11D84" />
                    <stop offset="100%" stopColor="#FF6B00" />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#23232F" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" domain={[0, 5]} stroke="#71717A" fontSize={11} />
                <YAxis type="category" dataKey="name" stroke="#A1A1AA" fontSize={12} width={64} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#121218',
                    borderColor: '#2B2B3A',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#F4F4F5',
                  }}
                />
                <Bar
                  dataKey="avgRating"
                  name="تقييم الجودة"
                  fill="url(#brandBarGradHorizontal)"
                  radius={[0, 6, 6, 0]}
                  barSize={22}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* 30 / 40 / 30 Hiring Readiness Table */}
      <section className="print-report-surface overflow-x-auto rounded-xl border border-[#23232F] bg-[#121218] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[#F4F4F5]">
            جدول التقييم الموزون وجاهزية التعيين (30% التزام · 40% جودة · 30% مبادرة)
          </h3>
          <span className="num-ltr text-xs text-zinc-400">ID: {reportCode}</span>
        </div>

        <table className="w-full min-w-[740px] text-right text-xs">
          <thead>
            <tr className="border-b border-[#23232F] text-zinc-400">
              <th className="py-3 font-semibold">العضو</th>
              <th className="py-3 font-semibold">المسار</th>
              <th className="py-3 font-semibold">الالتزام (30%)</th>
              <th className="py-3 font-semibold">الجودة (40%)</th>
              <th className="py-3 font-semibold">المبادرة (30%)</th>
              <th className="py-3 font-semibold">نقاط XP</th>
              <th className="py-3 font-semibold">النتيجة النهائية</th>
              <th className="py-3 font-semibold">حالة التوصية</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#23232F]">
            {memberEvaluations.map((ev) => (
              <tr key={ev.userId}>
                <td className="py-3 font-semibold text-[#F4F4F5]">
                  <div>{ev.fullName}</div>
                  {ev.needsCoaching && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#F59E0B]">
                      <AlertTriangle className="h-3 w-3" />
                      يحتاج توجيه (2+ تعديلات)
                    </span>
                  )}
                </td>
                <td className="py-3 text-zinc-400">{ev.departmentNameAr}</td>
                <td className="num-ltr py-3 text-zinc-200">{ev.commitmentScore}%</td>
                <td className="num-ltr py-3 text-zinc-200">{ev.qualityScore}%</td>
                <td className="num-ltr py-3 text-zinc-200">{ev.initiativeScore}%</td>
                <td className="num-ltr py-3 text-zinc-300">{ev.xpPoints} XP</td>
                <td className="num-ltr py-3 font-extrabold text-[#FF4D94]">{ev.overallScore}/100</td>
                <td
                  className={`py-3 font-semibold ${
                    ev.hiringReadiness === 'ممتاز للتعيين'
                      ? 'text-[#22C55E]'
                      : ev.hiringReadiness === 'مرشح قوي'
                      ? 'text-[#3B82F6]'
                      : ev.hiringReadiness === 'يحتاج متابعة'
                      ? 'text-[#F59E0B]'
                      : 'text-zinc-500'
                  }`}
                >
                  {ev.hiringReadiness}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* AI Executive Report Section (Print-Ready) */}
      <section className="print-report-surface rounded-xl border border-[#23232F] bg-[#121218] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23232F] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#FF4D94]">
              <FileText className="h-4 w-4" />
              <span>التقرير التنفيذي الذكي — إسلام سعيد | TEAM OS</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-bold text-[#F4F4F5]">
              {db.settings.diplomaBatchName}
            </h3>
            <p className="num-ltr mt-0.5 text-[11px] text-zinc-500">
              رقم التقرير: {reportCode}
              {latestReport &&
                ` · تاريخ التوليد: ${new Date(latestReport.generatedAt).toLocaleString('en-GB')}`}
            </p>
          </div>
          <a
            href="https://islamsaeid.me"
            target="_blank"
            rel="noopener noreferrer"
            className="no-print"
          >
            <BrandLogo variant="compact" linkToSite={false} />
          </a>
        </div>

        {!latestReport ? (
          <div className="py-12 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-zinc-600" />
            <p className="mt-3 text-sm font-semibold text-zinc-200">
              لم يتم توليد التقرير التنفيذي بعد
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-zinc-400">
              اضغط على زر «توليد التقرير التنفيذي بالذكاء الاصطناعي» لتحليل الأداء الحقيقي للفريق واكتشاف الاختناقات وإصدار خطة الأسبوع القادم جاهزة للطباعة كـ PDF.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-6 text-sm leading-relaxed">
            <div>
              <h4 className="font-display text-sm font-bold text-[#FF4D94]">1. الملخص التنفيذي</h4>
              <p className="mt-2 text-zinc-200">{latestReport.executiveSummary}</p>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h4 className="font-display text-sm font-bold text-[#22C55E]">
                  2. نقاط القوة وأبرز الأعضاء أداءً
                </h4>
                <ul className="mt-2 space-y-2 text-xs text-zinc-200">
                  {latestReport.strengths.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="font-display text-sm font-bold text-[#EF4444]">
                  3. الاختناقات والتأخيرات المرصودة
                </h4>
                <ul className="mt-2 space-y-2 text-xs text-zinc-200">
                  {latestReport.bottlenecks.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <h4 className="font-display text-sm font-bold text-[#F4F4F5]">
                4. التوصيات الفردية لتطوير المتدربين (إطار 30/40/30)
              </h4>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {latestReport.memberRecommendations.map((rec, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#F4F4F5]">{rec.memberName}</strong>
                      <span className="text-[11px] text-zinc-400">{rec.department}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#FF4D94]">{rec.scoreBreakdown}</p>
                    <p className="mt-2 leading-relaxed text-zinc-300">{rec.recommendation}</p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-display text-sm font-bold text-[#3B82F6]">
                5. خطة العمل المقترحة للأسبوع القادم
              </h4>
              <ol className="mt-2 space-y-2 text-xs text-zinc-200">
                {latestReport.nextWeekPlan.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">
                    <span className="num-ltr ml-1.5 font-bold text-[#FF4D94]">{idx + 1}.</span>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
