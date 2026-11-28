# /// script
# requires-python = ">=3.11"
# dependencies = ["osmium>=4.3", "pillow>=11", "rasterio>=1.4", "scipy>=1.15", "shapely>=2.1"]
# ///
from importlib import import_module
from pathlib import Path
import sys
import unittest

import numpy as np
from PIL import Image
from shapely import STRtree, box

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
canopy = import_module('import-urban-canopy')


class UrbanCanopyTest(unittest.TestCase):
    def test_clearance_profile_contains_alpha_tested_card(self):
        atlas = Image.open(ROOT/'public/textures/street-tree-atlas.webp').convert('RGBA')
        alpha = np.asarray(atlas)[...,3][:,560:] >= .48*255
        for height,reach in canopy.MATURE_CARD_PROFILE:
            _, xs = np.nonzero(alpha[384-int(height*384)-2:])
            self.assertLess((np.abs(xs+.5-104).max()+1)/208, reach)

    def test_mapped_stem_uses_the_source_position_and_needs_height_support(self):
        height = np.zeros((64,64),dtype=np.uint8)
        height[19:26,19:26] = 13
        rows = canopy.crowns(height,[(1027,2029),(1047,2047)],1000,2000,96)
        mapped = rows[rows[:,4] == 1]
        self.assertEqual(mapped[:,:2].tolist(), [[27,29]])
        self.assertGreaterEqual(mapped[0,2], canopy.MATURE_HEIGHT)

    def test_fit_separates_crown_and_trunk_clearance(self):
        size, step = 96, 48
        def rectangle(x,z):
            return [[2*x,2*z],[2*x+14,2*z],[2*x+14,2*z+14],[2*x,2*z+14]]

        raw = {
            'roads': [[6,0,'Test street',0,[[0,0],[190,0]],[],0,10]],
            'buildings': [[6,0,rectangle(x,45),None,0,1] for x in (5,25,40)],
            'parks': [], 'water': [],
            'height': canopy.base64.b64encode(bytes(18)),
        }

        def fit(x,z,h=14, *, rise=False):
            geometry = canopy.scenery(raw,0,0,size)
            grade = np.array([0,0,0,600,600,600,1200,1200,1200]) if rise else geometry.terrain
            legacy, added = canopy.fit(np.array([[x,z,h,20,0]]),0,0,size,[geometry],STRtree([]),
                                       None,None,grade,step,box(-40,-40,-30,-30))
            return bool(len(legacy)), bool(len(added))

        self.assertEqual(fit(32,6), (False, True))  # At 14 m the wide foliage clears the road.
        self.assertEqual(fit(32,6,8), (False, False))
        self.assertEqual(fit(32,6,rise=True), (False, False))
        self.assertEqual(fit(32,2), (False, False))  # The stem would be in the road.
        self.assertEqual(fit(32,4), (False, False))  # Verge or sidewalk clearance.
        self.assertEqual(fit(32,9), (True, False))

        raw['realm'] = {'parking': [[128,40,0,-1,1]]}
        self.assertEqual(fit(32,6), (False, True))   # Raised foliage can overhang a stall.
        self.assertEqual(fit(32,8), (False, False))
        raw['realm'] = {'planting': [[32,9,1]]}
        self.assertEqual(fit(32,9), (False, True))
        raw['treeRows'] = [[32,9]]
        self.assertEqual(fit(32,9), (False, False))
        raw.pop('treeRows')
        raw['street'] = [['signal',30,5,0]]
        self.assertEqual(fit(32,9), (False, False))
        raw.pop('street')
        raw['tramTracks'] = [[True,[[0,300],[7500,300]]]]
        self.assertEqual(fit(32,6), (False, False))


if __name__ == '__main__':
    unittest.main()
