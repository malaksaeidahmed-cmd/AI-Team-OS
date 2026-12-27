import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMemberDeletion,
  buildWhatsAppEscalationUrl,
  filterTasks,
  formatDeadlineCountdown,
  generateInternCode,
  isTaskDeliveredEarly,
  isTaskOverdue,
  parseDatabaseBackup,
  validateOnboardingStep,
} from './taskLogic';
import {
  computeDepartmentWorkload,
  computeLevelFromXp,
  computeMemberEvaluation,
  computeTeamKPIs,
  computeWorkloadHeatmap,
} from './analytics';
import { createCleanProductionDatabase, createSeedDatabase } from '../services/seedData';
import {
  chunkOperations,
  computeCollectionDiff,
  sanitizeForFirestore,
} from './firestoreSync';
import type { Task, TeamOSDatabase, User } from '../types/team';

function makeFixtureDb(): TeamOSDatabase {
  const base = createCleanProductionDatabase();
  const now = new Date();
  const iso = (daysOffset: number) => {
    const d = new Date(now.getTime() + daysOffset * 86400000);
    return d.toISOString();
  };
  const ymd = (daysOffset: number) => iso(daysOffset).slice(0, 10);

  const employees: User[] = [
    {
      id: 'emp-content',
      username: 'member_content',
      password: 'password123',
      fullName: 'عضو المحتوى',
      role: 'employee',
      department: 'content',
      roleTitle: 'صانع محتوى',
      internCode: 'IS-OS-2601',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-20),
      profile: {
        phone: '+201001111111',
        email: 'content@example.com',
        portfolioUrl: 'https://example.com/content',
        universityAvailability: 'متاح يومياً',
        emergencyContact: 'جهة اتصال +201001111112',
        completedAt: iso(-19),
      },
    },
    {
      id: 'emp-design',
      username: 'member_design',
      password: 'password123',
      fullName: 'عضو التصميم',
      role: 'employee',
      department: 'design_video',
      roleTitle: 'مصمم جرافيك',
      internCode: 'IS-OS-2602',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-20),
      profile: {
        phone: '+201002222222',
        email: 'design@example.com',
        portfolioUrl: 'https://example.com/design',
        universityAvailability: 'متاح يومياً',
        emergencyContact: 'جهة اتصال +201002222223',
        completedAt: iso(-19),
      },
    },
    {
      id: 'emp-sales',
      username: 'member_sales',
      password: 'password123',
      fullName: 'عضو المبيعات',
      role: 'employee',
      department: 'sales_community',
      roleTitle: 'منسق مبيعات',
      internCode: 'IS-OS-2603',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-20),
      profile: {
        phone: '+201003333333',
        email: 'sales@example.com',
        portfolioUrl: 'https://example.com/sales',
        universityAvailability: 'متاح يومياً',
        emergencyContact: 'جهة اتصال +201003333334',
        completedAt: iso(-19),
      },
    },
    {
      id: 'emp-logistics',
      username: 'member_logistics',
      password: 'password123',
      fullName: 'عضو اللوجستيات',
      role: 'employee',
      department: 'logistics_events',
      roleTitle: 'منسق فعاليات',
      internCode: 'IS-OS-2604',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-20),
    },
    {
      id: 'emp-ta',
      username: 'member_ta',
      password: 'password123',
      fullName: 'مساعد تدريب',
      role: 'employee',
      department: 'training_assistant',
      roleTitle: 'مساعد تدريب',
      internCode: 'IS-OS-2605',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-10),
    },
  ];

  const tasks: Task[] = [
    {
      id: 'task-101',
      title: 'كتابة سكريبت الإطلاق',
      description: 'سكريبت إطلاق الدفعة',
      department: 'content',
      assigneeId: 'emp-content',
      priority: 'high',
      impact: 'high',
      status: 'completed',
      deadline: ymd(2),
      estimatedHours: 4,
      definitionOfDone: 'اعتماد السكريبت',
      checklist: [{ id: 'c1', label: 'مسودة', checked: true }],
      review: { rating: 5, feedback: 'ممتاز', reviewedAt: iso(-1), decision: 'approved' },
      createdAt: iso(-5),
      updatedAt: iso(-1),
      completedAt: iso(-1),
    },
    {
      id: 'task-102',
      title: 'تصميم بانرات الإطلاق',
      description: 'مجموعة بانرات الحملة',
      department: 'design_video',
      assigneeId: 'emp-design',
      priority: 'high',
      impact: 'medium',
      status: 'in_review',
      deadline: ymd(2),
      estimatedHours: 5,
      definitionOfDone: 'تسليم الملفات',
      checklist: [],
      createdAt: iso(-4),
      updatedAt: iso(-1),
    },
    {
      id: 'task-103',
      title: 'مونتاج ريلز تعريفي',
      description: 'فيديو قصير',
      department: 'design_video',
      assigneeId: 'emp-design',
      priority: 'medium',
      impact: 'medium',
      status: 'in_review',
      deadline: ymd(3),
      estimatedHours: 4,
      definitionOfDone: 'تصدير MP4',
      checklist: [],
      createdAt: iso(-4),
      updatedAt: iso(-1),
    },
    {
      id: 'task-104',
      title: 'تأكيد قائمة المتدربين',
      description: 'مراجعة نهائية',
      department: 'sales_community',
      assigneeId: 'emp-sales',
      priority: 'medium',
      impact: 'small',
      status: 'completed',
      deadline: ymd(1),
      estimatedHours: 2,
      definitionOfDone: 'ملف جاهز',
      checklist: [],
      review: { rating: 4, feedback: 'جيد', reviewedAt: iso(-2), decision: 'approved' },
      createdAt: iso(-6),
      updatedAt: iso(-2),
      completedAt: iso(-2),
    },
    {
      id: 'task-105',
      title: 'متابعة رسائل الواتساب المتأخرة',
      description: 'تحديث قائمة العملاء',
      department: 'sales_community',
      assigneeId: 'emp-sales',
      priority: 'urgent',
      impact: 'high',
      status: 'needs_revision',
      revisionCount: 2,
      deadline: ymd(-2),
      estimatedHours: 3,
      definitionOfDone: 'إغلاق الردود',
      checklist: [],
      createdAt: iso(-7),
      updatedAt: iso(-1),
    },
    {
      id: 'task-106',
      title: 'حجز القاعة ومعدات الصوت',
      description: 'تأكيد العقد',
      department: 'logistics_events',
      assigneeId: 'emp-logistics',
      priority: 'urgent',
      impact: 'high',
      status: 'in_progress',
      blocked: true,
      blockerReason: 'انتظار موافقة القاعة',
      deadline: ymd(1),
      estimatedHours: 6,
      definitionOfDone: 'تأكيد الحجز',
      checklist: [],
      createdAt: iso(-4),
      updatedAt: iso(-1),
    },
    {
      id: 'task-107',
      title: 'طباعة البادجات والمطبوعات',
      description: 'طباعة البادجات بعد تأكيد العدد',
      department: 'logistics_events',
      assigneeId: 'emp-logistics',
      priority: 'high',
      impact: 'medium',
      status: 'todo',
      dependsOnTaskIds: ['task-106'],
      deadline: ymd(3),
      estimatedHours: 3,
      definitionOfDone: 'استلام المطبوعات',
      checklist: [],
      createdAt: iso(-3),
      updatedAt: iso(-1),
    },
    {
      id: 'task-108',
      title: 'مراجعة دليل الإرشاد',
      description: 'تحديث النسخة',
      department: 'content',
      assigneeId: 'emp-content',
      priority: 'low',
      impact: 'small',
      status: 'completed',
      deadline: ymd(4),
      estimatedHours: 2,
      definitionOfDone: 'اعتماد الدليل',
      checklist: [],
      review: { rating: 5, feedback: 'دقيق جداً', reviewedAt: iso(-1), decision: 'approved' },
      createdAt: iso(-5),
      updatedAt: iso(-1),
      completedAt: iso(-1),
    },
    {
      id: 'task-110',
      title: 'تصميم غلاف الكتيب',
      description: 'غلاف قابل للطباعة',
      department: 'design_video',
      assigneeId: 'emp-design',
      priority: 'medium',
      impact: 'medium',
      status: 'completed',
      deadline: ymd(5),
      estimatedHours: 3,
      definitionOfDone: 'تسليم PDF',
      checklist: [],
      review: { rating: 5, feedback: 'تسليم مبكر ممتاز', reviewedAt: iso(-1), decision: 'approved' },
      createdAt: iso(-5),
      updatedAt: iso(-1),
      completedAt: iso(-1),
    },
  ];

  return {
    ...base,
    users: [...base.users, ...employees],
    tasks,
    checkIns: [
      {
        id: 'ci-1',
        userId: 'emp-content',
        date: ymd(0),
        doneToday: 'إنهاء سكريبت الإطلاق',
        workingOn: 'مراجعة النصوص',
        blockers: '',
        createdAt: iso(0),
      },
    ],
  };
}

test('computeTeamKPIs calculates accurate task completion, overdue, blocked counts, and member scores', () => {
  const db = makeFixtureDb();
  const kpis = computeTeamKPIs(db.tasks, db.users, db.checkIns);

  assert.equal(kpis.totalTasks, db.tasks.length);
  assert.equal(kpis.completedTasks, 4);
  assert.equal(kpis.activeMembers, 5);
  assert.ok(kpis.completedPercent > 0 && kpis.completedPercent <= 100);
  assert.ok(kpis.avgPerformanceScore !== null && kpis.avgPerformanceScore > 0 && kpis.avgPerformanceScore <= 100);
  assert.equal(kpis.overdueTasks, 1);
  assert.equal(kpis.blockedTasks, 1);
});

test('computeMemberEvaluation applies 30/40/30 weighting, XP/badges, and flags coaching on 2+ revisions', () => {
  const db = makeFixtureDb();
  const contentMember = db.users.find((u) => u.id === 'emp-content')!;
  const ev = computeMemberEvaluation(contentMember, db.tasks, db.checkIns);

  assert.notEqual(ev.commitmentScore, null);
  assert.notEqual(ev.qualityScore, null);
  assert.notEqual(ev.initiativeScore, null);
  assert.notEqual(ev.overallScore, null);
  const expectedWeighted = Math.round(
    ev.commitmentScore! * 0.3 + ev.qualityScore! * 0.4 + ev.initiativeScore! * 0.3
  );
  assert.equal(ev.overallScore, expectedWeighted);
  assert.equal(ev.avgRating, 5);
  assert.equal(ev.completedCount, 2);
  assert.equal(ev.qualityScore, 100);
  assert.ok(ev.xpPoints > 0);
  assert.equal(ev.badges.length, 5);
  assert.equal(ev.needsCoaching, false);

  const salesMember = db.users.find((u) => u.id === 'emp-sales')!;
  const salesEv = computeMemberEvaluation(salesMember, db.tasks, db.checkIns);
  assert.equal(salesEv.needsCoaching, true);
  assert.ok(salesEv.highRevisionTaskCount >= 1);
  assert.ok(salesEv.coachingReasonAr && salesEv.coachingReasonAr.length > 5);

  const designMember = db.users.find((u) => u.id === 'emp-design')!;
  const designEv = computeMemberEvaluation(designMember, db.tasks, db.checkIns);
  assert.ok(designEv.earlyDeliveryCount >= 1);
  const earlyBadge = designEv.badges.find((b) => b.id === 'early_bird');
  assert.equal(earlyBadge?.earned, true);
});

test('computeWorkloadHeatmap computes weekly hours and detects overdue/blocked bottlenecks', () => {
  const db = makeFixtureDb();
  const { rows, bottlenecks } = computeWorkloadHeatmap(db.users, db.tasks);

  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => r.estimatedWeeklyHours >= 0 && r.capacityPercent <= 100));
  assert.ok(bottlenecks.length >= 2);
  assert.ok(bottlenecks.some((b) => b.severity === 'critical' && b.taskId === 'task-106'));
  assert.ok(bottlenecks.some((b) => b.taskId === 'task-105'));
});

test('isTaskDeliveredEarly, buildWhatsAppEscalationUrl, generateInternCode, and computeLevelFromXp work accurately', () => {
  const db = makeFixtureDb();
  const earlyTask = db.tasks.find((t) => t.id === 'task-110')!;
  assert.equal(isTaskDeliveredEarly(earlyTask), true);

  const waEgyptian = buildWhatsAppEscalationUrl('01012345678', 'متابعة مهمة عاجلة');
  assert.ok(waEgyptian.startsWith('https://wa.me/201012345678?text='));

  const waNoPhone = buildWhatsAppEscalationUrl(undefined, 'رسالة سريعة');
  assert.ok(waNoPhone.startsWith('https://wa.me/?text='));

  assert.equal(generateInternCode(4), 'IS-OS-2605');

  assert.equal(computeLevelFromXp(0).level, 1);
  assert.equal(computeLevelFromXp(400).level, 3);
  assert.equal(computeLevelFromXp(900).level, 5);
});

test('filterTasks filters by search query, department, status, and assignee', () => {
  const db = makeFixtureDb();

  const designTasks = filterTasks(db.tasks, { department: 'design_video' });
  assert.equal(designTasks.length, 3);

  const reviewTasks = filterTasks(db.tasks, { status: 'in_review' });
  assert.equal(reviewTasks.length, 2);

  const searchResult = filterTasks(db.tasks, { search: 'البادجات' });
  assert.equal(searchResult.length, 1);
  assert.equal(searchResult[0].id, 'task-107');
});

test('validateOnboardingStep enforces required fields, phone, email, and password match', () => {
  const emptyInput = {
    fullName: '',
    phone: '123',
    email: 'invalid',
    portfolioUrl: 'not-a-url',
    universityAvailability: 'short',
    emergencyContact: '123',
    newPassword: '123',
    confirmPassword: '456',
  };

  const s1Bad = validateOnboardingStep(1, emptyInput);
  assert.equal(s1Bad.valid, false);
  assert.ok(s1Bad.errors.fullName && s1Bad.errors.phone && s1Bad.errors.email);

  const s2Bad = validateOnboardingStep(2, emptyInput);
  assert.equal(s2Bad.valid, false);
  assert.ok(s2Bad.errors.portfolioUrl && s2Bad.errors.emergencyContact);

  const s3Bad = validateOnboardingStep(3, emptyInput);
  assert.equal(s3Bad.valid, false);
  assert.ok(s3Bad.errors.newPassword && s3Bad.errors.confirmPassword);

  const validInput = {
    fullName: 'متدرب جديد بالكامل',
    phone: '+201012345678',
    email: 'member@example.com',
    portfolioUrl: 'https://linkedin.com/in/member',
    universityAvailability: 'جامعة القاهرة — متاح 4 أيام أسبوعياً',
    emergencyContact: 'ولي أمر +201001122334',
    newPassword: 'strongPassword2026',
    confirmPassword: 'strongPassword2026',
  };
  assert.equal(validateOnboardingStep(1, validInput).valid, true);
  assert.equal(validateOnboardingStep(2, validInput).valid, true);
  assert.equal(validateOnboardingStep(3, validInput).valid, true);
});

test('parseDatabaseBackup rejects malformed JSON and hydrates clean production defaults', () => {
  assert.equal(parseDatabaseBackup('{bad json').ok, false);
  assert.equal(parseDatabaseBackup(JSON.stringify({ users: [], tasks: [] })).ok, false);

  const db = createSeedDatabase();
  const parsed = parseDatabaseBackup(JSON.stringify(db));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.ok(Array.isArray(parsed.data.eventChecklist));
    assert.ok(Array.isArray(parsed.data.auditLogs));
    assert.ok(Array.isArray(parsed.data.events));
    assert.ok(Array.isArray(parsed.data.tickets));
    assert.ok(parsed.data.users.every((u) => Boolean(u.internCode)));
  }
});

test('isTaskOverdue and formatDeadlineCountdown evaluate deadlines accurately', () => {
  const ref = new Date('2026-12-25T12:00:00Z');
  const db = makeFixtureDb();
  const sample = { ...db.tasks[0], status: 'in_progress' as const, deadline: '2026-12-23' };

  assert.equal(isTaskOverdue(sample, ref), true);
  const countdown = formatDeadlineCountdown('2026-12-23', 'in_progress', ref);
  assert.equal(countdown.isLate, true);
  assert.match(countdown.text, /متأخرة/);

  const deptStats = computeDepartmentWorkload(db.tasks);
  assert.equal(deptStats.length, 5);
});

test('applyMemberDeletion protects admin account, handles task reassignment/deletion, preserves completed history, and writes Audit Log', () => {
  const db = makeFixtureDb();
  const admin = db.users.find((u) => u.role === 'admin')!;
  const salesMember = db.users.find((u) => u.id === 'emp-sales')!;
  const contentMember = db.users.find((u) => u.id === 'emp-content')!;

  const selfAttempt = applyMemberDeletion(db, {
    targetUserId: admin.id,
    actorUserId: admin.id,
    actorName: admin.fullName,
    actorRole: 'admin',
    taskHandling: 'reassign',
    reassignToUserId: null,
  });
  assert.equal(selfAttempt.ok, false);

  const leadAttempt = applyMemberDeletion(db, {
    targetUserId: salesMember.id,
    actorUserId: 'user-lead',
    actorName: 'قائد فريق',
    actorRole: 'team_lead',
    taskHandling: 'reassign',
    reassignToUserId: null,
  });
  assert.equal(leadAttempt.ok, false);

  const memberTasksBefore = db.tasks.filter((t) => t.assigneeId === salesMember.id);
  const incompleteCount = memberTasksBefore.filter((t) => t.status !== 'completed').length;
  const completedCount = memberTasksBefore.filter((t) => t.status === 'completed').length;

  const reassignRes = applyMemberDeletion(db, {
    targetUserId: salesMember.id,
    actorUserId: admin.id,
    actorName: admin.fullName,
    actorRole: 'admin',
    taskHandling: 'reassign',
    reassignToUserId: contentMember.id,
  });
  assert.equal(reassignRes.ok, true);
  if (reassignRes.ok) {
    assert.equal(reassignRes.nextDb.users.some((u) => u.id === salesMember.id), false);
    assert.equal(reassignRes.affectedIncompleteCount, incompleteCount);
    assert.equal(reassignRes.completedPreservedCount, completedCount);
    assert.equal(reassignRes.nextDb.tasks.length, db.tasks.length);

    const remainingIncomplete = reassignRes.nextDb.tasks.filter(
      (t) => t.assigneeId === salesMember.id && t.status !== 'completed'
    );
    assert.equal(remainingIncomplete.length, 0);

    const nextKpis = computeTeamKPIs(
      reassignRes.nextDb.tasks,
      reassignRes.nextDb.users,
      reassignRes.nextDb.checkIns
    );
    assert.equal(nextKpis.activeMembers, 4);

    const latestAudit = reassignRes.nextDb.auditLogs[0];
    assert.equal(latestAudit.actionType, 'account_deleted');
    assert.match(latestAudit.details, new RegExp(salesMember.username));
    assert.match(latestAudit.details, new RegExp(contentMember.fullName));
  }

  const deleteTasksRes = applyMemberDeletion(db, {
    targetUserId: salesMember.id,
    actorUserId: admin.id,
    actorName: admin.fullName,
    actorRole: 'admin',
    taskHandling: 'delete_incomplete',
    reassignToUserId: null,
  });
  assert.equal(deleteTasksRes.ok, true);
  if (deleteTasksRes.ok) {
    assert.equal(deleteTasksRes.nextDb.tasks.length, db.tasks.length - incompleteCount);
    const preservedCompleted = deleteTasksRes.nextDb.tasks.filter(
      (t) => t.assigneeId === salesMember.id && t.status === 'completed'
    );
    assert.equal(preservedCompleted.length, completedCount);
  }
});

test('firestoreSync sanitizes undefined fields, computes minimal collection diffs, and chunks large batches', () => {
  const dirty = {
    id: 'task-1',
    title: 'تجهيز القاعة',
    blockerReason: undefined,
    nested: { ok: true, dropMe: undefined },
    arr: [1, undefined, { a: 'x', b: undefined }],
  };
  const clean = sanitizeForFirestore(dirty);
  assert.equal('blockerReason' in clean, false);
  assert.equal('dropMe' in clean.nested, false);
  assert.deepEqual(clean.arr, [1, { a: 'x' }]);

  const prev = [
    { id: 'u1', name: 'Islam', role: 'admin' },
    { id: 'u2', name: 'Member A', role: 'employee' },
    { id: 'u3', name: 'Member B', role: 'employee' },
  ];
  const next = [
    { id: 'u1', name: 'Islam', role: 'admin' },
    { id: 'u2', name: 'Member A Updated', role: 'employee' },
    { id: 'u4', name: 'Member C', role: 'employee' },
  ];

  const diff = computeCollectionDiff(prev, next);
  assert.deepEqual(
    diff.upserts.map((u) => u.id),
    ['u2', 'u4']
  );
  assert.deepEqual(diff.deletes, ['u3']);

  const chunks = chunkOperations(Array.from({ length: 850 }, (_, i) => i), 400);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 400);
  assert.equal(chunks[1].length, 400);
  assert.equal(chunks[2].length, 50);
});
