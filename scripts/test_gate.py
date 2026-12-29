import unittest

from gate import passed, problems


class Gate(unittest.TestCase):
    def test_green_only_when_every_part_ran_enough(self):
        self.assertEqual(problems({"web": 2, "safety": 1}, ["web\t3", "safety\t1"]), [])

    def test_each_way_of_doing_nothing_fails(self):
        for minimums, lines in [
            ({}, []),  # nothing asked
            ({"web": 2}, []),  # the part was skipped
            ({"web": 2}, ["web\t0"]),  # it matched no test
            ({"web": 2}, ["web\t1"]),  # tests are gone
            ({"web": 0}, ["web\t0"]),  # a minimum of nothing
            ({"web": 1}, ["web\t1", "new\t5"]),  # a part nobody set a minimum for
            ({"web": 1}, ["web\t1", "web\t1"]),
        ]:
            self.assertTrue(problems(minimums, lines), (minimums, lines))

    def test_ignored_tests_do_not_count(self):
        self.assertEqual(passed("test result: ok. 3 passed; 0 failed; 2 ignored\ntest result: ok. 1 passed; 0 failed\n"), 4)


if __name__ == "__main__":
    unittest.main()
