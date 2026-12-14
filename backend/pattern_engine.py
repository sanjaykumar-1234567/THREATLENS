"""
THREATLENS 3.0 - Attack Pattern Correlation & Behavioral Clustering Engine

Groups suspicious or general UNSW-NB15 flow records into behavioral clusters
using pure NumPy (seeded K-Means++ on robustly scaled log1p numerical features
+ weighted categorical indicators for proto, service, and state).

Does NOT use scikit-learn and does NOT claim attacker identity, IP graphs,
or confirmed campaign attribution.
"""

from collections import Counter
import math
from typing import Any

import numpy as np


CLUSTER_NUM_FEATURES = [
    "dur",
    "spkts",
    "dpkts",
    "sbytes",
    "dbytes",
    "rate",
    "sttl",
    "sload",
    "ct_srv_src",
    "ct_state_ttl",
]

RANDOM_SEED = 42


def _top_counts(values: list[str], limit: int = 4) -> list[dict[str, Any]]:
    counts = Counter(values)
    total = len(values)
    return [
        {
            "name": name,
            "count": count,
            "percentage": round((count / total) * 100.0, 1) if total else 0.0,
        }
        for name, count in counts.most_common(limit)
    ]


def _robust_scale_matrix(X: np.ndarray) -> np.ndarray:
    """Apply log1p compression, median/IQR scaling, and clipping [-5, 5]."""
    T = np.sign(X) * np.log1p(np.abs(X))
    med = np.median(T, axis=0)
    q75 = np.percentile(T, 75, axis=0)
    q25 = np.percentile(T, 25, axis=0)
    iqr = q75 - q25

    std = np.std(T, axis=0)
    scale = np.where(iqr > 1e-9, iqr, np.where(std > 1e-9, std, 1.0))
    scaled = (T - med) / scale
    return np.clip(scaled, -5.0, 5.0)


def _kmeans_plusplus_numpy(
    X: np.ndarray, k: int, seed: int = RANDOM_SEED, max_iter: int = 30
) -> tuple[np.ndarray, np.ndarray]:
    """Deterministic NumPy K-Means++ clustering."""
    n = X.shape[0]
    rng = np.random.default_rng(seed)

    # K-Means++ initialization
    centroids = np.empty((k, X.shape[1]), dtype=np.float64)
    first_idx = int(rng.integers(0, n))
    centroids[0] = X[first_idx]

    closest_dist_sq = np.sum((X - centroids[0]) ** 2, axis=1)
    for c in range(1, k):
        total_dist = float(np.sum(closest_dist_sq))
        if total_dist <= 1e-12:
            centroids[c] = X[int(rng.integers(0, n))]
        else:
            probs = closest_dist_sq / total_dist
            next_idx = int(rng.choice(n, p=probs))
            centroids[c] = X[next_idx]
        dist_sq = np.sum((X - centroids[c]) ** 2, axis=1)
        closest_dist_sq = np.minimum(closest_dist_sq, dist_sq)

    labels = np.zeros(n, dtype=np.int64)
    for _ in range(max_iter):
        dists = np.sum((X[:, None, :] - centroids[None, :, :]) ** 2, axis=2)
        new_labels = np.argmin(dists, axis=1)
        if np.array_equal(new_labels, labels):
            break
        labels = new_labels

        for c in range(k):
            mask = labels == c
            if np.any(mask):
                centroids[c] = np.mean(X[mask], axis=0)
            else:
                # Re-seed empty cluster to farthest point
                farthest = int(np.argmax(np.min(dists, axis=1)))
                centroids[c] = X[farthest]

    return labels, centroids


def correlate_patterns(
    records: list[dict[str, Any]],
    xgb_probs: list[float],
    xgb_preds: list[str],
    anomaly_scores: list[float],
    anomaly_classes: list[str],
    reference_labels: list[str | None] | None = None,
    suspicious_only: bool = True,
    max_clusters: int = 6,
) -> dict[str, Any]:
    """
    Cluster records by behavioral similarity using pure NumPy K-Means++.
    """
    n_total = len(records)
    if n_total == 0:
        return {
            "total_records": 0,
            "clustered_records": 0,
            "cluster_count": 0,
            "suspicious_only": suspicious_only,
            "note": "No records provided.",
            "clusters": [],
            "links": [],
            "assignments": [],
        }

    if suspicious_only:
        selected_indices = [
            i
            for i in range(n_total)
            if xgb_preds[i] == "Attack" or anomaly_classes[i] == "Anomalous"
        ]
    else:
        selected_indices = list(range(n_total))

    n_sel = len(selected_indices)
    if n_sel == 0:
        return {
            "total_records": n_total,
            "clustered_records": 0,
            "cluster_count": 0,
            "suspicious_only": suspicious_only,
            "note": "No suspicious records (Attack or Anomalous) found to cluster.",
            "clusters": [],
            "links": [],
            "assignments": [],
        }

    # Build numerical matrix + top categorical indicators
    X_num = np.array(
        [[float(records[i][col]) for col in CLUSTER_NUM_FEATURES] for i in selected_indices],
        dtype=np.float64,
    )
    X_scaled = _robust_scale_matrix(X_num)

    # Encode top categoricals (proto, service, state) with moderate weight
    cat_cols: list[np.ndarray] = []
    for cat_key in ("proto", "service", "state"):
        vals = [str(records[i][cat_key]) for i in selected_indices]
        top_vals = [name for name, _ in Counter(vals).most_common(6)]
        for tv in top_vals:
            col_vec = np.array([0.6 if v == tv else 0.0 for v in vals], dtype=np.float64)
            cat_cols.append(col_vec)

    if cat_cols:
        X_feat = np.column_stack([X_scaled, *cat_cols])
    else:
        X_feat = X_scaled

    unique_rows = len(np.unique(np.round(X_feat, 4), axis=0))
    if n_sel == 1 or unique_rows <= 1:
        k = 1
        labels = np.zeros(n_sel, dtype=np.int64)
        centroids = np.mean(X_feat, axis=0, keepdims=True)
    else:
        suggested = max(2, int(round(math.sqrt(n_sel / 4.0))))
        k = min(max_clusters, unique_rows, suggested, n_sel)
        labels, centroids = _kmeans_plusplus_numpy(X_feat, k=k, seed=RANDOM_SEED)

    clusters: list[dict[str, Any]] = []
    assignments: list[dict[str, Any]] = []
    active_cluster_ids: list[int] = []
    active_centroids: list[np.ndarray] = []

    for cid in range(k):
        member_positions = [pos for pos, lbl in enumerate(labels) if int(lbl) == cid]
        if not member_positions:
            continue

        orig_indices = [selected_indices[pos] for pos in member_positions]
        protos = [str(records[idx]["proto"]) for idx in orig_indices]
        services = [str(records[idx]["service"]) for idx in orig_indices]
        states = [str(records[idx]["state"]) for idx in orig_indices]

        dom_proto = Counter(protos).most_common(1)[0][0]
        dom_service = Counter(services).most_common(1)[0][0]
        dom_state = Counter(states).most_common(1)[0][0]

        avg_xgb = float(np.mean([xgb_probs[idx] for idx in orig_indices]))
        avg_anom = float(np.mean([anomaly_scores[idx] for idx in orig_indices]))

        med_dur = float(np.median([float(records[idx]["dur"]) for idx in orig_indices]))
        med_sbytes = float(np.median([float(records[idx]["sbytes"]) for idx in orig_indices]))
        med_rate = float(np.median([float(records[idx]["rate"]) for idx in orig_indices]))
        med_sttl = float(np.median([float(records[idx]["sttl"]) for idx in orig_indices]))

        gt_attack_ratio: float | None = None
        if reference_labels is not None:
            labeled = [
                reference_labels[idx]
                for idx in orig_indices
                if reference_labels[idx] in ("0", "1")
            ]
            if labeled:
                gt_attack_ratio = round(
                    sum(1 for v in labeled if v == "1") / len(labeled), 4
                )

        cluster_label = f"{dom_proto.upper()} / {dom_service} / {dom_state}"
        grouping_reason = (
            f"Grouped {len(orig_indices)} flow(s) sharing dominant {dom_proto}/{dom_service}/{dom_state} "
            f"profile with median sttl={med_sttl:.0f}, sbytes={med_sbytes:,.0f}, rate={med_rate:,.1f}/s."
        )

        # Rank score combines XGB probability and anomaly score for UI ordering
        priority_score = round((0.6 * avg_xgb + 0.4 * avg_anom) * 100.0, 2)

        clusters.append(
            {
                "cluster_id": len(clusters) + 1,
                "label": cluster_label,
                "record_count": len(orig_indices),
                "avg_attack_probability": round(avg_xgb, 6),
                "avg_anomaly_score": round(avg_anom, 6),
                "priority_score": priority_score,
                "dominant_proto": dom_proto,
                "dominant_service": dom_service,
                "dominant_state": dom_state,
                "proto_breakdown": _top_counts(protos),
                "service_breakdown": _top_counts(services),
                "state_breakdown": _top_counts(states),
                "centroid_medians": {
                    "dur": round(med_dur, 4),
                    "sbytes": round(med_sbytes, 2),
                    "rate": round(med_rate, 2),
                    "sttl": round(med_sttl, 2),
                },
                "ground_truth_attack_ratio": gt_attack_ratio,
                "grouping_reason": grouping_reason,
                "record_indices": orig_indices,
            }
        )
        active_cluster_ids.append(len(clusters))
        active_centroids.append(centroids[cid])

        assigned_id = len(clusters)
        for idx in orig_indices:
            assignments.append(
                {
                    "record_index": idx,
                    "cluster_id": assigned_id,
                    "cluster_label": cluster_label,
                }
            )

    # Sort clusters by priority_score descending and re-index assignments cleanly
    clusters.sort(key=lambda c: c["priority_score"], reverse=True)
    id_remap = {c["cluster_id"]: new_id for new_id, c in enumerate(clusters, start=1)}
    for new_id, c in enumerate(clusters, start=1):
        c["cluster_id"] = new_id
    for a in assignments:
        a["cluster_id"] = id_remap[a["cluster_id"]]

    # Build cluster-to-cluster similarity links (for relationship graph)
    links: list[dict[str, Any]] = []
    for i in range(len(active_centroids)):
        for j in range(i + 1, len(active_centroids)):
            dist = float(np.linalg.norm(active_centroids[i] - active_centroids[j]))
            similarity = round(1.0 / (1.0 + dist), 4)
            if similarity >= 0.20:
                links.append(
                    {
                        "source_cluster": id_remap[active_cluster_ids[i]],
                        "target_cluster": id_remap[active_cluster_ids[j]],
                        "similarity": similarity,
                    }
                )

    return {
        "method": "NumPy K-Means++ on log1p median/IQR-scaled flow features + categorical indicators",
        "disclaimer": (
            "Clusters represent behavioral similarity in UNSW-NB15 flow features only. "
            "No IP addresses, host identities, or external campaign attribution exist in this dataset."
        ),
        "total_records": n_total,
        "clustered_records": n_sel,
        "cluster_count": len(clusters),
        "suspicious_only": suspicious_only,
        "clusters": clusters,
        "links": links,
        "assignments": sorted(assignments, key=lambda x: x["record_index"]),
    }
