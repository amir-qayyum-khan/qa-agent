"""Convert the first sheet of an .xlsx file to CSV (values only, formulas resolved to their cached values).

Usage: python xlsx2csv.py <in.xlsx> <out.csv>
Input:  path to an .xlsx workbook
Output: CSV file with one row per sheet row; prints the row count
"""
import csv
import sys

from openpyxl import load_workbook


def convert(src: str, dst: str) -> int:
    """Write the first sheet of src to dst as CSV and return the number of rows written."""
    sheet = load_workbook(src, read_only=True, data_only=True).worksheets[0]
    rows = [["" if v is None else v for v in row] for row in sheet.iter_rows(values_only=True)]
    with open(dst, "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows(rows)
    with open(dst, newline="", encoding="utf-8") as f:
        written = sum(1 for _ in csv.reader(f))
    # Self-check: a cell with an embedded newline must not split a row.
    assert written == len(rows), f"wrote {written} rows, read {len(rows)}"
    return written


if __name__ == "__main__":
    print(f"{convert(sys.argv[1], sys.argv[2])} rows")
