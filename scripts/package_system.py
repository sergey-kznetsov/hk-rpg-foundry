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
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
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
    if not args.check:
        target.parent.mkdir(exist_ok=True)
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as z:
            for name, data in payload.items():
                info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                info.external_attr = 0o100644 << 16
                z.writestr(info, data)
        target.write_bytes(buffer.getvalue())
    with zipfile.ZipFile(target) as z:
        assert z.testzip() is None, "corrupt ZIP"
        assert sorted(z.namelist()) == names, "package file list differs from repository"
        for name, data in payload.items():
            assert z.read(name) == data, f"outdated package file: {name}"
    print(f"Verified {target.relative_to(ROOT)}: {len(names)} files, {target.stat().st_size} bytes")

if __name__ == "__main__":
    main()
