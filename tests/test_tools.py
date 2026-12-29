"""Checks for tools/ -- the publish, verify and build scripts.

    python-embed\\python.exe tests\\test_tools.py

Everything happens in a throwaway copy inside the system temp folder, whose
only "GitHub" is another temp folder. Nothing here can reach the real
repository, and nothing in this project is changed. Needs git.
"""

import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PASS = 0
FAIL = 0


def check(label, ok, detail=""):
    global PASS, FAIL
    if ok:
        PASS += 1
        print("  ok  %s" % label)
    else:
        FAIL += 1
        print("FAIL  %s  %s" % (label, detail))


ENV = dict(os.environ,
           GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
           GIT_TERMINAL_PROMPT="0", PYTHONDONTWRITEBYTECODE="1",
           GIT_AUTHOR_NAME="test", GIT_AUTHOR_EMAIL="test@example.invalid",
           GIT_COMMITTER_NAME="test", GIT_COMMITTER_EMAIL="test@example.invalid")


class Project:
    """A small stand-in for the real folder, with a fake remote."""

    def __init__(self, tmp, name):
        self.root = os.path.join(tmp, name)
        self.remote = os.path.join(tmp, name + "-remote.git")
        os.makedirs(self.root)
        shutil.copytree(os.path.join(HERE, "tools"), self.path("tools"),
                        ignore=shutil.ignore_patterns("__pycache__", "*.ico"))
        shutil.copytree(os.path.join(HERE, "treadlab", "static"),
                        self.path("treadlab", "static"),
                        ignore=shutil.ignore_patterns("golden"))
        for name_ in (".gitignore", ".gitattributes"):
            shutil.copyfile(os.path.join(HERE, name_), self.path(name_))
        # stands in for the bundled runtime: ignored by git, seen by verify
        for i in range(6):
            self.write("python-embed/part%d.dll" % i, "runtime %d" % i)
        self.write("zz_visible.txt", "sorts after everything git ignores\n")
        self.tool("make_web_build.py", "docs")
        self.tool("make_single_file.py")
        self.tool("verify.py", "--write")
        subprocess.run(["git", "init", "-q", "--bare", self.remote],
                       check=True, env=ENV)
        self.git("init", "-q", "-b", "main")
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "start")
        self.git("remote", "add", "origin", self.remote)
        self.git("push", "-q", "-u", "origin", "main")

    def path(self, *parts):
        return os.path.join(self.root, *parts)

    def write(self, rel, text):
        full = self.path(*rel.split("/"))
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)

    def read(self, rel):
        with open(self.path(*rel.split("/")), encoding="utf-8") as fh:
            return fh.read()

    def git(self, *args):
        r = subprocess.run(("git", "-C", self.root) + args, env=ENV,
                           capture_output=True)
        if r.returncode:
            raise RuntimeError("git %s: %s" % (args, r.stderr.decode("utf-8", "replace")))
        return r.stdout.decode("utf-8", "replace").strip()

    def tool(self, script, *args, typed=""):
        """Run a tool as a person would; returns (exit code, all output)."""
        r = subprocess.run([sys.executable, self.path("tools", script)] + list(args),
                           input=typed.encode("utf-8"), env=ENV, cwd=self.root,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        return r.returncode, r.stdout.decode("utf-8", "replace")

    def snippet(self, code):
        """Run a few lines of Python with this project's tools importable."""
        r = subprocess.run([sys.executable, "-c",
                            "import sys; sys.path.insert(0, %r)\n%s"
                            % (self.path("tools"), code)],
                           env=ENV, cwd=self.root,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        return r.stdout.decode("utf-8", "replace")

    def waiting(self):
        """Commits that have not reached the fake GitHub."""
        remote = subprocess.run(["git", "-C", self.remote, "rev-parse", "main"],
                                env=ENV, capture_output=True).stdout.decode().strip()
        return int(self.git("rev-list", "--count", remote + "..HEAD"))


def test_damage_check(tmp):
    p = Project(tmp, "drift")
    for i in range(6):
        os.remove(p.path("python-embed", "part%d.dll" % i))
    p.write("zz_visible.txt", "edited on purpose\n")
    out = p.snippet("import publish; print(len(publish.invisible_drift()))")
    check("damage check: reports all 6 lost runtime files", out.strip() == "6", out)
    code, out = p.tool("publish.py", "note", typed="PUBLISH\nno\n")
    check("damage check: publish stops and asks", "NOT appear" in out and code != 0
          and p.waiting() == 0, out[-300:])


def test_retry(tmp):
    p = Project(tmp, "retry")
    p.write("zz_visible.txt", "a change\n")
    p.git("remote", "set-url", "origin", os.path.join(tmp, "no-such-place.git"))
    code, out = p.tool("publish.py", typed="PUBLISH\nmy note\n")
    check("retry: a failed upload says so and keeps the commit",
          code == 1 and "Upload failed" in out and p.waiting() == 1, out[-300:])
    p.git("remote", "set-url", "origin", p.remote)
    code, out = p.tool("publish.py", "--dry-run")
    check("retry: a dry run mentions the waiting commit but does not send it",
          "my note" in out and p.waiting() == 1, out[-300:])
    code, out = p.tool("publish.py", typed="PUBLISH\nno\n")
    check("retry: answering no leaves it waiting", p.waiting() == 1, out[-300:])
    code, out = p.tool("publish.py", typed="PUBLISH\nyes\n")
    check("retry: running it again uploads the waiting commit",
          code == 0 and p.waiting() == 0, out[-300:])
    code, out = p.tool("publish.py", typed="PUBLISH\n")
    check("retry: with nothing waiting it says there is nothing to do",
          code == 0 and "nothing to do" in out, out[-300:])


def test_description(tmp):
    p = Project(tmp, "quote")
    note = "fixed the \u201cpace\u201d chart \u2764"
    p.write("zz_visible.txt", "a change\n")
    code, out = p.tool("publish.py", note, typed="PUBLISH\n")
    check("description: curly quotes and emoji upload normally",
          code == 0 and p.waiting() == 0, out[-300:])
    check("description: stored exactly as typed",
          p.git("log", "-1", "--format=%s") == note)


def test_stray_files(tmp):
    p = Project(tmp, "stray")
    for name in ("morning.fit", "LONG RUN.FIT", "route.gpx", "log.csv", "old.tcx"):
        p.write(name, "GPS start point\n")
    p.write("zz_visible.txt", "a change\n")
    code, out = p.tool("publish.py", "note", typed="PUBLISH\n")
    tracked = p.git("ls-files")
    check("stray files: watch data never reaches the repo",
          code == 0 and p.waiting() == 0
          and not any(n in tracked for n in (".fit", ".FIT", ".gpx", ".csv", ".tcx")),
          out[-300:])
    check("stray files: their names stay out of the public checksums",
          "morning.fit" not in p.read("checksums.sha256"))

    p.write("notes about me.txt", "private\n")
    code, out = p.tool("publish.py", "note", typed="PUBLISH\nno\n")
    check("stray files: a brand-new file is named and needs a yes",
          "notes about me.txt" in out and code != 0 and p.waiting() == 0
          and "notes about me.txt" not in p.git("ls-files"), out[-300:])
    code, out = p.tool("publish.py", "note", typed="PUBLISH\nyes\n")
    check("stray files: yes lets a wanted new file through",
          code == 0 and p.waiting() == 0
          and "notes about me.txt" in p.git("ls-files"), out[-300:])


def test_guard(tmp):
    p = Project(tmp, "guard")
    p.write("zz_visible.txt", "a change\n")
    before = p.git("status", "--porcelain")
    code, out = p.tool("publish.py", "note", typed="\n")
    check("guard: Enter instead of PUBLISH changes nothing",
          code != 0 and p.git("status", "--porcelain") == before
          and p.waiting() == 0, out[-300:])


def test_verify(tmp):
    p = Project(tmp, "verify")
    code, out = p.tool("verify.py")
    check("verify: a good copy is reported intact", code == 0 and "intact" in out, out)
    # One file the drive refuses to read, simulated by failing its open().
    broken = ("import builtins, verify\n"
              "real = builtins.open\n"
              "def bad(f, *a, **k):\n"
              "    if str(f).endswith('part3.dll'): raise OSError(22, 'bad sector')\n"
              "    return real(f, *a, **k)\n"
              "builtins.open = bad\n")
    out = p.snippet(broken + "print('exit', verify.check())")
    check("verify: an unreadable file is named, not a crash",
          "UNREADABLE" in out and "part3.dll" in out and "exit 1" in out
          and "Traceback" not in out, out[-300:])
    before = p.read("checksums.sha256")
    out = p.snippet(broken + "verify.write()")
    check("verify: refuses to record a folder it cannot read",
          "part3.dll" in out and p.read("checksums.sha256") == before, out[-300:])


def test_builds(tmp):
    p = Project(tmp, "build")
    victim = os.path.join(tmp, "victim")
    os.makedirs(victim)
    with open(os.path.join(victim, "keep.txt"), "w") as fh:
        fh.write("precious")
    code, out = p.tool("make_web_build.py", victim)
    check("web build: refuses a folder outside the project",
          code != 0 and os.path.isfile(os.path.join(victim, "keep.txt")), out[-200:])
    code, out = p.tool("make_web_build.py", ".")
    check("web build: refuses the project folder itself",
          code != 0 and os.path.isfile(p.path("zz_visible.txt")), out[-200:])
    code, out = p.tool("make_web_build.py", "docs")
    check("web build: docs still builds", code == 0
          and os.path.isfile(p.path("docs", "app.js")), out[-200:])

    line = r'const probe = "a\nb\u2014c" + /\d+\1/.source;'
    p.write("treadlab/static/app.js",
            p.read("treadlab/static/app.js") + "\n" + line + "\n")
    p.write("treadlab/static/style.css",
            p.read("treadlab/static/style.css") + '\n.x::after { content: "\\2014"; }\n')
    code, out = p.tool("make_single_file.py")
    html = p.read("TreadLab-any-computer.html")
    check("single file: backslashes in the code survive untouched",
          code == 0 and line in html and '"\\2014"' in html, out[-300:])


def main():
    if not shutil.which("git"):
        sys.exit("  git is not installed here, so these checks cannot run.")
    with tempfile.TemporaryDirectory(prefix="treadlab-tools-") as tmp:
        for test in (test_guard, test_damage_check, test_retry, test_description,
                     test_stray_files, test_verify, test_builds):
            try:
                test(tmp)
            except Exception as exc:  # noqa: BLE001 -- report it, run the rest
                check("%s finished" % test.__name__, False, repr(exc))
    print("\n%d passed, %d failed" % (PASS, FAIL))
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
