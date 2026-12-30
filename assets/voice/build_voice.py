# /// script
# requires-python = ">=3.10,<3.13"
# dependencies = [
#   "kittenml @ git+https://github.com/KittenML/KittenTTS@7dbd28f8d5183a2c1657675977813c91fb6d2c0c",
#   "en-core-web-sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl",
# ]
#
# # Only the small models' text front end runs here; the big model's packages stay out.
# [tool.uv]
# override-dependencies = [
#   "torchaudio; python_version < '3'",
#   "librosa; python_version < '3'",
#   "diffusers; python_version < '3'",
#   "omegaconf; python_version < '3'",
#   "hydra-core; python_version < '3'",
#   "s3tokenizer; python_version < '3'",
#   "resemble-perth; python_version < '3'",
#   "pyloudnorm; python_version < '3'",
#   "einops; python_version < '3'",
# ]
# ///
"""Prepares the voices of the game: `uv run assets/voice/build_voice.py`. Run it after changing any spoken English line.

Everything people say is known in advance, so the pronunciation is worked out here with Kitten's own text front end
and the browser only makes the sound. Only your name is not: a line with `, {name}` keeps that mark in its phonemes for
src/voice/pronounce.ts to fill, and is also written without it. Writes to src/voice/:

  lines.json    how each line is pronounced, the token of each phoneme, and the voices in voices.bin
  voices.bin    float32 [voice, row, 256]: the style of each voice for a line of `row` tokens
  kitten.onnx   the English model of Kitten TTS 2 Nano with int4 weights, unchanged
"""
import json
import shutil
from pathlib import Path

import numpy as np
from huggingface_hub import snapshot_download
from kittenml.kittentts2_tiny import KittenTTS2Tiny

MODEL = "KittenML/kitten-tts-2-nano"
REVISION = "0843ae614780b04e4260c91b601e374c4b81250d"
YOU = "danny"
# Stands for your name while a line is worked out: a word the front end always says the same way.
CALL, STAND_IN, STAND_IN_SOUNDS = ", {name}", "Emma", "ˈɛmə"

root = Path(__file__).resolve().parents[2]
content, out = root / "src/content", root / "src/voice"
read = lambda path: json.loads(path.read_text(encoding="utf-8"))


def said(value):
    """Every text under a `say` key, at any depth: the rule for all newer content."""
    if isinstance(value, list):
        return [text for one in value for text in said(one)]
    if not isinstance(value, dict):
        return []
    here = value.get("say")
    mine = [here] if isinstance(here, str) else [here["en"]] if here else []
    return mine + [text for one in value.values() for text in said(one)]


situations = [read(path) for path in sorted((content / "situations").glob("*.json"))]
folk = read(content / "forest-folk.json")

spoken = [line["en"] for line in read(content / "puzzled.json")]
spoken += [line["en"] for one in folk for line in one["lines"]]
for word in read(content / "keywords.json"):
    spoken.append(word["example"])
    for use in word["uses"]:
        spoken += [use["line"]["en"], use["reply"].replace("___", word["text"]), use["reaction"]["en"]]
for phrase in (phrase for situation in situations for phrase in situation["phrases"]):
    spoken.append(phrase["text"])
    spoken += [cue[part]["en"] for cue in phrase["cues"] for part in ("line", "reaction")]
    spoken += [trap["reaction"]["en"] for trap in phrase["traps"]]
for path in content.rglob("*.json"):
    spoken += said(read(path))
spoken += [text.replace(CALL, "") for text in spoken if CALL in text]
spoken = sorted(set(spoken))
voices = sorted({YOU, *(one["voice"] for one in folk), *(one["voice"] for s in situations for one in s["cast"])})

repo = Path(snapshot_download(MODEL, revision=REVISION, allow_patterns=[
    "config.json", "vocab.json", "g2p/**", "voices_en.npz", "kitten_tts_2_nano_en_int4.onnx"]))
tts = KittenTTS2Tiny(str(repo), weights="int4")

lines = {}
for text in spoken:
    chunks, report = tts.frontend(text.replace("{name}", STAND_IN), "en")
    if len(chunks) != 1 or report.skipped or report.dropped:
        raise SystemExit(f"cannot pronounce {text!r}: {chunks} {report}")
    if any(symbol not in tts.vocab for symbol in chunks[0]):
        raise SystemExit(f"unknown phoneme in {chunks[0]!r}")
    if report.fallback:
        print("check the pronunciation:", text, report.fallback)
    lines[text] = chunks[0]
    if CALL in text:
        if chunks[0].count(STAND_IN_SOUNDS) != 1:
            raise SystemExit(f"cannot find the name in {chunks[0]!r}")
        lines[text] = chunks[0].replace(STAND_IN_SOUNDS, "{name}")

# One row per length, and nothing longer than the longest line: start, end and closing tokens add three.
rows = max(map(len, lines.values())) + 3
pack = np.stack([tts._pack("en", voice)[:rows] for voice in voices]).astype("<f4")

out.mkdir(exist_ok=True)
(out / "voices.bin").write_bytes(pack.tobytes())
shutil.copyfile(repo / "kitten_tts_2_nano_en_int4.onnx", out / "kitten.onnx")
data = {"you": YOU, "voices": voices, "rows": rows, "vocab": tts.vocab, "lines": lines}
(out / "lines.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(lines), "lines,", len(voices), "voices,", pack.nbytes // 1024, "KB")
