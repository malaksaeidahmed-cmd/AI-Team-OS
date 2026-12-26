import React from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TeamOSProvider, useTeamOS } from './context/TeamOSContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { OnboardingStepper } from './components/auth/OnboardingStepper';
import { AppShell } from './components/layout/AppShell';
import { AdminOverview } from './components/admin/AdminOverview';
import { AITaskArchitect } from './components/admin/AITaskArchitect';
import { TaskReviewBoard } from './components/admin/TaskReviewBoard';
import { TeamManager } from './components/admin/TeamManager';
import { AnalyticsReports } from './components/admin/AnalyticsReports';
import { AdminSettings } from './components/admin/AdminSettings';
import { EmployeeWorkspace } from './components/employee/EmployeeWorkspace';
import { EmployeeProgress } from './components/employee/EmployeeProgress';
import { EventDayMode } from './components/shared/EventDayMode';
import { KnowledgeCenter } from './components/shared/KnowledgeCenter';
import { MeetingPortal } from './components/shared/MeetingPortal';

const AppRouter: React.FC = () => {
  const { currentUser } = useTeamOS();

  if (!currentUser) {
    return <LoginScreen />;
  }

  // Mandatory First-Time Onboarding lock for employees
  if (currentUser.role === 'employee' && currentUser.isFirstLogin) {
    return <OnboardingStepper />;
  }

  if (currentUser.role === 'admin' || currentUser.role === 'team_lead') {
    const isAdmin = currentUser.role === 'admin';
    return (
      <AppShell>
        <Routes>
          <Route path="/admin" element={<AdminOverview />} />
          <Route path="/admin/architect" element={<AITaskArchitect />} />
          <Route path="/admin/board" element={<TaskReviewBoard />} />
          <Route path="/admin/meet" element={<MeetingPortal />} />
          <Route path="/admin/meet/:meetingId" element={<MeetingPortal />} />
          <Route path="/admin/event-day" element={<EventDayMode />} />
          <Route path="/admin/knowledge" element={<KnowledgeCenter />} />
          <Route path="/admin/team" element={<TeamManager />} />
          <Route path="/admin/analytics" element={<AnalyticsReports />} />
          {isAdmin && <Route path="/admin/settings" element={<AdminSettings />} />}
          <Route path="/meet" element={<MeetingPortal />} />
          <Route path="/meet/:meetingId" element={<MeetingPortal />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/workspace" element={<EmployeeWorkspace />} />
        <Route path="/workspace/meet" element={<MeetingPortal />} />
        <Route path="/workspace/meet/:meetingId" element={<MeetingPortal />} />
        <Route path="/workspace/event-day" element={<EventDayMode />} />
        <Route path="/workspace/progress" element={<EmployeeProgress />} />
        <Route path="/workspace/sops" element={<KnowledgeCenter />} />
        <Route path="/meet" element={<MeetingPortal />} />
        <Route path="/meet/:meetingId" element={<MeetingPortal />} />
        <Route path="*" element={<Navigate to="/workspace" replace />} />
      </Routes>
    </AppShell>
  );
};

export default function App() {
  return (
    <TeamOSProvider>
      <HashRouter>
        <AppRouter />
      </HashRouter>
    </TeamOSProvider>
  );
}
