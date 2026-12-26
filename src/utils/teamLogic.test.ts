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
import { createSeedDatabase } from '../services/seedData';
import {
  chunkOperations,
  computeCollectionDiff,
  sanitizeForFirestore,
} from './firestoreSync';

test('computeTeamKPIs calculates accurate task completion, overdue, blocked counts, and member scores', () => {
  const db = createSeedDatabase();
  const kpis = computeTeamKPIs(db.tasks, db.users, db.checkIns);

  assert.equal(kpis.totalTasks, db.tasks.length);
  assert.equal(kpis.completedTasks, 4);
  assert.equal(kpis.activeMembers, 5);
  assert.ok(kpis.completedPercent > 0 && kpis.completedPercent <= 100);
  assert.ok(kpis.avgPerformanceScore !== null && kpis.avgPerformanceScore > 0 && kpis.avgPerformanceScore <= 100);
  assert.equal(kpis.overdueTasks, 1); // task-105 is needs_revision with past deadline
  assert.equal(kpis.blockedTasks, 1); // task-106 is seeded blocked
});

test('computeMemberEvaluation applies 30/40/30 weighting, XP/badges, and flags coaching on 2+ revisions', () => {
  const db = createSeedDatabase();
  const nour = db.users.find((u) => u.id === 'emp-content')!;
  const ev = computeMemberEvaluation(nour, db.tasks, db.checkIns);

  assert.notEqual(ev.commitmentScore, null);
  assert.notEqual(ev.qualityScore, null);
  assert.notEqual(ev.initiativeScore, null);
  assert.notEqual(ev.overallScore, null);
  const expectedWeighted = Math.round(
    ev.commitmentScore! * 0.3 + ev.qualityScore! * 0.4 + ev.initiativeScore! * 0.3
  );
  assert.equal(ev.overallScore, expectedWeighted);
  assert.equal(ev.avgRating, 5);
  assert.equal(ev.completedCount, 1);
  assert.equal(ev.qualityScore, 100);
  assert.ok(ev.xpPoints > 0);
  assert.equal(ev.badges.length, 5);
  assert.equal(ev.needsCoaching, false);

  // Youssef (emp-sales) has task-105 with revisionCount: 2 -> must flag needsCoaching
  const youssef = db.users.find((u) => u.id === 'emp-sales')!;
  const youssefEv = computeMemberEvaluation(youssef, db.tasks, db.checkIns);
  assert.equal(youssefEv.needsCoaching, true);
  assert.ok(youssefEv.highRevisionTaskCount >= 1);
  assert.ok(youssefEv.coachingReasonAr && youssefEv.coachingReasonAr.length > 5);

  // Omar (emp-design) has early-delivered task-110
  const omar = db.users.find((u) => u.id === 'emp-design')!;
  const omarEv = computeMemberEvaluation(omar, db.tasks, db.checkIns);
  assert.ok(omarEv.earlyDeliveryCount >= 1);
  const earlyBadge = omarEv.badges.find((b) => b.id === 'early_bird');
  assert.equal(earlyBadge?.earned, true);
});

test('computeWorkloadHeatmap computes weekly hours and detects overdue/blocked bottlenecks', () => {
  const db = createSeedDatabase();
  const { rows, bottlenecks } = computeWorkloadHeatmap(db.users, db.tasks);

  assert.equal(rows.length, 5); // 5 active employees
  assert.ok(rows.every((r) => r.estimatedWeeklyHours >= 0 && r.capacityPercent <= 100));
  assert.ok(bottlenecks.length >= 2); // task-105 overdue + task-106 blocked
  assert.ok(bottlenecks.some((b) => b.severity === 'critical' && b.taskId === 'task-106'));
  assert.ok(bottlenecks.some((b) => b.taskId === 'task-105'));
});

test('isTaskDeliveredEarly, buildWhatsAppEscalationUrl, generateInternCode, and computeLevelFromXp work accurately', () => {
  const db = createSeedDatabase();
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
  const db = createSeedDatabase();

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
    fullName: 'مريم أشرف محمد',
    phone: '+201012345678',
    email: 'mariam@example.com',
    portfolioUrl: 'https://linkedin.com/in/mariam',
    universityAvailability: 'جامعة القاهرة — متاحة 4 أيام أسبوعياً',
    emergencyContact: 'أشرف محمد +201001122334',
    newPassword: 'strongPassword2026',
    confirmPassword: 'strongPassword2026',
  };
  assert.equal(validateOnboardingStep(1, validInput).valid, true);
  assert.equal(validateOnboardingStep(2, validInput).valid, true);
  assert.equal(validateOnboardingStep(3, validInput).valid, true);
});

test('parseDatabaseBackup rejects malformed JSON and hydrates v1/v2 defaults cleanly', () => {
  assert.equal(parseDatabaseBackup('{bad json').ok, false);
  assert.equal(parseDatabaseBackup(JSON.stringify({ users: [], tasks: [] })).ok, false);

  const db = createSeedDatabase();
  const parsed = parseDatabaseBackup(JSON.stringify(db));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.ok(Array.isArray(parsed.data.eventChecklist));
    assert.ok(Array.isArray(parsed.data.auditLogs));
    assert.ok(parsed.data.users.every((u) => Boolean(u.internCode)));
  }
});

test('isTaskOverdue and formatDeadlineCountdown evaluate deadlines accurately', () => {
  const ref = new Date('2026-12-25T12:00:00Z');
  const db = createSeedDatabase();
  const sample = { ...db.tasks[0], status: 'in_progress' as const, deadline: '2026-12-23' };

  assert.equal(isTaskOverdue(sample, ref), true);
  const countdown = formatDeadlineCountdown('2026-12-23', 'in_progress', ref);
  assert.equal(countdown.isLate, true);
  assert.match(countdown.text, /متأخرة/);

  const deptStats = computeDepartmentWorkload(db.tasks);
  assert.equal(deptStats.length, 5);
});

test('applyMemberDeletion protects admin account, handles task reassignment/deletion, preserves completed history, and writes Audit Log', () => {
  const db = createSeedDatabase();
  const admin = db.users.find((u) => u.role === 'admin')!;
  const youssef = db.users.find((u) => u.id === 'emp-sales')!;
  const nour = db.users.find((u) => u.id === 'emp-content')!;

  // 1. Admin cannot delete their own account
  const selfAttempt = applyMemberDeletion(db, {
    targetUserId: admin.id,
    actorUserId: admin.id,
    actorName: admin.fullName,
    actorRole: 'admin',
    taskHandling: 'reassign',
    reassignToUserId: null,
  });
  assert.equal(selfAttempt.ok, false);

  // 2. Team Lead cannot delete members
  const leadAttempt = applyMemberDeletion(db, {
    targetUserId: youssef.id,
    actorUserId: 'user-lead',
    actorName: 'طارق',
    actorRole: 'team_lead',
    taskHandling: 'reassign',
    reassignToUserId: null,
  });
  assert.equal(leadAttempt.ok, false);

  // 3. Option A: Reassign active/incomplete tasks to another member while keeping completed history intact
  const youssefTasksBefore = db.tasks.filter((t) => t.assigneeId === youssef.id);
  const youssefIncompleteCount = youssefTasksBefore.filter((t) => t.status !== 'completed').length;
  const youssefCompletedCount = youssefTasksBefore.filter((t) => t.status === 'completed').length;

  const reassignRes = applyMemberDeletion(db, {
    targetUserId: youssef.id,
    actorUserId: admin.id,
    actorName: admin.fullName,
    actorRole: 'admin',
    taskHandling: 'reassign',
    reassignToUserId: nour.id,
  });
  assert.equal(reassignRes.ok, true);
  if (reassignRes.ok) {
    assert.equal(reassignRes.nextDb.users.some((u) => u.id === youssef.id), false);
    assert.equal(reassignRes.affectedIncompleteCount, youssefIncompleteCount);
    assert.equal(reassignRes.completedPreservedCount, youssefCompletedCount);
    assert.equal(reassignRes.nextDb.tasks.length, db.tasks.length);
    // All of Youssef's incomplete tasks are now assigned to Nour
    const remainingYoussefIncomplete = reassignRes.nextDb.tasks.filter(
      (t) => t.assigneeId === youssef.id && t.status !== 'completed'
    );
    assert.equal(remainingYoussefIncomplete.length, 0);
    // KPI active members decreased immediately
    const nextKpis = computeTeamKPIs(
      reassignRes.nextDb.tasks,
      reassignRes.nextDb.users,
      reassignRes.nextDb.checkIns
    );
    assert.equal(nextKpis.activeMembers, 4);
    // Audit log recorded deletion with reassigned target name
    const latestAudit = reassignRes.nextDb.auditLogs[0];
    assert.equal(latestAudit.actionType, 'account_deleted');
    assert.match(latestAudit.details, new RegExp(youssef.username));
    assert.match(latestAudit.details, new RegExp(nour.fullName));
  }

  // 4. Option A (Unassigned) & Option B (Delete Incomplete Tasks)
  const deleteTasksRes = applyMemberDeletion(db, {
    targetUserId: youssef.id,
    actorUserId: admin.id,
    actorName: admin.fullName,
    actorRole: 'admin',
    taskHandling: 'delete_incomplete',
    reassignToUserId: null,
  });
  assert.equal(deleteTasksRes.ok, true);
  if (deleteTasksRes.ok) {
    assert.equal(
      deleteTasksRes.nextDb.tasks.length,
      db.tasks.length - youssefIncompleteCount
    );
    // Completed tasks are still preserved
    const preservedCompleted = deleteTasksRes.nextDb.tasks.filter(
      (t) => t.assigneeId === youssef.id && t.status === 'completed'
    );
    assert.equal(preservedCompleted.length, youssefCompletedCount);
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
    { id: 'u2', name: 'Nour', role: 'employee' },
    { id: 'u3', name: 'Youssef', role: 'employee' },
  ];
  const next = [
    { id: 'u1', name: 'Islam', role: 'admin' }, // unchanged -> skipped
    { id: 'u2', name: 'Nour Updated', role: 'employee' }, // modified -> upserted
    { id: 'u4', name: 'nooor', role: 'employee' }, // created -> upserted
    // u3 removed -> deleted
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
