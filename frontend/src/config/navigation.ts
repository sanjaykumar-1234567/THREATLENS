import {
  Activity,
  Cpu,
  FileBarChart2,
  FlaskConical,
  LayoutDashboard,
  Radar,
  ScanSearch,
  ShieldAlert,
} from 'lucide-react'
import type { NavItem } from '../types/navigation'

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'command-center',
    label: 'Command Center',
    path: '/',
    icon: LayoutDashboard,
    description: 'Central security posture, live model telemetry, and intrusion overview.',
  },
  {
    id: 'traffic-explorer',
    label: 'Traffic Explorer',
    path: '/traffic-explorer',
    icon: ScanSearch,
    description: 'Inspect UNSW-NB15 network flow records, protocols, services, and states.',
  },
  {
    id: 'threat-detection',
    label: 'Threat Detection',
    path: '/threat-detection',
    icon: ShieldAlert,
    description: 'Run single-record and batch intrusion predictions against the FastAPI engine.',
  },
  {
    id: 'threat-analytics',
    label: 'Threat Analytics',
    path: '/threat-analytics',
    icon: Activity,
    description: 'Analyze attack probability distributions, risk tiers, and flow patterns.',
  },
  {
    id: 'model-lab',
    label: 'ML Model Lab',
    path: '/model-lab',
    icon: Cpu,
    description: 'Review XGBoost architecture, confusion matrix, ROC-AUC, and feature schema.',
  },
  {
    id: 'anomaly-detection',
    label: 'Anomaly Detection',
    path: '/anomaly-detection',
    icon: Radar,
    description: 'Surface high-risk outlier flows and unseen protocol/state combinations.',
  },
  {
    id: 'simulation-lab',
    label: 'Simulation Lab',
    path: '/simulation-lab',
    icon: FlaskConical,
    description: 'Test custom traffic payloads and inspect real-time model sensitivity.',
  },
  {
    id: 'reports-settings',
    label: 'Reports & Settings',
    path: '/reports-settings',
    icon: FileBarChart2,
    description: 'Export inspection summaries and configure backend endpoint settings.',
  },
]
