"""Recompute comparisons from the public rounded tables or recheck a full private rerun."""
import argparse
import csv
import json
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent


def read(name):
    with (HERE / name).open(encoding="utf8", newline="") as src:
        return list(csv.DictReader(src))


def check(folder=None):
    totals = 0
    for trial, variant, control in [("original","block","conditional"),("matched","matched4","block")]:
        data = read(trial+".csv")
        if [r["drive"] for r in data] != ["14-59","15-04","15-10","15-19","15-24","12-24","12-56"]:
            raise AssertionError("unexpected sequence list")
        x = [{k:float(v) for k,v in d.items() if k!="drive"} for d in data]
        changes = []
        for row in x:
            g = abs(row[variant]-row["real"])-abs(row[control]-row["real"])
            if abs(g-row["change"]) > .00021:
                raise AssertionError("contrast inconsistent with rounded effects")
            changes.append(row["change"])
        arms = ["real","conditional","block","within"] + (["global"] if trial=="original" else ["matched2","matched4"])
        for key in arms[1:]:
            print(trial, key, "median absolute gap", round(median(abs(r[key]-r["real"]) for r in x),4))
        print("median paired change", median(changes), "smaller gap", sum(c<0 for c in changes),
              "upper endpoint < 0",sum(r["hi"]<0 for r in x))
        if folder is None:
            continue
        full = json.loads((folder / trial / "results.json").read_text(encoding="utf8"))
        if full["rejected"] or len(full["windows"])!=7:
            raise AssertionError("incomplete study")
        for row, source, name in zip(x, full["windows"], data, strict=True):
            if source["sequence"][-5:] != name["drive"]:
                raise AssertionError("order")
            rename = {"within": "spatial_shuffle" if trial=="original" else "matched4_spatial",
                      "global":"global_shuffle"}
            con = "abs_gap_change" if trial=="original" else "matched_change"
            lookup = {k:source[rename.get(k,k)]["delta"] for k in arms}
            lookup["change"] = source["contrasts"][con]
            lookup["lo"],lookup["hi"] = source["contrasts"][con+"_interval"]
            lookup["median_speed"] = source["median_speed"]
            if trial=="original":
                for prefix, stats in [("real_",source["real"]["metrics"]),("",source["block"]["means"]),
                                      ("within_",source["spatial_shuffle"]["means"])]:
                    for label in ["near","far","lag"]:
                        lookup[prefix+label] = stats[("lag1" if label=="lag" else label)+"_conditional"]
                lookup.update(tail=source["real"]["metrics"]["tail_rate"],
                              sim_tail=source["block"]["means"]["tail_rate"],borrow=source["block"]["means"]["fallback"])
            for key, value in row.items():
                if abs(lookup[key]-value) > (.0051 if key=="median_speed" else .000051):
                    raise AssertionError((name["drive"],key,lookup[key],value))
            totals += source["sampled"]
        for summary in read("dependence.csv"):
            if summary["study"] != trial:
                continue
            arm = summary["source"]
            for k in ("near","far","lag","near_corr","far_corr","lag_corr","tail_rate"):
                metric = {"near":"near_conditional","far":"far_conditional","lag":"lag1_conditional",
                          "lag_corr":"lag1_corr"}.get(k,k)
                vals = [w[arm]["metrics" if arm=="real" else "means"][metric] for w in full["windows"]]
                if abs(median(vals)-float(summary[k])) > .000051:
                    raise AssertionError((trial,arm,k))
    if folder and totals != 4300800:
        raise AssertionError("sample count mismatch")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rerun", type=Path, help="parent of original/ and matched/ with p0.py outputs")
    check(parser.parse_args().rerun)
