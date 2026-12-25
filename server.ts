import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(new Error('مفتاح Gemini API غير مُعد على الخادم. يرجى التحقق من Settings > Secrets.'), {
      statusCode: 503,
    });
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 0;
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

function formatApiError(err: unknown): { statusCode: number; error: string } {
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status)
      : typeof err === 'object' && err !== null && 'statusCode' in err
      ? Number((err as { statusCode?: number }).statusCode)
      : 500;

  if (status === 429) {
    return {
      statusCode: 429,
      error: 'تم تجاوز حد الطلبات مؤقتاً (429). يرجى الانتظار بضع ثوانٍ ثم المحاولة مرة أخرى.',
    };
  }
  if (status === 404) {
    return {
      statusCode: 404,
      error: 'النموذج المطلوب غير متوفر حالياً (404). يرجى التحقق من الإعدادات.',
    };
  }
  if (status === 403 || status === 400) {
    return {
      statusCode: status,
      error: 'تعذر التحقق من صلاحية مفتاح الذكاء الاصطناعي. يرجى مراجعة Settings > Secrets.',
    };
  }
  if (status === 503) {
    const msg = err instanceof Error ? err.message : 'الخدمة غير متاحة مؤقتاً (503).';
    return { statusCode: 503, error: msg };
  }
  return {
    statusCode: 500,
    error: err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء الاتصال بالذكاء الاصطناعي.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  // 1. AI Task Architect: converts a campaign brief into structured tasks across all 5 tracks
  app.post('/api/ai/task-architect', async (req, res) => {
    try {
      const brief = typeof req.body?.brief === 'string' ? req.body.brief.trim() : '';
      const todayDate =
        typeof req.body?.todayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.todayDate)
          ? req.body.todayDate
          : new Date().toISOString().slice(0, 10);

      if (!brief || brief.length < 6) {
        res.status(400).json({ error: 'يرجى كتابة فكرة أو هدف الحملة بشكل واضح (6 أحرف على الأقل).' });
        return;
      }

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
          input: `هدف الحملة أو الفكرة المطلوبة:\n${brief}\n\nتاريخ اليوم: ${todayDate}`,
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

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const { statusCode, error } = formatApiError(err);
      res.status(statusCode).json({ error });
    }
  });

  // 2. AI Executive Performance Report (aligned with 30% Commitment / 40% Quality / 30% Initiative)
  app.post('/api/ai/executive-report', async (req, res) => {
    try {
      const metricsPayload = req.body?.metrics;
      if (!metricsPayload) {
        res.status(400).json({ error: 'بيانات الأداء مطلوبة لتوليد التقرير التنفيذي.' });
        return;
      }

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
          input: `بيانات أداء الفريق الحالية:\n${JSON.stringify(metricsPayload, null, 2)}`,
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

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const { statusCode, error } = formatApiError(err);
      res.status(statusCode).json({ error });
    }
  });

  // 3. Role-Locked AI Task Assistant (strictly scoped to employee role + current task)
  app.post('/api/ai/task-assistant', async (req, res) => {
    try {
      const { roleTitle, departmentName, roleScope, task, message, history } = req.body || {};
      if (!message || typeof message !== 'string' || !task?.title) {
        res.status(400).json({ error: 'تفاصيل المهمة والرسالة مطلوبة.' });
        return;
      }

      const ai = getGeminiClient();

      const systemInstruction = `أنت المساعد الذكي المخصص (Role-Locked AI Assistant) داخل منصة TEAM OS لفريق دبلومة التسويق عبر السوشيال ميديا أوفلاين.

نطاق عملك المقفل بصرامة:
- المسمى الوظيفي للموظف: ${roleTitle || 'عضو فريق'}
- القسم: ${departmentName || 'التشغيل'}
- حدود التخصص المسموح به فقط: ${roleScope || 'تنفيذ المهمة الموكلة'}

تفاصيل المهمة الحالية فقط:
- العنوان: ${task.title}
- الوصف: ${task.description || ''}
- معيار الإنجاز (DoD): ${task.definitionOfDone || ''}
- الموعد النهائي: ${task.deadline || ''}

قواعد صارمة لا يجوز مخالفتها:
1. ساعد الموظف فقط في إنجاز هذه المهمة وفي حدود تخصصه الوظيفي المذكور أعلاه (خطوات عملية، مسودات، قوائم فحص، تحسين الجودة).
2. إذا سأل الموظف عن موضوع خارج العمل، أو عن قسم آخر غير قسمه، أو طلب مساعدة لا تخص المهمة الحالية، اعتذر بأدب وحزم باللغة العربية وأعد توجيهه للتركيز على مهمته الحالية وتخصصه.
3. اجعل ردودك عملية، منظمة بنقاط قصيرة واضحة، باللغة العربية السلسة (مصرية مهنية/فصحى خفيفة) ومناسبة للقراءة السريعة على الموبايل.`;

      const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
      const conversationText = recentHistory
        .map((m: { role?: string; text?: string }) =>
          `${m.role === 'user' ? 'الموظف' : 'المساعد'}: ${m.text || ''}`
        )
        .join('\n');

      const promptInput = conversationText
        ? `سجل المحادثة السابق:\n${conversationText}\n\nسؤال الموظف الجديد:\n${message}`
        : `سؤال الموظف:\n${message}`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: MODEL_NAME,
          input: promptInput,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        })
      );

      res.json({
        reply: interaction.output_text?.trim() || 'لم أتمكن من توليد إجابة حالياً، يرجى إعادة المحاولة.',
      });
    } catch (err) {
      const { statusCode, error } = formatApiError(err);
      res.status(statusCode).json({ error });
    }
  });

  // 4. AI Pre-Submit Quick Check: compares submission notes & URL against Definition of Done
  app.post('/api/ai/pre-submit-check', async (req, res) => {
    try {
      const {
        taskTitle,
        taskDescription,
        definitionOfDone,
        checklistSummary,
        deliverableUrl,
        submissionSummary,
        blockers,
      } = req.body || {};

      if (!taskTitle || !submissionSummary || typeof submissionSummary !== 'string' || submissionSummary.trim().length < 4) {
        res.status(400).json({
          error: 'يرجى كتابة ملخص التسليم أولاً (4 أحرف على الأقل) ليتمكن الذكاء الاصطناعي من مراجعته.',
        });
        return;
      }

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

      const promptInput = `عنوان المهمة: ${taskTitle}
وصف المهمة: ${taskDescription || 'غير محدد'}
معيار الإنجاز المطلوب (Definition of Done): ${definitionOfDone || 'غير محدد'}
حالة قائمة التحقق (Checklist): ${checklistSummary || 'لا توجد قائمة تحقق'}

بيانات التسليم المقترحة من الموظف:
- رابط المخرج: ${deliverableUrl || 'لم يُضف رابط بعد'}
- ملخص ما تم إنجازه: ${submissionSummary}
- العوائق المذكورة: ${blockers || 'لا يوجد'}`;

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

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const { statusCode, error } = formatApiError(err);
      res.status(statusCode).json({ error });
    }
  });

  // 5. Executive Morning Brief (3 crisp Arabic bullets for Admin Command Center)
  app.post('/api/ai/morning-brief', async (req, res) => {
    try {
      const snapshot = req.body?.snapshot;
      if (!snapshot) {
        res.status(400).json({ error: 'بيانات الحالة اليومية مطلوبة لتوليد الملخص الصباحي.' });
        return;
      }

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

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw);
      res.json({
        ...parsed,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const { statusCode, error } = formatApiError(err);
      res.status(statusCode).json({ error });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // HMR is disabled in middlewareMode; serve a lightweight WebSocket-free client
    // stub so Vite CSS injection works without triggering WebSocket connection errors.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TEAM OS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
