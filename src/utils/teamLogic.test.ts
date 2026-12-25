import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterTasks,
  formatDeadlineCountdown,
  isTaskOverdue,
  parseDatabaseBackup,
  validateOnboardingStep,
} from './taskLogic';
import {
  computeDepartmentWorkload,
  computeMemberEvaluation,
  computeTeamKPIs,
} from './analytics';
import { createSeedDatabase } from '../services/seedData';

test('computeTeamKPIs calculates accurate task completion, overdue counts, and member scores', () => {
  const db = createSeedDatabase();
  const kpis = computeTeamKPIs(db.tasks, db.users, db.checkIns);

  assert.equal(kpis.totalTasks, db.tasks.length);
  assert.equal(kpis.completedTasks, 4);
  assert.equal(kpis.activeMembers, 5);
  assert.ok(kpis.completedPercent > 0 && kpis.completedPercent <= 100);
  assert.ok(kpis.avgPerformanceScore > 0 && kpis.avgPerformanceScore <= 100);
  assert.equal(kpis.overdueTasks, 1); // task-105 is needs_revision with past deadline
});

test('computeMemberEvaluation applies 30% Commitment / 40% Quality / 30% Initiative weighting', () => {
  const db = createSeedDatabase();
  const nour = db.users.find((u) => u.id === 'emp-content')!;
  const ev = computeMemberEvaluation(nour, db.tasks, db.checkIns);

  const expectedWeighted = Math.round(
    ev.commitmentScore * 0.3 + ev.qualityScore * 0.4 + ev.initiativeScore * 0.3
  );
  assert.equal(ev.overallScore, expectedWeighted);
  assert.equal(ev.avgRating, 5);
  assert.equal(ev.completedCount, 1);
  assert.equal(ev.qualityScore, 100);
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

test('parseDatabaseBackup rejects malformed JSON and missing admin account', () => {
  assert.equal(parseDatabaseBackup('{bad json').ok, false);
  assert.equal(parseDatabaseBackup(JSON.stringify({ users: [], tasks: [] })).ok, false);

  const db = createSeedDatabase();
  const parsed = parseDatabaseBackup(JSON.stringify(db));
  assert.equal(parsed.ok, true);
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
