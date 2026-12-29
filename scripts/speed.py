#!/usr/bin/env python3
"""Instruction budgets for the engine's heavy functions. Linux with hardware counters only.

  speed.py [--base REF]   fail if a function retires over 5 % more instructions than its budget in
                          speed-budgets.json, or if a budget was raised since REF without a new reason
  speed.py --write WHY    measure and write the budgets, with WHY as the reason of each that changes

Instructions, not time: on a loaded machine the same program repeats to 0.00002 %, its wall time
only to a few percent. A count is this function's run minus the same program with the run skipped.
Counts depend on the compiler and the processor, so the file names both and a change of either is
red until measured again. Instructions do not see cache misses."""
import ctypes
import json
import os
import pathlib
import platform
import struct
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUDGETS = ROOT / "speed-budgets.json"
LIMIT = 0.05
# function -> the crate whose `speed` example runs it
FUNCTIONS = {
    "cold": "riegocero-bindings",
    "water": "riegocero-bindings",
}


def count(program, *args):
    """User-space instructions of one run, threads and children included (perf_event_open(2))."""
    libc = ctypes.CDLL(None, use_errno=True)
    # type HARDWARE, size, config INSTRUCTIONS; disabled, inherit, exclude_kernel, exclude_hv,
    # enable_on_exec.
    flags = 1 << 0 | 1 << 1 | 1 << 5 | 1 << 6 | 1 << 12
    attr = ctypes.create_string_buffer(struct.pack("IIQQQQQIIQ", 0, 64, 1, 0, 0, 0, flags, 0, 0, 0), 64)
    wait, go = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(go)
        if os.read(wait, 1):
            os.execve(program, [program, *args], {})
        os._exit(126)
    os.close(wait)
    # 298 is perf_event_open on x86_64.
    fd = libc.syscall(298, attr, pid, -1, -1, 0)
    if fd < 0:
        error = os.strerror(ctypes.get_errno())
        os.close(go)
        os.waitpid(pid, 0)
        sys.exit(f"speed: no instruction counter here ({error}); nothing was measured")
    os.write(go, b"x")
    os.close(go)
    status = os.waitpid(pid, 0)[1]
    n = struct.unpack("Q", os.read(fd, 8))[0]
    os.close(fd)
    if status or not n:
        sys.exit(f"speed: {program} {' '.join(args)} failed")
    return n


def machine():
    rustc = subprocess.run(["rustc", "-V"], cwd=ROOT, check=True, capture_output=True, text=True).stdout
    cpu = next(l.split(":", 1)[1].strip() for l in open("/proc/cpuinfo") if l.startswith("model name"))
    return {"rustc": rustc.strip(), "cpu": cpu}


def measure():
    target = pathlib.Path(os.environ.get("CARGO_TARGET_DIR", ROOT / "target"))
    counts = {}
    for name, package in FUNCTIONS.items():
        # Both examples are called `speed`: build the one needed, so the path holds it (cached, quick).
        subprocess.run(["cargo", "build", "-q", "--locked", "--release", "-p", package, "--example", "speed"],
                       cwd=ROOT, check=True)
        program = str((target / "release/examples/speed").resolve())
        counts[name] = count(program, name, "1") - count(program, name, "0")
    return counts


def judge(budgets, counts, here, base):
    """What is wrong, as sentences; `base` is the budgets file of the branch point, or None."""
    wrong = []
    for key, value in here.items():
        if budgets.get(key) != value:
            wrong.append(f"budgets were measured with {key} {budgets.get(key)!r}, this is {value!r}: measure again")
    listed = budgets.get("functions", {})
    wrong += [f"{n}: no budget" for n in counts if n not in listed]
    wrong += [f"{n}: has a budget but is not measured" for n in listed if n not in counts]
    for name, entry in listed.items():
        if not entry.get("why", "").strip():
            wrong.append(f"{name}: its budget has no reason")
        old = (base or {}).get("functions", {}).get(name)
        if old and entry["instructions"] > old["instructions"] and entry.get("why") == old.get("why"):
            wrong.append(f"{name}: budget raised from {old['instructions']} without a new reason")
        if name in counts:
            change = counts[name] / entry["instructions"] - 1
            print(f"{name:20} {counts[name]:>15,}  budget {entry['instructions']:>15,}  {change:+.3%}")
            if change > LIMIT:
                wrong.append(f"{name}: {change:+.2%} instructions, over {LIMIT:.0%}. Make it faster, or raise "
                             f"its budget in {BUDGETS.name} and write why")
    return wrong


def base_budgets(ref):
    """The budgets at REF; None if REF has no such file. A REF that is not there is an error."""
    subprocess.run(["git", "rev-parse", "--verify", "-q", f"{ref}^{{commit}}"], cwd=ROOT, check=True,
                   capture_output=True)
    shown = subprocess.run(["git", "show", f"{ref}:{BUDGETS.name}"], cwd=ROOT, capture_output=True, text=True)
    return json.loads(shown.stdout) if shown.returncode == 0 else None


def main(argv):
    if platform.machine() != "x86_64" or platform.system() != "Linux":
        sys.exit("speed: x86_64 Linux only")
    if argv[:1] == ["--write"] and len(argv) == 2 and argv[1].strip():
        old = json.loads(BUDGETS.read_text()).get("functions", {}) if BUDGETS.is_file() else {}
        here, counts = machine(), measure()
        functions = {n: old[n] if old.get(n, {}).get("instructions") == c else {"instructions": c, "why": argv[1]}
                     for n, c in counts.items()}
        BUDGETS.write_text(json.dumps({**here, "functions": functions}, indent=2) + "\n")
        return 0
    if argv and (argv[0] != "--base" or len(argv) != 2):
        sys.exit(__doc__)
    base = base_budgets(argv[1] if argv else "origin/main")
    wrong = judge(json.loads(BUDGETS.read_text()), measure(), machine(), base)
    for w in wrong:
        print(f"speed: FAIL {w}", file=sys.stderr)
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
