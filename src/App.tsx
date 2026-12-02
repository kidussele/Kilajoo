import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { TradingProvider } from './context/TradingContext';
import { KilajoAnalytics } from './pages/KilajoAnalytics';
import { KilajoBacktesting } from './pages/KilajoBacktesting';
import { KilajoCalendar } from './pages/KilajoCalendar';
import { KilajoConnectMt5 } from './pages/KilajoConnectMt5';
import { KilajoDashboard } from './pages/KilajoDashboard';
import { KilajoJournal } from './pages/KilajoJournal';
import { KilajoLogTrade } from './pages/KilajoLogTrade';
import { KilajoPlaybook } from './pages/KilajoPlaybook';
import { KilajoPropGuard } from './pages/KilajoPropGuard';
import { KilajoPsychology } from './pages/KilajoPsychology';
import { KilajoReports } from './pages/KilajoReports';
import { KilajoRisk } from './pages/KilajoRisk';
import { KilajoSettings } from './pages/KilajoSettings';
import { KilajoSignIn } from './pages/KilajoSignIn';
import { KilajoStrategies } from './pages/KilajoStrategies';
import { LandingWebsite } from './pages/LandingWebsite';

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <TradingProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingWebsite />} />
            <Route path="/dashboard" element={<KilajoDashboard />} />
            <Route path="/journal" element={<KilajoJournal />} />
            <Route path="/analytics" element={<KilajoAnalytics />} />
            <Route path="/risk" element={<KilajoRisk />} />
            <Route path="/prop-guard" element={<KilajoPropGuard />} />
            <Route path="/strategies" element={<KilajoStrategies />} />
            <Route path="/psychology" element={<KilajoPsychology />} />
            <Route path="/calendar" element={<KilajoCalendar />} />
            <Route path="/backtesting" element={<KilajoBacktesting />} />
            <Route path="/reports" element={<KilajoReports />} />
            <Route path="/playbook" element={<KilajoPlaybook />} />
            <Route path="/settings" element={<KilajoSettings />} />
            <Route path="/log-trade" element={<KilajoLogTrade />} />
            <Route path="/connect" element={<KilajoConnectMt5 />} />
            <Route path="/signin" element={<KilajoSignIn />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </TradingProvider>
    </AuthProvider>
  );
};

export default App;
