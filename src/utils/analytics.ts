import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  type BadgeAward,
  type DailyCheckIn,
  type DepartmentId,
  type Task,
  type User,
} from '../types/team';
import { isTaskDeliveredEarly, isTaskDeliveredOnTime, isTaskOverdue } from './taskLogic';

export interface TeamKPIs {
  totalTasks: number;
  completedTasks: number;
  completedPercent: number;
  overdueTasks: number;
  blockedTasks: number;
  inReviewTasks: number;
  activeMembers: number;
  avgPerformanceScore: number; // 0-100 based on 30/40/30 rubric
  avgStarRating: number; // 0-5
}

export interface MemberEvaluation {
  userId: string;
  fullName: string;
  username: string;
  department: DepartmentId;
  departmentNameAr: string;
  roleTitle: string;
  totalAssigned: number;
  completedCount: number;
  inProgressCount: number;
  overdueCount: number;
  blockedCount: number;
  onTimeCount: number;
  earlyDeliveryCount: number;
  lateCount: number;
  onTimeRate: number; // 0-100
  completionRate: number; // 0-100
  avgRating: number; // 0-5
  checkInCount: number;
  commitmentScore: number; // 0-100 (weight 30%)
  qualityScore: number; // 0-100 (weight 40%)
  initiativeScore: number; // 0-100 (weight 30%)
  overallScore: number; // 0-100 weighted total
  hiringReadiness: 'ممتاز للتعيين' | 'مرشح قوي' | 'يحتاج متابعة' | 'بداية التقييم';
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
  capacityPercent: number; // relative to 20h/week part-time intern cap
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

export function computeMemberEvaluation(
  user: User,
  allTasks: Task[],
  allCheckIns: DailyCheckIn[],
  referenceDate: Date = new Date()
): MemberEvaluation {
  const userTasks = allTasks.filter((t) => t.assigneeId === user.id);
  const completedTasks = userTasks.filter((t) => t.status === 'completed');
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

  const totalRevisions = userTasks.reduce((sum, t) => sum + (t.revisionCount || 0), 0);
  const highRevisionTasks = userTasks.filter((t) => (t.revisionCount || 0) >= 2);
  const highRevisionTaskCount = highRevisionTasks.length;
  const needsCoaching = highRevisionTaskCount > 0;
  const coachingReasonAr = needsCoaching
    ? `تكرر طلب التعديل مرتين فأكثر على ${highRevisionTaskCount} مهمة (${highRevisionTasks[0].title}).`
    : undefined;

  const completionRate =
    userTasks.length > 0 ? Math.round((completedTasks.length / userTasks.length) * 100) : 0;

  const totalTimed = onTimeCount + lateCount + overdueCount;
  const onTimeRate =
    totalTimed > 0 ? Math.round((onTimeCount / totalTimed) * 100) : userTasks.length > 0 ? 100 : 0;

  const ratedTasks = userTasks.filter((t) => t.review && t.review.rating > 0);
  const avgRating =
    ratedTasks.length > 0
      ? Number(
          (
            ratedTasks.reduce((sum, t) => sum + (t.review?.rating || 0), 0) / ratedTasks.length
          ).toFixed(1)
        )
      : 0;

  const checkInCount = allCheckIns.filter((c) => c.userId === user.id).length;

  // 30% Commitment: 70% on-time rate + 30% check-in consistency
  const checkInFactor = Math.min(100, checkInCount * 25);
  const commitmentScore =
    userTasks.length === 0 && checkInCount === 0
      ? 0
      : Math.round(onTimeRate * 0.7 + checkInFactor * 0.3);

  // 40% Quality: Admin Quality Rating (0-100) minus revision penalty for 2+ revision loops
  const baseQuality =
    ratedTasks.length > 0
      ? Math.round((avgRating / 5) * 100)
      : completedTasks.length > 0
      ? 75
      : 0;
  const revisionPenalty = Math.min(20, highRevisionTaskCount * 8);
  const qualityScore = Math.max(0, baseQuality - revisionPenalty);

  // 30% Initiative & Early Delivery: completion rate + early delivery bonus + urgent/high bonus
  const highPriorityDone = completedTasks.filter(
    (t) => t.priority === 'high' || t.priority === 'urgent'
  ).length;
  const initiativeRaw =
    completionRate * 0.65 +
    Math.min(20, earlyDeliveryCount * 15) +
    Math.min(15, highPriorityDone * 10);
  const initiativeScore = Math.min(100, Math.round(initiativeRaw));

  const overallScore =
    userTasks.length === 0 && checkInCount === 0
      ? 0
      : Math.round(commitmentScore * 0.3 + qualityScore * 0.4 + initiativeScore * 0.3);

  let hiringReadiness: MemberEvaluation['hiringReadiness'] = 'بداية التقييم';
  if (userTasks.length === 0) {
    hiringReadiness = 'بداية التقييم';
  } else if (overallScore >= 85 && !needsCoaching) {
    hiringReadiness = 'ممتاز للتعيين';
  } else if (overallScore >= 70) {
    hiringReadiness = 'مرشح قوي';
  } else {
    hiringReadiness = 'يحتاج متابعة';
  }

  // XP Gamification Points
  const xpFromCompleted = completedTasks.length * 100;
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
      earned: ratedTasks.length > 0 && avgRating >= 4.5,
    },
    {
      id: 'iron_commitment',
      labelAr: 'التزام حديدي',
      descriptionAr: 'نسبة التزام بالمواعيد 90% فأكثر مع إغلاق مهام',
      iconKey: 'shield',
      earned: completedTasks.length >= 1 && onTimeRate >= 90,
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
    totalAssigned: userTasks.length,
    completedCount: completedTasks.length,
    inProgressCount,
    overdueCount,
    blockedCount,
    onTimeCount,
    earlyDeliveryCount,
    lateCount,
    onTimeRate,
    completionRate,
    avgRating,
    checkInCount,
    commitmentScore,
    qualityScore,
    initiativeScore,
    overallScore,
    hiringReadiness,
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
  const completedPercent =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const overdueTasks = tasks.filter((t) => isTaskOverdue(t, referenceDate)).length;
  const blockedTasks = tasks.filter((t) => t.blocked && t.status !== 'completed').length;
  const inReviewTasks = tasks.filter((t) => t.status === 'in_review').length;

  const evaluations = employees
    .map((u) => computeMemberEvaluation(u, tasks, checkIns, referenceDate))
    .filter((ev) => ev.totalAssigned > 0);

  const avgPerformanceScore =
    evaluations.length > 0
      ? Math.round(
          evaluations.reduce((acc, ev) => acc + ev.overallScore, 0) / evaluations.length
        )
      : 0;

  const ratedTasks = tasks.filter((t) => t.review && t.review.rating > 0);
  const avgStarRating =
    ratedTasks.length > 0
      ? Number(
          (
            ratedTasks.reduce((sum, t) => sum + (t.review?.rating || 0), 0) / ratedTasks.length
          ).toFixed(1)
        )
      : 0;

  return {
    totalTasks,
    completedTasks,
    completedPercent,
    overdueTasks,
    blockedTasks,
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

/**
 * Computes per-member weekly estimated hours heatmap + auto-detected
 * overdue or blocked dependency bottlenecks across the diploma pipeline.
 */
export function computeWorkloadHeatmap(
  users: User[],
  tasks: Task[],
  referenceDate: Date = new Date()
): {
  rows: MemberHeatmapRow[];
  bottlenecks: DependencyBottleneckAlert[];
} {
  const employees = users.filter((u) => u.role === 'employee' && u.status === 'active');
  const WEEKLY_CAP_HOURS = 12; // Typical part-time/intern weekly sprint capacity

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
        Math.round((estimatedWeeklyHours / WEEKLY_CAP_HOURS) * 100)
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
