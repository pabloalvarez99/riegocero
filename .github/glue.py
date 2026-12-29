"""Temporary: many browser walks, then defects in main.ts's glue, each of which must be caught."""
import os
import pathlib
import subprocess

main = pathlib.Path("web/src/main.ts")
kept = main.read_text()

DEFECTS = [
    ("changing the answers starts the record again",
     "if (!saved || saved.irrigation.crop !== q.irrigation.crop || saved.comuna[0] !== q.comuna[0]) forgetLedger(d);", "forgetLedger(d);"),
    ("a typed date starts the record again",
     "if (ledger) write(ledgerKey(d), JSON.stringify({ ...ledger, corrected: true }));", "if (ledger) write(ledgerKey(d), null);"),
    ("opening the card forgets what was short before the first card",
     "ledger = rebase(ledger, past, f.date);", "ledger = { ...rebase(ledger, past, f.date), owed0_mm: 0 };"),
    ("«no» to the hand test forgives",
     'dry.addEventListener("click", () => box.replaceChildren(el("p", tr("wetKept"))));',
     'dry.addEventListener("click", () => { write(ledgerKey(d), JSON.stringify(foundWet())); box.replaceChildren(el("p", tr("wetKept"))); });'),
]


def walk(walks, seed):
    env = {**os.environ, "DEBT_WALKS": str(walks), "DEBT_SEED": str(seed)}
    build = subprocess.run("npm run build", shell=True, cwd="web", capture_output=True, text=True)
    assert build.returncode == 0, build.stdout[-2000:] + build.stderr[-2000:]
    r = subprocess.run(["node", "--experimental-strip-types", "scripts/debt.mjs"], cwd="web", capture_output=True, text=True, env=env)
    return r.returncode, (r.stdout + r.stderr)


missed = []
code, out = walk(30, 12345)
print("### the page as it is: exit", code)
print(out[-3000:])
if code:
    missed.append("the clean page fails")
for name, old, new in DEFECTS:
    assert kept.count(old) == 1, (name, kept.count(old))
    main.write_text(kept.replace(old, new))
    code, out = walk(6, 20261229)
    main.write_text(kept)
    print(f"\n### {name}: {'CAUGHT' if code and 'dropped' in out else 'NOT CAUGHT'}")
    print("\n".join(l for l in out.splitlines() if l.startswith(("walk ", "checked", "debt")) or "Error" in l)[:900])
    if not (code and "dropped" in out):
        missed.append(name)
assert not missed, missed
