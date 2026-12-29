#!/usr/bin/env python3
"""Write THIRD_PARTY.md from the lockfiles and from the sources table in DATA.md.

    scripts/third_party.py          rewrite the file
    scripts/third_party.py --check  fail if the file is out of date
"""

import json
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
WASM_ROOT = "riegocero-bindings"


def metadata(*extra):
    command = ["cargo", "metadata", "--locked", "--format-version", "1", *extra]
    return json.loads(subprocess.run(command, cwd=REPO, capture_output=True, check=True).stdout)


def reachable(data, roots):
    """Packages reached from `roots` through normal dependencies (not build or test ones).
    Procedural macros run in the compiler, so neither they nor what they use are linked."""
    packages = {p["id"]: p for p in data["packages"]}
    nodes = {n["id"]: n for n in data["resolve"]["nodes"]}
    seen, queue = set(), [i for i, p in packages.items() if p["name"] in roots]
    while queue:
        node = queue.pop()
        if node in seen or any("proc-macro" in t["kind"] for t in packages[node]["targets"]):
            continue
        seen.add(node)
        queue += [d["pkg"] for d in nodes[node]["deps"]
                  if any(k["kind"] is None for k in d["dep_kinds"])]
    return {i for i in seen if packages[i]["source"] is not None}


def rows(packages):
    lines = ["| Package | Version | Licence |", "|---|---|---|"]
    for name, version, licence in sorted(packages):
        lines.append(f"| {name} | {version} | {licence or 'NOT DECLARED'} |")
    return lines if len(lines) > 2 else ["None."]


def npm():
    lock = json.loads((REPO / "web/package-lock.json").read_text())["packages"]
    shipped, tools = [], []
    for path, package in lock.items():
        if path:
            entry = (path.rsplit("node_modules/", 1)[-1], package["version"], package.get("license"))
            (tools if package.get("dev") else shipped).append(entry)
    return shipped, tools


def sources():
    text = (REPO / "DATA.md").read_text()
    table = text.split("## Sources\n", 1)[1].split("\n## ", 1)[0]
    return [line for line in table.splitlines() if line.startswith("|")]


def render():
    wasm = metadata("--filter-platform", "wasm32-unknown-unknown")
    everything = metadata()
    entry = {p["id"]: (p["name"], p["version"], p["license"]) for p in everything["packages"]}
    inside = reachable(wasm, {WASM_ROOT})
    outside = {p["id"] for p in everything["packages"] if p["source"] is not None} - inside
    shipped, tools = npm()
    return "\n".join([
        "# Third-party material", "",
        "Written by `scripts/third_party.py`. Do not edit by hand.", "",
        "## Rust crates inside the WebAssembly module", "",
        *rows(entry[i] for i in inside), "",
        "The module also links the Rust standard library (MIT OR Apache-2.0).",
        "`crates/terreno` is a subtree of the `terreno` project, MIT (`crates/terreno/LICENSE`).", "",
        "## Other Rust crates (native code, build and tests; not in the module)", "",
        *rows(entry[i] for i in outside), "",
        "## JavaScript packages shipped to the browser", "", *rows(shipped), "",
        "## JavaScript packages used only to build and test", "", *rows(tools), "",
        "## Data", "", "Attributions and the file-by-file list are in `DATA.md`.", "",
        *sources(), ""])


def main():
    out = REPO / "THIRD_PARTY.md"
    text = render()
    if sys.argv[1:] == ["--check"]:
        if not out.exists() or out.read_text() != text:
            sys.exit("THIRD_PARTY.md is out of date: run scripts/third_party.py")
    else:
        out.write_text(text)


main()
