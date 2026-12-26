import type { MeetingAttendeeLog, MeetingRecord, User } from '../types/team';
import { buildWhatsAppEscalationUrl } from './taskLogic';

/**
 * Generates a unique, clean, Jitsi-safe room name scoped to TEAM OS.
 */
export function buildMeetingRoomName(meetingId: string): string {
  const safeSuffix = meetingId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-18) || 'room';
  return `TEAM-OS-islamsaeid-${safeSuffix}`;
}

export function buildJitsiExternalUrl(roomName: string): string {
  return `https://meet.jit.si/${encodeURIComponent(roomName)}`;
}

export function buildMeetingPortalInviteUrl(meetingId: string, baseOrigin?: string): string {
  const origin =
    baseOrigin ||
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://team.islamsaeid.me/');
  const cleanOrigin = origin.replace(/#.*$/, '');
  return `${cleanOrigin}#/meet/${encodeURIComponent(meetingId)}`;
}

export function buildMeetingWhatsAppInviteUrl(
  meeting: MeetingRecord,
  phone?: string,
  baseOrigin?: string
): string {
  const portalUrl = buildMeetingPortalInviteUrl(meeting.id, baseOrigin);
  const directJitsi = buildJitsiExternalUrl(meeting.roomName);
  const whenText = new Date(meeting.scheduledAt).toLocaleString('ar-EG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const agendaPreview =
    meeting.agenda.length > 0
      ? `\nجدول الأعمال:\n${meeting.agenda.slice(0, 4).map((a, i) => `${i + 1}. ${a}`).join('\n')}`
      : '';

  const text = `دعوة اجتماع — TEAM OS Meet\n📌 ${meeting.title}\n🕒 ${meeting.isInstant ? 'اجتماع فوري الآن' : whenText}${agendaPreview}\n\n🔗 الانضمام من بوابة TEAM OS:\n${portalUrl}\n🌐 رابط مباشر (بديل للموبايل):\n${directJitsi}`;

  return buildWhatsAppEscalationUrl(phone, text);
}

/**
 * Records a participant's join timestamp without duplicating their attendance row
 * if they rejoin the same meeting.
 */
export function recordMeetingJoinAttendance(
  existing: MeetingAttendeeLog[],
  user: User,
  nowIso: string = new Date().toISOString()
): MeetingAttendeeLog[] {
  if (existing.some((a) => a.userId === user.id)) {
    return existing;
  }
  return [
    ...existing,
    {
      userId: user.id,
      fullName: user.fullName || user.username,
      role: user.role,
      department: user.department,
      joinedAt: nowIso,
    },
  ];
}

export function formatJitsiDisplayName(user: User): string {
  const roleLabel =
    user.role === 'admin'
      ? 'المدير العام'
      : user.role === 'team_lead'
      ? 'قائد الفريق'
      : user.roleTitle || 'عضو الفريق';
  return `${user.fullName || user.username} (${roleLabel})`;
}

export function isUserInvitedToMeeting(meeting: MeetingRecord, user: User): boolean {
  if (user.role === 'admin' || user.role === 'team_lead') return true;
  if (meeting.createdByUserId === user.id) return true;
  if (!meeting.invitedUserIds || meeting.invitedUserIds.length === 0) {
    if (!meeting.department || meeting.department === 'all') return true;
    return user.department === meeting.department;
  }
  if (meeting.invitedUserIds.includes('all')) return true;
  return meeting.invitedUserIds.includes(user.id);
}
