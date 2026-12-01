#!/usr/bin/env python3
"""Offline, fail-closed Foundry User Data backup, verification and isolated restore.

This copies the *entire specified User Data directory*, not just HKRPG settings.
Foundry must be completely stopped; --confirm-stopped is a human assertion, not detection.
No writes to an existing destination, and no files are removed by this program.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import tempfile
import zipfile

FORMAT = "hkrpg-foundry-userdata-backup-v1"
MANIFEST = "manifest.json"
PREFIX = "payload/"
CHUNK = 1024 * 1024
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")


class BackupError(Exception):
    pass


def require_absolute(path, label):
    value = Path(path).expanduser()
    if not value.is_absolute():
        raise BackupError(f"{label}: absolute path required")
    return value


def safe_relative(value):
    if not isinstance(value, str) or not value or "\\" in value or "\x00" in value:
        raise BackupError("unsafe archive path")
    parts = PurePosixPath(value).parts
    if not parts or any(part in ("", ".", "..") for part in value.split("/")) or parts[0] == "/":
        raise BackupError("unsafe archive path")
    if PurePosixPath(value).as_posix() != value or value.startswith("/"):
        raise BackupError("noncanonical archive path")
    return value


def is_nested(target, root):
    return target == root or root in target.parents


def assert_user_data(root):
    if root.is_symlink() or not root.is_dir():
        raise BackupError("source User Data folder must be a real directory")
    worlds = root / "Data" / "worlds"
    if worlds.is_symlink() or not worlds.is_dir() or not any(p.is_dir() and not p.is_symlink() for p in worlds.iterdir()):
        raise BackupError("expected a full Foundry User Data directory with Data/worlds/<world>")


def scan_source(root):
    files, dirs = [], []
    for here, dirnames, filenames in os.walk(root, followlinks=False):
        here_path = Path(here)
        for name in sorted(dirnames + filenames):
            child = here_path / name
            mode = child.lstat().st_mode
            if not (stat.S_ISDIR(mode) or stat.S_ISREG(mode)) or stat.S_ISLNK(mode):
                raise BackupError(f"unsafe link or special file in User Data: {child.relative_to(root)}")
        dirnames.sort()
        for name in dirnames:
            dirs.append((here_path / name).relative_to(root).as_posix())
        for name in sorted(filenames):
            child = here_path / name
            info = child.lstat()
            if not stat.S_ISREG(info.st_mode):
                raise BackupError(f"not a regular file: {child.relative_to(root)}")
            files.append((child.relative_to(root).as_posix(), info.st_size, info.st_mtime_ns))
    return sorted(files), sorted(dirs)


def sha256_file(file):
    digest = hashlib.sha256()
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
    with os.fdopen(os.open(file, flags), "rb") as handle:
        if not stat.S_ISREG(os.fstat(handle.fileno()).st_mode):
            raise BackupError("source changed to a special file")
        while data := handle.read(CHUNK):
            digest.update(data)
    return digest.hexdigest()


def read_manifest(z):
    infos = z.infolist()
    if len(infos) != len({i.filename for i in infos}):
        raise BackupError("duplicate ZIP names")
    if MANIFEST not in z.namelist():
        raise BackupError("manifest missing")
    if z.getinfo(MANIFEST).file_size > 32 * 1024 * 1024:
        raise BackupError("manifest too large")
    try:
        raw = json.loads(z.read(MANIFEST))
    except (ValueError, UnicodeDecodeError, RuntimeError) as exc:
        raise BackupError("manifest unreadable") from exc
    if not isinstance(raw, dict) or raw.get("format") != FORMAT:
        raise BackupError("unknown backup format")
    file_entries, dirs = raw.get("files"), raw.get("directories")
    if not isinstance(file_entries, list) or not isinstance(dirs, list):
        raise BackupError("invalid manifest entries")
    observed, names = set(), set()
    for record in file_entries:
        if not isinstance(record, dict):
            raise BackupError("invalid file entry")
        path = safe_relative(record.get("path"))
        if path in names or not isinstance(record.get("size"), int) or isinstance(record["size"], bool) or record["size"] < 0 or not isinstance(record.get("sha256"), str) or not SHA256_RE.fullmatch(record["sha256"]):
            raise BackupError("invalid or duplicate file manifest entry")
        names.add(path)
        observed.add(PREFIX + path)
    dirs_set = set()
    for directory in dirs:
        directory = safe_relative(directory)
        if directory in dirs_set or directory in names:
            raise BackupError("invalid directory manifest entry")
        dirs_set.add(directory)
    if "Data/worlds" not in dirs_set or not any(p.startswith("Data/worlds/") for p in dirs_set):
        raise BackupError("manifest does not contain Foundry worlds")
    expected = observed | {MANIFEST}
    for info in infos:
        if info.filename not in expected or info.is_dir():
            raise BackupError("unexpected ZIP entry")
        mode = (info.external_attr >> 16) & 0xFFFF
        if stat.S_ISLNK(mode) or (stat.S_IFMT(mode) not in (0, stat.S_IFREG)):
            raise BackupError("unsupported ZIP entry type")
    if set(z.namelist()) != expected:
        raise BackupError("ZIP entries differ from manifest")
    return file_entries, dirs


def verify_archive(archive):
    with zipfile.ZipFile(archive, "r") as z:
        files, dirs = read_manifest(z)
        total = 0
        for record in files:
            name = PREFIX + record["path"]
            info = z.getinfo(name)
            if info.file_size != record["size"]:
                raise BackupError(f"size mismatch: {record['path']}")
            digest = hashlib.sha256()
            with z.open(info, "r") as reader:
                while data := reader.read(CHUNK):
                    digest.update(data)
            if digest.hexdigest() != record["sha256"]:
                raise BackupError(f"SHA-256 mismatch: {record['path']}")
            total += record["size"]
    return len(files), total


def create_backup(source, output):
    source = require_absolute(source, "source")
    output = require_absolute(output, "archive")
    assert_user_data(source)
    root = source.resolve(strict=True)
    out = output.resolve(strict=False)
    if is_nested(out, root):
        raise BackupError("archive must be outside source User Data")
    if out.exists():
        raise BackupError("archive already exists; refusing overwrite")
    if not out.parent.is_dir():
        raise BackupError("archive parent directory does not exist")
    before, dirs = scan_source(root)
    fd, temp_name = tempfile.mkstemp(prefix=".hkrpg-backup-", suffix=".zip", dir=out.parent)
    os.close(fd)
    temporary = Path(temp_name)
    try:
        entries = []
        with zipfile.ZipFile(temporary, "w", allowZip64=True, compression=zipfile.ZIP_STORED) as z:
            for relative, expected_size, expected_mtime in before:
                path = root / relative
                pre = path.lstat()
                if not stat.S_ISREG(pre.st_mode) or (pre.st_size, pre.st_mtime_ns) != (expected_size, expected_mtime):
                    raise BackupError(f"file changed before copy: {relative}")
                digest = hashlib.sha256()
                seen = 0
                flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
                with os.fdopen(os.open(path, flags), "rb") as src, z.open(PREFIX + relative, "w", force_zip64=True) as dst:
                    opened = os.fstat(src.fileno())
                    if not stat.S_ISREG(opened.st_mode) or (opened.st_size, opened.st_mtime_ns) != (expected_size, expected_mtime):
                        raise BackupError(f"source was replaced during copy: {relative}")
                    while data := src.read(CHUNK):
                        dst.write(data)
                        digest.update(data)
                        seen += len(data)
                if seen != expected_size:
                    raise BackupError(f"file changed during copy: {relative}")
                entries.append({"path": relative, "size": seen, "sha256": digest.hexdigest()})
            z.writestr(MANIFEST, json.dumps({"format": FORMAT, "directories": dirs, "files": entries}, ensure_ascii=False, sort_keys=True, separators=(",", ":")))
        after, after_dirs = scan_source(root)
        if (after, after_dirs) != (before, dirs):
            raise BackupError("User Data changed during backup; stop Foundry and retry")
        for entry in entries:
            if sha256_file(root / entry["path"]) != entry["sha256"]:
                raise BackupError(f"source changed during backup: {entry['path']}")
        verify_archive(temporary)
        # Exclusive destination create: another process cannot be silently overwritten.
        try:
            os.link(temporary, out)
        except FileExistsError as exc:
            raise BackupError("archive created concurrently; refusing overwrite") from exc
        return verify_archive(out)
    finally:
        temporary.unlink(missing_ok=True)


def ensure_expected_sha256(archive, expected):
    if expected is None:
        return
    if not SHA256_RE.fullmatch(expected) or sha256_file(archive) != expected:
        raise BackupError("archive SHA-256 does not match the independently recorded digest")


def restore_backup(archive, destination, expected_sha256=None):
    archive = require_absolute(archive, "archive")
    dest = require_absolute(destination, "destination")
    if not archive.is_file():
        raise BackupError("archive not found")
    ensure_expected_sha256(archive, expected_sha256)
    destination = dest.resolve(strict=False)
    if dest.exists() or dest.is_symlink():
        raise BackupError("destination already exists; refusing overwrite")
    if not destination.parent.is_dir():
        raise BackupError("destination parent must exist")
    # Verify everything before writing even into a temporary destination.
    result = verify_archive(archive)
    staging = Path(tempfile.mkdtemp(prefix=".hkrpg-restore-", dir=destination.parent))
    try:
        with zipfile.ZipFile(archive, "r") as z:
            files, dirs = read_manifest(z)
            for directory in dirs:
                (staging / directory).mkdir(parents=True, exist_ok=True)
            for entry in files:
                target = staging / entry["path"]
                target.parent.mkdir(parents=True, exist_ok=True)
                with z.open(PREFIX + entry["path"], "r") as reader, target.open("xb") as writer:
                    shutil.copyfileobj(reader, writer, CHUNK)
                if target.stat().st_size != entry["size"] or sha256_file(target) != entry["sha256"]:
                    raise BackupError(f"restored data mismatch: {entry['path']}")
        # Refuse races at the destination even if it appeared after preflight.
        if destination.exists() or destination.is_symlink():
            raise BackupError("destination appeared during restore")
        # os.rename can replace an empty directory on Unix; use exclusive mkdir reservation.
        destination.mkdir(mode=0o700)
        try:
            for child in staging.iterdir():
                target = destination / child.name
                if target.exists() or target.is_symlink():
                    raise BackupError("destination entry appeared during restore")
                child.rename(target)
        except Exception:
            # Never remove a partially restored destination; human inspection required.
            raise
        return result
    finally:
        if staging.is_dir():
            shutil.rmtree(staging)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    backup = commands.add_parser("backup", help="make a verified User Data ZIP without overwriting existing files")
    backup.add_argument("--source", required=True, help="absolute path to the FULL Foundry User Data directory")
    backup.add_argument("--archive", required=True, help="absolute path for a NEW backup ZIP outside User Data")
    backup.add_argument("--confirm-stopped", action="store_true", help="assert Foundry server and ALL clients are stopped")
    verify = commands.add_parser("verify", help="independently verify all archive bytes and SHA-256 values")
    verify.add_argument("--archive", required=True)
    verify.add_argument("--expected-sha256", help="compare with SHA-256 saved outside this archive")
    restore = commands.add_parser("restore", help="restore into a NEW empty path only; never overwrite a world")
    restore.add_argument("--archive", required=True)
    restore.add_argument("--destination", required=True, help="absolute path to NEW User Data directory")
    restore.add_argument("--expected-sha256", help="compare with SHA-256 saved outside this archive")
    restore.add_argument("--confirm-stopped", action="store_true")
    args = parser.parse_args(argv)
    try:
        if args.command in ("backup", "restore") and not args.confirm_stopped:
            raise BackupError("Foundry must be STOPPED; pass --confirm-stopped only after verifying this")
        if args.command == "backup":
            result = create_backup(args.source, args.archive)
        elif args.command == "restore":
            result = restore_backup(args.archive, args.destination, args.expected_sha256)
        else:
            location = require_absolute(args.archive, "archive")
            ensure_expected_sha256(location, args.expected_sha256)
            result = verify_archive(location)
        print(f"PASS: {args.command}: verified {result[0]} files, {result[1]} bytes")
        print(f"Archive SHA-256: {sha256_file(require_absolute(args.archive, 'archive'))}")
        return 0
    except (BackupError, OSError, zipfile.BadZipFile, zipfile.LargeZipFile, EOFError) as exc:
        print(f"BLOCKED: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
