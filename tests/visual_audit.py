#!/usr/bin/env python3
"""
visual_audit.py - Independent pixel-compare harness for the DJ-VULCAO desktop UI.

Compares a candidate render (image file or rendered URL) against the approved
Mixxx reference screenshot. Region-aware metrics, small-shift diagnosis,
diff heatmap output, JSON report, and a --self-test mode that proves the
harness detects deliberate shifts/crops/edits.

The reference image is never used as a backdrop by the app; this harness only
compares two captures.

Requires: Pillow, numpy. For --url capture: google-chrome on PATH.

Usage:
  python3 visual_audit.py --reference ref.png --candidate cand.png
  python3 visual_audit.py --reference ref.png --url http://localhost:3000
  python3 visual_audit.py --reference ref.png --candidate cand.png --regions regions.mixxx2880.json \
      --diff-out diff.png --report-out report.json
  python3 visual_audit.py --reference ref.png --self-test

Exit code 0 = all compared regions within tolerance; 1 = failures; 2 = usage/IO error.
"""
import argparse
import json
import math
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw


# ---------------- image loading / capture ----------------

def load_rgb(path):
    return np.asarray(Image.open(path).convert("RGB")).astype(np.float32)


def capture_url(url, width, height, scale, out_path, wait_ms=3000):
    chrome = None
    for name in ("google-chrome", "chromium", "chromium-browser"):
        if subprocess.run(["which", name], capture_output=True).returncode == 0:
            chrome = name
            break
    if not chrome:
        raise RuntimeError("no chrome/chromium binary found for URL capture")
    cmd = [
        chrome, "--headless=new", "--disable-gpu", "--no-sandbox",
        f"--window-size={width},{height}",
        f"--force-device-scale-factor={scale}",
        f"--virtual-time-budget={wait_ms}",
        f"--screenshot={out_path}",
        "--hide-scrollbars",
        url,
    ]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if r.returncode != 0 or not os.path.exists(out_path):
        raise RuntimeError(f"chrome capture failed: {r.stderr.strip()[:500]}")
    return out_path


# ---------------- metrics ----------------

def ssim_map(a, b, win=7):
    """Uniform-window SSIM map between two HxW float arrays (single channel)."""
    a = a.astype(np.float64, copy=False)
    b = b.astype(np.float64, copy=False)
    C1, C2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2

    def integ(x):
        return np.pad(x, ((1, 0), (1, 0)), mode="constant").cumsum(0).cumsum(1)

    def boxsum(ii, h, w):
        # sums over win x win boxes, valid region
        return ii[win:, win:] - ii[:-win, win:] - ii[win:, :-win] + ii[:-win, :-win]

    h, w = a.shape
    if h < win or w < win:
        return np.array([[1.0]])
    n = float(win * win)
    ia, ib = integ(a), integ(b)
    sa, sb = boxsum(ia, h, w), boxsum(ib, h, w)
    mu_a, mu_b = sa / n, sb / n
    iaa, ibb, iab = integ(a * a), integ(b * b), integ(a * b)
    var_a = np.maximum(0, boxsum(iaa, h, w) / n - mu_a ** 2)
    var_b = np.maximum(0, boxsum(ibb, h, w) / n - mu_b ** 2)
    cov = boxsum(iab, h, w) / n - mu_a * mu_b
    bound = np.sqrt(var_a * var_b)
    cov = np.clip(cov, -bound, bound)
    num = (2 * mu_a * mu_b + C1) * (2 * cov + C2)
    den = (mu_a ** 2 + mu_b ** 2 + C1) * (var_a + var_b + C2)
    return num / np.maximum(den, 1e-12)


def metrics_for(ref, cand, diff_thresh=12):
    """ref, cand: HxWx3 float32, same shape. Returns metric dict."""
    d = np.abs(ref - cand)
    dmax = d.max(axis=2)
    mae = float(d.mean())
    rmse = float(np.sqrt((d ** 2).mean()))
    psnr = 99.0 if rmse == 0 else 20 * math.log10(255.0 / rmse)
    mismatch_pct = float((dmax > diff_thresh).mean() * 100.0)
    ssim_ch = [ssim_map(ref[:, :, c], cand[:, :, c]) for c in range(3)]
    ssim = float(np.mean([m.mean() for m in ssim_ch]))
    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "psnr_db": round(psnr, 2),
        "mismatch_pct": round(mismatch_pct, 4),
        "ssim": round(float(np.clip(ssim,-1,1)), 5),
        "max_channel_delta": int(d.max()),
    }


def best_shift(ref, cand, max_shift=6):
    """Search dx,dy in [-max_shift, max_shift]; return (dx, dy, mae) of best overlap.
    Positive dx means candidate content moved right relative to reference."""
    H, W = ref.shape[:2]
    best = (0, 0, float("inf"))
    for dy in range(-max_shift, max_shift + 1):
        for dx in range(-max_shift, max_shift + 1):
            y0r, y1r = max(0, dy), min(H, H + dy)
            x0r, x1r = max(0, dx), min(W, W + dx)
            y0c, y1c = max(0, -dy), min(H, H - dy)
            x0c, x1c = max(0, -dx), min(W, W - dx)
            if y1r <= y0r or x1r <= x0r:
                continue
            mae = float(np.abs(ref[y0r:y1r, x0r:x1r] - cand[y0c:y1c, x0c:x1c]).mean())
            if mae < best[2]:
                best = (dx, dy, mae)
    return best


# ---------------- diff visualization ----------------

def diff_heatmap(ref, cand, regions=None, out_path="diff.png"):
    d = np.abs(ref - cand).max(axis=2)
    amp = np.clip(d * 4.0, 0, 255).astype(np.uint8)  # 4x amplification
    heat = np.zeros((*d.shape, 3), dtype=np.uint8)
    heat[:, :, 0] = amp                       # red channel = difference
    heat[:, :, 1] = np.clip(255 - amp, 0, 255) // 4
    base = (np.asarray(ref).astype(np.uint8) * 0.35).astype(np.uint8)
    out = np.clip(base.astype(np.int16) + heat.astype(np.int16), 0, 255).astype(np.uint8)
    im = Image.fromarray(out)
    if regions:
        dr = ImageDraw.Draw(im)
        for name, (x, y, w, h) in regions.items():
            dr.rectangle([x, y, x + w, y + h], outline=(0, 200, 255), width=3)
            dr.text((x + 6, y + 6), name, fill=(0, 200, 255))
    im.save(out_path)
    return out_path


# ---------------- compare pipeline ----------------

def compare(ref, cand, region_map, diff_thresh, mae_tol, mismatch_tol, shift_probe):
    """Returns (report_dict, passed_bool)."""
    if ref.shape != cand.shape:
        return {
            "passed": False,
            "resolution_ok": False,
            "reference_shape": list(ref.shape),
            "candidate_shape": list(cand.shape),
            "error": "resolution mismatch: candidate must be captured at exactly the reference size",
        }, False

    global_m = metrics_for(ref, cand, diff_thresh)
    report = {
        "passed": None,
        "resolution_ok": True,
        "shape": list(ref.shape),
        "diff_threshold": diff_thresh,
        "tolerances": {"mae": mae_tol, "mismatch_pct": mismatch_tol},
        "global": global_m,
        "regions": {},
    }

    failures = []
    for name, (x, y, w, h) in region_map.items():
        r = ref[y:y + h, x:x + w]
        c = cand[y:y + h, x:x + w]
        m = metrics_for(r, c, diff_thresh)
        ok = m["mae"] <= mae_tol and m["mismatch_pct"] <= mismatch_tol
        report["regions"][name] = {"box": [x, y, w, h], "ok": ok, **m}
        if not ok:
            failures.append(name)

    if shift_probe:
        sdx, sdy, mae = best_shift(ref, cand)
        dx, dy = -sdx, -sdy  # convert to candidate displacement vs reference
        report["best_shift"] = {"dx": dx, "dy": dy, "mae_at_best": round(mae, 4),
                                "note": "positive dx/dy = candidate content displaced right/down vs reference"}
        if (dx or dy) and mae < global_m["mae"] * 0.5:
            report["shift_diagnosis"] = (
                f"candidate appears displaced by ({dx},{dy}) px; global MAE drops "
                f"from {global_m['mae']:.3f} to {mae:.3f} at that offset")

    report["passed"] = not failures
    report["failed_regions"] = failures
    return report, not failures


# ---------------- self test ----------------

def self_test(ref_path, region_map, workdir):
    """Prove the harness catches deliberate manipulations of the reference."""
    ref = load_rgb(ref_path)
    H, W = ref.shape[:2]
    results = []

    def run(name, cand, expect_pass, extra=None):
        rep, passed = compare(ref, cand, region_map, diff_thresh=12,
                              mae_tol=1.0, mismatch_tol=0.5, shift_probe=True)
        ok = (passed == expect_pass)
        line = {
            "case": name,
            "expected_pass": expect_pass,
            "harness_passed_candidate": passed,
            "self_test_ok": ok,
            "global_mae": rep["global"]["mae"],
            "global_mismatch_pct": rep["global"]["mismatch_pct"],
        }
        if "best_shift" in rep:
            line["best_shift"] = rep["best_shift"]
        if "shift_diagnosis" in rep:
            line["shift_diagnosis"] = rep["shift_diagnosis"]
        if extra:
            line.update(extra)
        results.append((ok, line))
        return rep

    # 1. identical -> must pass
    run("identical_copy", ref.copy(), True)

    # 2. 3px right shift -> must fail, and shift probe must find dx=3
    shifted = np.zeros_like(ref)
    shifted[:, 3:] = ref[:, :-3]
    rep = run("shift_right_3px", shifted, False)
    found = rep["best_shift"]["dx"] == 3 and rep["best_shift"]["dy"] == 0
    results[-1][1]["shift_probe_found_3px"] = found
    results[-1] = (results[-1][0] and found, results[-1][1])

    # 3. 2px crop (resolution mismatch) -> must fail on resolution check
    rep, passed = compare(ref, ref[2:, 2:], region_map, 12, 1.0, 0.5, False)
    ok = (not passed) and (rep.get("resolution_ok") is False)
    results.append((ok, {"case": "crop_2px_resolution_mismatch", "expected_pass": False,
                         "harness_passed_candidate": passed, "self_test_ok": ok}))

    # 4. localized edit: recolor a 120x60 block inside the mixer -> must fail,
    #    and the mixer region must be among failures
    edited = ref.copy()
    edited[500:560, 900:1020] = (255, 0, 0)
    rep = run("red_block_in_mixer", edited, False)
    mixer_flagged = any("mixer" in r for r in rep["failed_regions"])
    results[-1][1]["mixer_region_flagged"] = mixer_flagged
    results[-1] = (results[-1][0] and mixer_flagged, results[-1][1])

    # 5. uniform +2% brightness -> borderline; must still pass within default tol
    bright = np.clip(ref * 1.02, 0, 255)
    run("brightness_plus_2pct", bright, True)

    # 6. strong noise -> must fail
    rng = np.random.default_rng(7)
    noisy = np.clip(ref + rng.normal(0, 18, ref.shape), 0, 255)
    run("gaussian_noise_sigma18", noisy, False)

    all_ok = all(r[0] for r in results)
    out = {"self_test_passed": all_ok, "cases": [r[1] for r in results]}
    path = os.path.join(workdir, "selftest_report.json")
    with open(path, "w") as f:
        json.dump(out, f, indent=2)
    return out, path


# ---------------- main ----------------

def main():
    ap = argparse.ArgumentParser(description="DJ-VULCAO visual audit harness")
    ap.add_argument("--reference", required=True)
    ap.add_argument("--candidate")
    ap.add_argument("--url")
    ap.add_argument("--regions", default=None,
                    help="JSON region map; defaults to regions.mixxx2880.json next to this script")
    ap.add_argument("--diff-out", default=None)
    ap.add_argument("--report-out", default=None)
    ap.add_argument("--diff-threshold", type=int, default=12,
                    help="per-channel delta counted as a mismatched pixel")
    ap.add_argument("--mae-tol", type=float, default=1.0, help="per-region mean abs error tolerance (0-255)")
    ap.add_argument("--mismatch-tol", type=float, default=0.5, help="per-region mismatched pixel %% tolerance")
    ap.add_argument("--no-shift-probe", action="store_true")
    ap.add_argument("--capture-wait-ms", type=int, default=3000)
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()

    regions_path = args.regions or os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                                "regions.mixxx2880.json")
    with open(regions_path) as f:
        region_doc = json.load(f)
    region_map = region_doc["regions"]
    canvas = region_doc.get("canvas", {})

    if args.self_test:
        out, path = self_test(args.reference, region_map, os.path.dirname(os.path.abspath(args.report_out or ".")))
        print(json.dumps(out, indent=2))
        print(f"\nself-test report written: {path}")
        sys.exit(0 if out["self_test_passed"] else 1)

    if not args.candidate and not args.url:
        ap.error("one of --candidate or --url is required (unless --self-test)")

    ref = load_rgb(args.reference)

    if args.url:
        w = canvas.get("logical_width", 1440)
        h = canvas.get("logical_height", 900)
        s = canvas.get("scale", 2)
        tmp = os.path.join(tempfile.gettempdir(), "visual_audit_capture.png")
        capture_url(args.url, w, h, s, tmp, args.capture_wait_ms)
        cand = load_rgb(tmp)
    else:
        cand = load_rgb(args.candidate)

    report, passed = compare(ref, cand, region_map, args.diff_threshold,
                             args.mae_tol, args.mismatch_tol, not args.no_shift_probe)

    if report.get("resolution_ok"):
        diff_path = args.diff_out or "visual_audit_diff.png"
        diff_heatmap(ref, cand, region_map, diff_path)
        report["diff_image"] = os.path.abspath(diff_path)

    report_path = args.report_out or "visual_audit_report.json"
    with open(report_path, "w") as f:
        json.dump(report, f, indent=2)
    report["report_file"] = os.path.abspath(report_path)

    print(json.dumps(report, indent=2))
    print(f"\nVERDICT: {'PASS' if passed else 'FAIL'}  (report: {report_path})")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
