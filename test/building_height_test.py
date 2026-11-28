import unittest

from building_height import apartment_sample, estimate_apartment_height, fit_apartment_heights


class BuildingHeightTest(unittest.TestCase):
    def test_tagged_and_protected_buildings_are_never_targets(self):
        ring = [(2000, 2000), (2020, 2000), (2020, 2020), (2000, 2020)]
        core = (-100, 100, -100, 100)
        tags = {'building': 'apartments'}

        self.assertEqual(apartment_sample(tags, 200, ring, core), (1, None))
        self.assertEqual(apartment_sample({**tags, 'height': '15 m'}, 200, ring, core), (1, 15))
        self.assertEqual(apartment_sample({**tags, 'building:levels': '3'}, 200, ring, core), (1, 9.9))
        self.assertIsNone(apartment_sample({**tags, 'height': '50 ft'}, 200, ring, core))
        self.assertIsNone(apartment_sample({**tags, 'roof:height': '3'}, 200, ring, core))
        self.assertIsNone(apartment_sample({**tags, 'historic': 'yes'}, 200, ring, core))
        self.assertIsNone(apartment_sample(tags, 200, [(0, 0), *ring], core))
        self.assertIsNone(apartment_sample({'building': 'yes'}, 200, ring, core))

    def test_size_prior_requires_citywide_and_neighborhood_support(self):
        references = [((tile, 0), 2, 21.9) for tile in range(5) for _ in range(10)]
        model = fit_apartment_heights(references)
        self.assertEqual(estimate_apartment_height(model, (1, 0), 2, 8.6), 21.9)
        self.assertEqual(estimate_apartment_height(model, (1, 0), 2, 3), 21)
        self.assertEqual(estimate_apartment_height(model, (1, 0), 1, 8.6), 8.6)
        self.assertEqual(estimate_apartment_height(model, (5, 0), 2, 8.6), 8.6)
        sparse = fit_apartment_heights(references[:30])
        self.assertEqual(estimate_apartment_height(sparse, (1, 0), 2, 8.6), 8.6)
