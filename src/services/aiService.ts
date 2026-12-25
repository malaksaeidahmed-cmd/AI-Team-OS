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

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error(`استجابة غير صالحة من الخادم (${response.status}).`);
  }

  if (!response.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `تعذر إتمام الطلب (${response.status}).`;
    throw new Error(errMsg);
  }

  return data as T;
}

export const aiService = {
  async generateTaskPlan(
    brief: string
  ): Promise<{ planSummary: string; tasks: DraftTask[] }> {
    const todayDate = new Date().toISOString().slice(0, 10);
    const data = await postJson<ArchitectApiResponse>('/api/ai/task-architect', {
      brief,
      todayDate,
    });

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
    const data = await postJson<Omit<ExecutiveReportRecord, 'id' | 'generatedAt'>>(
      '/api/ai/executive-report',
      { metrics: payload }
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
  },

  async askRoleLockedAssistant(params: {
    roleTitle: string;
    departmentName: string;
    roleScope: string;
    task: Task;
    message: string;
    history: TaskChatMessage[];
  }): Promise<string> {
    const data = await postJson<{ reply: string }>('/api/ai/task-assistant', {
      roleTitle: params.roleTitle,
      departmentName: params.departmentName,
      roleScope: params.roleScope,
      task: {
        title: params.task.title,
        description: params.task.description,
        definitionOfDone: params.task.definitionOfDone,
        deadline: params.task.deadline,
      },
      message: params.message,
      history: params.history,
    });
    return data.reply;
  },

  async preSubmitCheck(params: {
    task: Task;
    deliverableUrl: string;
    submissionSummary: string;
    blockers: string;
  }): Promise<PreSubmitCheckResult> {
    const checked = params.task.checklist.filter((c) => c.checked).length;
    const checklistSummary =
      params.task.checklist.length > 0
        ? `مكتمل ${checked} من ${params.task.checklist.length}: ${params.task.checklist
            .map((c) => `${c.checked ? '[✓]' : '[ ]'} ${c.label}`)
            .join(' | ')}`
        : 'لا توجد عناصر قائمة تحقق';

    const data = await postJson<PreSubmitCheckResult>('/api/ai/pre-submit-check', {
      taskTitle: params.task.title,
      taskDescription: params.task.description,
      definitionOfDone: params.task.definitionOfDone,
      checklistSummary,
      deliverableUrl: params.deliverableUrl,
      submissionSummary: params.submissionSummary,
      blockers: params.blockers,
    });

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
  },

  async generateMorningBrief(snapshot: unknown): Promise<MorningBriefRecord> {
    const data = await postJson<MorningBriefRecord>('/api/ai/morning-brief', { snapshot });
    return {
      generatedAt: data.generatedAt || new Date().toISOString(),
      headlineAr: data.headlineAr || 'ملخص التشغيل اليومي للفريق',
      completedBullet: data.completedBullet || '',
      urgentActionBullet: data.urgentActionBullet || '',
      riskPredictionBullet: data.riskPredictionBullet || '',
    };
  },
};
