import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedDatabase } from '../services/seedData';
import {
  buildJitsiExternalUrl,
  buildMeetingPortalInviteUrl,
  buildMeetingRoomName,
  buildMeetingWhatsAppInviteUrl,
  formatJitsiDisplayName,
  isUserInvitedToMeeting,
  recordMeetingJoinAttendance,
} from './meetingLogic';

test('buildMeetingRoomName scopes room name uniquely to TEAM-OS-islamsaeid', () => {
  const room = buildMeetingRoomName('meet-launch-04');
  assert.equal(room, 'TEAM-OS-islamsaeid-meet-launch-04');
  assert.equal(buildJitsiExternalUrl(room), `https://meet.jit.si/${room}`);
});

test('buildMeetingPortalInviteUrl and WhatsApp invite link format cleanly', () => {
  const db = createSeedDatabase();
  const meeting = db.meetings[0];
  const portalUrl = buildMeetingPortalInviteUrl(meeting.id, 'https://team.islamsaeid.me/');
  assert.equal(portalUrl, `https://team.islamsaeid.me/#/meet/${meeting.id}`);

  const waUrl = buildMeetingWhatsAppInviteUrl(meeting, '+201001234567', 'https://team.islamsaeid.me/');
  assert.ok(waUrl.startsWith('https://wa.me/201001234567?text='));
  assert.ok(decodeURIComponent(waUrl).includes(meeting.title));
  assert.ok(decodeURIComponent(waUrl).includes(portalUrl));
});

test('recordMeetingJoinAttendance records timestamp once and prevents duplicate rows on rejoin', () => {
  const db = createSeedDatabase();
  const sara = db.users.find((u) => u.id === 'emp-design')!;
  const once = recordMeetingJoinAttendance([], sara, '2026-12-26T10:00:00.000Z');
  assert.equal(once.length, 1);
  assert.equal(once[0].userId, sara.id);
  assert.equal(once[0].joinedAt, '2026-12-26T10:00:00.000Z');

  const twice = recordMeetingJoinAttendance(once, sara, '2026-12-26T10:05:00.000Z');
  assert.equal(twice.length, 1);
  assert.equal(twice[0].joinedAt, '2026-12-26T10:00:00.000Z');
});

test('formatJitsiDisplayName and invitation scoping behave accurately', () => {
  const db = createSeedDatabase();
  const admin = db.users.find((u) => u.role === 'admin')!;
  const sales = db.users.find((u) => u.id === 'emp-sales')!;
  const design = db.users.find((u) => u.id === 'emp-design')!;

  assert.match(formatJitsiDisplayName(admin), /إسلام سعيد/);
  assert.match(formatJitsiDisplayName(admin), /المدير العام/);

  const salesMeeting = db.meetings.find((m) => m.id === 'meet-sales-sync')!;
  assert.equal(isUserInvitedToMeeting(salesMeeting, admin), true);
  assert.equal(isUserInvitedToMeeting(salesMeeting, sales), true);
  assert.equal(isUserInvitedToMeeting(salesMeeting, design), false);
});
