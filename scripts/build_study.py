#!/usr/bin/env python3
"""Build web/study-data.js from curriculum/ and allowlisted catalog metadata."""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from editorial import clean_title, edition_questions
from teaching import apply_teaching

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN_PROBLEM_KEYS = {
    "body_zh",
    "text",
    "segments",
    "solution",
    "local_path",
    "source_sha256",
    "teaching",
}
TIERS = {"L1", "L2", "L3", "L4"}


def load_curriculum(root: Path = ROOT):
    cdir = root / "curriculum"
    framework = json.loads((cdir / "framework.json").read_text())
    conclusions = json.loads((cdir / "conclusions.json").read_text())
    mapping = json.loads((cdir / "problem_mapping.json").read_text())
    topics = sorted(
        (json.loads(p.read_text()) for p in (cdir / "topics").glob("*.json")),
        key=lambda t: t["order"],
    )
    return framework, conclusions, mapping, topics


def build_study_data(root: Path = ROOT) -> dict:
    framework, conclusions, mapping, topics = load_curriculum(root)
    resources = json.loads((root / "catalog/resources.json").read_text())
    q_path = root / "catalog/questions.json"
    if not q_path.exists():
        q_path = root / "catalog/question-index.json"
    raw_questions = json.loads(q_path.read_text())

    edited, _ = edition_questions(root, resources, raw_questions, render=False)
    enriched = apply_teaching(root, resources, edited, include_content=False)

    hs_questions = [q for q in enriched if q.get("level") == "高中"]
    hs_ids = {q["id"] for q in hs_questions}
    if set(mapping.keys()) != hs_ids:
        missing = sorted(hs_ids - set(mapping.keys()))
        extra = sorted(set(mapping.keys()) - hs_ids)
        raise ValueError(f"Problem mapping mismatch: missing={missing[:5]}, extra={extra[:5]}")

    topic_map = {t["id"]: t for t in topics}
    subtopic_map = {
        (t["id"], sub["code"]): sub["name"]
        for t in topics
        for sub in t["syllabus_matrix"]
    }
    arch_ids = {a["id"] for a in framework["archetypes"]}
    conc_ids = {c["id"] for c in conclusions}
    rmap = {r["id"]: r for r in resources}

    for t in topics:
        for m in t["core_models"]:
            for pid in m.get("sample_problem_ids", []):
                if pid not in hs_ids:
                    raise ValueError(f"Unknown sample_problem_id in {t['id']}: {pid}")
        for vg in t["virtual_guides"]:
            for pid in vg.get("next_real_problem_ids", []):
                if pid not in hs_ids:
                    raise ValueError(f"Unknown next_real_problem_id in {vg['id']}: {pid}")

    problems = []
    for q in sorted(
        hs_questions,
        key=lambda x: (-int(x["year"]), x["contest"], str(x.get("number", "")), x["id"]),
    ):
        pid = q["id"]
        m = mapping[pid]
        ptopic = m["primary_topic"]
        if ptopic not in topic_map:
            raise ValueError(f"Invalid primary_topic {ptopic} for {pid}")
        if (ptopic, m["subtopic"]) not in subtopic_map:
            raise ValueError(f"Invalid subtopic {m['subtopic']} in {ptopic} for {pid}")
        if m["tier"] not in TIERS:
            raise ValueError(f"Invalid tier {m['tier']} for {pid}")
        for st in m.get("secondary_topics", []):
            if st not in topic_map:
                raise ValueError(f"Invalid secondary_topic {st} for {pid}")
        for ar in m.get("archetypes", []):
            if ar not in arch_ids:
                raise ValueError(f"Invalid archetype {ar} for {pid}")
        for cid in m.get("conclusions", []):
            if cid not in conc_ids:
                raise ValueError(f"Invalid conclusion {cid} for {pid}")

        res = rmap.get(q["resource_id"], {})
        rec = {
            "id": pid,
            "resource_id": q["resource_id"],
            "contest": q["contest"],
            "year": q["year"],
            "number": str(q.get("number", "")),
            "title": clean_title(q["title"]),
            "level": q["level"],
            "tags": list(q.get("tags") or []),
            "teaching_tags": list(q.get("teaching_tags") or []),
            "teaching_difficulty": q.get("teaching_difficulty"),
            "teaching_methods": list(q.get("teaching_methods") or []),
            "teaching_pitfalls": list(q.get("teaching_pitfalls") or []),
            "teaching_topics": list(q.get("teaching_topics") or []),
            "has_teaching": bool(q.get("has_teaching")),
            "has_solution": bool(q.get("solution") or q.get("has_solution")),
            "editorial_status": q.get("editorial_status"),
            "authority": q.get("authority") or res.get("authority"),
            "source_url": res.get("source_url", ""),
            "url": res.get("url", ""),
            "primary_topic": ptopic,
            "primary_topic_title": topic_map[ptopic]["title"],
            "secondary_topics": list(m.get("secondary_topics", [])),
            "subtopic": m["subtopic"],
            "subtopic_name": subtopic_map[(ptopic, m["subtopic"])],
            "tier": m["tier"],
            "archetypes": list(m.get("archetypes", [])),
            "conclusions": list(m.get("conclusions", [])),
            "study_note": m["study_note"],
        }
        leaked = FORBIDDEN_PROBLEM_KEYS & rec.keys()
        if leaked:
            raise ValueError(f"Forbidden key leaked into study problem {pid}: {leaked}")
        problems.append(rec)

    by_topic = {}
    for t in topics:
        tid = t["id"]
        prim = [p for p in problems if p["primary_topic"] == tid]
        cross = [p for p in problems if tid in p["secondary_topics"]]
        by_topic[tid] = {
            "primary_total": len(prim),
            "secondary_total": len(cross),
            "by_tier": dict(Counter(p["tier"] for p in prim)),
            "with_teaching": sum(1 for p in prim if p["has_teaching"]),
        }

    stats = {
        "total_problems": len(problems),
        "with_teaching": sum(1 for p in problems if p["has_teaching"]),
        "by_contest": dict(Counter(p["contest"] for p in problems)),
        "by_tier": dict(Counter(p["tier"] for p in problems)),
        "by_topic": by_topic,
        "by_archetype": dict(Counter(a for p in problems for a in p["archetypes"])),
        "virtual_guides": sum(len(t["virtual_guides"]) for t in topics),
        "conclusions": len(conclusions),
        "topics": len(topics),
    }

    return {
        "meta": framework["meta"],
        "stats": stats,
        "framework": framework,
        "conclusions": conclusions,
        "topics": topics,
        "problems": problems,
    }


def write_study_bundle(root: Path = ROOT, out_path: Path | None = None) -> Path:
    data = build_study_data(root)
    target = out_path or (root / "web/study-data.js")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("window.MATH_STUDY = " + json.dumps(data, ensure_ascii=False) + ";\n")
    return target


def main():
    out = write_study_bundle(ROOT)
    data = build_study_data(ROOT)
    print(f"Wrote {out} ({data['stats']['total_problems']} problems, {data['stats']['topics']} topics, {data['stats']['virtual_guides']} virtual guides, {data['stats']['conclusions']} conclusions)")


if __name__ == "__main__":
    main()
