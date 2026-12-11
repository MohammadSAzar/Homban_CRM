#!/usr/bin/env python3
"""Lightweight offline sanity checks for PPKS files."""
from pathlib import Path
import re,sys
root=Path(__file__).resolve().parent
required=['INDEX.md','CURRENT_STATE.md','DECISIONS.md','ROADMAP.md','WORKFLOW.md','HANDOFF.md']
issues=[]
for name in required:
    f=root/name
    if not f.exists(): issues.append(f'missing: {name}'); continue
    s=f.read_text(encoding='utf-8')
    if not s.strip().startswith('# '): issues.append(f'missing H1: {name}')
    if len(s.strip())<80: issues.append(f'too short: {name}')
seen=set()
if (root/'DECISIONS.md').exists():
    for id in re.findall(r'^\|\s*([A-Z]+-\d+)\s*\|', (root/'DECISIONS.md').read_text(encoding='utf-8'),re.M):
        if id in seen: issues.append(f'duplicate decision id: {id}')
        seen.add(id)
for target in re.findall(r'`(ppks/[A-Za-z_]+\.md)`', (root/'INDEX.md').read_text(encoding='utf-8')):
    if not (root/Path(target).name).exists(): issues.append(f'index broken reference: {target}')
if issues:
    print('PPKS FAIL:'); [print(' - '+i) for i in issues]; sys.exit(1)
print(f'PPKS OK: {len(required)} files, {len(seen)} unique decision IDs')
