import unittest
import pandas as pd

from quant import make_expanding_folds, purged_chronological_split


class PurgedWalkForwardTests(unittest.TestCase):
    def test_final_holdout_training_labels_mature_before_first_test_date(self):
        dates = pd.bdate_range("2025-01-01", periods=160).strftime("%Y-%m-%d").tolist()
        frame = pd.DataFrame([{"date": date, "ticker": ticker} for date in dates for ticker in ["TCS", "INFY"]])
        train, test, train_end, test_start, max_label_end, _ = purged_chronological_split(frame, 20, 0.70)
        self.assertLess(max_label_end, test_start)
        self.assertEqual(train["date"].max(), train_end)
        self.assertEqual(test["date"].min(), test_start)
        self.assertEqual(dates.index(test_start) - dates.index(train_end), 21)

    def test_small_dataset_fails_closed(self):
        dates = pd.bdate_range("2025-01-01", periods=21).strftime("%Y-%m-%d").tolist()
        frame = pd.DataFrame([{"date": date} for date in dates])
        with self.assertRaises(RuntimeError):
            purged_chronological_split(frame, 20, 0.70)

    def test_unsorted_rows_still_split_by_unique_date(self):
        dates = pd.bdate_range("2025-01-01", periods=120).strftime("%Y-%m-%d").tolist()
        frame = pd.DataFrame([{"date": date} for date in reversed(dates)])
        train, test, _, test_start, max_label_end, _ = purged_chronological_split(frame, 20, 0.70)
        self.assertLess(max_label_end, test_start)
        self.assertTrue((train["date"] < test_start).all())
        self.assertTrue((test["date"] >= test_start).all())

    def test_expanding_folds_have_strict_label_maturity_and_non_overlapping_test_dates(self):
        dates = pd.bdate_range("2025-01-01", periods=400).strftime("%Y-%m-%d").tolist()
        frame = pd.DataFrame([{"date": date, "ticker": ticker} for date in dates for ticker in ["TCS", "INFY"]])
        dev_count = int(len(dates) * 0.70)
        safe_development_dates = dates[:dev_count - 20]
        folds = make_expanding_folds(frame, safe_development_dates, purge_sessions=20, n_folds=4)
        self.assertEqual(len(folds), 4)
        previous_end = None
        for fold in folds:
            self.assertLess(fold["max_train_label_end_date"], fold["test_start_date"])
            self.assertLess(fold["train_end_date"], fold["test_start_date"])
            fold_test_end_index = dates.index(fold["test_end_date"])
            self.assertLess(dates[fold_test_end_index + 20], dates[dev_count])
            if previous_end:
                self.assertGreater(fold["test_start_date"], previous_end)
            previous_end = fold["test_end_date"]
        self.assertGreater(len(folds[-1]["train"]), len(folds[0]["train"]))


if __name__ == "__main__":
    unittest.main()
