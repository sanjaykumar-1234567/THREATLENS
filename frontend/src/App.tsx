import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { DashboardLayout } from './components/layout/DashboardLayout'
import { NAV_ITEMS } from './config/navigation'
import { BackendProvider } from './context/BackendContext'
import { TrafficAnalysisProvider } from './context/TrafficAnalysisContext'
import { AnomalyDetectionPage } from './pages/AnomalyDetectionPage'
import { CommandCenterPage } from './pages/CommandCenterPage'
import { ModelLabPage } from './pages/ModelLabPage'
import { PlaceholderModulePage } from './pages/PlaceholderModulePage'
import { ReportsSettingsPage } from './pages/ReportsSettingsPage'
import { SimulationLabPage } from './pages/SimulationLabPage'
import { ThreatAnalyticsPage } from './pages/ThreatAnalyticsPage'
import { ThreatDetectionPage } from './pages/ThreatDetectionPage'
import { TrafficExplorerPage } from './pages/TrafficExplorerPage'

export function App() {
  const placeholderRoutes = NAV_ITEMS.filter(
    (item) =>
      item.path !== '/' &&
      item.path !== '/traffic-explorer' &&
      item.path !== '/threat-detection' &&
      item.path !== '/threat-analytics' &&
      item.path !== '/model-lab' &&
      item.path !== '/anomaly-detection' &&
      item.path !== '/simulation-lab' &&
      item.path !== '/reports-settings',
  )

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
              <Route path="/reports-settings" element={<ReportsSettingsPage />} />
              {placeholderRoutes.map((module) => (
                <Route
                  key={module.id}
                  path={module.path}
                  element={<PlaceholderModulePage module={module} />}
                />
              ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </TrafficAnalysisProvider>
    </BackendProvider>
  )
}

export default App
