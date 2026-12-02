#!/usr/bin/env python3
"""Build/check the versioned raw-GitHub Foundry package (MP-03).
Run from the repository root: python scripts/package_system.py [--check]
Commit system.json and dist/hk-rpg-VERSION.zip together.
"""
import argparse
import io
import json
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def numeric_version(value):
    parts = value.split(".")
    if len(parts) != 3 or not all(p.isascii() and p.isdigit() for p in parts):
        raise ValueError(f"Expected numeric major.minor.patch: {value}")
    return tuple(map(int, parts))


def package_bytes(payload):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for name, data in payload.items():
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    return buffer.getvalue()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--previous-version", help="Allow local build only for a missing ZIP on an explicit version increase")
    parser.add_argument("--candidate", type=Path, help="Build or check a local installation ZIP without changing system.json")
    parser.add_argument("--candidate-version", help="Numeric version for the offline candidate manifest")
    args = parser.parse_args()
    if args.previous_version is not None and not args.check:
        parser.error("--previous-version requires --check")
    if bool(args.candidate) != bool(args.candidate_version) or (args.candidate and args.previous_version):
        parser.error("--candidate and --candidate-version must be given together, without --previous-version")
    manifest = json.loads((ROOT / "system.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    target = ROOT / "dist" / f"hk-rpg-{version}.zip"
    expected_url = "https://raw.githubusercontent.com/sergey-kznetsov/hk-rpg-foundry/main/" + target.relative_to(ROOT).as_posix()
    assert manifest["download"] == expected_url, "download URL does not match package version"
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    roots = {"module", "styles", "templates", "lang", "data", "assets", "packs"}
    names = sorted(p for p in tracked if p in {"system.json", "template.json", "LICENSE"} or p.split("/")[0] in roots)
    required = {"system.json", "template.json", "LICENSE", *manifest.get("esmodules", []), *manifest.get("styles", []), *(x["path"] for x in manifest.get("languages", []))}
    assert required <= set(names), "missing required package files"
    payload = {name: (ROOT / name).read_bytes() for name in names}
    if args.candidate:
        if numeric_version(args.candidate_version) <= numeric_version(version):
            parser.error("candidate version must be newer than the published manifest")
        target = args.candidate.resolve()
        if target.name != f"hk-rpg-{args.candidate_version}.zip" or ROOT in target.parents:
            parser.error("the candidate must be a versioned ZIP outside the repository")
        offline_manifest = dict(manifest, version=args.candidate_version)
        offline_manifest.pop("manifest", None)
        offline_manifest.pop("download", None)
        offline_manifest["description"] = "Фарлум для Foundry VTT 13/14. Локальный кандидат для установки из ZIP."
        payload["system.json"] = (json.dumps(offline_manifest, ensure_ascii=False, indent=2) + "\n").encode()
        if not args.check:
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as file:
                file.write(package_bytes(payload))

    new_missing_zip = False
    if args.check and args.previous_version is not None:
        new_missing_zip = (
            numeric_version(version) > numeric_version(args.previous_version)
            and not target.exists()
        )
    if new_missing_zip:
        print("New version: building missing ZIP in this checkout for regression verification only")
    if not args.candidate and (not args.check or new_missing_zip):
        target.parent.mkdir(exist_ok=True)
        target.write_bytes(package_bytes(payload))
    with zipfile.ZipFile(target) as z:
        assert z.testzip() is None, "corrupt ZIP"
        assert sorted(z.namelist()) == names, "package file list differs from repository"
        for name, data in payload.items():
            assert z.read(name) == data, f"outdated package file: {name}"
    label = target if args.candidate else target.relative_to(ROOT)
    print(f"Verified {label}: {len(names)} files, {target.stat().st_size} bytes")

if __name__ == "__main__":
    main()
