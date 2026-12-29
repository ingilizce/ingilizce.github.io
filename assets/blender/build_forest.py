"""Builds the animals, the plants and the island: assets/blender/<name>.blend and public/models/<name>.glb.

    blender -b --factory-startup --python-exit-code 1 --python assets/blender/build_forest.py [-- rabbit ...]

Without names it builds everything. Blender space: metres, Z up, front towards -Y; the export
turns that into Y up, front +Z.
"""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from kit import *
from animals import ANIMALS
from plants import RNG, build_plants
from island import build_island

MODELS = {**ANIMALS, "plants": build_plants, "forest": build_island}
names = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
START = RNG.bit_generator.state
for model in names or MODELS:
    RNG.bit_generator.state = START  # the same result whether models are built together or alone
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MODELS[model]()
    save(model)
