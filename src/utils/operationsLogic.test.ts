import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedDatabase } from '../services/seedData';
import { computeExecutiveSnapshot, computeMemberEvaluation } from './analytics';
import {
  computeTaskImpactMap,
  detectScheduleConflicts,
  evaluateTieredEscalations,
  recordQrAttendanceCheckIn,
  retrieveRelevantSOPs,
  suggestWorkloadRebalances,
} from './operationsLogic';

test('No Data != Zero: member with no reviewed tasks gets insufficient_data and null qualityScore', () => {
  const db = createSeedDatabase();
  const mariam = db.users.find((u) => u.id === 'emp-ta');
  assert.ok(mariam, 'Expected seeded TA employee');

  const evalResult = computeMemberEvaluation(mariam, db.tasks, db.checkIns);
  assert.equal(evalResult.evaluationState, 'insufficient_data');
  assert.equal(evalResult.evaluationStateLabelAr, 'بيانات غير كافية');
  assert.equal(evalResult.qualityScore, null);
  assert.equal(evalResult.overallScore, null);
  assert.equal(evalResult.hiringReadiness, 'بيانات غير كافية');
});

test('Evaluated member receives weighted completion and all 7 KPIs properly populated', () => {
  const db = createSeedDatabase();
  const nour = db.users.find((u) => u.id === 'emp-content');
  assert.ok(nour);

  const evalResult = computeMemberEvaluation(nour, db.tasks, db.checkIns);
  assert.equal(evalResult.evaluationState, 'evaluated');
  assert.ok(evalResult.qualityScore !== null && evalResult.qualityScore >= 90);
  assert.ok(evalResult.completionRate !== null && evalResult.completionRate > 50);
  assert.ok(evalResult.productivityScore !== null && evalResult.productivityScore >= 85);
  assert.ok(evalResult.reliabilityScore !== null);
  assert.ok(evalResult.collaborationScore !== null);
  assert.equal(evalResult.monthlyTrend.length, 3);
});

test('Dependency impact map flags downstream tasks when upstream is blocked or overdue', () => {
  const db = createSeedDatabase();
  const impactMap = computeTaskImpactMap(db.tasks);
  // task-106 (blocked) -> task-107 depends on task-106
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
  const db = createSeedDatabase();
  // Add an extra heavy open task to emp-design so she is clearly overloaded
  const tasks = [
    ...db.tasks,
    {
      ...db.tasks[2],
      id: 'task-extra-heavy',
      title: 'تعديل هوية عروض المحاضرات',
      assigneeId: 'emp-design',
      status: 'todo' as const,
      estimatedHours: 6,
    },
  ];
  const suggestions = suggestWorkloadRebalances(db.users, tasks);
  assert.ok(suggestions.length >= 1, 'Expected at least one rebalance suggestion');
  assert.equal(suggestions[0].fromUserId, 'emp-design');
  assert.notEqual(suggestions[0].toUserId, 'emp-design');
});

test('QR Attendance Check-In prevents duplicate QR code in the same event and preserves offline state', () => {
  const db = createSeedDatabase();
  const first = recordQrAttendanceCheckIn(db.eventOps.attendanceLogs, {
    eventId: 'ev-launch-04',
    qrCode: 'trn-0499',
    attendeeName: 'سلمى حسام',
    attendeeRole: 'trainee',
    checkedInBy: 'يوسف هشام',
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
    attendeeName: 'سلمى حسام',
    attendeeRole: 'trainee',
    checkedInBy: 'يوسف هشام',
    isOnline: true,
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.duplicate, true);
});

test('Tiered escalation engine deduplicates repeated runs and uses saved user.profile.phone strictly', () => {
  const db = createSeedDatabase();
  const firstRun = evaluateTieredEscalations({
    tasks: db.tasks,
    users: db.users,
    existingLogs: [],
    webhookConfigured: false,
  });
  assert.ok(firstRun.newLogs.length > 0, 'Expected escalations for blocked/overdue/due-today tasks');

  // Every WhatsApp-ready log must have a verified phone matching a real user.profile.phone
  for (const log of firstRun.newLogs) {
    if (log.channels.whatsapp === 'ready') {
      const u = db.users.find((user) => user.id === log.recipientId);
      assert.equal(log.verifiedPhone, u?.profile?.phone);
      assert.ok(log.whatsappUrl?.startsWith('https://wa.me/'));
    }
  }

  // Re-running with existing logs must produce ZERO duplicates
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
  const db = createSeedDatabase();
  const hits = retrieveRelevantSOPs('إزاي بنجهز تقرير الحملة الإعلانية؟', db.sopTemplates);
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].doc.id, 'sop-6');
});

test('Executive snapshot computes active projects, decisions needed today, and top 5 risks', () => {
  const db = createSeedDatabase();
  const snap = computeExecutiveSnapshot(db);
  assert.equal(snap.projectsSummary.length, 3);
  assert.ok(snap.decisionsNeededToday.length >= 2);
  assert.ok(snap.topRisks.length >= 2 && snap.topRisks.length <= 5);
});
