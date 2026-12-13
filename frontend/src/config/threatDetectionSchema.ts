import {
  CATEGORICAL_FEATURES,
  NUMERICAL_FEATURES,
  REFERENCE_COLUMNS,
  REQUIRED_INPUT_FEATURES,
} from './unswFeatures'
import type { TrafficFeatureRecord } from '../types/api'

export const PROTO_OPTIONS = [
  '3pc', 'a/n', 'aes-sp3-d', 'any', 'argus', 'aris', 'arp', 'ax.25',
  'bbn-rcc', 'bna', 'br-sat-mon', 'cbt', 'cftp', 'chaos', 'compaq-peer',
  'cphb', 'cpnx', 'crtp', 'crudp', 'dcn', 'ddp', 'ddx', 'dgp', 'egp',
  'eigrp', 'emcon', 'encap', 'etherip', 'fc', 'fire', 'ggp', 'gmtp', 'gre',
  'hmp', 'i-nlsp', 'iatp', 'ib', 'icmp', 'idpr', 'idpr-cmtp', 'idrp', 'ifmp',
  'igmp', 'igp', 'il', 'ip', 'ipcomp', 'ipcv', 'ipip', 'iplt', 'ipnip',
  'ippc', 'ipv6', 'ipv6-frag', 'ipv6-no', 'ipv6-opts', 'ipv6-route',
  'ipx-n-ip', 'irtp', 'isis', 'iso-ip', 'iso-tp4', 'kryptolan', 'l2tp',
  'larp', 'leaf-1', 'leaf-2', 'merit-inp', 'mfe-nsp', 'mhrp', 'micp',
  'mobile', 'mtp', 'mux', 'narp', 'netblt', 'nsfnet-igp', 'nvp', 'ospf',
  'pgm', 'pim', 'pipe', 'pnni', 'pri-enc', 'prm', 'ptp', 'pup', 'pvp',
  'qnx', 'rdp', 'rsvp', 'rtp', 'rvd', 'sat-expak', 'sat-mon', 'sccopmce',
  'scps', 'sctp', 'sdrp', 'secure-vmtp', 'sep', 'skip', 'sm', 'smp', 'snp',
  'sprite-rpc', 'sps', 'srp', 'st2', 'stp', 'sun-nd', 'swipe', 'tcf', 'tcp',
  'tlsp', 'tp++', 'trunk-1', 'trunk-2', 'ttp', 'udp', 'unas', 'uti', 'vines',
  'visa', 'vmtp', 'vrrp', 'wb-expak', 'wb-mon', 'wsn', 'xnet', 'xns-idp',
  'xtp', 'zero',
] as const

export const SERVICE_OPTIONS = [
  '-', 'dhcp', 'dns', 'ftp', 'ftp-data', 'http', 'irc', 'pop3', 'radius',
  'smtp', 'snmp', 'ssh', 'ssl',
] as const

export const STATE_OPTIONS = [
  'CON', 'ECO', 'FIN', 'INT', 'PAR', 'REQ', 'RST', 'URN', 'no',
] as const

export interface FeatureFieldDef {
  key: (typeof REQUIRED_INPUT_FEATURES)[number]
  label: string
  type: 'number' | 'select'
  options?: readonly string[]
}

export interface FeatureSectionDef {
  id: string
  title: string
  subtitle: string
  fields: FeatureFieldDef[]
}

export const FEATURE_SECTIONS: FeatureSectionDef[] = [
  {
    id: 'basic-connection',
    title: 'Basic Connection',
    subtitle: 'Protocol, service, state, duration, and same-IP/port indicator',
    fields: [
      { key: 'dur', label: 'dur (Duration)', type: 'number' },
      { key: 'proto', label: 'proto (Protocol)', type: 'select', options: PROTO_OPTIONS },
      { key: 'service', label: 'service (Service)', type: 'select', options: SERVICE_OPTIONS },
      { key: 'state', label: 'state (State)', type: 'select', options: STATE_OPTIONS },
      { key: 'is_sm_ips_ports', label: 'is_sm_ips_ports', type: 'number' },
    ],
  },
  {
    id: 'packet-statistics',
    title: 'Packet Statistics',
    subtitle: 'Source/destination packet counts, byte volumes, loss, and mean sizes',
    fields: [
      { key: 'spkts', label: 'spkts', type: 'number' },
      { key: 'dpkts', label: 'dpkts', type: 'number' },
      { key: 'sbytes', label: 'sbytes', type: 'number' },
      { key: 'dbytes', label: 'dbytes', type: 'number' },
      { key: 'sloss', label: 'sloss', type: 'number' },
      { key: 'dloss', label: 'dloss', type: 'number' },
      { key: 'smean', label: 'smean', type: 'number' },
      { key: 'dmean', label: 'dmean', type: 'number' },
    ],
  },
  {
    id: 'traffic-rates',
    title: 'Traffic Rates',
    subtitle: 'Throughput, TTL, inter-packet arrival times, and jitter',
    fields: [
      { key: 'rate', label: 'rate', type: 'number' },
      { key: 'sttl', label: 'sttl', type: 'number' },
      { key: 'dttl', label: 'dttl', type: 'number' },
      { key: 'sload', label: 'sload', type: 'number' },
      { key: 'dload', label: 'dload', type: 'number' },
      { key: 'sinpkt', label: 'sinpkt', type: 'number' },
      { key: 'dinpkt', label: 'dinpkt', type: 'number' },
      { key: 'sjit', label: 'sjit', type: 'number' },
      { key: 'djit', label: 'djit', type: 'number' },
    ],
  },
  {
    id: 'tcp-information',
    title: 'TCP Information',
    subtitle: 'TCP window sizes, base sequence numbers, and handshake timings',
    fields: [
      { key: 'swin', label: 'swin', type: 'number' },
      { key: 'stcpb', label: 'stcpb', type: 'number' },
      { key: 'dtcpb', label: 'dtcpb', type: 'number' },
      { key: 'dwin', label: 'dwin', type: 'number' },
      { key: 'tcprtt', label: 'tcprtt', type: 'number' },
      { key: 'synack', label: 'synack', type: 'number' },
      { key: 'ackdat', label: 'ackdat', type: 'number' },
    ],
  },
  {
    id: 'connection-behaviour',
    title: 'Connection Behaviour',
    subtitle: 'HTTP depth/body length, FTP flags, and sliding-window connection counts',
    fields: [
      { key: 'trans_depth', label: 'trans_depth', type: 'number' },
      { key: 'response_body_len', label: 'response_body_len', type: 'number' },
      { key: 'ct_srv_src', label: 'ct_srv_src', type: 'number' },
      { key: 'ct_state_ttl', label: 'ct_state_ttl', type: 'number' },
      { key: 'ct_dst_ltm', label: 'ct_dst_ltm', type: 'number' },
      { key: 'ct_src_dport_ltm', label: 'ct_src_dport_ltm', type: 'number' },
      { key: 'ct_dst_sport_ltm', label: 'ct_dst_sport_ltm', type: 'number' },
      { key: 'ct_dst_src_ltm', label: 'ct_dst_src_ltm', type: 'number' },
      { key: 'is_ftp_login', label: 'is_ftp_login', type: 'number' },
      { key: 'ct_ftp_cmd', label: 'ct_ftp_cmd', type: 'number' },
      { key: 'ct_flw_http_mthd', label: 'ct_flw_http_mthd', type: 'number' },
      { key: 'ct_src_ltm', label: 'ct_src_ltm', type: 'number' },
      { key: 'ct_srv_dst', label: 'ct_srv_dst', type: 'number' },
    ],
  },
]

export function createEmptyFormState(): Record<string, string> {
  const initial: Record<string, string> = {}
  for (const key of REQUIRED_INPUT_FEATURES) {
    initial[key] = ''
  }
  return initial
}

export function validateFormValues(values: Record<string, string>): {
  errors: Record<string, string>
  record: TrafficFeatureRecord | null
} {
  const errors: Record<string, string> = {}
  const record: TrafficFeatureRecord = {}

  for (const col of NUMERICAL_FEATURES) {
    const raw = (values[col] ?? '').trim()
    if (raw === '') {
      errors[col] = 'Required'
      continue
    }
    const num = Number(raw)
    if (!Number.isFinite(num)) {
      errors[col] = 'Must be a finite number'
      continue
    }
    record[col] = num
  }

  for (const col of CATEGORICAL_FEATURES) {
    const raw = (values[col] ?? '').trim()
    if (raw === '') {
      errors[col] = 'Required'
      continue
    }
    record[col] = raw
  }

  return {
    errors,
    record: Object.keys(errors).length === 0 ? record : null,
  }
}

export function validateJsonPayload(jsonText: string): {
  record: TrafficFeatureRecord | null
  strippedReferenceCols: string[]
  error: string | null
} {
  if (!jsonText.trim()) {
    return {
      record: null,
      strippedReferenceCols: [],
      error: 'Please paste a JSON object containing the 42 UNSW-NB15 features.',
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (err) {
    return {
      record: null,
      strippedReferenceCols: [],
      error:
        err instanceof Error
          ? `Invalid JSON syntax: ${err.message}`
          : 'Invalid JSON syntax.',
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      record: null,
      strippedReferenceCols: [],
      error: 'JSON input must be a single object ({ ... }), not an array or primitive.',
    }
  }

  const rawObj = parsed as Record<string, unknown>
  const strippedReferenceCols = REFERENCE_COLUMNS.filter((col) => col in rawObj)

  const missing = REQUIRED_INPUT_FEATURES.filter((col) => !(col in rawObj))
  if (missing.length > 0) {
    const preview = missing.slice(0, 8).join(', ')
    const extra = missing.length > 8 ? ` (+${missing.length - 8} more)` : ''
    return {
      record: null,
      strippedReferenceCols,
      error: `Missing ${missing.length} required feature(s): ${preview}${extra}`,
    }
  }

  const record: TrafficFeatureRecord = {}

  for (const col of NUMERICAL_FEATURES) {
    const val = rawObj[col]
    if (typeof val === 'boolean' || val === null || val === '') {
      return {
        record: null,
        strippedReferenceCols,
        error: `Numerical feature '${col}' must be a finite number.`,
      }
    }
    const num = Number(val)
    if (!Number.isFinite(num)) {
      return {
        record: null,
        strippedReferenceCols,
        error: `Numerical feature '${col}' must be a finite number (got ${JSON.stringify(val)}).`,
      }
    }
    record[col] = num
  }

  for (const col of CATEGORICAL_FEATURES) {
    const val = rawObj[col]
    if (typeof val !== 'string' || !val.trim()) {
      return {
        record: null,
        strippedReferenceCols,
        error: `Categorical feature '${col}' must be a non-empty string.`,
      }
    }
    record[col] = val.trim()
  }

  return {
    record,
    strippedReferenceCols: [...strippedReferenceCols],
    error: null,
  }
}
