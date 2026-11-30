import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class TestPtaci(unittest.TestCase):
    def test_samokontrola_hooku(self):
        r = subprocess.run([sys.executable, 'doplnky/ptaci/overlay_hook.py'], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("ptaci hook OK", r.stdout)


if __name__ == '__main__':
    unittest.main()
