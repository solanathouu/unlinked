#!/usr/bin/env python3
"""Generate one design image on kie.ai (GPT Image 2.5 Sunburst) from docs/design/image-prompts.md.

Usage: python3 docs/design/tools/kie-images.py 01 [--res 2K] [--version v1] [--ref docs/design/images/04-b-master-v1.png]
Image number = the "## NN name" section of image-prompts.md; its "Aspect W:H" line gives the ratio and its first
code block is the prompt. With --ref the image-to-image model is used (series held by a master image).
Key: $KIE_API_KEY from ~/.zshrc, read through zsh, never printed. Writes docs/design/images/NN-<name>-<version>.png,
appends every task (credits actually debited) to docs/design/kie-ledger.md, never overwrites an output, and refuses
to start once the ledger total reaches the stop line (4 USD of the 5 USD project cap).
Adapted from ~/Code/perso/eugenai/scripts/kie-affiches-jpo.py.
"""
import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path

DESIGN = Path(__file__).resolve().parent.parent
PROMPTS = DESIGN / "image-prompts.md"
OUT = DESIGN / "images"
LEDGER = DESIGN / "kie-ledger.md"
API = "https://api.kie.ai/api/v1/jobs"
UPLOAD = "https://kieai.redpandaai.co/api/file-stream-upload"
USD_PER_CREDIT = 0.005  # 10 credits = 0.05 USD, debited 2026-10-20 (vault knowledge/data-points-stack.md)
STOP_USD = 4.0


def key():
    k = subprocess.run(["zsh", "-ic", 'printf %s "$KIE_API_KEY"'], capture_output=True, text=True).stdout
    return k or sys.exit("KIE_API_KEY missing")


def call(k, args):
    out = subprocess.run(["curl", "-s", "-H", f"Authorization: Bearer {k}", *args], capture_output=True, text=True).stdout
    data = json.loads(out)
    if data.get("code") != 200:
        sys.exit(f"kie.ai error: {out[:400]}")
    return data["data"]


def section(num):
    text = PROMPTS.read_text()
    m = re.search(rf"^## {num} (\S+).*?(?=^## |\Z)", text, re.S | re.M)
    if not m:
        sys.exit(f"no section ## {num} in image-prompts.md")
    body = m.group(0)
    ratio = re.search(r"Aspect (\d+:\d+)", body).group(1)
    prompt = re.search(r"```\n(.*?)\n```", body, re.S).group(1)
    return m.group(1).lower(), ratio, prompt


def spent():
    if not LEDGER.exists():
        return 0.0
    return sum(float(x) for x in re.findall(r"\| ([0-9.]+) USD \|$", LEDGER.read_text(), re.M))


def note(row):
    if not LEDGER.exists():
        LEDGER.write_text("# kie.ai ledger (design lane)\n\nCap 5 USD for the project, stop at 4 USD.\n\n"
                          "| date | image | model | res | credits | cost |\n|---|---|---|---|---|---|\n")
    with open(LEDGER, "a") as f:
        f.write(row + "\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("num")
    ap.add_argument("--res", default="2K")
    ap.add_argument("--version", default="v1")
    ap.add_argument("--ref")
    a = ap.parse_args()
    if spent() >= STOP_USD:
        sys.exit(f"ledger at {spent():.2f} USD: stop line reached, ask Nathan")
    name, ratio, prompt = section(a.num)
    OUT.mkdir(parents=True, exist_ok=True)
    dest = OUT / f"{a.num}-{name}-{a.version}.png"
    if dest.exists():
        sys.exit(f"{dest.name} exists: pick another --version")
    k = key()
    model = "gpt-image-2-5-sunburst-text-to-image"
    inp = {"prompt": prompt, "aspect_ratio": ratio, "resolution": a.res}
    if a.ref:
        model = "gpt-image-2-5-sunburst-image-to-image"
        ref = Path(a.ref)
        inp["input_urls"] = [call(k, ["-X", "POST", UPLOAD, "-F", f"file=@{ref}", "-F", "uploadPath=unlinked-design",
                                      "--form-string", f"fileName={ref.name}"])["downloadUrl"]]
    task = call(k, ["-X", "POST", f"{API}/createTask", "-H", "Content-Type: application/json", "-d",
                    json.dumps({"model": model, "input": inp})])["taskId"]
    print("task", task, flush=True)
    t0 = time.time()
    while True:
        time.sleep(8)
        info = call(k, [f"{API}/recordInfo?taskId={task}"])
        if info["state"] in ("success", "fail") or time.time() - t0 > 900:
            break
    credits = info.get("creditsConsumed") or 0
    cost = float(credits) * USD_PER_CREDIT
    note(f"| {time.strftime('%Y-%m-%d %H:%M')} | {dest.name} ({info['state']}) | {model} | {a.res} | {credits} | {cost:.3f} USD |")
    if info["state"] == "success":
        subprocess.run(["curl", "-s", "-o", str(dest), json.loads(info["resultJson"])["resultUrls"][0]], check=True)
        print("->", dest, f"({credits} credits, {cost:.3f} USD, ledger {spent():.2f} USD)")
    else:
        print("failed:", info["state"], info.get("failMsg"))


if __name__ == "__main__":
    main()
