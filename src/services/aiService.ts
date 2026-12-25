import { GoogleGenAI } from '@google/genai';
import type {
  DepartmentId,
  DraftTask,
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
};
