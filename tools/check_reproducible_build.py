"""Build the current frontend inputs twice in clean directories and compare dist."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "release-inputs.json"
BUILD_INPUTS = (
    "package.json", "package-lock.json", "index.html", "vite.config.ts",
    "tsconfig.json", "tsconfig.app.json", "tsconfig.node.json", "middleware.ts",
    "maintenance-document.ts", "market-fx-view.ts", "vercel.json", "src", "public",
)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def input_files():
    if not (ROOT / ".git").exists() and SNAPSHOT.is_file():
        names = json.loads(SNAPSHOT.read_text())["files"]
    else:
        # Include new application code and exclude ignored local files.
        tracked = git("ls-files", "--cached", "-z", "--", *BUILD_INPUTS)
        others = git("ls-files", "--others", "--exclude-standard", "-z", "--", *BUILD_INPUTS)
        names = map(os.fsdecode, sorted(set((tracked + others).split(b"\0")) - {b""}))
    for name in names:
        path = Path(name)
        if path.is_absolute() or path.parts[0] not in BUILD_INPUTS:
            continue
        if any(part.startswith(".") for part in path.parts):
            continue
        if path.suffix.lower() in {".env", ".local", ".key", ".pem", ".p12", ".pfx", ".jks"}:
            continue
        source = ROOT / path
        if source.resolve() != source:
            raise RuntimeError(f"Build input contains a symlink: {path}")
        if source.is_file():  # A tracked file can be deleted in the working tree.
            yield path


def hashes(root, paths):
    return {path: hashlib.sha256((root / path).read_bytes()).hexdigest() for path in paths}


def fingerprint(manifest):
    digest = hashlib.sha256()
    for path, content_hash in sorted(manifest.items()):
        digest.update(os.fsencode(path) + b"\0" + bytes.fromhex(content_hash))
    return digest.hexdigest()


def main():
    npm = shutil.which("npm")
    if not npm:
        raise SystemExit("npm is required")
    with tempfile.TemporaryDirectory(prefix="orne-build-check-") as temp:
        work = Path(temp)
        first, second = work / "first", work / "second"
        for path in input_files():
            (first / path).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, first / path)
        shutil.copytree(first, second)
        inputs = hashes(first, (p.relative_to(first) for p in first.rglob("*") if p.is_file()))
        digest = fingerprint(inputs)
        if not (ROOT / ".git").exists() and SNAPSHOT.is_file():
            recorded = json.loads(SNAPSHOT.read_text())
            if digest != recorded["buildSha256"]:
                raise SystemExit("Build inputs differ from the archived snapshot")
            source = f"archived working tree at {recorded['baseCommit']}"
        else:
            head = git("rev-parse", "--short", "HEAD").decode().strip()
            dirty = bool(git("status", "--porcelain", "--untracked-files=all", "--", *BUILD_INPUTS))
            source = f"working tree at {head}, changed build inputs={dirty}"
        print(f"Inputs: {source}, {len(inputs)} files, sha256={digest}", flush=True)
        manifests = []
        for directory in (first, second):
            isolated_home = work / (directory.name + "-home")
            isolated_home.mkdir()
            env = {
                "HOME": str(isolated_home),
                "PATH": os.environ["PATH"],
                "CI": "true",
                "NPM_CONFIG_USERCONFIG": str(isolated_home / "user.npmrc"),
                "NPM_CONFIG_GLOBALCONFIG": str(isolated_home / "global.npmrc"),
                "NPM_CONFIG_CACHE": str(work / "npm-cache"),
            }
            if directory == first:
                for tool in ("node", npm):
                    subprocess.run([tool, "--version"], cwd=first, env=env, check=True)
            subprocess.run([npm, "ci", "--no-audit", "--no-fund", "--prefer-offline"],
                           cwd=directory, env=env, check=True)
            subprocess.run([npm, "run", "build"], cwd=directory, env=env, check=True)
            dist = directory / "dist"
            if not (dist / "index.html").is_file():
                raise SystemExit("Missing dist/index.html")
            manifests.append(hashes(dist, (p.relative_to(dist) for p in dist.rglob("*") if p.is_file())))

        a, b = manifests
        if a != b:
            changed = sorted(p for p in a.keys() | b.keys() if a.get(p) != b.get(p))
            raise SystemExit("Build outputs differ:\n" + "\n".join(str(p) for p in changed))
        if inputs != hashes(ROOT, input_files()):
            raise SystemExit("Working build inputs changed during verification. Run again for the new snapshot.")
        print(f"Identical dist: {len(a)} files, sha256={fingerprint(a)}")


if __name__ == "__main__":
    main()
