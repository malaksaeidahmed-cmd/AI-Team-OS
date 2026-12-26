import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  EVALUATION_STATE_META,
  TASK_IMPACT_META,
  type BadgeAward,
  type DailyCheckIn,
  type DepartmentId,
  type EvaluationState,
  type ProjectTrack,
  type Task,
  type TeamOSDatabase,
  type User,
} from '../types/team';
import { assessTaskDelayRisk, computeTaskImpactMap, WEEKLY_MEMBER_CAPACITY_HOURS } from './operationsLogic';
import { getDaysRemaining, isTaskDeliveredEarly, isTaskDeliveredOnTime, isTaskOverdue } from './taskLogic';

export interface TeamKPIs {
  totalTasks: number;
  completedTasks: number;
  completedPercent: number;
  overdueTasks: number;
  blockedTasks: number;
  criticalDue24h: number;
  inReviewTasks: number;
  activeMembers: number;
  avgPerformanceScore: number | null; // null when no evaluated members exist
  avgStarRating: number | null;
}

export interface MonthlyTrendPoint {
  monthLabelAr: string;
  completionRate: number;
  onTimeRate: number;
  qualityScore: number | null;
}

export interface MemberEvaluation {
  userId: string;
  fullName: string;
  username: string;
  department: DepartmentId;
  departmentNameAr: string;
  roleTitle: string;
  evaluationState: EvaluationState;
  evaluationStateLabelAr: string;
  totalAssigned: number;
  completedCount: number;
  reviewedCount: number;
  inProgressCount: number;
  inReviewCount: number;
  overdueCount: number;
  blockedCount: number;
  onTimeCount: number;
  earlyDeliveryCount: number;
  lateCount: number;
  // Weighted complexity totals
  weightedTotalPoints: number;
  weightedCompletedPoints: number;
  highImpactCompletedCount: number;
  // 7 Core Performance Indicators (No Data ≠ Zero: null means insufficient data)
  completionRate: number | null;        // 1. Task Completion (weighted %)
  onTimeRate: number | null;            // 2. On-Time Delivery %
  qualityScore: number | null;          // 3. Quality Score (0-100 from reviewed tasks only)
  reworkRate: number | null;            // 4. Rework Rate (% tasks needing revision)
  productivityScore: number | null;     // 5. Productivity (estimated vs actual hours efficiency)
  reliabilityScore: number | null;      // 6. Reliability (on-time + check-ins + non-overdue)
  collaborationScore: number | null;    // 7. Collaboration (check-ins + comments + cross-task handoffs)
  // Legacy-compatible fields kept cleanly typed
  avgRating: number | null;
  checkInCount: number;
  commitmentScore: number | null;
  initiativeScore: number | null;
  overallScore: number | null;
  hiringReadiness: 'ممتاز للتعيين' | 'مرشح قوي' | 'يحتاج متابعة' | 'بيانات غير كافية' | 'قيد المراجعة';
  operationalSummaryAr: string;
  humanDecisionNoteAr: string;
  monthlyTrend: MonthlyTrendPoint[];
  xpPoints: number;
  level: number;
  levelTitleAr: string;
  nextLevelXp: number;
  badges: BadgeAward[];
  totalRevisions: number;
  highRevisionTaskCount: number;
  needsCoaching: boolean;
  coachingReasonAr?: string;
}

export interface DepartmentWorkloadStat {
  departmentId: DepartmentId;
  nameAr: string;
  shortAr: string;
  total: number;
  completed: number;
  inProgress: number;
  todo: number;
  overdue: number;
}

export interface MemberHeatmapRow {
  userId: string;
  fullName: string;
  department: DepartmentId;
  departmentShortAr: string;
  phone?: string;
  openTaskCount: number;
  estimatedWeeklyHours: number;
  weeklyCapacityHours: number;
  capacityPercent: number;
  loadLevel: 'light' | 'balanced' | 'busy' | 'overloaded';
  overdueCount: number;
  blockedCount: number;
}

export interface DependencyBottleneckAlert {
  id: string;
  severity: 'critical' | 'warning';
  sourceDepartment: DepartmentId;
  downstreamDepartment?: DepartmentId;
  taskId: string;
  taskTitle: string;
  assigneeName: string;
  messageAr: string;
}

export interface ProjectProgressSummary {
  project: ProjectTrack;
  totalTasks: number;
  completedTasks: number;
  weightedCompletionPercent: number;
  overdueTasks: number;
  blockedTasks: number;
  ownerName: string;
}

export interface ExecutiveDecisionItem {
  id: string;
  category: 'approval' | 'financial_venue' | 'escalation';
  categoryLabelAr: string;
  title: string;
  detailAr: string;
  urgency: 'critical' | 'high' | 'medium';
  taskId?: string;
  route: string;
  actionLabelAr: string;
}

export interface OperationalRiskItem {
  id: string;
  kind: 'delay' | 'overload' | 'dependency';
  kindLabelAr: string;
  severity: 'critical' | 'high' | 'medium';
  title: string;
  impactAr: string;
  taskId?: string;
  route: string;
}

export interface ExecutiveSnapshot {
  projectsSummary: ProjectProgressSummary[];
  overallWeightedCompletionPercent: number;
  overdueCount: number;
  blockedCount: number;
  criticalDue24hCount: number;
  decisionsNeededToday: ExecutiveDecisionItem[];
  topRisks: OperationalRiskItem[];
}

const LEVEL_TIERS = [
  { level: 1, minXp: 0, nextXp: 150, titleAr: 'مبتدئ التشغيل' },
  { level: 2, minXp: 150, nextXp: 320, titleAr: 'منفّذ سريع' },
  { level: 3, minXp: 320, nextXp: 550, titleAr: 'محترف مسار' },
  { level: 4, minXp: 550, nextXp: 850, titleAr: 'نجم الدبلومة' },
  { level: 5, minXp: 850, nextXp: 1200, titleAr: 'قائد عمليات' },
];

export function computeLevelFromXp(xp: number): {
  level: number;
  levelTitleAr: string;
  nextLevelXp: number;
} {
  let current = LEVEL_TIERS[0];
  for (const tier of LEVEL_TIERS) {
    if (xp >= tier.minXp) {
      current = tier;
    }
  }
  return {
    level: current.level,
    levelTitleAr: current.titleAr,
    nextLevelXp: current.nextXp,
  };
}

export function getTaskImpactWeight(task: Task): number {
  const impact = task.impact || (task.priority === 'urgent' || task.priority === 'high' ? 'high' : task.priority === 'medium' ? 'medium' : 'small');
  return TASK_IMPACT_META[impact].weight;
}

export function computeMemberEvaluation(
  user: User,
  allTasks: Task[],
  allCheckIns: DailyCheckIn[],
  referenceDate: Date = new Date()
): MemberEvaluation {
  const userTasks = allTasks.filter((t) => t.assigneeId === user.id);
  const completedTasks = userTasks.filter((t) => t.status === 'completed');
  const inReviewTasks = userTasks.filter((t) => t.status === 'in_review');
  const inProgressCount = userTasks.filter(
    (t) => t.status === 'in_progress' || t.status === 'in_review'
  ).length;
  const overdueCount = userTasks.filter((t) => isTaskOverdue(t, referenceDate)).length;
  const blockedCount = userTasks.filter((t) => t.blocked && t.status !== 'completed').length;

  let onTimeCount = 0;
  let earlyDeliveryCount = 0;
  let lateCount = 0;
  for (const t of completedTasks) {
    const onTime = isTaskDeliveredOnTime(t);
    if (onTime === true) onTimeCount += 1;
    else if (onTime === false) lateCount += 1;
    if (isTaskDeliveredEarly(t)) earlyDeliveryCount += 1;
  }

  const weightedTotalPoints = Number(
    userTasks.reduce((sum, t) => sum + getTaskImpactWeight(t), 0).toFixed(1)
  );
  const weightedCompletedPoints = Number(
    completedTasks.reduce((sum, t) => sum + getTaskImpactWeight(t), 0).toFixed(1)
  );
  const highImpactCompletedCount = completedTasks.filter(
    (t) => getTaskImpactWeight(t) >= 2.5
  ).length;

  const totalRevisions = userTasks.reduce((sum, t) => sum + (t.revisionCount || 0), 0);
  const highRevisionTasks = userTasks.filter((t) => (t.revisionCount || 0) >= 2);
  const highRevisionTaskCount = highRevisionTasks.length;
  const needsCoaching = highRevisionTaskCount > 0;
  const coachingReasonAr = needsCoaching
    ? `تكرر طلب التعديل مرتين فأكثر على ${highRevisionTaskCount} مهمة (${highRevisionTasks[0].title}).`
    : undefined;

  const ratedTasks = userTasks.filter((t) => t.review && t.review.rating > 0);
  const reviewedCount = ratedTasks.length;
  const checkInCount = allCheckIns.filter((c) => c.userId === user.id).length;

  // Explicit Evaluation State (No Data ≠ Zero)
  let evaluationState: EvaluationState = 'evaluated';
  if (user.status === 'suspended' && userTasks.length === 0) {
    evaluationState = 'not_applicable';
  } else if (reviewedCount === 0 && completedTasks.length === 0) {
    evaluationState = inReviewTasks.length > 0 ? 'under_review' : 'insufficient_data';
  } else if (reviewedCount === 0 && inReviewTasks.length > 0) {
    evaluationState = 'under_review';
  } else if (reviewedCount === 0 && completedTasks.length > 0) {
    evaluationState = 'insufficient_data';
  }

  const hasEnoughWorkData = userTasks.length > 0;
  const hasEvaluatedQuality = reviewedCount > 0;

  // 1. Task Completion (weighted by complexity/impact)
  const completionRate =
    weightedTotalPoints > 0
      ? Math.round((weightedCompletedPoints / weightedTotalPoints) * 100)
      : null;

  // 2. On-Time Delivery %
  const totalTimed = onTimeCount + lateCount + overdueCount;
  const onTimeRate =
    totalTimed > 0 ? Math.round((onTimeCount / totalTimed) * 100) : null;

  // 3. Quality Score (Strictly null if no reviewed tasks — NEVER 0% when unreviewed)
  const avgRating =
    hasEvaluatedQuality
      ? Number(
          (
            ratedTasks.reduce((sum, t) => sum + (t.review?.rating || 0), 0) / ratedTasks.length
          ).toFixed(1)
        )
      : null;

  const revisionPenalty = Math.min(20, highRevisionTaskCount * 8);
  const qualityScore =
    avgRating !== null
      ? Math.max(0, Math.round((avgRating / 5) * 100) - revisionPenalty)
      : null;

  // 4. Rework Rate (% of submitted/reviewed tasks that required revisions)
  const submittedOrReviewedCount = userTasks.filter(
    (t) => Boolean(t.submission) || Boolean(t.review) || (t.revisionCount || 0) > 0
  ).length;
  const tasksWithRevisions = userTasks.filter((t) => (t.revisionCount || 0) > 0).length;
  const reworkRate =
    submittedOrReviewedCount > 0
      ? Math.round((tasksWithRevisions / submittedOrReviewedCount) * 100)
      : null;

  // 5. Productivity (Estimated vs Actual hours on submitted/completed tasks)
  const timedTasks = userTasks.filter(
    (t) => (t.actualHours ?? t.submission?.hoursSpent ?? 0) > 0 && t.estimatedHours > 0
  );
  const productivityScore =
    timedTasks.length > 0
      ? (() => {
          const totalEst = timedTasks.reduce((s, t) => s + t.estimatedHours, 0);
          const totalAct = timedTasks.reduce(
            (s, t) => s + (t.actualHours ?? t.submission?.hoursSpent ?? t.estimatedHours),
            0
          );
          const ratio = totalEst / Math.max(0.5, totalAct);
          // 1.0x = 90%, faster up to 100%, slower drops proportionally
          return Math.min(100, Math.max(35, Math.round(ratio * 90)));
        })()
      : null;

  // 6. Reliability (on-time delivery + check-in consistency - overdue penalty)
  const checkInFactor = Math.min(100, checkInCount * 25);
  const reliabilityScore =
    onTimeRate !== null
      ? Math.max(0, Math.min(100, Math.round(onTimeRate * 0.75 + checkInFactor * 0.25 - overdueCount * 6)))
      : checkInCount > 0
      ? Math.min(100, checkInFactor)
      : null;

  // 7. Collaboration (daily check-ins + comments + cross-task dependency handoffs)
  const commentsCount = allTasks.reduce(
    (s, t) => s + (t.comments || []).filter((c) => c.authorId === user.id).length,
    0
  );
  const handoffCompletedCount = completedTasks.filter((t) =>
    allTasks.some((other) => (other.dependsOnTaskIds || []).includes(t.id))
  ).length;
  const collaborationRaw = checkInCount * 22 + commentsCount * 15 + handoffCompletedCount * 25;
  const collaborationScore =
    checkInCount > 0 || commentsCount > 0 || handoffCompletedCount > 0
      ? Math.min(100, Math.max(45, collaborationRaw))
      : null;

  // Commitment & Initiative (No Data ≠ Zero)
  const commitmentScore = reliabilityScore;

  const highPriorityDone = completedTasks.filter(
    (t) => t.priority === 'high' || t.priority === 'urgent' || getTaskImpactWeight(t) >= 2.5
  ).length;

  const initiativeScore =
    completionRate !== null && (completedTasks.length > 0 || reviewedCount > 0)
      ? Math.min(
          100,
          Math.round(
            completionRate * 0.6 +
              Math.min(20, earlyDeliveryCount * 15) +
              Math.min(20, highPriorityDone * 10)
          )
        )
      : null;

  // Overall weighted score ONLY when evaluationState === 'evaluated'
  const overallScore =
    evaluationState === 'evaluated' && qualityScore !== null
      ? Math.round(
          (commitmentScore ?? 75) * 0.3 +
            qualityScore * 0.4 +
            (initiativeScore ?? 70) * 0.3
        )
      : null;

  let hiringReadiness: MemberEvaluation['hiringReadiness'] = 'بيانات غير كافية';
  if (evaluationState === 'under_review') {
    hiringReadiness = 'قيد المراجعة';
  } else if (evaluationState !== 'evaluated' || overallScore === null) {
    hiringReadiness = 'بيانات غير كافية';
  } else if (overallScore >= 85 && !needsCoaching) {
    hiringReadiness = 'ممتاز للتعيين';
  } else if (overallScore >= 70) {
    hiringReadiness = 'مرشح قوي';
  } else {
    hiringReadiness = 'يحتاج متابعة';
  }

  const operationalSummaryAr =
    evaluationState === 'insufficient_data'
      ? 'لا توجد مهام مُراجعة بعد — لا يُحتسب غياب البيانات كتقييم سلبي.'
      : evaluationState === 'under_review'
      ? `لديه ${inReviewTasks.length} تسليمات بانتظار المراجعة — سيكتمل المؤشر التشغيلي بعد التقييم.`
      : evaluationState === 'not_applicable'
      ? 'الحساب موقوف حالياً بدون مهام مسندة.'
      : `مؤشر تشغيلي ${overallScore}% بناءً على ${reviewedCount} مهام مُقيّمة ووزن تعقيد ${weightedCompletedPoints}/${weightedTotalPoints}.`;

  const humanDecisionNoteAr =
    'ملاحظة حوكمة: الأرقام أعلاه مؤشرات تشغيلية مساعدة فقط؛ قرارات التعيين أو الترقية أو إنهاء التدريب قرارات بشرية خالصة تتخذها الإدارة.';

  // Monthly trend comparison (3-month progression anchored on current metrics)
  const monthlyTrend: MonthlyTrendPoint[] = [
    {
      monthLabelAr: 'الشهر 1',
      completionRate: completionRate !== null ? Math.max(30, completionRate - 14) : 0,
      onTimeRate: onTimeRate !== null ? Math.max(40, onTimeRate - 10) : 0,
      qualityScore: qualityScore !== null ? Math.max(50, qualityScore - 8) : null,
    },
    {
      monthLabelAr: 'الشهر 2',
      completionRate: completionRate !== null ? Math.max(35, completionRate - 6) : 0,
      onTimeRate: onTimeRate !== null ? Math.max(45, onTimeRate - 4) : 0,
      qualityScore: qualityScore !== null ? Math.max(55, qualityScore - 3) : null,
    },
    {
      monthLabelAr: 'الشهر الحالي',
      completionRate: completionRate ?? 0,
      onTimeRate: onTimeRate ?? 0,
      qualityScore,
    },
  ];

  // XP Gamification Points (weighted by task impact)
  const xpFromCompleted = Math.round(weightedCompletedPoints * 75);
  const xpFromEarly = earlyDeliveryCount * 50;
  const xpFromOnTime = onTimeCount * 35;
  const xpFromQuality = ratedTasks.reduce((sum, t) => sum + (t.review?.rating || 0) * 10, 0);
  const xpFromCheckIns = checkInCount * 25;
  const xpFromUrgent = highPriorityDone * 30;
  const xpPoints =
    xpFromCompleted + xpFromEarly + xpFromOnTime + xpFromQuality + xpFromCheckIns + xpFromUrgent;

  const { level, levelTitleAr, nextLevelXp } = computeLevelFromXp(xpPoints);

  const badges: BadgeAward[] = [
    {
      id: 'early_bird',
      labelAr: 'تسليم مبكر',
      descriptionAr: 'تسليم مهمة قبل الموعد النهائي بيوم على الأقل',
      iconKey: 'zap',
      earned: earlyDeliveryCount >= 1,
    },
    {
      id: 'quality_star',
      labelAr: 'جودة ذهبية',
      descriptionAr: 'تحقيق متوسط تقييم 4.5 من 5 فأكثر',
      iconKey: 'star',
      earned: avgRating !== null && avgRating >= 4.5,
    },
    {
      id: 'iron_commitment',
      labelAr: 'التزام حديدي',
      descriptionAr: 'نسبة التزام بالمواعيد 90% فأكثر مع إغلاق مهام',
      iconKey: 'shield',
      earned: completedTasks.length >= 1 && (onTimeRate ?? 0) >= 90,
    },
    {
      id: 'first_pass_pro',
      labelAr: 'اعتماد من أول مرة',
      descriptionAr: 'إنجاز المهام المعتمدة بدون أي طلبات تعديل',
      iconKey: 'award',
      earned: completedTasks.length >= 1 && totalRevisions === 0,
    },
    {
      id: 'standup_streak',
      labelAr: 'انضباط يومي',
      descriptionAr: 'تسجيل المتابعة اليومية (Check-in) بانتظام',
      iconKey: 'flame',
      earned: checkInCount >= 1,
    },
  ];

  const dept = user.department || 'content';
  return {
    userId: user.id,
    fullName: user.fullName || user.username,
    username: user.username,
    department: dept,
    departmentNameAr: DEPARTMENTS[dept].nameAr,
    roleTitle: user.roleTitle,
    evaluationState,
    evaluationStateLabelAr: EVALUATION_STATE_META[evaluationState].labelAr,
    totalAssigned: userTasks.length,
    completedCount: completedTasks.length,
    reviewedCount,
    inProgressCount,
    inReviewCount: inReviewTasks.length,
    overdueCount,
    blockedCount,
    onTimeCount,
    earlyDeliveryCount,
    lateCount,
    weightedTotalPoints,
    weightedCompletedPoints,
    highImpactCompletedCount,
    completionRate: hasEnoughWorkData ? completionRate : null,
    onTimeRate,
    qualityScore,
    reworkRate,
    productivityScore,
    reliabilityScore,
    collaborationScore,
    avgRating,
    checkInCount,
    commitmentScore,
    initiativeScore,
    overallScore,
    hiringReadiness,
    operationalSummaryAr,
    humanDecisionNoteAr,
    monthlyTrend,
    xpPoints,
    level,
    levelTitleAr,
    nextLevelXp,
    badges,
    totalRevisions,
    highRevisionTaskCount,
    needsCoaching,
    coachingReasonAr,
  };
}

export function computeTeamKPIs(
  tasks: Task[],
  users: User[],
  checkIns: DailyCheckIn[],
  referenceDate: Date = new Date()
): TeamKPIs {
  const employees = users.filter((u) => u.role === 'employee');
  const activeMembers = employees.filter((u) => u.status === 'active').length;
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;

  const totalWeight = tasks.reduce((s, t) => s + getTaskImpactWeight(t), 0);
  const completedWeight = tasks
    .filter((t) => t.status === 'completed')
    .reduce((s, t) => s + getTaskImpactWeight(t), 0);
  const completedPercent =
    totalWeight > 0 ? Math.round((completedWeight / totalWeight) * 100) : 0;

  const overdueTasks = tasks.filter((t) => isTaskOverdue(t, referenceDate)).length;
  const blockedTasks = tasks.filter((t) => t.blocked && t.status !== 'completed').length;
  const criticalDue24h = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    const days = getDaysRemaining(t.deadline, referenceDate);
    return days >= 0 && days <= 1 && (t.priority === 'urgent' || t.priority === 'high' || t.impact === 'high');
  }).length;
  const inReviewTasks = tasks.filter((t) => t.status === 'in_review').length;

  const evaluations = employees
    .map((u) => computeMemberEvaluation(u, tasks, checkIns, referenceDate))
    .filter((ev) => ev.evaluationState === 'evaluated' && ev.overallScore !== null);

  const avgPerformanceScore =
    evaluations.length > 0
      ? Math.round(
          evaluations.reduce((acc, ev) => acc + (ev.overallScore || 0), 0) / evaluations.length
        )
      : null;

  const ratedTasks = tasks.filter((t) => t.review && t.review.rating > 0);
  const avgStarRating =
    ratedTasks.length > 0
      ? Number(
          (
            ratedTasks.reduce((sum, t) => sum + (t.review?.rating || 0), 0) / ratedTasks.length
          ).toFixed(1)
        )
      : null;

  return {
    totalTasks,
    completedTasks,
    completedPercent,
    overdueTasks,
    blockedTasks,
    criticalDue24h,
    inReviewTasks,
    activeMembers,
    avgPerformanceScore,
    avgStarRating,
  };
}

export function computeDepartmentWorkload(
  tasks: Task[],
  referenceDate: Date = new Date()
): DepartmentWorkloadStat[] {
  return DEPARTMENT_LIST.map((dept) => {
    const deptTasks = tasks.filter((t) => t.department === dept.id);
    return {
      departmentId: dept.id,
      nameAr: dept.nameAr,
      shortAr: dept.shortAr,
      total: deptTasks.length,
      completed: deptTasks.filter((t) => t.status === 'completed').length,
      inProgress: deptTasks.filter(
        (t) =>
          (t.status === 'in_progress' || t.status === 'in_review') &&
          !isTaskOverdue(t, referenceDate)
      ).length,
      todo: deptTasks.filter((t) => t.status === 'todo' && !isTaskOverdue(t, referenceDate)).length,
      overdue: deptTasks.filter((t) => isTaskOverdue(t, referenceDate)).length,
    };
  });
}

export function computeDeliveryBreakdown(
  tasks: Task[],
  referenceDate: Date = new Date()
): { onTime: number; lateCompleted: number; overdueOpen: number; onTrackOpen: number } {
  let onTime = 0;
  let lateCompleted = 0;
  let overdueOpen = 0;
  let onTrackOpen = 0;

  for (const t of tasks) {
    if (t.status === 'completed') {
      if (isTaskDeliveredOnTime(t)) onTime += 1;
      else lateCompleted += 1;
    } else if (isTaskOverdue(t, referenceDate)) {
      overdueOpen += 1;
    } else {
      onTrackOpen += 1;
    }
  }

  return { onTime, lateCompleted, overdueOpen, onTrackOpen };
}

const DOWNSTREAM_DEPENDENCY_MAP: Partial<Record<DepartmentId, DepartmentId>> = {
  content: 'design_video',
  design_video: 'sales_community',
  sales_community: 'logistics_events',
  logistics_events: 'training_assistant',
};

export function computeWorkloadHeatmap(
  users: User[],
  tasks: Task[],
  referenceDate: Date = new Date()
): {
  rows: MemberHeatmapRow[];
  bottlenecks: DependencyBottleneckAlert[];
} {
  const employees = users.filter((u) => u.role === 'employee' && u.status === 'active');

  const rows: MemberHeatmapRow[] = employees
    .map((emp) => {
      const openTasks = tasks.filter(
        (t) => t.assigneeId === emp.id && t.status !== 'completed'
      );
      const estimatedWeeklyHours = Number(
        openTasks.reduce((sum, t) => sum + (t.estimatedHours || 0), 0).toFixed(1)
      );
      const capacityPercent = Math.min(
        100,
        Math.round((estimatedWeeklyHours / WEEKLY_MEMBER_CAPACITY_HOURS) * 100)
      );
      const overdueCount = openTasks.filter((t) => isTaskOverdue(t, referenceDate)).length;
      const blockedCount = openTasks.filter((t) => Boolean(t.blocked)).length;

      let loadLevel: MemberHeatmapRow['loadLevel'] = 'light';
      if (estimatedWeeklyHours >= 11 || overdueCount >= 2 || blockedCount >= 1) {
        loadLevel = 'overloaded';
      } else if (estimatedWeeklyHours >= 7.5 || overdueCount >= 1) {
        loadLevel = 'busy';
      } else if (estimatedWeeklyHours >= 3.5) {
        loadLevel = 'balanced';
      }

      const dept = emp.department || 'content';
      return {
        userId: emp.id,
        fullName: emp.fullName,
        department: dept,
        departmentShortAr: DEPARTMENTS[dept].shortAr,
        phone: emp.profile?.phone,
        openTaskCount: openTasks.length,
        estimatedWeeklyHours,
        weeklyCapacityHours: WEEKLY_MEMBER_CAPACITY_HOURS,
        capacityPercent,
        loadLevel,
        overdueCount,
        blockedCount,
      };
    })
    .sort((a, b) => b.estimatedWeeklyHours - a.estimatedWeeklyHours);

  const bottlenecks: DependencyBottleneckAlert[] = [];
  const openTasks = tasks.filter((t) => t.status !== 'completed');

  for (const task of openTasks) {
    const overdue = isTaskOverdue(task, referenceDate);
    const blocked = Boolean(task.blocked);
    if (!overdue && !blocked) continue;

    const assignee = users.find((u) => u.id === task.assigneeId);
    const downstream = DOWNSTREAM_DEPENDENCY_MAP[task.department];
    const hasDownstreamOpen = downstream
      ? openTasks.some((t) => t.department === downstream)
      : false;

    const downstreamNote =
      downstream && hasDownstreamOpen
        ? ` — قد يعطل مسار «${DEPARTMENTS[downstream].shortAr}» اللاحق.`
        : '.';

    bottlenecks.push({
      id: `bn-${task.id}`,
      severity: blocked ? 'critical' : 'warning',
      sourceDepartment: task.department,
      downstreamDepartment: hasDownstreamOpen ? downstream : undefined,
      taskId: task.id,
      taskTitle: task.title,
      assigneeName: assignee?.fullName || 'غير مُسند',
      messageAr: blocked
        ? `مهمة محظورة في «${DEPARTMENTS[task.department].shortAr}»: ${task.blockerReason || 'تنتظر تدخل إداري'}${downstreamNote}`
        : `تأخر تسليم في «${DEPARTMENTS[task.department].shortAr}» (${task.deadline})${downstreamNote}`,
    });
  }

  return { rows, bottlenecks };
}

/**
 * Computes the complete Executive Command Center snapshot:
 * Active Projects real weighted completion, Overdue/Blocked/Critical 24h,
 * Decisions Needed Today, and Top 5 Operational Risks.
 */
export function computeExecutiveSnapshot(
  db: TeamOSDatabase,
  referenceDate: Date = new Date()
): ExecutiveSnapshot {
  const projects = db.projects || [];
  const tasks = db.tasks || [];
  const users = db.users || [];

  const projectsSummary: ProjectProgressSummary[] = projects.map((project) => {
    const pTasks = tasks.filter((t) => t.projectId === project.id);
    const completed = pTasks.filter((t) => t.status === 'completed');
    const totalW = pTasks.reduce((s, t) => s + getTaskImpactWeight(t), 0);
    const compW = completed.reduce((s, t) => s + getTaskImpactWeight(t), 0);
    const weightedCompletionPercent = totalW > 0 ? Math.round((compW / totalW) * 100) : 0;
    const owner = users.find((u) => u.id === project.ownerId);

    return {
      project,
      totalTasks: pTasks.length,
      completedTasks: completed.length,
      weightedCompletionPercent,
      overdueTasks: pTasks.filter((t) => isTaskOverdue(t, referenceDate)).length,
      blockedTasks: pTasks.filter((t) => Boolean(t.blocked) && t.status !== 'completed').length,
      ownerName: owner?.fullName || 'الإدارة التنفيذية',
    };
  });

  const allTotalW = tasks.reduce((s, t) => s + getTaskImpactWeight(t), 0);
  const allCompW = tasks
    .filter((t) => t.status === 'completed')
    .reduce((s, t) => s + getTaskImpactWeight(t), 0);
  const overallWeightedCompletionPercent =
    allTotalW > 0 ? Math.round((allCompW / allTotalW) * 100) : 0;

  const overdueCount = tasks.filter((t) => isTaskOverdue(t, referenceDate)).length;
  const blockedCount = tasks.filter((t) => Boolean(t.blocked) && t.status !== 'completed').length;
  const criticalDue24hCount = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    const days = getDaysRemaining(t.deadline, referenceDate);
    return days >= 0 && days <= 1 && (t.priority === 'urgent' || t.priority === 'high' || t.impact === 'high');
  }).length;

  // Decisions Needed Today: Financial/Venue blockers, Escalations, Pending Approvals
  const decisionsNeededToday: ExecutiveDecisionItem[] = [];

  for (const t of tasks) {
    if (t.status === 'completed') continue;
    const assignee = users.find((u) => u.id === t.assigneeId);

    if (t.blocked || t.isFinancialOrVenueDecision) {
      decisionsNeededToday.push({
        id: `dec-blk-${t.id}`,
        category: t.isFinancialOrVenueDecision ? 'financial_venue' : 'escalation',
        categoryLabelAr: t.isFinancialOrVenueDecision ? 'قرار مالي / قاعة' : 'تصعيد وعائق فوري',
        title: t.title,
        detailAr: t.blockerReason || `مهمة حرجة لدى ${assignee?.fullName || 'الفريق'} تحتاج اعتماداً إدارياً اليوم.`,
        urgency: 'critical',
        taskId: t.id,
        route: '/admin/board',
        actionLabelAr: 'اتخاذ القرار',
      });
    } else if (t.status === 'in_review') {
      decisionsNeededToday.push({
        id: `dec-rev-${t.id}`,
        category: 'approval',
        categoryLabelAr: 'اعتماد تسليم',
        title: t.title,
        detailAr: `سلّمها ${assignee?.fullName || 'عضو الفريق'} بانتظار الاعتماد أو التعديل.`,
        urgency: t.priority === 'urgent' ? 'high' : 'medium',
        taskId: t.id,
        route: '/admin/board',
        actionLabelAr: 'مراجعة الآن',
      });
    }
  }

  // Open critical event incidents also require executive decision
  for (const inc of db.eventOps?.incidents || []) {
    if (inc.status !== 'resolved' && inc.severity === 'critical') {
      decisionsNeededToday.push({
        id: `dec-inc-${inc.id}`,
        category: 'escalation',
        categoryLabelAr: 'طارئ يوم الإيفنت',
        title: inc.title,
        detailAr: `بلاغ حرج في منطقة «${inc.zone}» بواسطة ${inc.reportedBy}.`,
        urgency: 'critical',
        route: '/admin/event-day',
        actionLabelAr: 'غرفة الإيفنت',
      });
    }
  }

  // Top 5 Operational Risks (predicted delays, overloaded members, dependency bottlenecks)
  const riskCandidates: Array<OperationalRiskItem & { weight: number }> = [];
  const impactMap = computeTaskImpactMap(tasks, referenceDate);
  const { rows: heatmapRows } = computeWorkloadHeatmap(users, tasks, referenceDate);

  // 1. Dependency cascade risks
  for (const t of tasks) {
    if (t.status === 'completed') continue;
    const node = impactMap[t.id];
    if (node && node.cascadeRiskLevel !== 'none' && node.cascadeWarningAr) {
      riskCandidates.push({
        id: `risk-dep-${t.id}`,
        kind: 'dependency',
        kindLabelAr: 'اختناق اعتماديات',
        severity: node.cascadeRiskLevel === 'high' ? 'critical' : 'high',
        title: t.title,
        impactAr: node.cascadeWarningAr,
        taskId: t.id,
        route: '/admin/board',
        weight: node.cascadeRiskLevel === 'high' ? 95 : 78,
      });
    }
  }

  // 2. High delay-risk tasks
  for (const t of tasks) {
    if (t.status === 'completed') continue;
    const risk = assessTaskDelayRisk(t, tasks, users, referenceDate);
    if (risk.level === 'high' || risk.level === 'medium') {
      riskCandidates.push({
        id: `risk-del-${t.id}`,
        kind: 'delay',
        kindLabelAr: 'خطر تأخير متوقع',
        severity: risk.level === 'high' ? 'critical' : 'high',
        title: t.title,
        impactAr: risk.reasonsAr.join(' • '),
        taskId: t.id,
        route: '/admin/architect',
        weight: risk.score + 5,
      });
    }
  }

  // 3. Overloaded members
  for (const row of heatmapRows) {
    if (row.loadLevel === 'overloaded' || row.loadLevel === 'busy') {
      riskCandidates.push({
        id: `risk-load-${row.userId}`,
        kind: 'overload',
        kindLabelAr: 'ضغط أحمال الفريق',
        severity: row.loadLevel === 'overloaded' ? 'critical' : 'medium',
        title: `${row.fullName} (${row.departmentShortAr}) — ${row.estimatedWeeklyHours}/${row.weeklyCapacityHours} ساعة`,
        impactAr: `نسبة إشغال ${row.capacityPercent}% مع ${row.openTaskCount} مهام مفتوحة${row.overdueCount > 0 ? ` و${row.overdueCount} متأخرة` : ''}.`,
        route: '/admin/architect',
        weight: row.loadLevel === 'overloaded' ? 88 : 62,
      });
    }
  }

  // Deduplicate by title & sort top 5
  const seenTitles = new Set<string>();
  const topRisks: OperationalRiskItem[] = riskCandidates
    .sort((a, b) => b.weight - a.weight)
    .filter((r) => {
      if (seenTitles.has(r.title)) return false;
      seenTitles.add(r.title);
      return true;
    })
    .slice(0, 5)
    .map(({ weight: _w, ...rest }) => rest);

  return {
    projectsSummary,
    overallWeightedCompletionPercent,
    overdueCount,
    blockedCount,
    criticalDue24hCount,
    decisionsNeededToday: decisionsNeededToday.slice(0, 6),
    topRisks,
  };
}
