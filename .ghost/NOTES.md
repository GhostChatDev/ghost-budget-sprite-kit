# Task notes

Written by Ghost Code from the task's records after each save.

## Goal
build.py validates --out paths missing a .png extension with a clear error message instead of crashing; stale numbers in README.md, BUILD-PLAN.md, REPO-DESCRIPTION.md, and completebuildplan.md match the real build/tests; pytest and CI pass

## Done
- (none)

## Left
- Check build.py --out handling and install Python test deps in sandbox (in progress)
- Fix build.py --out extension check and add a small test
- Sync stale numbers in README.md, BUILD-PLAN.md, REPO-DESCRIPTION.md, completebuildplan.md
- Run pytest + build.py in sandbox, commit, and verify check_ci

## Decisions
- I’ll follow the repo’s build plan and keep fixes small.
- Publishing and release actions will wait for approval.

## Files touched
- BUILD-PLAN.md
- README.md
- REPO-DESCRIPTION.md
- build.py
- completebuildplan.md
- tests/test_build_cli.py
