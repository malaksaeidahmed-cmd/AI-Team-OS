import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  type DailyCheckIn,
  type DepartmentId,
  type Task,
  type User,
} from '../types/team';
import { isTaskDeliveredOnTime, isTaskOverdue } from './taskLogic';

export interface TeamKPIs {
  totalTasks: number;
  completedTasks: number;
  completedPercent: number;
  overdueTasks: number;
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
  onTimeCount: number;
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

  let onTimeCount = 0;
  let lateCount = 0;
  for (const t of completedTasks) {
    const onTime = isTaskDeliveredOnTime(t);
    if (onTime === true) onTimeCount += 1;
    else if (onTime === false) lateCount += 1;
  }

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

  // 30% Commitment: 70% on-time rate + 30% check-in consistency (capped at 5 check-ins = 100%)
  const checkInFactor = Math.min(100, checkInCount * 25);
  const commitmentScore =
    userTasks.length === 0 && checkInCount === 0
      ? 0
      : Math.round(onTimeRate * 0.7 + checkInFactor * 0.3);

  // 40% Quality: average star rating mapped to 0-100 (fallback to completion rate * 0.8 if unrated)
  const qualityScore =
    ratedTasks.length > 0
      ? Math.round((avgRating / 5) * 100)
      : completedTasks.length > 0
      ? 75
      : 0;

  // 30% Initiative: completion rate + bonus for high/urgent tasks completed & zero revision loops
  const highPriorityDone = completedTasks.filter(
    (t) => t.priority === 'high' || t.priority === 'urgent'
  ).length;
  const initiativeRaw = completionRate * 0.75 + Math.min(25, highPriorityDone * 12);
  const initiativeScore = Math.min(100, Math.round(initiativeRaw));

  const overallScore =
    userTasks.length === 0 && checkInCount === 0
      ? 0
      : Math.round(commitmentScore * 0.3 + qualityScore * 0.4 + initiativeScore * 0.3);

  let hiringReadiness: MemberEvaluation['hiringReadiness'] = 'بداية التقييم';
  if (userTasks.length === 0) {
    hiringReadiness = 'بداية التقييم';
  } else if (overallScore >= 85) {
    hiringReadiness = 'ممتاز للتعيين';
  } else if (overallScore >= 70) {
    hiringReadiness = 'مرشح قوي';
  } else {
    hiringReadiness = 'يحتاج متابعة';
  }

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
    onTimeCount,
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
