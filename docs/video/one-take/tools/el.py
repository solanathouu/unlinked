#!/usr/bin/env python3
"""ElevenLabs Music client for the demo video (stdlib only). Key from env ELEVENLABS_API_KEY, never printed.

  el.py sub                                   credits left
  el.py plan <out.json> <prompt_file> <ms>    composition plan from a prompt (no audio)
  el.py music <dest.mp3> <plan.json>          song from a composition plan (instrumental)
Every call is appended to music/log.jsonl (no key, no account identifiers)."""
import json, os, sys, time, subprocess, urllib.request, urllib.error
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
API = "https://api.elevenlabs.io"
LOG = HERE / "music" / "log.jsonl"


def call(method, path, body=None, timeout=900):
    key = os.environ.get("ELEVENLABS_API_KEY") or sys.exit("ELEVENLABS_API_KEY missing")
    req = urllib.request.Request(API + path, method=method,
                                 data=None if body is None else json.dumps(body).encode(),
                                 headers={"xi-api-key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def log(entry):
    with LOG.open("a") as f:
        f.write(json.dumps({"time": time.strftime("%Y-%m-%d %H:%M:%S"), **entry}, ensure_ascii=False) + "\n")


def main():
    a = sys.argv[1:]
    if a[0] == "sub":
        code, _, raw = call("GET", "/v1/user/subscription")
        d = json.loads(raw) if code == 200 else {}
        keep = {k: d.get(k) for k in ("tier", "status", "character_count", "character_limit", "current_overage",
                                      "next_character_count_reset_unix", "can_extend_character_limit")}
        log({"op": "sub", "http": code, **keep})
        print(json.dumps({"http": code, **keep}))
    elif a[0] == "plan":
        out, pf, ms = a[1], a[2], int(a[3])
        body = {"prompt": Path(pf).read_text().strip(), "music_length_ms": ms, "model_id": "music_v2_5"}
        code, h, raw = call("POST", "/v1/music/plan", body)
        log({"op": "plan", "http": code, "prompt_file": pf, "ms": ms})
        if code != 200:
            sys.exit(f"http {code}: {raw.decode(errors='replace')[:800]}")
        Path(out).write_text(json.dumps(json.loads(raw), indent=2, ensure_ascii=False))
        print("ok", out)
    elif a[0] == "tts":
        # tts <dest.mp3> <voice_id> <text> [previous_text] [next_text]: one voice-over line, eleven_v4
        dest, vid, text = Path(a[1]), a[2], a[3]
        body = {"text": text, "model_id": os.environ.get("EL_MODEL", "eleven_v4"),
                "voice_settings": {"stability": float(os.environ.get("EL_STAB", "0.45")),
                                   "similarity_boost": 0.75, "style": float(os.environ.get("EL_STYLE", "0.2")),
                                   "use_speaker_boost": True}}
        if len(a) > 4 and a[4]: body["previous_text"] = a[4]
        if len(a) > 5 and a[5]: body["next_text"] = a[5]
        code, h, raw = call("POST", f"/v1/text-to-speech/{vid}?output_format=mp3_44100_128", body)
        hdr = {k.lower(): v for k, v in h.items() if k.lower() in ("character-cost", "request-id")}
        if code != 200:
            log({"op": "tts", "http": code, "voice": vid, "error": raw.decode(errors="replace")[:600]})
            sys.exit(f"http {code}: {raw.decode(errors='replace')[:800]}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(raw)
        res = {"op": "tts", "http": code, "file": str(dest.relative_to(HERE)) if dest.is_relative_to(HERE) else dest.name,
               "voice": vid, "model": body["model_id"], "chars": len(text), "headers": hdr}
        log(res)
        print(json.dumps(res))
    elif a[0] == "music":
        dest, pf = Path(a[1]), a[2]
        plan = json.loads(Path(pf).read_text())
        body = {"composition_plan": plan, "model_id": "music_v2_5", "respect_sections_durations": True}
        t0 = time.time()
        code, h, raw = call("POST", "/v1/music?output_format=mp3_44100_192", body)
        hdr = {k.lower(): v for k, v in h.items() if k.lower() in ("song-id", "character-cost", "request-id")}
        if code != 200:
            log({"op": "music", "http": code, "plan": pf, "error": raw.decode(errors="replace")[:600]})
            sys.exit(f"http {code}: {raw.decode(errors='replace')[:800]}")
        dest.write_bytes(raw)
        dur = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(dest)],
                             capture_output=True, text=True).stdout.strip()
        res = {"op": "music", "http": code, "file": dest.name, "plan": pf, "seconds": float(dur or 0),
               "wait_s": round(time.time() - t0, 1), "headers": hdr}
        log(res)
        print(json.dumps(res))


if __name__ == "__main__":
    main()
