"""Re-export shared 3DNS pipeline UI from core pipeline.ui."""
import os
import sys

_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "..", ".."))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from pipeline.ui.console import *  # noqa: F401, F403, E402
