import unittest
from app import build_preset, solve_model

E_STEEL = 200_000_000.0
A = 0.02
I = 0.00008

class StructuralBenchmarks(unittest.TestCase):
    def test_simply_supported_beam_with_center_point_load(self):
        model = build_preset({
            "kind": "beam", "L": 6, "support": "simple",
            "P": 12, "a": 3, "w": 0, "E": E_STEEL, "A": A, "I": I
        })
        result = solve_model(model)
        self.assertAlmostEqual(result["reactions"][0]["Fy"], 6.0, places=7)
        self.assertAlmostEqual(result["reactions"][1]["Fy"], 6.0, places=7)
        self.assertAlmostEqual(result["elements"][0]["max_abs_V"], 6.0, places=7)
        self.assertAlmostEqual(result["elements"][0]["max_abs_M"], 18.0, places=6)
        self.assertAlmostEqual(result["elements"][0]["max_abs_transverse_deflection"], 0.003375, places=7)

    def test_cantilever_column_axial_and_lateral_load(self):
        model = build_preset({
            "kind": "column", "H": 3, "P": 20, "Hload": 5,
            "E": E_STEEL, "A": A, "I": I
        })
        result = solve_model(model)
        reaction = result["reactions"][0]
        self.assertAlmostEqual(reaction["Fy"], 20.0, places=7)
        self.assertAlmostEqual(reaction["Fx"], -5.0, places=7)
        self.assertAlmostEqual(reaction["Mz"], 15.0, places=7)
        self.assertAlmostEqual(result["elements"][0]["max_abs_N"], 20.0, places=7)
        self.assertAlmostEqual(result["elements"][0]["max_abs_V"], 5.0, places=7)

    def test_one_bay_frame_equilibrium(self):
        model = build_preset({
            "kind": "frame", "L": 6, "H1": 3, "H2": 3,
            "support1": "fixed", "support2": "fixed", "w": 10, "Q": 20,
            "E": E_STEEL, "A": A, "I": I
        })
        result = solve_model(model)
        self.assertEqual(len(result["elements"]), 3)
        self.assertAlmostEqual(sum(r["Fx"] for r in result["reactions"]), -20.0, places=6)
        self.assertAlmostEqual(sum(r["Fy"] for r in result["reactions"]), 60.0, places=6)
        # External loads and support reactions also balance moments about the origin.
        moments = sum(r["Mz"] + (0 if r["node"] == 1 else 6) * r["Fy"]
                      - (0 if r["node"] == 1 else 0) * r["Fx"]
                      for r in result["reactions"])
        self.assertAlmostEqual(moments, 240.0, places=6)

if __name__ == "__main__":
    unittest.main()
