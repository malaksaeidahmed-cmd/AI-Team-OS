import { GoogleGenAI } from '@google/genai';
import type {
  DepartmentId,
  DraftTask,
  EventChecklistItem,
  EventPhase,
  EventRunOfShowItem,
  EventZoneAssignment,
  ExecutiveReportRecord,
  MorningBriefRecord,
  PreSubmitCheckResult,
  Task,
  TaskChatMessage,
  TaskPriority,
} from '../types/team';
import type { DepartmentWorkloadStat, MemberEvaluation, TeamKPIs } from '../utils/analytics';

const MODEL_NAME = 'gemini-helium';
export const GEMINI_API_KEY_STORAGE_KEY = 'teamos_gemini_api_key';

export class MissingApiKeyError extends Error {
  readonly code = 'MISSING_API_KEY' as const;

  constructor(
    message = 'لم يتم إعداد مفتاح Gemini API بعد. يرجى إدخال المفتاح في صفحة الإعدادات لتفعيل ميزات الذكاء الاصطناعي.'
  ) {
    super(message);
    this.name = 'MissingApiKeyError';
  }
}

export class InvalidApiKeyError extends Error {
  readonly code = 'INVALID_API_KEY' as const;

  constructor(
    message = 'مفتاح Gemini API غير صالح أو لا يملك الصلاحيات المطلوبة. يرجى مراجعة المفتاح وتحديثه من صفحة الإعدادات.'
  ) {
    super(message);
    this.name = 'InvalidApiKeyError';
  }
}

export function isMissingApiKeyError(err: unknown): boolean {
  return (
    err instanceof MissingApiKeyError ||
    (typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'MISSING_API_KEY')
  );
}

export function isApiKeyConfigError(err: unknown): boolean {
  return (
    isMissingApiKeyError(err) ||
    err instanceof InvalidApiKeyError ||
    (typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'INVALID_API_KEY')
  );
}

export function getStoredGeminiApiKey(): string {
  try {
    return (window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(apiKey: string): void {
  const clean = apiKey.trim();
  try {
    if (!clean) {
      window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    } else {
      window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearGeminiApiKey(): void {
  try {
    window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function getEnvGeminiApiKey(): string {
  try {
    const val = import.meta.env?.VITE_GEMINI_API_KEY;
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

export function resolveGeminiApiKey(): string {
  const fromStorage = getStoredGeminiApiKey();
  if (fromStorage) return fromStorage;
  return getEnvGeminiApiKey();
}

export function getGeminiApiKeySource(): 'localStorage' | 'env' | 'none' {
  if (getStoredGeminiApiKey()) return 'localStorage';
  if (getEnvGeminiApiKey()) return 'env';
  return 'none';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new MissingApiKeyError();
  }
  return new GoogleGenAI({ apiKey });
}

function extractErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    if ('status' in err && Number((err as { status?: unknown }).status)) {
      return Number((err as { status?: unknown }).status);
    }
    if ('statusCode' in err && Number((err as { statusCode?: unknown }).statusCode)) {
      return Number((err as { statusCode?: unknown }).statusCode);
    }
  }
  if (err instanceof Error) {
    const match = err.message.match(/\b(400|401|403|404|429|500|503)\b/);
    if (match) return Number(match[1]);
  }
  return 0;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = extractErrorStatus(err);
      const isRetryable = status === 429 || status === 503 || status === 500;
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function normalizeGeminiError(err: unknown): Error {
  if (err instanceof MissingApiKeyError || err instanceof InvalidApiKeyError) {
    return err;
  }

  const status = extractErrorStatus(err);
  const rawMessage = err instanceof Error ? err.message : '';

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|invalid api key|permission denied/i.test(rawMessage)
  ) {
    return new InvalidApiKeyError();
  }
  if (status === 429) {
    return new Error(
      'تم تجاوز حد الطلبات مؤقتاً (429). يرجى الانتظار بضع ثوانٍ ثم المحاولة مرة أخرى.'
    );
  }
  if (status === 404) {
    return new Error(
      'نموذج الذكاء الاصطناعي غير متوفر حالياً (404). يرجى التحقق من صلاحية المفتاح والمحاولة لاحقاً.'
    );
  }
  if (status === 503) {
    return new Error('خدمة الذكاء الاصطناعي مشغولة مؤقتاً (503). يرجى إعادة المحاولة بعد قليل.');
  }
  if (status === 400) {
    return new Error(
      'تعذر معالجة الطلب بواسطة Gemini (400). يرجى التحقق من مفتاح API أو تبسيط النص المدخل.'
    );
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(rawMessage)) {
    return new Error(
      'تعذر الاتصال بخدمة Gemini. يرجى التحقق من اتصال الإنترنت أو إعدادات حظر النطاق على المفتاح.'
    );
  }
  return new Error(
    rawMessage || 'حدث خطأ غير متوقع أثناء الاتصال بالذكاء الاصطناعي. يرجى المحاولة مرة أخرى.'
  );
}

function parseJsonOutput<T>(rawText: string | undefined): T {
  const cleaned = (rawText || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error('استلمنا استجابة غير مكتملة من الذكاء الاصطناعي. يرجى إعادة المحاولة.');
  }
}

interface ArchitectApiResponse {
  planSummary: string;
  tasks: Array<{
    title: string;
    description: string;
    department: DepartmentId;
    priority: TaskPriority;
    deadline: string;
    estimatedHours: number;
    definitionOfDone: string;
  }>;
}

export const aiService = {
  async generateTaskPlan(
    brief: string
  ): Promise<{ planSummary: string; tasks: DraftTask[] }> {
    const cleanBrief = brief.trim();
    if (!cleanBrief || cleanBrief.length < 6) {
      throw new Error('يرجى كتابة فكرة أو هدف الحملة بشكل واضح (6 أحرف على الأقل).');
    }

    const todayDate = new Date().toISOString().slice(0, 10);

    try {
      const ai = getGeminiClient();

      const systemInstruction = `أنت مدير عمليات خبير (Operations Architect) لفريق دبلومة التسويق عبر السوشيال ميديا أوفلاين (TEAM OS).
مهمتك تحويل هدف أو فكرة الحملة إلى خطة مهام تنفيذية واقعية وموزعة بدقة على أقسام الفريق الخمسة:
- content: المحتوى والكتابة الإبداعية (Content Creator & Copywriter)
- design_video: التصميم الجرافيكي والمونتاج (Graphic Designer & Video Editor)
- sales_community: المبيعات وإدارة المجتمع (Sales & Community Coordinator)
- logistics_events: اللوجستيات وتنظيم الفعاليات (Logistics & Event Coordinator)
- training_assistant: مساعد التدريب (Training Assistant)

القواعد:
1. اكتب كل النصوص بالعربية المهنية الواضحة (مصرية مهنية/فصحى عصرية مناسبة لفرق التسويق).
2. أنشئ بين 5 إلى 8 مهام عملية تغطي الأقسام ذات الصلة بالهدف.
3. اجعل تاريخ التسليم المقترح (deadline) بصيغة YYYY-MM-DD بدءاً من تاريخ اليوم (${todayDate}) وحتى 10 أيام قادمة بشكل منطقي متسلسل.
4. حدد معيار الإنجاز (definitionOfDone) بدقة وقابلية للقياس.
5. استخدم القيم الدقيقة فقط للحقول: department ضمن [content, design_video, sales_community, logistics_events, training_assistant] و priority ضمن [low, medium, high, urgent].`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `هدف الحملة أو الفكرة المطلوبة:\n${cleanBrief}\n\nتاريخ اليوم: ${todayDate}`,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                planSummary: { type: 'string' },
                tasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      department: {
                        type: 'string',
                        enum: [
                          'content',
                          'design_video',
                          'sales_community',
                          'logistics_events',
                          'training_assistant',
                        ],
                      },
                      priority: {
                        type: 'string',
                        enum: ['low', 'medium', 'high', 'urgent'],
                      },
                      deadline: { type: 'string' },
                      estimatedHours: { type: 'number' },
                      definitionOfDone: { type: 'string' },
                    },
                    required: [
                      'title',
                      'description',
                      'department',
                      'priority',
                      'deadline',
                      'estimatedHours',
                      'definitionOfDone',
                    ],
                  },
                },
              },
              required: ['planSummary', 'tasks'],
            },
          },
        })
      );

      const data = parseJsonOutput<ArchitectApiResponse>(interaction.output_text);

      const validDepts: DepartmentId[] = [
        'content',
        'design_video',
        'sales_community',
        'logistics_events',
        'training_assistant',
      ];
      const validPriorities: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];

      const drafts: DraftTask[] = (Array.isArray(data.tasks) ? data.tasks : []).map((t, idx) => ({
        id: `draft-${Date.now()}-${idx}`,
        title: t.title || `مهمة مقترحة ${idx + 1}`,
        description: t.description || '',
        department: validDepts.includes(t.department) ? t.department : 'content',
        assigneeId: null,
        priority: validPriorities.includes(t.priority) ? t.priority : 'medium',
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(t.deadline) ? t.deadline : todayDate,
        estimatedHours: Number(t.estimatedHours) > 0 ? Number(t.estimatedHours) : 2,
        definitionOfDone: t.definitionOfDone || 'تسليم العمل النهائي للمراجعة.',
      }));

      return {
        planSummary: data.planSummary || 'تم توزيع المهام المقترحة على أقسام الفريق.',
        tasks: drafts,
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async generateExecutiveReport(payload: {
    batchName: string;
    kpis: TeamKPIs;
    memberEvaluations: MemberEvaluation[];
    departmentWorkload: DepartmentWorkloadStat[];
    deliveryBreakdown: {
      onTime: number;
      lateCompleted: number;
      overdueOpen: number;
      onTrackOpen: number;
    };
  }): Promise<ExecutiveReportRecord> {
    try {
      const ai = getGeminiClient();

      const systemInstruction = `أنت مستشار إدارة فرق وأداء تنفيذي لدبلومة التسويق عبر السوشيال ميديا أوفلاين (TEAM OS).
حلّل بيانات الفريق والمهام الحقيقية المرفقة وأصدر تقريراً تنفيذياً دقيقاً باللغة العربية الاحترافية، متوافقاً مع معيار التقييم المعتمد للتعيين بعد 3 أشهر:
- 30% الالتزام (Commitment): الالتزام بالمواعيد والتسليم في الوقت وتسجيل الـ Daily Check-in.
- 40% الجودة (Quality): تقييمات المدير من 5 نجوم ونسبة الاعتماد من أول مرة بدون تعديلات.
- 30% المبادرة (Initiative): سرعة الإنجاز والتعامل مع المهام العاجلة والعالية الأولوية.

أعد الرد بصيغة JSON منظمة تحتوي على:
- executiveSummary: ملخص تنفيذي موجز ومباشر (3-4 جمل)
- strengths: قائمة 3-4 نقاط قوة وأفضل الأعضاء أداءً مع ذكر الأرقام الحقيقية
- bottlenecks: قائمة 3-4 اختناقات أو تأخيرات وملاحظات تحتاج تدخلاً سريعاً
- memberRecommendations: مصفوفة توصيات فردية لكل متدرب/عضو تشمل (memberName, department, scoreBreakdown, recommendation)
- nextWeekPlan: قائمة 4 خطوات عملية للأسبوع القادم.`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `بيانات أداء الفريق الحالية:\n${JSON.stringify(payload, null, 2)}`,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                executiveSummary: { type: 'string' },
                strengths: { type: 'array', items: { type: 'string' } },
                bottlenecks: { type: 'array', items: { type: 'string' } },
                memberRecommendations: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      memberName: { type: 'string' },
                      department: { type: 'string' },
                      scoreBreakdown: { type: 'string' },
                      recommendation: { type: 'string' },
                    },
                    required: ['memberName', 'department', 'scoreBreakdown', 'recommendation'],
                  },
                },
                nextWeekPlan: { type: 'array', items: { type: 'string' } },
              },
              required: [
                'executiveSummary',
                'strengths',
                'bottlenecks',
                'memberRecommendations',
                'nextWeekPlan',
              ],
            },
          },
        })
      );

      const data = parseJsonOutput<Omit<ExecutiveReportRecord, 'id' | 'generatedAt'>>(
        interaction.output_text
      );

      return {
        id: `rep-${Date.now()}`,
        generatedAt: new Date().toISOString(),
        executiveSummary: data.executiveSummary || '',
        strengths: Array.isArray(data.strengths) ? data.strengths : [],
        bottlenecks: Array.isArray(data.bottlenecks) ? data.bottlenecks : [],
        memberRecommendations: Array.isArray(data.memberRecommendations)
          ? data.memberRecommendations
          : [],
        nextWeekPlan: Array.isArray(data.nextWeekPlan) ? data.nextWeekPlan : [],
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async askRoleLockedAssistant(params: {
    roleTitle: string;
    departmentName: string;
    roleScope: string;
    task: Task;
    message: string;
    history: TaskChatMessage[];
  }): Promise<string> {
    if (!params.message?.trim() || !params.task?.title) {
      throw new Error('تفاصيل المهمة والرسالة مطلوبة.');
    }

    try {
      const ai = getGeminiClient();

      const systemInstruction = `أنت المساعد الذكي المخصص (Role-Locked AI Assistant) داخل منصة TEAM OS لفريق دبلومة التسويق عبر السوشيال ميديا أوفلاين.

نطاق عملك المقفل بصرامة:
- المسمى الوظيفي للموظف: ${params.roleTitle || 'عضو فريق'}
- القسم: ${params.departmentName || 'التشغيل'}
- حدود التخصص المسموح به فقط: ${params.roleScope || 'تنفيذ المهمة الموكلة'}

تفاصيل المهمة الحالية فقط:
- العنوان: ${params.task.title}
- الوصف: ${params.task.description || ''}
- معيار الإنجاز (DoD): ${params.task.definitionOfDone || ''}
- الموعد النهائي: ${params.task.deadline || ''}

قواعد صارمة لا يجوز مخالفتها:
1. ساعد الموظف فقط في إنجاز هذه المهمة وفي حدود تخصصه الوظيفي المذكور أعلاه (خطوات عملية، مسودات، قوائم فحص، تحسين الجودة).
2. إذا سأل الموظف عن موضوع خارج العمل، أو عن قسم آخر غير قسمه، أو طلب مساعدة لا تخص المهمة الحالية، اعتذر بأدب وحزم باللغة العربية وأعد توجيهه للتركيز على مهمته الحالية وتخصصه.
3. اجعل ردودك عملية، منظمة بنقاط قصيرة واضحة، باللغة العربية السلسة (مصرية مهنية/فصحى خفيفة) ومناسبة للقراءة السريعة على الموبايل.`;

      const recentHistory = Array.isArray(params.history) ? params.history.slice(-6) : [];
      const conversationText = recentHistory
        .map((m) => `${m.role === 'user' ? 'الموظف' : 'المساعد'}: ${m.text || ''}`)
        .join('\n');

      const promptInput = conversationText
        ? `سجل المحادثة السابق:\n${conversationText}\n\nسؤال الموظف الجديد:\n${params.message}`
        : `سؤال الموظف:\n${params.message}`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: promptInput,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        })
      );

      return (
        interaction.output_text?.trim() || 'لم أتمكن من توليد إجابة حالياً، يرجى إعادة المحاولة.'
      );
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async preSubmitCheck(params: {
    task: Task;
    deliverableUrl: string;
    submissionSummary: string;
    blockers: string;
  }): Promise<PreSubmitCheckResult> {
    if (!params.task?.title || !params.submissionSummary || params.submissionSummary.trim().length < 4) {
      throw new Error(
        'يرجى كتابة ملخص التسليم أولاً (4 أحرف على الأقل) ليتمكن الذكاء الاصطناعي من مراجعته.'
      );
    }

    const checked = params.task.checklist.filter((c) => c.checked).length;
    const checklistSummary =
      params.task.checklist.length > 0
        ? `مكتمل ${checked} من ${params.task.checklist.length}: ${params.task.checklist
            .map((c) => `${c.checked ? '[✓]' : '[ ]'} ${c.label}`)
            .join(' | ')}`
        : 'لا توجد عناصر قائمة تحقق';

    try {
      const ai = getGeminiClient();

      const systemInstruction = `أنت مراجع جودة سريع (QA Pre-Submit Reviewer) في منصة TEAM OS لإدارة فريق دبلومة التسويق الأوفلاين.
مهمتك مقارنة "ملخص تسليم الموظف" ورابط المخرج وحالة قائمة التحقق ضد "معيار الإنجاز المطلوب (Definition of Done)" قبل إرسال المهمة للمدير.

أعد النتيجة بصيغة JSON دقيقة باللغة العربية المهنية المختصرة:
- readinessScore: رقم من 0 إلى 100 يعبر عن مدى جاهزية التسليم للاعتماد من أول مرة.
- status: إحدى القيم فقط ["ready", "needs_polish", "missing_items"].
- verdictAr: حكم سريع في جملة أو جملتين بالعربية.
- metCriteria: مصفوفة من 1-3 نقاط متحققة بوضوح في التسليم.
- missingGaps: مصفوفة من 0-3 نقاط ناقصة أو غير مذكورة مقارنة بمعيار الإنجاز (فارغة إن كان مكتملاً).
- quickTips: مصفوفة من 1-3 نصائح عملية سريعة لتحسين التسليم قبل الإرسال.`;

      const promptInput = `عنوان المهمة: ${params.task.title}
وصف المهمة: ${params.task.description || 'غير محدد'}
معيار الإنجاز المطلوب (Definition of Done): ${params.task.definitionOfDone || 'غير محدد'}
حالة قائمة التحقق (Checklist): ${checklistSummary}

بيانات التسليم المقترحة من الموظف:
- رابط المخرج: ${params.deliverableUrl || 'لم يُضف رابط بعد'}
- ملخص ما تم إنجازه: ${params.submissionSummary}
- العوائق المذكورة: ${params.blockers || 'لا يوجد'}`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: promptInput,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                readinessScore: { type: 'number' },
                status: { type: 'string', enum: ['ready', 'needs_polish', 'missing_items'] },
                verdictAr: { type: 'string' },
                metCriteria: { type: 'array', items: { type: 'string' } },
                missingGaps: { type: 'array', items: { type: 'string' } },
                quickTips: { type: 'array', items: { type: 'string' } },
              },
              required: [
                'readinessScore',
                'status',
                'verdictAr',
                'metCriteria',
                'missingGaps',
                'quickTips',
              ],
            },
          },
        })
      );

      const data = parseJsonOutput<PreSubmitCheckResult>(interaction.output_text);

      return {
        readinessScore: Math.min(100, Math.max(0, Math.round(Number(data.readinessScore) || 0))),
        status:
          data.status === 'ready' || data.status === 'needs_polish' || data.status === 'missing_items'
            ? data.status
            : 'needs_polish',
        verdictAr: data.verdictAr || 'تم فحص ملخص التسليم مقابل معيار الإنجاز.',
        metCriteria: Array.isArray(data.metCriteria) ? data.metCriteria : [],
        missingGaps: Array.isArray(data.missingGaps) ? data.missingGaps : [],
        quickTips: Array.isArray(data.quickTips) ? data.quickTips : [],
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async generateMorningBrief(snapshot: unknown): Promise<MorningBriefRecord> {
    if (!snapshot) {
      throw new Error('بيانات الحالة اليومية مطلوبة لتوليد الملخص الصباحي.');
    }

    try {
      const ai = getGeminiClient();

      const systemInstruction = `أنت رئيس العمليات التنفيذي (Chief of Staff AI) لمنصة TEAM OS الخاصة بإسلام سعيد لإدارة دبلومة التسويق الأوفلاين.
أصدر ملخصاً صباحياً تنفيذياً موجزاً جداً وحاداً (Executive Morning Brief) باللغة العربية المهنية بناءً على البيانات الحقيقية المرفقة فقط:
- headlineAr: عنوان تنفيذي سريع من 5-8 كلمات يلخص حالة اليوم.
- completedBullet: نقطة واحدة مختصرة (جملة واحدة) تلخص أبرز ما تم إنجازه مؤخراً مع ذكر الأرقام أو الأسماء.
- urgentActionBullet: نقطة واحدة مختصرة (جملة واحدة) تحدد ما يحتاج اعتماداً أو تدخلاً عاجلاً من المدير اليوم (تسليمات بانتظار المراجعة أو مهام محظورة Blocked).
- riskPredictionBullet: نقطة واحدة مختصرة (جملة واحدة) تتنبأ بأي مخاطر تأخير أو اختناق في المسارات أو ضغط ساعات عمل.`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `لقطة تشغيل الفريق الآن:\n${JSON.stringify(snapshot, null, 2)}`,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                headlineAr: { type: 'string' },
                completedBullet: { type: 'string' },
                urgentActionBullet: { type: 'string' },
                riskPredictionBullet: { type: 'string' },
              },
              required: [
                'headlineAr',
                'completedBullet',
                'urgentActionBullet',
                'riskPredictionBullet',
              ],
            },
          },
        })
      );

      const data = parseJsonOutput<MorningBriefRecord>(interaction.output_text);

      return {
        generatedAt: data.generatedAt || new Date().toISOString(),
        headlineAr: data.headlineAr || 'ملخص التشغيل اليومي للفريق',
        completedBullet: data.completedBullet || '',
        urgentActionBullet: data.urgentActionBullet || '',
        riskPredictionBullet: data.riskPredictionBullet || '',
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async askBriefingFollowUp(params: {
    question: string;
    liveSnapshot: unknown;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
  }): Promise<string> {
    if (!params.question.trim()) {
      throw new Error('يرجى كتابة سؤالك حول ملخص التشغيل اليومي.');
    }
    try {
      const ai = getGeminiClient();
      const recent = params.history
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'المدير' : 'رئيس العمليات AI'}: ${m.text}`)
        .join('\n');

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `بيانات التشغيل الحية الآن من Firestore:\n${JSON.stringify(
            params.liveSnapshot,
            null,
            2
          )}\n\n${recent ? `سجل النقاش السابق:\n${recent}\n\n` : ''}سؤال المدير:\n${params.question.trim()}`,
          system_instruction: `أنت رئيس العمليات التنفيذي (Chief of Staff AI) لمنصة TEAM OS الخاصة بإسلام سعيد.
أجب بدقة وحسم باللغة العربية المهنية بناءً فقط على بيانات التشغيل الحية المرفقة (المشاريع، المهام المتأخرة والمحظورة، قرارات اليوم، وأحمال الفريق).
لا تخترع أي أرقام أو أسماء غير موجودة في البيانات. اجعل الإجابة مختصرة ومباشرة في 3 إلى 5 نقاط عملية.`,
          generation_config: { thinking_level: 'low' },
          store: false,
        })
      );

      return (
        interaction.output_text?.trim() ||
        'لم أتمكن من استخلاص إجابة حالياً، يرجى المحاولة مرة أخرى.'
      );
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async orchestrateOperationsPlan(params: {
    command: string;
    teamSummary: Array<{
      id: string;
      fullName: string;
      department?: DepartmentId;
      openHours: number;
    }>;
    existingTasksSummary: Array<{
      id: string;
      title: string;
      department: DepartmentId;
      deadline: string;
      status: string;
    }>;
  }): Promise<{
    planSummary: string;
    criticalHighlights: string[];
    scheduleConflicts: string[];
    workloadNotes: string[];
    tasks: DraftTask[];
  }> {
    const cleanCmd = params.command.trim();
    if (!cleanCmd || cleanCmd.length < 6) {
      throw new Error('يرجى كتابة أمر تشغيلي واضح (6 أحرف على الأقل).');
    }

    const todayDate = new Date().toISOString().slice(0, 10);
    try {
      const ai = getGeminiClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `الأمر التنفيذي من المدير:\n${cleanCmd}\n\nتاريخ اليوم: ${todayDate}\n\nأعضاء الفريق وأحمالهم الحالية:\n${JSON.stringify(
            params.teamSummary,
            null,
            2
          )}\n\nالمهام المفتوحة حالياً:\n${JSON.stringify(
            params.existingTasksSummary.slice(0, 15),
            null,
            2
          )}`,
          system_instruction: `أنت مدير العمليات الذكي (AI Operations Orchestrator) لمنصة TEAM OS.
حوّل أمر المدير العربي إلى مسودة خطة تشغيلية متكاملة (تنتظر اعتماد المدير قبل التوزيع) تشمل:
1. planSummary: ملخص الخطة التنفيذية.
2. criticalHighlights: أهم 2-4 مهام حرجة يجب مراقبتها أولاً.
3. scheduleConflicts: أي تعارض مواعيد محتمل مع المهام المفتوحة حالياً أو تسلسل الأقسام.
4. workloadNotes: ملاحظات توازن الأحمال مع اقتراح بدائل إسناد دون تنفيذ تلقائي.
5. tasks: 5 إلى 8 مهام مرتبة تسلسلياً، لكل مهمة:
   - title, description, department (من: content, design_video, sales_community, logistics_events, training_assistant)
   - assigneeId (من قائمة teamSummary.id أو فارغ)
   - priority (low, medium, high, urgent), impact (small, medium, high)
   - deadline (YYYY-MM-DD بدءاً من ${todayDate}), estimatedHours, definitionOfDone
   - dependsOnIndices (مصفوفة أرقام فهارس المهام السابقة داخل نفس المصفوفة، مثلاً [0] يعني تعتمد على المهمة الأولى)
   - riskLevel (low, medium, high) و conflictNote اختياري.`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                planSummary: { type: 'string' },
                criticalHighlights: { type: 'array', items: { type: 'string' } },
                scheduleConflicts: { type: 'array', items: { type: 'string' } },
                workloadNotes: { type: 'array', items: { type: 'string' } },
                tasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      department: {
                        type: 'string',
                        enum: [
                          'content',
                          'design_video',
                          'sales_community',
                          'logistics_events',
                          'training_assistant',
                        ],
                      },
                      assigneeId: { type: 'string' },
                      priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                      impact: { type: 'string', enum: ['small', 'medium', 'high'] },
                      deadline: { type: 'string' },
                      estimatedHours: { type: 'number' },
                      definitionOfDone: { type: 'string' },
                      dependsOnIndices: { type: 'array', items: { type: 'number' } },
                      riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
                      conflictNote: { type: 'string' },
                    },
                    required: [
                      'title',
                      'description',
                      'department',
                      'priority',
                      'impact',
                      'deadline',
                      'estimatedHours',
                      'definitionOfDone',
                    ],
                  },
                },
              },
              required: ['planSummary', 'criticalHighlights', 'scheduleConflicts', 'workloadNotes', 'tasks'],
            },
          },
        })
      );

      const raw = parseJsonOutput<{
        planSummary: string;
        criticalHighlights: string[];
        scheduleConflicts: string[];
        workloadNotes: string[];
        tasks: Array<{
          title: string;
          description: string;
          department: DepartmentId;
          assigneeId?: string;
          priority: TaskPriority;
          impact?: 'small' | 'medium' | 'high';
          deadline: string;
          estimatedHours: number;
          definitionOfDone: string;
          dependsOnIndices?: number[];
          riskLevel?: 'low' | 'medium' | 'high';
          conflictNote?: string;
        }>;
      }>(interaction.output_text);

      const validUserIds = new Set(params.teamSummary.map((m) => m.id));
      const drafts: DraftTask[] = (Array.isArray(raw.tasks) ? raw.tasks : []).map((t, idx) => ({
        id: `orch-${Date.now()}-${idx}`,
        title: t.title || `مهمة تشغيلية ${idx + 1}`,
        description: t.description || '',
        department: t.department || 'content',
        assigneeId: t.assigneeId && validUserIds.has(t.assigneeId) ? t.assigneeId : null,
        priority: t.priority || 'medium',
        impact: t.impact || 'medium',
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(t.deadline) ? t.deadline : todayDate,
        estimatedHours: Number(t.estimatedHours) > 0 ? Number(t.estimatedHours) : 2,
        definitionOfDone: t.definitionOfDone || 'تسليم المخرج النهائي للمراجعة.',
        dependsOnIndices: Array.isArray(t.dependsOnIndices)
          ? t.dependsOnIndices.filter((n) => typeof n === 'number' && n >= 0 && n < idx)
          : [],
        riskLevel: t.riskLevel || 'low',
        conflictNote: t.conflictNote || undefined,
      }));

      return {
        planSummary: raw.planSummary || 'تم إعداد خطة التشغيل المقترحة للمراجعة والاعتماد.',
        criticalHighlights: Array.isArray(raw.criticalHighlights) ? raw.criticalHighlights : [],
        scheduleConflicts: Array.isArray(raw.scheduleConflicts) ? raw.scheduleConflicts : [],
        workloadNotes: Array.isArray(raw.workloadNotes) ? raw.workloadNotes : [],
        tasks: drafts,
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async extractTasksFromMeetingNotes(params: {
    meetingTitle?: string;
    agenda?: string[];
    notes: string;
    teamMembers: Array<{ id: string; fullName: string; department?: DepartmentId; roleTitle: string }>;
  }): Promise<{
    executiveSummary: string;
    decisions: string[];
    tasks: DraftTask[];
  }> {
    const cleanNotes = params.notes.trim();
    const agendaText = (params.agenda || []).join('\n- ');
    if (!cleanNotes && !agendaText) {
      throw new Error('يرجى كتابة ملاحظات الاجتماع أو جدول الأعمال أولاً ليتمكن الذكاء الاصطناعي من تحليلها.');
    }

    const todayDate = new Date().toISOString().slice(0, 10);
    try {
      const ai = getGeminiClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `عنوان الاجتماع: ${params.meetingTitle || 'اجتماع فريق TEAM OS'}\nتاريخ اليوم: ${todayDate}\n\nجدول الأعمال:\n${
            agendaText || 'غير محدد'
          }\n\nملاحظات ومحضر الاجتماع:\n${cleanNotes || 'لا توجد ملاحظات إضافية'}\n\nأعضاء الفريق المتاحون:\n${JSON.stringify(
            params.teamMembers,
            null,
            2
          )}`,
          system_instruction: `أنت مساعد الاجتماعات التنفيذي (AI Meeting Assistant) لمنصة TEAM OS.
حلل محضر الاجتماع وجدول الأعمال واستخرج:
- executiveSummary: ملخص تنفيذي واضح بالعربية (2-3 جمل).
- decisions: قائمة القرارات الرئيسية المعتمدة في الاجتماع.
- tasks: قائمة مهام عملية مقترحة للتنفيذ، مع تعيين أفضل assigneeId من قائمة الأعضاء المرفقة (أو سلسلة فارغة إذا لم يتحدد)، وتحديد department و priority و impact و deadline (YYYY-MM-DD من ${todayDate} إلى +7 أيام) و estimatedHours و definitionOfDone.`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                executiveSummary: { type: 'string' },
                decisions: { type: 'array', items: { type: 'string' } },
                tasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      department: {
                        type: 'string',
                        enum: [
                          'content',
                          'design_video',
                          'sales_community',
                          'logistics_events',
                          'training_assistant',
                        ],
                      },
                      assigneeId: { type: 'string' },
                      priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                      impact: { type: 'string', enum: ['small', 'medium', 'high'] },
                      deadline: { type: 'string' },
                      estimatedHours: { type: 'number' },
                      definitionOfDone: { type: 'string' },
                    },
                    required: [
                      'title',
                      'description',
                      'department',
                      'priority',
                      'deadline',
                      'estimatedHours',
                      'definitionOfDone',
                    ],
                  },
                },
              },
              required: ['executiveSummary', 'decisions', 'tasks'],
            },
          },
        })
      );

      const raw = parseJsonOutput<{
        executiveSummary: string;
        decisions: string[];
        tasks: Array<{
          title: string;
          description: string;
          department: DepartmentId;
          assigneeId?: string;
          priority: TaskPriority;
          impact?: 'small' | 'medium' | 'high';
          deadline: string;
          estimatedHours: number;
          definitionOfDone: string;
        }>;
      }>(interaction.output_text);

      const validIds = new Set(params.teamMembers.map((m) => m.id));
      const drafts: DraftTask[] = (Array.isArray(raw.tasks) ? raw.tasks : []).map((t, idx) => ({
        id: `meet-task-${Date.now()}-${idx}`,
        title: t.title || `بند متابعة ${idx + 1}`,
        description: t.description || '',
        department: t.department || 'content',
        assigneeId: t.assigneeId && validIds.has(t.assigneeId) ? t.assigneeId : null,
        priority: t.priority || 'medium',
        impact: t.impact || 'medium',
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(t.deadline) ? t.deadline : todayDate,
        estimatedHours: Number(t.estimatedHours) > 0 ? Number(t.estimatedHours) : 2,
        definitionOfDone: t.definitionOfDone || 'تسليم المخرج للمراجعة.',
      }));

      return {
        executiveSummary: raw.executiveSummary || 'تم تلخيص الاجتماع واستخراج القرارات والمهام المقترحة.',
        decisions: Array.isArray(raw.decisions) ? raw.decisions : [],
        tasks: drafts,
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async generateMemberCoachingSuggestions(params: {
    evaluation: MemberEvaluation;
    memberTasks: Array<{ title: string; status: string; revisionCount?: number; delayReason?: string }>;
  }): Promise<{
    strengths: string[];
    coachingFocus: string[];
    trainingActions: string[];
    governanceReminder: string;
  }> {
    try {
      const ai = getGeminiClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `بيانات المؤشرات التشغيلية للعضو:\n${JSON.stringify(
            {
              fullName: params.evaluation.fullName,
              department: params.evaluation.departmentNameAr,
              evaluationState: params.evaluation.evaluationStateLabelAr,
              kpis: {
                completionRate: params.evaluation.completionRate,
                onTimeRate: params.evaluation.onTimeRate,
                qualityScore: params.evaluation.qualityScore,
                reworkRate: params.evaluation.reworkRate,
                productivityScore: params.evaluation.productivityScore,
                reliabilityScore: params.evaluation.reliabilityScore,
                collaborationScore: params.evaluation.collaborationScore,
              },
              tasks: params.memberTasks,
            },
            null,
            2
          )}`,
          system_instruction: `أنت مستشار تطوير مهني وتدريب (Coaching Advisor) في TEAM OS.
قدّم توصيات تطوير وتدريب عملية ومهنية باللغة العربية لهذا العضو.
قواعد صارمة:
1. إذا كانت حالة التقييم "بيانات غير كافية" أو أي مؤشر null، لا تفترض ضعف الأداء؛ اقترح مهام onboarding متدرجة لبناء سجل تقييم عادل.
2. افصل بوضوح تام بين المؤشرات التشغيلية وبين قرارات التعيين أو إنهاء الخدمة البشرية.`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                strengths: { type: 'array', items: { type: 'string' } },
                coachingFocus: { type: 'array', items: { type: 'string' } },
                trainingActions: { type: 'array', items: { type: 'string' } },
                governanceReminder: { type: 'string' },
              },
              required: ['strengths', 'coachingFocus', 'trainingActions', 'governanceReminder'],
            },
          },
        })
      );

      const data = parseJsonOutput<{
        strengths: string[];
        coachingFocus: string[];
        trainingActions: string[];
        governanceReminder: string;
      }>(interaction.output_text);

      return {
        strengths: Array.isArray(data.strengths) ? data.strengths : [],
        coachingFocus: Array.isArray(data.coachingFocus) ? data.coachingFocus : [],
        trainingActions: Array.isArray(data.trainingActions) ? data.trainingActions : [],
        governanceReminder:
          data.governanceReminder ||
          'هذه التوصيات للتطوير والتوجيه المهني فقط؛ قرارات التعيين والترقية قرارات بشرية إدارية مستقلة.',
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async generatePostEventSummary(eventPayload: unknown): Promise<{
    id: string;
    generatedAt: string;
    headlineAr: string;
    attendanceSummary: string;
    executionHighlights: string[];
    incidentsReview: string[];
    budgetSnapshot: string;
    nextEventImprovements: string[];
  }> {
    try {
      const ai = getGeminiClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `بيانات يوم الإيفنت الكاملة:\n${JSON.stringify(eventPayload, null, 2)}`,
          system_instruction: `أنت مدير فعاليات تنفيذي (Event Ops AI) في TEAM OS.
أصدر تقرير ما بعد الإيفنت (Post-Event Summary Report) باللغة العربية الاحترافية اعتماداً على الأرقام الحقيقية المرفقة فقط (سجل حضور QR، جدول Run-of-Show، جاهزية المناطق، ميزانية الضيافة والمشتريات، وسجل الطوارئ).`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                headlineAr: { type: 'string' },
                attendanceSummary: { type: 'string' },
                executionHighlights: { type: 'array', items: { type: 'string' } },
                incidentsReview: { type: 'array', items: { type: 'string' } },
                budgetSnapshot: { type: 'string' },
                nextEventImprovements: { type: 'array', items: { type: 'string' } },
              },
              required: [
                'headlineAr',
                'attendanceSummary',
                'executionHighlights',
                'incidentsReview',
                'budgetSnapshot',
                'nextEventImprovements',
              ],
            },
          },
        })
      );

      const data = parseJsonOutput<{
        headlineAr: string;
        attendanceSummary: string;
        executionHighlights: string[];
        incidentsReview: string[];
        budgetSnapshot: string;
        nextEventImprovements: string[];
      }>(interaction.output_text);

      return {
        id: `evrep-${Date.now()}`,
        generatedAt: new Date().toISOString(),
        headlineAr: data.headlineAr || 'تقرير ما بعد يوم الإيفنت',
        attendanceSummary: data.attendanceSummary || '',
        executionHighlights: Array.isArray(data.executionHighlights) ? data.executionHighlights : [],
        incidentsReview: Array.isArray(data.incidentsReview) ? data.incidentsReview : [],
        budgetSnapshot: data.budgetSnapshot || '',
        nextEventImprovements: Array.isArray(data.nextEventImprovements) ? data.nextEventImprovements : [],
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async askKnowledgeBaseRAG(params: {
    question: string;
    matchedDocs: Array<{
      id: string;
      title: string;
      category?: string;
      summary?: string;
      items: string[];
    }>;
  }): Promise<{
    answerAr: string;
    citedTitles: string[];
    foundInDocs: boolean;
  }> {
    if (!params.question.trim()) {
      throw new Error('يرجى كتابة سؤالك للبحث داخل مركز المعرفة والـ SOPs.');
    }
    if (params.matchedDocs.length === 0) {
      return {
        answerAr:
          'لم نجد مستند SOP أو قالب مطابق لهذا السؤال داخل مركز المعرفة المعتمد حالياً. يُرجى مراجعة الإدارة لإضافة دليل تشغيل رسمي لهذا الإجراء.',
        citedTitles: [],
        foundInDocs: false,
      };
    }

    try {
      const ai = getGeminiClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `سؤال العضو:\n${params.question.trim()}\n\nالمستندات المعتمدة المسترجعة من مركز المعرفة:\n${JSON.stringify(
            params.matchedDocs,
            null,
            2
          )}`,
          system_instruction: `أنت محرك بحث معرفي مقيد بالمصادر (Strict SOP RAG Engine) داخل TEAM OS.
قواعد صارمة:
1. أجب باللغة العربية المهنية الواضحة اعتماداً حصرياً على المستندات المعتمدة المرفقة أعلاه.
2. لا تخترع أي خطوة أو سياسة غير موجودة في المستندات.
3. اذكر أسماء المستندات التي اعتمدت عليها بدقة حرفية داخل مصفوفة citedTitles.
4. إذا كانت المستندات المرفقة لا تجيب عن السؤال فعلياً، اجعل foundInDocs=false ووضح ذلك بأدب.`,
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                answerAr: { type: 'string' },
                citedTitles: { type: 'array', items: { type: 'string' } },
                foundInDocs: { type: 'boolean' },
              },
              required: ['answerAr', 'citedTitles', 'foundInDocs'],
            },
          },
        })
      );

      const data = parseJsonOutput<{
        answerAr: string;
        citedTitles: string[];
        foundInDocs: boolean;
      }>(interaction.output_text);

      const validTitles = new Set(params.matchedDocs.map((d) => d.title));
      const citedTitles = (Array.isArray(data.citedTitles) ? data.citedTitles : []).filter((t) =>
        validTitles.has(t)
      );

      return {
        answerAr: data.answerAr || '',
        citedTitles: citedTitles.length > 0 ? citedTitles : [params.matchedDocs[0].title],
        foundInDocs: Boolean(data.foundInDocs),
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async coordinateProjectWithAI(params: {
    title: string;
    code: string;
    description: string;
    startDate: string;
    targetDate: string;
    priority: TaskPriority;
    department: DepartmentId | 'all';
    teamMembers: Array<{
      id: string;
      fullName: string;
      department?: DepartmentId;
      roleTitle: string;
    }>;
  }): Promise<{
    summaryAr: string;
    tasks: DraftTask[];
  }> {
    if (!params.title.trim()) {
      throw new Error('يرجى كتابة اسم المشروع أولاً قبل تنسيقه بالذكاء الاصطناعي.');
    }

    const todayDate = params.startDate || new Date().toISOString().slice(0, 10);
    const validDepts: DepartmentId[] = [
      'content',
      'design_video',
      'sales_community',
      'logistics_events',
      'training_assistant',
    ];
    const validPriorities: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];

    try {
      const ai = getGeminiClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `بيانات المشروع الجديد:
- الاسم: ${params.title.trim()} (${params.code})
- الهدف / الوصف: ${params.description.trim() || 'مشروع تشغيلي جديد'}
- القسم الرئيسي: ${params.department}
- الأولوية: ${params.priority}
- تاريخ البداية: ${todayDate}
- تاريخ التسليم المستهدف: ${params.targetDate}

أعضاء الفريق المتاحون حالياً:
${JSON.stringify(params.teamMembers, null, 2)}`,
          system_instruction: `أنت منسق مشاريع تنفيذي (AI Project Coordinator) في TEAM OS.
قسّم هدف المشروع إلى 4 إلى 7 مهام تنفيذية دقيقة ومرتبة تسلسلياً بين ${todayDate} و ${params.targetDate}.
قواعد:
1. اكتب بالعربية المهنية الواضحة والمختصرة.
2. اختر department دقيقاً من [content, design_video, sales_community, logistics_events, training_assistant].
3. إذا توافق عضو في قائمة teamMembers مع القسم ضع معرفه في assigneeId وإلا اتركه سلسلة فارغة.
4. حدد dependsOnIndices كمصفوفة فهارس للمهام السابقة التي تعتمد عليها المهمة، مع estimatedHours واقعي و definitionOfDone قابل للقياس.`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summaryAr: { type: 'string' },
                tasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      department: {
                        type: 'string',
                        enum: [
                          'content',
                          'design_video',
                          'sales_community',
                          'logistics_events',
                          'training_assistant',
                        ],
                      },
                      assigneeId: { type: 'string' },
                      priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                      deadline: { type: 'string' },
                      estimatedHours: { type: 'number' },
                      definitionOfDone: { type: 'string' },
                      dependsOnIndices: { type: 'array', items: { type: 'number' } },
                    },
                    required: [
                      'title',
                      'description',
                      'department',
                      'priority',
                      'deadline',
                      'estimatedHours',
                      'definitionOfDone',
                    ],
                  },
                },
              },
              required: ['summaryAr', 'tasks'],
            },
          },
        })
      );

      const raw = parseJsonOutput<{
        summaryAr: string;
        tasks: Array<{
          title: string;
          description: string;
          department: DepartmentId;
          assigneeId?: string;
          priority: TaskPriority;
          deadline: string;
          estimatedHours: number;
          definitionOfDone: string;
          dependsOnIndices?: number[];
        }>;
      }>(interaction.output_text);

      const validUserIds = new Set(params.teamMembers.map((m) => m.id));
      const drafts: DraftTask[] = (Array.isArray(raw.tasks) ? raw.tasks : []).map((t, idx) => ({
        id: `prj-ai-${Date.now()}-${idx}`,
        title: t.title || `مهمة ${idx + 1}`,
        description: t.description || '',
        department: validDepts.includes(t.department)
          ? t.department
          : params.department !== 'all'
          ? params.department
          : 'content',
        assigneeId: t.assigneeId && validUserIds.has(t.assigneeId) ? t.assigneeId : null,
        priority: validPriorities.includes(t.priority) ? t.priority : params.priority,
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(t.deadline) ? t.deadline : params.targetDate || todayDate,
        estimatedHours: Number(t.estimatedHours) > 0 ? Number(t.estimatedHours) : 2,
        definitionOfDone: t.definitionOfDone || 'تسليم المخرج النهائي ومراجعته.',
        dependsOnIndices: Array.isArray(t.dependsOnIndices)
          ? t.dependsOnIndices.filter((n) => typeof n === 'number' && n >= 0 && n < idx)
          : [],
      }));

      return {
        summaryAr: raw.summaryAr || 'تم تقسيم المشروع إلى مهام تنفيذية جاهزة للمراجعة والاعتماد.',
        tasks: drafts,
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },

  async structureEventWithAI(params: {
    title: string;
    eventDate: string;
    venueName: string;
    expectedAttendees: number;
    brief: string;
  }): Promise<{
    runOfShow: EventRunOfShowItem[];
    checklist: EventChecklistItem[];
    zones: EventZoneAssignment[];
  }> {
    if (!params.title.trim()) {
      throw new Error('يرجى إدخال اسم الإيفنت أولاً قبل الهيكلة بالذكاء الاصطناعي.');
    }

    const validDepts: DepartmentId[] = [
      'content',
      'design_video',
      'sales_community',
      'logistics_events',
      'training_assistant',
    ];
    const validPhases: EventPhase[] = ['pre_event', 'doors_open', 'live_session', 'wrap_up'];

    try {
      const ai = getGeminiClient();
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: `تفاصيل الإيفنت المطلوب هيكلته:
- الاسم: ${params.title.trim()}
- التاريخ: ${params.eventDate}
- المكان: ${params.venueName.trim() || 'القاعة الرئيسية'}
- العدد المتوقع للحضور: ${params.expectedAttendees}
- وصف / خطة الإيفنت: ${params.brief.trim() || 'فعالية أوفلاين متكاملة للفريق والمتدربين'}`,
          system_instruction: `أنت مدير عمليات فعاليات أوفلاين محترف (AI Event Architect) في TEAM OS.
قم بتوليد هيكل تشغيلي كامل وجاهز للتنفيذ باللغة العربية لهذا الإيفنت:
1. runOfShow: 5 إلى 7 فقرات زمنية متسلسلة بصيغة HH:MM (startTime, endTime, title, ownerName بدور وظيفي مثل منسق اللوجستيات، zone, department, notes).
2. checklist: 6 إلى 8 مهام تحقق ميدانية موزعة على المراحل [pre_event, doors_open, live_session, wrap_up] مع تحديد isCritical للمهام الحرجة.
3. zones: 3 إلى 4 مناطق تشغيلية (مثل مكتب الاستقبال والتسجيل، القاعة الرئيسية، التصوير والميديا، الضيافة) مع headcountNeeded و equipmentNotes.`,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                runOfShow: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      startTime: { type: 'string' },
                      endTime: { type: 'string' },
                      title: { type: 'string' },
                      ownerName: { type: 'string' },
                      zone: { type: 'string' },
                      department: {
                        type: 'string',
                        enum: [
                          'content',
                          'design_video',
                          'sales_community',
                          'logistics_events',
                          'training_assistant',
                        ],
                      },
                      notes: { type: 'string' },
                    },
                    required: ['startTime', 'endTime', 'title', 'ownerName', 'zone', 'department'],
                  },
                },
                checklist: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      phase: {
                        type: 'string',
                        enum: ['pre_event', 'doors_open', 'live_session', 'wrap_up'],
                      },
                      department: {
                        type: 'string',
                        enum: [
                          'content',
                          'design_video',
                          'sales_community',
                          'logistics_events',
                          'training_assistant',
                        ],
                      },
                      ownerName: { type: 'string' },
                      isCritical: { type: 'boolean' },
                    },
                    required: ['title', 'phase', 'department', 'ownerName'],
                  },
                },
                zones: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      zoneName: { type: 'string' },
                      ownerName: { type: 'string' },
                      equipmentNotes: { type: 'string' },
                      headcountNeeded: { type: 'number' },
                    },
                    required: ['zoneName', 'ownerName', 'equipmentNotes', 'headcountNeeded'],
                  },
                },
              },
              required: ['runOfShow', 'checklist', 'zones'],
            },
          },
        })
      );

      const raw = parseJsonOutput<{
        runOfShow: Array<{
          startTime: string;
          endTime: string;
          title: string;
          ownerName: string;
          zone: string;
          department: DepartmentId;
          notes?: string;
        }>;
        checklist: Array<{
          title: string;
          phase: EventPhase;
          department: DepartmentId;
          ownerName: string;
          isCritical?: boolean;
        }>;
        zones: Array<{
          zoneName: string;
          ownerName: string;
          equipmentNotes: string;
          headcountNeeded: number;
        }>;
      }>(interaction.output_text);

      const ts = Date.now();
      return {
        runOfShow: (Array.isArray(raw.runOfShow) ? raw.runOfShow : []).map((r, i) => ({
          id: `ros-ai-${ts}-${i}`,
          startTime: /^\d{2}:\d{2}$/.test(r.startTime) ? r.startTime : `1${i}:00`,
          endTime: /^\d{2}:\d{2}$/.test(r.endTime) ? r.endTime : `1${i}:45`,
          title: r.title || `فقرة ${i + 1}`,
          ownerName: r.ownerName || 'فريق التشغيل',
          zone: r.zone || 'القاعة الرئيسية',
          department: validDepts.includes(r.department) ? r.department : 'logistics_events',
          status: 'upcoming',
          notes: r.notes || '',
        })),
        checklist: (Array.isArray(raw.checklist) ? raw.checklist : []).map((c, i) => ({
          id: `chk-ai-${ts}-${i}`,
          title: c.title || `مهمة تحقق ${i + 1}`,
          phase: validPhases.includes(c.phase) ? c.phase : 'pre_event',
          department: validDepts.includes(c.department) ? c.department : 'logistics_events',
          ownerName: c.ownerName || 'منسق اليوم',
          checked: false,
          isCritical: Boolean(c.isCritical),
        })),
        zones: (Array.isArray(raw.zones) ? raw.zones : []).map((z, i) => ({
          id: `zone-ai-${ts}-${i}`,
          zoneName: z.zoneName || `منطقة ${i + 1}`,
          ownerName: z.ownerName || 'مسؤول المنطقة',
          equipmentStatus: 'pending',
          equipmentNotes: z.equipmentNotes || '',
          headcountNeeded: Number(z.headcountNeeded) > 0 ? Number(z.headcountNeeded) : 2,
        })),
      };
    } catch (err) {
      throw normalizeGeminiError(err);
    }
  },
};
