import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { DashboardLayout } from './components/layout/DashboardLayout'
import { BackendProvider } from './context/BackendContext'
import { TrafficAnalysisProvider } from './context/TrafficAnalysisContext'
import { AdaptiveRiskPage } from './pages/AdaptiveRiskPage'
import { AnomalyDetectionPage } from './pages/AnomalyDetectionPage'
import { CommandCenterPage } from './pages/CommandCenterPage'
import { DriftMonitorPage } from './pages/DriftMonitorPage'
import { ExplainabilityPage } from './pages/ExplainabilityPage'
import { ModelLabPage } from './pages/ModelLabPage'
import { PatternCorrelationPage } from './pages/PatternCorrelationPage'
import { ReportsSettingsPage } from './pages/ReportsSettingsPage'
import { SimulationLabPage } from './pages/SimulationLabPage'
import { ThreatAnalyticsPage } from './pages/ThreatAnalyticsPage'
import { ThreatDetectionPage } from './pages/ThreatDetectionPage'
import { TrafficExplorerPage } from './pages/TrafficExplorerPage'

export function App() {
  return (
    <BackendProvider>
      <TrafficAnalysisProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<DashboardLayout />}>
              <Route index element={<CommandCenterPage />} />
              <Route path="/traffic-explorer" element={<TrafficExplorerPage />} />
              <Route path="/threat-detection" element={<ThreatDetectionPage />} />
              <Route path="/threat-analytics" element={<ThreatAnalyticsPage />} />
              <Route path="/model-lab" element={<ModelLabPage />} />
              <Route path="/anomaly-detection" element={<AnomalyDetectionPage />} />
              <Route path="/simulation-lab" element={<SimulationLabPage />} />
              <Route path="/drift-monitor" element={<DriftMonitorPage />} />
              <Route path="/explainability" element={<ExplainabilityPage />} />
              <Route path="/pattern-correlation" element={<PatternCorrelationPage />} />
              <Route path="/adaptive-risk" element={<AdaptiveRiskPage />} />
              <Route path="/reports-settings" element={<ReportsSettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </TrafficAnalysisProvider>
    </BackendProvider>
  )
}

export default App
