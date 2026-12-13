/**
 * Exact UNSW-NB15 feature schema matching backend/processed/feature_metadata.json.
 * Reference columns (id, label, attack_cat) are excluded from model inference.
 */

export const NUMERICAL_FEATURES = [
  'dur',
  'spkts',
  'dpkts',
  'sbytes',
  'dbytes',
  'rate',
  'sttl',
  'dttl',
  'sload',
  'dload',
  'sloss',
  'dloss',
  'sinpkt',
  'dinpkt',
  'sjit',
  'djit',
  'swin',
  'stcpb',
  'dtcpb',
  'dwin',
  'tcprtt',
  'synack',
  'ackdat',
  'smean',
  'dmean',
  'trans_depth',
  'response_body_len',
  'ct_srv_src',
  'ct_state_ttl',
  'ct_dst_ltm',
  'ct_src_dport_ltm',
  'ct_dst_sport_ltm',
  'ct_dst_src_ltm',
  'is_ftp_login',
  'ct_ftp_cmd',
  'ct_flw_http_mthd',
  'ct_src_ltm',
  'ct_srv_dst',
  'is_sm_ips_ports',
] as const

export const CATEGORICAL_FEATURES = ['proto', 'service', 'state'] as const

export const REFERENCE_COLUMNS = ['id', 'label', 'attack_cat'] as const

export const REQUIRED_INPUT_FEATURES = [
  ...NUMERICAL_FEATURES,
  ...CATEGORICAL_FEATURES,
] as const
