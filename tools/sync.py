#!/usr/bin/env python3
"""Keep Timothy's local copy (edited in VS Code) and GitHub in step, with Claude doing all the git.

Timothy edits files in his folder and saves. He doesn't commit, pull or push. Claude reaches his
PC only through file tools (copy files in and out of a connected folder), so this script does the
git work in Claude's workspace and writes out exactly what his folder needs.

  His folder (Windows):  C:\\Users\\Timot\\Nextcloud\\Additional Drive Storage\\Portfolio Website
    public\\              the site, a git clone (core.autocrlf=true, so text files have CRLF)
    .claude-sync.json     sync state, outside the repo: which commit his folder holds
  Branches:  draft    = the unpublished working version. Every commit message ends with
                        [CF-Pages-Skip] so Cloudflare does not build a preview of it.
             master   = live at timothycai.com (GitHub Pages). Publishing = fast-forward master to draft.
             redesign = his ORIGINAL handwritten site, served at timothycai.pages.dev. Leave it alone.

A sync (WORK = a clone of the repo in Claude's workspace, on branch draft, at the state's commit):

 1. Ask for the folder above if it isn't connected. Stage <folder>\\.claude-sync.json and
    public\\.git\\config, then run:  python3 tools/sync.py files STATE.json
    and stage every path it prints (device_stage_files, 50 per call). Paths that fail to stage were
    deleted on his side. If he says he added images or pages, list those folders and stage them too.
 2. python3 tools/sync.py pull STATE.json [--gone=rel/path ...] [extra/rel/paths ...]
    -> commits his real edits (line endings normalised) as him. Then Claude makes its own changes,
       commits (message ends with [CF-Pages-Skip]) and pushes draft.
 3. python3 tools/sync.py push STATE.json
    -> fills /mnt/user-data/outputs/sync with the changed site files (CRLF) and the git bookkeeping
       (a pack of the commits he lacks, the draft refs, HEAD, a fresh index, the branch's tracking
       config) so VS Code shows a clean, up-to-date "draft". Prints the device_commit_files list.
       Write it (50 per call), and copy outputs/sync/.claude-sync.json to <folder>\\.claude-sync.json.

Publishing: git push origin draft:master (a fast-forward), after he says so. Nothing else goes live.
"""
import json
import os
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FOLDER = r"C:\Users\Timot\Nextcloud\Additional Drive Storage\Portfolio Website"
PUB = FOLDER + "\\public"
UPLOADS = pathlib.Path("/mnt/user-data/uploads/Portfolio Website/public")
OUT = pathlib.Path("/mnt/user-data/outputs/sync")
BRANCH = "draft"
ME = "IyamDeeanser <timothycai2004@gmail.com>"
MAX_TEXT = 1_000_000          # bigger text files are generated, never hand-edited
GENERATED = ("assets/goblet/",)  # the tour's frame packs: rebuilt by tools/encode_goblet_frames.py


def git(*a, inp=None, env=None):
    r = subprocess.run(["git", "-C", str(ROOT), *a], input=inp, capture_output=True,
                       env={**os.environ, **(env or {})})
    if r.returncode:
        sys.exit(f"git {' '.join(a)} failed:\n{r.stderr.decode()}\n(WORK must be a full clone, not --filter=blob:none)")
    return r.stdout


def is_text(b):
    return b"\0" not in b[:8000]


def to_device(b):
    """What git (autocrlf=true) checks out on Windows."""
    return b if (not is_text(b) or b"\r\n" in b) else b.replace(b"\n", b"\r\n")


def from_device(b, repo_blob):
    if not is_text(b) or (repo_blob is not None and b"\r\n" in repo_blob):
        return b
    return b.replace(b"\r\n", b"\n")


def blob(rev, path):
    r = subprocess.run(["git", "-C", str(ROOT), "show", f"{rev}:{path}"], capture_output=True)
    return r.stdout if r.returncode == 0 else None


def dev(rel):
    return PUB + "\\" + rel.replace("/", "\\")


def state(p):
    return json.load(open(p))


def cmd_files(state_p):
    base = state(state_p)["commit"]
    out = []
    for line in git("ls-tree", "-r", "-l", base).decode().split("\n"):
        if not line:
            continue
        meta, path = line.split("\t", 1)
        size = int(meta.split()[3])
        if size <= MAX_TEXT and not path.startswith(GENERATED) and is_text(blob(base, path)):
            out.append(dev(path))
    print(json.dumps(out, indent=1))


def cmd_pull(state_p, *args):
    base = state(state_p)["commit"]
    gone = [a.split("=", 1)[1] for a in args if a.startswith("--gone=")]
    extra = [a for a in args if not a.startswith("--")]
    tracked = [l.split("\t", 1)[1] for l in git("ls-tree", "-r", "-l", base).decode().split("\n")
               if l and int(l.split()[3]) <= MAX_TEXT and not l.split("\t", 1)[1].startswith(GENERATED)]
    real = []
    for p in tracked + extra:
        src = UPLOADS / p
        if p in gone or not src.exists():
            continue
        rb = blob(base, p)
        if rb is not None and not is_text(rb) and p not in extra:
            continue
        b = from_device(src.read_bytes(), rb)
        if rb == b:
            continue
        dst = ROOT / p
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(b)
        real.append(p)
    for p in gone:
        if (ROOT / p).exists():
            git("rm", "-q", "--", p)
            real.append(p)
    if not real:
        print("nothing of his to pull")
        return
    git("add", "-A", "--", *real)
    git("commit", "-q", f"--author={ME}", "-m",
        f"Timothy's edits: {', '.join(sorted(real)[:5])}{' and more' if len(real) > 5 else ''} [CF-Pages-Skip]")
    print("pulled his edits:", *sorted(real), sep="\n  ")


def cmd_push(state_p):
    st = state(state_p)
    base, head = st["commit"], git("rev-parse", "HEAD").decode().strip()
    if os.path.isdir(OUT):
        subprocess.run(["rm", "-rf", str(OUT)], check=True)
    OUT.mkdir(parents=True)
    files = []

    def put(rel, data):
        p = OUT / "public" / rel.replace("\\", "/")
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data if isinstance(data, bytes) else data.encode())
        files.append({"devicePath": PUB + "\\" + rel, "stagedPath": str(p)})

    deleted = []
    for line in filter(None, git("diff", "--name-status", "--no-renames", base, head).decode().split("\n")):
        s, path = line.split("\t", 1)
        if s == "D":
            deleted.append(path)
        else:
            put(path.replace("/", "\\"), to_device(blob(head, path)))
    revs = (head + "\n" + "".join(f"^{h}\n" for h in st.get("have", [base]))).encode()
    tmp = OUT / "_work"
    tmp.mkdir()
    pk = ROOT / ".git" / "claude-sync-pack"      # same disk as the repo: git renames its temp files into place
    subprocess.run(["rm", "-rf", str(pk)], check=True)
    pk.mkdir()
    name = git("pack-objects", "--revs", "-q", str(pk / "pack"), inp=revs).decode().strip()
    for ext in ("pack", "idx"):
        put(f".git\\objects\\pack\\pack-{name}.{ext}", (pk / f"pack-{name}.{ext}").read_bytes())
    put(f".git\\refs\\heads\\{BRANCH}", head + "\n")
    put(f".git\\refs\\remotes\\origin\\{BRANCH}", head + "\n")
    put(".git\\HEAD", f"ref: refs/heads/{BRANCH}\n")
    git("read-tree", head, env={"GIT_INDEX_FILE": str(tmp / "index")})
    put(".git\\index", (tmp / "index").read_bytes())
    cfg = UPLOADS / ".git/config"
    c = cfg.read_text().replace("\r\n", "\n")
    if f'[branch "{BRANCH}"]' not in c:
        c = c.rstrip("\n") + f'\n[branch "{BRANCH}"]\n\tremote = origin\n\tmerge = refs/heads/{BRANCH}\n'
        put(".git\\config", c.replace("\n", "\r\n"))
    new = {"commit": head, "have": [head], "branch": BRANCH}
    (OUT / ".claude-sync.json").write_text(json.dumps(new, indent=1))
    json.dump(new, open(state_p, "w"), indent=1)
    print(json.dumps(files, indent=1))
    print(f"then copy {OUT / '.claude-sync.json'} to {FOLDER}\\.claude-sync.json", file=sys.stderr)
    if deleted:
        print("ALSO REMOVE on his PC:", *deleted, sep="\n  ", file=sys.stderr)


if __name__ == "__main__":
    cmds = {"files": cmd_files, "pull": cmd_pull, "push": cmd_push}
    if len(sys.argv) < 3 or sys.argv[1] not in cmds:
        print(__doc__)
        sys.exit(1)
    cmds[sys.argv[1]](*sys.argv[2:])
