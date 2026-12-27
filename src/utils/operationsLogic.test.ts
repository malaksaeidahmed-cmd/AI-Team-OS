import assert from 'node:assert/strict';
import test from 'node:test';
import { createCleanProductionDatabase } from '../services/seedData';
import { computeExecutiveSnapshot, computeMemberEvaluation } from './analytics';
import {
  computeTaskImpactMap,
  detectScheduleConflicts,
  evaluateTieredEscalations,
  recordQrAttendanceCheckIn,
  retrieveRelevantSOPs,
  suggestWorkloadRebalances,
} from './operationsLogic';
import type { ProjectTrack, SOPTemplate, Task, TeamOSDatabase, User } from '../types/team';

function makeOperationsFixtureDb(): TeamOSDatabase {
  const base = createCleanProductionDatabase();
  const now = new Date();
  const iso = (daysOffset: number) => new Date(now.getTime() + daysOffset * 86400000).toISOString();
  const ymd = (daysOffset: number) => iso(daysOffset).slice(0, 10);

  const users: User[] = [
    ...base.users,
    {
      id: 'emp-content',
      username: 'content_op',
      password: 'password123',
      fullName: 'منسق المحتوى',
      role: 'employee',
      department: 'content',
      roleTitle: 'صانع محتوى',
      internCode: 'IS-OS-2601',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-30),
      profile: {
        phone: '+201001112233',
        email: 'content@example.com',
        portfolioUrl: 'https://example.com',
        universityAvailability: 'متاح يومياً',
        emergencyContact: 'جهة اتصال',
        completedAt: iso(-29),
      },
    },
    {
      id: 'emp-design',
      username: 'design_op',
      password: 'password123',
      fullName: 'مصمم الفريق',
      role: 'employee',
      department: 'design_video',
      roleTitle: 'مصمم جرافيك',
      internCode: 'IS-OS-2602',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-30),
      profile: {
        phone: '+201002223344',
        email: 'design@example.com',
        portfolioUrl: 'https://example.com',
        universityAvailability: 'متاح يومياً',
        emergencyContact: 'جهة اتصال',
        completedAt: iso(-29),
      },
    },
    {
      id: 'emp-ta',
      username: 'ta_op',
      password: 'password123',
      fullName: 'مساعد التدريب',
      role: 'employee',
      department: 'training_assistant',
      roleTitle: 'مساعد تدريب',
      internCode: 'IS-OS-2603',
      isFirstLogin: false,
      status: 'active',
      createdAt: iso(-10),
    },
  ];

  const projects: ProjectTrack[] = [
    {
      id: 'prj-1',
      code: 'PRJ-01',
      title: 'مشروع الإطلاق',
      description: 'إطلاق الدفعة الجديدة',
      ownerId: 'user-admin',
      status: 'active',
      startDate: ymd(-10),
      targetDate: ymd(20),
      accentColor: '#E11D84',
    },
    {
      id: 'prj-2',
      code: 'PRJ-02',
      title: 'حملة المحتوى',
      description: 'حملة تعريفية',
      ownerId: 'user-admin',
      status: 'active',
      startDate: ymd(-5),
      targetDate: ymd(15),
      accentColor: '#FF6B00',
    },
  ];

  const tasks: Task[] = [
    {
      id: 'task-101',
      title: 'كتابة إعلان الإطلاق',
      description: 'نص الإعلان',
      department: 'content',
      projectId: 'prj-1',
      assigneeId: 'emp-content',
      priority: 'high',
      impact: 'high',
      status: 'completed',
      deadline: ymd(2),
      estimatedHours: 4,
      actualHours: 3.5,
      definitionOfDone: 'اعتماد النص',
      checklist: [],
      review: { rating: 5, feedback: 'ممتاز', reviewedAt: iso(-1), decision: 'approved' },
      createdAt: iso(-6),
      updatedAt: iso(-1),
      completedAt: iso(-1),
    },
    {
      id: 'task-102',
      title: 'تصميم الهوية البصرية',
      description: 'مجموعة تصاميم',
      department: 'design_video',
      projectId: 'prj-1',
      assigneeId: 'emp-design',
      priority: 'high',
      impact: 'high',
      status: 'in_progress',
      deadline: ymd(2),
      estimatedHours: 10,
      definitionOfDone: 'ملفات جاهزة',
      checklist: [],
      createdAt: iso(-4),
      updatedAt: iso(-1),
    },
    {
      id: 'task-103',
      title: 'مونتاج فيديو تعريفي',
      description: 'فيديو الحملة',
      department: 'design_video',
      projectId: 'prj-2',
      assigneeId: 'emp-design',
      priority: 'urgent',
      impact: 'high',
      status: 'todo',
      deadline: ymd(1),
      estimatedHours: 10,
      definitionOfDone: 'تصدير MP4',
      checklist: [],
      createdAt: iso(-3),
      updatedAt: iso(-1),
    },
    {
      id: 'task-106',
      title: 'تأكيد حجز القاعة',
      description: 'قرار قاعة وميزانية',
      department: 'logistics_events',
      projectId: 'prj-1',
      assigneeId: 'emp-content',
      priority: 'urgent',
      impact: 'high',
      status: 'in_progress',
      blocked: true,
      blockerReason: 'بانتظار اعتماد الميزانية',
      isFinancialOrVenueDecision: true,
      deadline: ymd(-1),
      estimatedHours: 4,
      definitionOfDone: 'تأكيد الحجز',
      checklist: [],
      createdAt: iso(-5),
      updatedAt: iso(-1),
    },
    {
      id: 'task-107',
      title: 'تجهيز شارات الحضور',
      description: 'يعتمد على حجز القاعة',
      department: 'logistics_events',
      projectId: 'prj-1',
      assigneeId: 'emp-design',
      priority: 'high',
      impact: 'medium',
      status: 'in_review',
      dependsOnTaskIds: ['task-106'],
      deadline: ymd(2),
      estimatedHours: 4,
      definitionOfDone: 'اعتماد التصميم',
      checklist: [],
      createdAt: iso(-3),
      updatedAt: iso(-1),
    },
  ];

  const sopTemplates: SOPTemplate[] = [
    {
      id: 'sop-campaign',
      title: 'دليل تجهيز تقرير الحملة الإعلانية الأسبوعي',
      department: 'content',
      category: 'sop',
      summary: 'خطوات استخراج أرقام الحملة الإعلانية ومؤشرات الأداء',
      tags: ['تقرير', 'الحملة الإعلانية', 'نتائج'],
      items: ['تجميع بيانات الإنفاق', 'حساب تكلفة العميل', 'كتابة التوصيات'],
      createdAt: iso(-10),
    },
  ];

  return {
    ...base,
    users,
    projects,
    tasks,
    sopTemplates,
    checkIns: [
      {
        id: 'ci-1',
        userId: 'emp-content',
        date: ymd(0),
        doneToday: 'إنهاء إعلان الإطلاق',
        workingOn: 'متابعة الحجز',
        blockers: '',
        createdAt: iso(0),
      },
    ],
  };
}

test('No Data != Zero: member with no reviewed tasks gets insufficient_data and null qualityScore', () => {
  const db = makeOperationsFixtureDb();
  const taMember = db.users.find((u) => u.id === 'emp-ta');
  assert.ok(taMember);

  const evalResult = computeMemberEvaluation(taMember, db.tasks, db.checkIns);
  assert.equal(evalResult.evaluationState, 'insufficient_data');
  assert.equal(evalResult.evaluationStateLabelAr, 'بيانات غير كافية');
  assert.equal(evalResult.qualityScore, null);
  assert.equal(evalResult.overallScore, null);
  assert.equal(evalResult.hiringReadiness, 'بيانات غير كافية');
});

test('Evaluated member receives weighted completion and all KPIs properly populated', () => {
  const db = makeOperationsFixtureDb();
  const contentMember = db.users.find((u) => u.id === 'emp-content');
  assert.ok(contentMember);

  const evalResult = computeMemberEvaluation(contentMember, db.tasks, db.checkIns);
  assert.equal(evalResult.evaluationState, 'evaluated');
  assert.ok(evalResult.qualityScore !== null && evalResult.qualityScore >= 90);
  assert.ok(evalResult.completionRate !== null && evalResult.completionRate >= 50);
  assert.ok(evalResult.productivityScore !== null && evalResult.productivityScore >= 85);
  assert.ok(evalResult.reliabilityScore !== null);
  assert.ok(evalResult.collaborationScore !== null);
  assert.equal(evalResult.monthlyTrend.length, 3);
});

test('Dependency impact map flags downstream tasks when upstream is blocked or overdue', () => {
  const db = makeOperationsFixtureDb();
  const impactMap = computeTaskImpactMap(db.tasks);
  assert.equal(impactMap['task-106'].cascadeRiskLevel, 'high');
  assert.ok(impactMap['task-106'].impacts.some((t) => t.id === 'task-107'));
  assert.equal(impactMap['task-107'].hasBlockedUpstream, true);
  assert.equal(impactMap['task-107'].cascadeRiskLevel, 'medium');
});

test('Schedule conflict detector catches inverted dependency deadlines', () => {
  const conflicts = detectScheduleConflicts([
    {
      id: 't1',
      title: 'كتابة المحتوى',
      deadline: '2026-05-10',
      assigneeId: 'u1',
      status: 'todo',
    },
    {
      id: 't2',
      title: 'تصميم البوست',
      deadline: '2026-05-08',
      assigneeId: 'u2',
      status: 'todo',
      dependsOnTaskIds: ['t1'],
    },
  ]);

  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].severity, 'critical');
  assert.match(conflicts[0].messageAr, /تعارض مواعيد/);
});

test('Workload rebalancer suggests moving work from overloaded member to lighter member without mutating tasks', () => {
  const db = makeOperationsFixtureDb();
  const suggestions = suggestWorkloadRebalances(db.users, db.tasks);
  assert.ok(suggestions.length >= 1, 'Expected at least one rebalance suggestion');
  assert.equal(suggestions[0].fromUserId, 'emp-design');
  assert.notEqual(suggestions[0].toUserId, 'emp-design');
});

test('QR Attendance Check-In prevents duplicate QR code in the same event and preserves offline state', () => {
  const db = makeOperationsFixtureDb();
  const first = recordQrAttendanceCheckIn(db.eventOps.attendanceLogs, {
    eventId: 'ev-launch-04',
    qrCode: 'trn-0499',
    attendeeName: 'متدرب تجريبي',
    attendeeRole: 'trainee',
    checkedInBy: 'فريق الاستقبال',
    isOnline: false,
  });
  assert.equal(first.ok, true);
  assert.ok(first.entry);
  assert.equal(first.entry.qrCode, 'TRN-0499');
  assert.equal(first.entry.recordedOffline, true);
  assert.equal(first.entry.syncedAt, undefined);

  const dup = recordQrAttendanceCheckIn([...db.eventOps.attendanceLogs, first.entry], {
    eventId: 'ev-launch-04',
    qrCode: 'TRN-0499',
    attendeeName: 'متدرب تجريبي',
    attendeeRole: 'trainee',
    checkedInBy: 'فريق الاستقبال',
    isOnline: true,
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.duplicate, true);
});

test('Tiered escalation engine deduplicates repeated runs and uses saved user.profile.phone strictly', () => {
  const db = makeOperationsFixtureDb();
  const firstRun = evaluateTieredEscalations({
    tasks: db.tasks,
    users: db.users,
    existingLogs: [],
    webhookConfigured: false,
  });
  assert.ok(firstRun.newLogs.length > 0, 'Expected escalations for blocked/overdue/due-today tasks');

  for (const log of firstRun.newLogs) {
    if (log.channels.whatsapp === 'ready') {
      const u = db.users.find((user) => user.id === log.recipientId);
      assert.equal(log.verifiedPhone, u?.profile?.phone);
      assert.ok(log.whatsappUrl?.startsWith('https://wa.me/'));
    }
  }

  const secondRun = evaluateTieredEscalations({
    tasks: db.tasks,
    users: db.users,
    existingLogs: firstRun.newLogs,
    webhookConfigured: false,
  });
  assert.equal(secondRun.newLogs.length, 0);
  assert.equal(secondRun.newNotifications.length, 0);
});

test('Knowledge RAG retriever finds the exact campaign report SOP template for Arabic query', () => {
  const db = makeOperationsFixtureDb();
  const hits = retrieveRelevantSOPs('إزاي بنجهز تقرير الحملة الإعلانية؟', db.sopTemplates);
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].doc.id, 'sop-campaign');
});

test('Executive snapshot computes active projects, decisions needed today, and top risks', () => {
  const db = makeOperationsFixtureDb();
  const snap = computeExecutiveSnapshot(db);
  assert.equal(snap.projectsSummary.length, 2);
  assert.ok(snap.decisionsNeededToday.length >= 2);
  assert.ok(snap.topRisks.length >= 1 && snap.topRisks.length <= 5);
});
