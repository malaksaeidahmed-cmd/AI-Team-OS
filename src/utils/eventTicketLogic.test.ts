import assert from 'node:assert/strict';
import test from 'node:test';
import { createCleanProductionDatabase } from '../services/seedData';
import {
  applyProjectDeletion,
  buildTicketQrPayload,
  confirmTicketCheckIn,
  generateNextProjectCode,
  generateUniqueTicketSerial,
  lookupTicketByCodeOrSerial,
  parseBulkAttendeesInput,
  parseQrLookupCode,
  toggleTeamEventAttendance,
  validateAdminCredentialsUpdate,
} from './eventTicketLogic';
import type { AttendeeTicket, ProjectTrack, Task } from '../types/team';

test('Clean Production Slate contains ONLY default admin account and zero demo data', () => {
  const db = createCleanProductionDatabase();

  assert.equal(db.users.length, 1);
  assert.equal(db.users[0].username, 'admin');
  assert.equal(db.users[0].password, 'admin123');
  assert.equal(db.users[0].role, 'admin');

  assert.equal(db.tasks.length, 0);
  assert.equal(db.projects.length, 0);
  assert.equal(db.meetings.length, 0);
  assert.equal(db.events.length, 0);
  assert.equal(db.activeEventId, null);
  assert.equal(db.tickets.length, 0);
  assert.equal(db.notifications.length, 0);
  assert.equal(db.escalationLogs.length, 0);
  assert.equal(db.sopTemplates.length, 0);
  assert.equal(db.eventChecklist.length, 0);
  assert.equal(db.eventOps.runOfShow.length, 0);
  assert.equal(db.eventOps.attendanceLogs.length, 0);
  assert.equal(db.eventOps.incidents.length, 0);
  assert.equal(db.announcement.isActive, false);
  assert.equal(db.announcement.message, '');
});

test('Project code generator and project deletion (unlink vs cascade) work cleanly', () => {
  const projects: ProjectTrack[] = [
    {
      id: 'p1',
      code: 'PRJ-01',
      title: 'المشروع الأول',
      description: '',
      ownerId: 'user-admin',
      status: 'active',
      startDate: '2026-12-01',
      targetDate: '2026-12-30',
      accentColor: '#E11D84',
    },
    {
      id: 'p3',
      code: 'PRJ-03',
      title: 'المشروع الثالث',
      description: '',
      ownerId: 'user-admin',
      status: 'planned',
      startDate: '2026-12-01',
      targetDate: '2026-12-30',
      accentColor: '#FF6B00',
    },
  ];

  assert.equal(generateNextProjectCode([]), 'PRJ-01');
  assert.equal(generateNextProjectCode(projects), 'PRJ-04');

  const tasks: Task[] = [
    {
      id: 't1',
      title: 'مهمة داخل المشروع',
      description: '',
      department: 'content',
      projectId: 'p1',
      assigneeId: null,
      priority: 'medium',
      status: 'todo',
      deadline: '2026-12-29',
      estimatedHours: 2,
      definitionOfDone: '',
      checklist: [],
      createdAt: '2026-12-20T00:00:00Z',
      updatedAt: '2026-12-20T00:00:00Z',
    },
    {
      id: 't2',
      title: 'مهمة خارج المشروع',
      description: '',
      department: 'design_video',
      projectId: 'p3',
      assigneeId: null,
      priority: 'low',
      status: 'todo',
      deadline: '2026-12-29',
      estimatedHours: 2,
      definitionOfDone: '',
      checklist: [],
      createdAt: '2026-12-20T00:00:00Z',
      updatedAt: '2026-12-20T00:00:00Z',
    },
  ];

  // Option A: Unlink tasks (keep tasks intact)
  const unlinked = applyProjectDeletion(projects, tasks, 'p1', false, '2026-12-27T00:00:00Z');
  assert.equal(unlinked.nextProjects.length, 1);
  assert.equal(unlinked.affectedTasksCount, 1);
  assert.equal(unlinked.nextTasks.length, 2);
  assert.equal(unlinked.nextTasks.find((t) => t.id === 't1')?.projectId, undefined);
  assert.equal(unlinked.nextTasks.find((t) => t.id === 't2')?.projectId, 'p3');

  // Option B: Delete linked tasks too
  const cascaded = applyProjectDeletion(projects, tasks, 'p1', true, '2026-12-27T00:00:00Z');
  assert.equal(cascaded.nextProjects.length, 1);
  assert.equal(cascaded.affectedTasksCount, 1);
  assert.equal(cascaded.nextTasks.length, 1);
  assert.equal(cascaded.nextTasks[0].id, 't2');
});

test('Ticket serial generator is sequential and collision-free, and QR payload omits attendee PII (phone/email)', () => {
  assert.equal(generateUniqueTicketSerial([], 2026), 'EVT-2026-0001');
  assert.equal(
    generateUniqueTicketSerial(['EVT-2026-0001', 'EVT-2026-0004', 'evt-2026-0002'], 2026),
    'EVT-2026-0005'
  );

  const ticket: AttendeeTicket = {
    id: 'tkt-1',
    eventId: 'evt-1',
    eventTitle: 'ملتقى الدبلومة السنوي',
    serialNumber: 'EVT-2026-0001',
    fullName: 'أحمد محمود',
    phone: '+201099887766',
    email: 'ahmed.private@example.com',
    category: 'متدرب',
    status: 'issued',
    createdAt: '2026-12-27T00:00:00Z',
  };

  const qrPayload = buildTicketQrPayload(ticket);
  assert.equal(qrPayload.includes(ticket.serialNumber), true);
  assert.equal(qrPayload.includes(ticket.phone), false);
  assert.equal(qrPayload.includes(ticket.email), false);

  assert.deepEqual(parseQrLookupCode(qrPayload), {
    serial: 'EVT-2026-0001',
    eventId: 'evt-1',
  });
  assert.deepEqual(parseQrLookupCode('  evt-2026-0001  '), {
    serial: 'EVT-2026-0001',
  });
});

test('Two-Step QR Verification never auto-checks-in on lookup, commits on confirm, and blocks duplicates', () => {
  const ticket: AttendeeTicket = {
    id: 'tkt-1',
    eventId: 'evt-1',
    eventTitle: 'ورشة العمل الرئيسية',
    serialNumber: 'EVT-2026-0001',
    fullName: 'أحمد محمود',
    phone: '+201099887766',
    email: 'ahmed@example.com',
    category: 'VIP',
    status: 'issued',
    createdAt: '2026-12-27T00:00:00Z',
  };
  const tickets = [ticket];

  // Step 1: Lookup by scanned QR JSON payload -> MUST NOT mutate status
  const lookup = lookupTicketByCodeOrSerial(tickets, buildTicketQrPayload(ticket), 'evt-1');
  assert.equal(lookup.found, true);
  if (lookup.found) {
    assert.equal(lookup.ticket.status, 'issued');
    assert.equal(lookup.ticket.phone, '+201099887766');
    assert.equal(lookup.ticket.email, 'ahmed@example.com');
  }

  // Step 2: Explicit staff confirmation
  const confirmed = confirmTicketCheckIn(tickets, 'tkt-1', 'إسلام سعيد', '2026-12-27T10:15:00Z');
  assert.equal(confirmed.ok, true);
  if (confirmed.ok) {
    assert.equal(confirmed.ticket.status, 'checked_in');
    assert.equal(confirmed.ticket.checkedInAt, '2026-12-27T10:15:00Z');
    assert.equal(confirmed.ticket.checkedInBy, 'إسلام سعيد');

    // Duplicate check-in MUST be blocked
    const duplicateAttempt = confirmTicketCheckIn(
      confirmed.nextTickets,
      'tkt-1',
      'إسلام سعيد',
      '2026-12-27T10:20:00Z'
    );
    assert.equal(duplicateAttempt.ok, false);
  }
});

test('Team Attendance tracker separates staff check-in/out from attendee tickets', () => {
  const user = {
    id: 'emp-1',
    fullName: 'منسق اللوجستيات',
    internCode: 'IS-OS-2601',
    department: 'logistics_events' as const,
  };

  const checkedIn = toggleTeamEventAttendance([], {
    eventId: 'evt-1',
    user,
    verifiedBy: 'إسلام سعيد',
    nowIso: '2026-12-27T08:00:00Z',
  });
  assert.equal(checkedIn.action, 'checked_in');
  assert.equal(checkedIn.record.checkedInAt, '2026-12-27T08:00:00Z');
  assert.equal(checkedIn.record.checkedOutAt, undefined);

  const checkedOut = toggleTeamEventAttendance(checkedIn.nextRecords, {
    eventId: 'evt-1',
    user,
    verifiedBy: 'إسلام سعيد',
    nowIso: '2026-12-27T17:30:00Z',
  });
  assert.equal(checkedOut.action, 'checked_out');
  assert.equal(checkedOut.record.checkedOutAt, '2026-12-27T17:30:00Z');
});

test('Bulk attendee CSV parser handles headers, Arabic commas, and optional columns', () => {
  const raw = [
    'الاسم, الهاتف, البريد, الفئة, ملاحظات',
    'أحمد علي, 01012345678, ahmed@example.com, VIP, مقعد أمامي',
    'سلمى حسن، 01122334455، salma@example.com',
  ].join('\n');

  const rows = parseBulkAttendeesInput(raw, 'متدرب');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].fullName, 'أحمد علي');
  assert.equal(rows[0].category, 'VIP');
  assert.equal(rows[0].notes, 'مقعد أمامي');
  assert.equal(rows[1].fullName, 'سلمى حسن');
  assert.equal(rows[1].category, 'متدرب');
});

test('Admin credentials validator enforces username format, uniqueness, and password confirmation', () => {
  assert.equal(
    validateAdminCredentialsUpdate({
      username: 'bad user!',
      fullName: 'إسلام سعيد',
      newPassword: '',
      confirmPassword: '',
      existingUsernames: ['admin'],
      currentUsername: 'admin',
    }).ok,
    false
  );

  assert.equal(
    validateAdminCredentialsUpdate({
      username: 'taken_user',
      fullName: 'إسلام سعيد',
      newPassword: '',
      confirmPassword: '',
      existingUsernames: ['admin', 'taken_user'],
      currentUsername: 'admin',
    }).ok,
    false
  );

  assert.equal(
    validateAdminCredentialsUpdate({
      username: 'islam_admin',
      fullName: 'إسلام سعيد',
      newPassword: 'secret123',
      confirmPassword: 'different123',
      existingUsernames: ['admin'],
      currentUsername: 'admin',
    }).ok,
    false
  );

  const okRes = validateAdminCredentialsUpdate({
    username: 'Islam_Admin',
    fullName: 'إسلام سعيد',
    newPassword: 'strongPassword2026',
    confirmPassword: 'strongPassword2026',
    existingUsernames: ['admin'],
    currentUsername: 'admin',
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.cleanUsername, 'islam_admin');
  }
});
