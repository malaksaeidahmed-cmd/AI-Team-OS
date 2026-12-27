import assert from 'node:assert/strict';
import test from 'node:test';
import { createCleanProductionDatabase } from '../services/seedData';
import {
  buildJitsiExternalUrl,
  buildMeetingPortalInviteUrl,
  buildMeetingRoomName,
  buildMeetingWhatsAppInviteUrl,
  formatJitsiDisplayName,
  isUserInvitedToMeeting,
  recordMeetingJoinAttendance,
} from './meetingLogic';
import type { MeetingRecord, User } from '../types/team';

function makeMeetingFixture() {
  const db = createCleanProductionDatabase();
  const admin = db.users[0];
  const salesUser: User = {
    id: 'emp-sales',
    username: 'sales_member',
    password: 'password123',
    fullName: 'منسق المبيعات',
    role: 'employee',
    department: 'sales_community',
    roleTitle: 'منسق مبيعات',
    internCode: 'IS-OS-2601',
    isFirstLogin: false,
    status: 'active',
    createdAt: '2026-12-20T10:00:00.000Z',
  };
  const designUser: User = {
    id: 'emp-design',
    username: 'design_member',
    password: 'password123',
    fullName: 'مصمم الجرافيك',
    role: 'employee',
    department: 'design_video',
    roleTitle: 'مصمم جرافيك',
    internCode: 'IS-OS-2602',
    isFirstLogin: false,
    status: 'active',
    createdAt: '2026-12-20T10:00:00.000Z',
  };
  const salesMeeting: MeetingRecord = {
    id: 'meet-sales-sync',
    roomName: buildMeetingRoomName('meet-sales-sync'),
    title: 'اجتماع مراجعة المبيعات الأسبوعي',
    status: 'scheduled',
    scheduledAt: '2026-12-27T18:00:00.000Z',
    createdByUserId: admin.id,
    createdByName: admin.fullName,
    department: 'sales_community',
    agenda: ['مراجعة التحويلات', 'خطة المتابعة'],
    invitedUserIds: [salesUser.id],
    linkedTaskIds: [],
    liveNotes: '',
    attendees: [],
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-26T10:00:00.000Z',
  };
  return { admin, salesUser, designUser, salesMeeting };
}

test('buildMeetingRoomName scopes room name uniquely to TEAM-OS-islamsaeid', () => {
  const room = buildMeetingRoomName('meet-launch-04');
  assert.equal(room, 'TEAM-OS-islamsaeid-meet-launch-04');
  assert.equal(buildJitsiExternalUrl(room), `https://meet.jit.si/${room}`);
});

test('buildMeetingPortalInviteUrl and WhatsApp invite link format cleanly', () => {
  const { salesMeeting } = makeMeetingFixture();
  const portalUrl = buildMeetingPortalInviteUrl(salesMeeting.id, 'https://team.islamsaeid.me/');
  assert.equal(portalUrl, `https://team.islamsaeid.me/#/meet/${salesMeeting.id}`);

  const waUrl = buildMeetingWhatsAppInviteUrl(
    salesMeeting,
    '+201001234567',
    'https://team.islamsaeid.me/'
  );
  assert.ok(waUrl.startsWith('https://wa.me/201001234567?text='));
  assert.ok(decodeURIComponent(waUrl).includes(salesMeeting.title));
  assert.ok(decodeURIComponent(waUrl).includes(portalUrl));
});

test('recordMeetingJoinAttendance records timestamp once and prevents duplicate rows on rejoin', () => {
  const { designUser } = makeMeetingFixture();
  const once = recordMeetingJoinAttendance([], designUser, '2026-12-26T10:00:00.000Z');
  assert.equal(once.length, 1);
  assert.equal(once[0].userId, designUser.id);
  assert.equal(once[0].joinedAt, '2026-12-26T10:00:00.000Z');

  const twice = recordMeetingJoinAttendance(once, designUser, '2026-12-26T10:05:00.000Z');
  assert.equal(twice.length, 1);
  assert.equal(twice[0].joinedAt, '2026-12-26T10:00:00.000Z');
});

test('formatJitsiDisplayName and invitation scoping behave accurately', () => {
  const { admin, salesUser, designUser, salesMeeting } = makeMeetingFixture();

  assert.match(formatJitsiDisplayName(admin), /إسلام سعيد/);
  assert.match(formatJitsiDisplayName(admin), /المدير العام/);

  assert.equal(isUserInvitedToMeeting(salesMeeting, admin), true);
  assert.equal(isUserInvitedToMeeting(salesMeeting, salesUser), true);
  assert.equal(isUserInvitedToMeeting(salesMeeting, designUser), false);
});
