import unittest

from shapely import Polygon, box
from shapely.ops import unary_union

from building_massing import interval, shell_faces


class BuildingMassingTest(unittest.TestCase):
    def test_tagged_top_and_floor_are_measured_from_the_same_datum(self):
        self.assertEqual(interval({'height': '21 m', 'min_height': '6.2'}, part=True), (6.2, 21))
        self.assertEqual(interval({'building:levels': '4', 'building:min_level': '2'}, part=True), (6, 12.9))
        self.assertIsNone(interval({'building:levels': '2', 'min_height': '17'}, part=True))
        self.assertIsNone(interval({}, part=True))

    def test_exposed_faces_keep_the_courtyard_and_cancel_internal_faces(self):
        courtyard = box(2, 2, 4, 4)
        core = box(0, 0, 8, 8).difference(courtyard)
        wing = box(8, 0, 16, 8)
        upstairs = box(12, 2, 20, 6)
        walls, plates = shell_faces([(0, 9, core), (0, 6, wing), (6, 12, upstairs)])

        shared_wall = [span for a, b, *span in walls if a[0] == b[0] == 32]
        self.assertEqual(shared_wall, [[6, 9]])
        self.assertEqual(len({(*a,*b,low,high) for a,b,low,high in walls}), len(walls))

        def plate(top, underside=False):
            return unary_union([Polygon(shape[0], shape[1:]) for level, down, shapes in plates
                                if level == top and down == underside for shape in shapes])

        self.assertEqual(plate(9).area / 16, core.area)
        self.assertEqual(plate(9).intersection(box(8, 8, 16, 16)).area, 0)
        self.assertEqual(plate(6).area / 16, wing.difference(upstairs).area)
        self.assertEqual(plate(6, True).area / 16, upstairs.difference(wing).area)
        self.assertEqual(plate(12).area / 16, upstairs.area)
