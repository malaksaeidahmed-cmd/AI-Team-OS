import type { EventOpsState, TeamOSDatabase, User } from '../types/team';

export function createEmptyEventOps(): EventOpsState {
  return {
    eventId: '',
    eventTitle: '',
    eventDate: new Date().toISOString().slice(0, 10),
    venueName: '',
    runOfShow: [],
    attendanceLogs: [],
    zones: [],
    hospitality: [],
    incidents: [],
  };
}

/**
 * Clean Production Slate database:
 * - Zero demo tasks, zero demo projects, zero demo meetings, zero demo events/tickets,
 *   zero seeded notifications/escalations, inactive pinned announcement.
 * - Contains ONLY ONE default Admin account (admin / admin123).
 */
export function createCleanProductionDatabase(adminOverride?: User): TeamOSDatabase {
  const now = new Date().toISOString();
  const adminUser: User = adminOverride
    ? { ...adminOverride, role: 'admin', status: 'active' }
    : {
        id: 'user-admin',
        username: 'admin',
        password: 'admin123',
        fullName: 'إسلام سعيد',
        role: 'admin',
        roleTitle: 'المدير العام — TEAM OS',
        internCode: 'IS-ADM-01',
        isFirstLogin: false,
        status: 'active',
        createdAt: now,
        profile: {
          phone: '',
          email: 'islam@islamsaeid.me',
          portfolioUrl: 'https://islamsaeid.me',
          universityAvailability: '',
          emergencyContact: '',
          completedAt: now,
        },
      };

  return {
    version: 3,
    users: [adminUser],
    tasks: [],
    projects: [],
    meetings: [],
    events: [],
    activeEventId: null,
    tickets: [],
    checkIns: [],
    sopTemplates: [],
    eventChecklist: [],
    eventOps: createEmptyEventOps(),
    escalationLogs: [],
    auditLogs: [],
    morningBrief: undefined,
    announcement: {
      id: 'ann-1',
      message: '',
      linkUrl: '',
      linkLabel: '',
      isActive: false,
      updatedAt: now,
    },
    notifications: [],
    activities: [],
    reports: [],
    settings: {
      webhookUrl: '',
      diplomaBatchName: 'TEAM OS — غرفة عمليات إسلام سعيد',
    },
  };
}

export function createSeedDatabase(): TeamOSDatabase {
  return createCleanProductionDatabase();
}
