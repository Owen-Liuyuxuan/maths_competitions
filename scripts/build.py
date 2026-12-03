#!/usr/bin/env python3
"""Build an offline local reader, or an allowlisted metadata-only public index."""
import argparse
import json
import shutil
from pathlib import Path
from check_delivery import asset_paths
from editorial import edition_questions, clean_title
from teaching import apply_teaching

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
group = parser.add_mutually_exclusive_group()
group.add_argument('--public', action='store_true', help='Metadata and external source links only')
group.add_argument('--pages', action='store_true', help='GitHub Pages edition with statements, teaching breakdowns, and study guide (no raw PDFs/slices)')
args = parser.parse_args()
mode = 'public' if args.public else 'pages' if args.pages else 'local'
dest = ROOT / ('dist/public' if args.public else 'dist/pages' if args.pages else 'dist/library')
dest.mkdir(parents=True, exist_ok=True)
PUBLIC_ALLOWED = {'index.html', 'app.css', 'app.js', 'data.js', 'vendor', 'study.html', 'study.css', 'study.js', 'study-data.js'}
PAGES_ALLOWED = PUBLIC_ALLOWED | {'originals', 'derived'}
if args.public and any(p.name not in PUBLIC_ALLOWED for p in dest.iterdir()):
    raise SystemExit('Public destination contains unexpected files; inspect it before rebuilding.')
if args.pages and any(p.name not in PAGES_ALLOWED for p in dest.iterdir()):
    raise SystemExit('Pages destination contains unexpected files; inspect it before rebuilding.')
resources = json.loads((ROOT/'catalog/resources.json').read_text())
question_path=ROOT/'catalog/questions.json'
if not question_path.exists() and not (args.public or args.pages):
    raise SystemExit('Run scripts/index.py first to generate local question slices, or use --public / --pages.')
questions = json.loads((question_path if question_path.exists() else ROOT/'catalog/question-index.json').read_text())
competitions = json.loads((ROOT/'catalog/competitions.json').read_text())
review = json.loads((ROOT/'catalog/review-queue.json').read_text())
has_local_assets = (ROOT / 'originals').is_dir() and (ROOT / 'derived').is_dir()
questions, aliases = edition_questions(ROOT, resources, questions, render=mode == 'local' or (args.pages and has_local_assets))
questions = apply_teaching(ROOT, resources, questions, include_content=mode != 'public')
for resource in resources:
    resource['title'] = clean_title(resource['title'])
resources = [r for r in resources if not (r['contest']=='EGMO' and 'English' in r['part'] and any(
    s['contest']=='EGMO' and s['year']==r['year'] and s['part']==r['part'].replace('English','ChineseSimplified')
    for s in resources))]
if args.public:
    # Explicit allowlists, not denylist subtraction.
    resources = [{k:r[k] for k in ('id','contest','year','part','role','title','authority','status','source_url','url','multi_year','completeness','parent_resource_id') if k in r} for r in resources]
    questions = [{**{k:q[k] for k in ('id','resource_id','contest','year','number','title','level','tags','teaching_tags','teaching_difficulty','teaching_methods','teaching_pitfalls','teaching_outcome','has_teaching','tag_status','crop_status','authority','question_unit','editorial_status') if k in q},'has_solution':bool(q.get('solution') or q.get('has_solution'))} for q in questions]
elif args.pages:
    if has_local_assets:
        for folder in ('originals', 'derived'):
            shutil.copytree(ROOT / folder, dest / folder, dirs_exist_ok=True)
    def keep_segments(segs):
        return [s for s in (segs or []) if has_local_assets and (ROOT / s['image']).is_file()]
    resources = [{
        **{k:r[k] for k in ('id','contest','year','part','role','title','authority','status','source_url','url','multi_year','completeness','parent_resource_id','pages','page_range') if k in r},
        **({'local_path': r['local_path']} if has_local_assets and r.get('local_path') and (ROOT / r['local_path']).is_file() else {})
    } for r in resources]
    out_qs = []
    for q in questions:
        segs = keep_segments(q.get('segments'))
        sol = q.get('solution')
        sol_segs = keep_segments(sol.get('segments') if isinstance(sol, dict) else None)
        item = {k:q[k] for k in ('id','resource_id','contest','year','number','title','level','tags','body_zh','teaching','teaching_tags','teaching_difficulty','teaching_methods','teaching_pitfalls','teaching_topics','teaching_outcome','has_teaching','tag_status','crop_status','authority','question_unit','editorial_status') if k in q}
        if segs:
            item['segments'] = segs
        if sol_segs:
            item['solution'] = {'resource_id': sol.get('resource_id', q['resource_id']), 'segments': sol_segs, 'status': sol.get('status', 'auto-candidate')}
        item['has_solution'] = bool(sol_segs or q.get('has_solution'))
        out_qs.append(item)
    questions = out_qs
else:
    for folder in ('originals','derived'):
        shutil.copytree(ROOT/folder, dest/folder, dirs_exist_ok=True)
for name in ('index.html', 'app.css', 'app.js', 'study.html', 'study.css', 'study.js'):
    src = ROOT / 'web' / name
    if src.is_file():
        shutil.copy2(src, dest / name)
if (ROOT / 'curriculum').is_dir() and (ROOT / 'scripts/build_study.py').is_file():
    from build_study import write_study_bundle
    write_study_bundle(ROOT, dest / 'study-data.js')
elif (ROOT / 'web/study-data.js').is_file():
    shutil.copy2(ROOT / 'web/study-data.js', dest / 'study-data.js')
shutil.copytree(ROOT/'web/vendor',dest/'vendor',dirs_exist_ok=True)
data = dict(mode=mode, competitions=competitions,
            resources=resources, questions=questions, review=review,
            aliases=aliases, as_of='2026-11-16', years=list(range(2020,2027)),
            vendor_assets=sorted(str(p.relative_to(ROOT/'web')) for p in (ROOT/'web/vendor').rglob('*') if p.is_file()))
(dest/'data.js').write_text('window.MATH_ATLAS = '+json.dumps(data, ensure_ascii=False)+';\n')
if mode == 'local':
    missing=[path for path in asset_paths(data) if not (dest/path).is_file()]
    if missing:
        raise SystemExit('Built reader has missing assets: '+', '.join(missing[:10]))
print(dest)
