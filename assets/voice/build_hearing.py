# /// script
# requires-python = ">=3.10,<3.13"
# dependencies = ["huggingface-hub", "numpy", "onnxruntime", "tokenizers<1"]
# ///
"""Prepares the ears of the game: `uv run assets/voice/build_hearing.py`. Run it after changing any answer of a reply round.

You may say one of the answers on the screen, so the browser never writes down free speech: it only asks Moonshine how
well each answer fits the sound. That needs no tokenizer and no search. Writes to src/hearing/:

  lines.json     the tokens of each answer, and how likely Moonshine finds it when it hears nothing
  encoder.onnx   Moonshine Tiny (English) with int8 weights, unchanged
  decoder.onnx
"""
import json
import shutil
from pathlib import Path

import numpy as np
import onnxruntime as ort
from huggingface_hub import snapshot_download
from tokenizers import Tokenizer

MODEL = "onnx-community/moonshine-tiny-ONNX"
REVISION = "a6da1241cd305dcd64eab1edbd615f2bb9aabb95"
START, END = 1, 2

root = Path(__file__).resolve().parents[2]
out = root / "src/hearing"

texts = {version["say"] for one in json.loads((root / "src/content/scenes/read-the-room.json").read_text(encoding="utf-8"))["sets"]
         for version in one["versions"].values()}
for path in (root / "src/content/situations").glob("*.json"):
    for phrase in json.loads(path.read_text(encoding="utf-8"))["phrases"]:
        texts |= {phrase["text"], *(trap["text"] for trap in phrase["traps"])}
# A story has answers of its own; its other ones are phrases of the situation.
for path in (root / "src/content/scenes").glob("story-*.json"):
    for turn in json.loads(path.read_text(encoding="utf-8"))["turns"]:
        texts |= {option.get("say") or option["text"] for option in turn["options"] if "phrase" not in option}

repo = Path(snapshot_download(MODEL, revision=REVISION, allow_patterns=[
    "tokenizer.json", "onnx/encoder_model_int8.onnx", "onnx/decoder_model_int8.onnx"]))
out.mkdir(exist_ok=True)
for part in ("encoder", "decoder"):
    shutil.copyfile(repo / f"onnx/{part}_model_int8.onnx", out / f"{part}.onnx")
encoder, decoder = (ort.InferenceSession(out / f"{part}.onnx") for part in ("encoder", "decoder"))
tokenizer = Tokenizer.from_file(str(repo / "tokenizer.json"))

# Two seconds of almost nothing. Common sentences are likely even then, and that must not count for them.
nothing = np.random.default_rng(0).standard_normal((1, 32000)).astype("float32") * 1e-4
(state,) = encoder.run(None, {"input_values": nothing})

lines = {}
for text in sorted(texts):
    tokens = tokenizer.encode(text, add_special_tokens=False).ids
    logits = decoder.run(["logits"], {"input_ids": np.array([[START, *tokens]]), "encoder_hidden_states": state})[0][0]
    logits = logits.astype("float64")
    chances = logits - np.logaddexp.reduce(logits, axis=-1, keepdims=True)
    silent = chances[np.arange(len(tokens) + 1), [*tokens, END]].sum()
    lines[text] = {"tokens": tokens, "silent": round(float(silent), 2)}

rows = ",\n".join(f"  {json.dumps(t, ensure_ascii=False)}: {json.dumps(line)}" for t, line in lines.items())
(out / "lines.json").write_text("{\n" + rows + "\n}\n", encoding="utf-8")
print(len(lines), "answers")
