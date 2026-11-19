#!/usr/bin/env python3
"""Audit contract inventory and local dispatch; never targets a deployed API."""

import argparse
import json
from pathlib import Path
import subprocess
import sys

import yaml

ROOT = Path(__file__).resolve().parents[3]
REPORT = ROOT / "docs/BE-OPERATION-COVERAGE.md"
METHODS = {"get", "post", "put", "patch", "delete", "head", "options", "trace"}
# Promotion is a reviewed declaration, not an inference from routing or HTTP errors.
IMPLEMENTED = {
    "getHealth": ("apps/api/src/app.ts", "apps/api/src/app.test.ts"),
    "upsertAuthSession": ("apps/api/src/app.ts", "apps/api/src/auth.test.ts"),
}


def inventory(contract):
    operations = []
    seen = set()
    for path, item in contract["paths"].items():
        for method, operation in item.items():
            if method not in METHODS:
                continue
            operation_id = operation.get("operationId")
            if not operation_id or operation_id in seen:
                raise ValueError("Every operation needs a unique operationId")
            seen.add(operation_id)
            security = operation.get("security", contract.get("security", []))
            access = "public" if security == [] else "admin" if path.startswith("/admin/") else "signed in"
            operations.append({"id": operation_id, "method": method.upper(), "path": path,
                               "access": access, "implemented": operation_id in IMPLEMENTED})
    stale = set(IMPLEMENTED) - seen
    if stale:
        raise ValueError("Removed implementation declarations: " + ", ".join(sorted(stale)))
    for source, tests in IMPLEMENTED.values():
        for evidence in (source, tests):
            if not (ROOT / evidence).is_file():
                raise ValueError("Missing implementation evidence: " + evidence)
    return operations


def render(operations):
    implemented = sum(op["implemented"] for op in operations)
    header = f"""# Backend operation coverage

This inventory is generated from `contracts/openapi.yaml` by `apps/api/scripts/audit-operations.py`.
Run `python3 apps/api/scripts/audit-operations.py --check` from the repository root after the API dependencies are installed. The Python environment needs PyYAML (also installed by the existing `openapi-spec-validator==0.9.0` contract-validation setup). Node 22 runs the local HTTP probe.

**{implemented}/{len(operations)} operations have reviewed implementation declarations; {len(operations) - implemented} remain contract-only. No operation is claimed live-verified by this report.**

The probe starts the real `createApp` listener on loopback with an injected identity verifier, in-memory accounts and a database double that permits only `SELECT 1`. It checks declared successes, pending `404 not_found` dispatch, missing-token `401`, locked-account `403` and nonadmin `403` for every applicable operation. It never connects to Privy, Supabase, Render or production. It does not validate business SQL, schemas, transactions, grading, actual JWT signatures or deployment health. See [staging acceptance](BE-QA-ACCEPTANCE.md) for those independent gates.

The implementation declarations in the audit script must be updated only after reviewing the handler and its domain tests. New routing modules, a `false` return, an auth denial, validation errors or a missing-record `404` do not establish a completed business endpoint. A new feature may need its own injected database fixtures before this probe can exercise its success path. Use `--write` to refresh this table after a reviewed contract or declaration change; the runtime probe must pass first. `--check` fails when the table is stale or a dispatch expectation changes.

| Method | Path | operationId | Access | Implementation | Evidence |
|---|---|---|---|---|---|
"""
    rows = []
    for op in operations:
        evidence = IMPLEMENTED.get(op["id"])
        refs = "; ".join(f"`{p}`" for p in evidence) if evidence else "Pending domain handler and tests"
        status = "Implemented; local fixtures only" if evidence else "Contract-only; local dispatch 404"
        rows.append(f'| {op["method"]} | `{op["path"]}` | `{op["id"]}` | {op["access"]} | {status} | {refs} |')
    return header + "\n".join(rows) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    contract = yaml.safe_load((ROOT / "contracts/openapi.yaml").read_text())
    operations = inventory(contract)
    subprocess.run(["node", "--experimental-strip-types", str(Path(__file__).with_name("probe-operations.mjs"))],
                   input=json.dumps(operations), text=True, check=True, cwd=ROOT, timeout=60)
    expected = render(operations)
    if args.write:
        REPORT.write_text(expected)
    elif not REPORT.is_file() or REPORT.read_text() != expected:
        raise ValueError("Coverage report is stale; review declarations and run --write")
    print(f"Coverage inventory: {sum(op['implemented'] for op in operations)}/{len(operations)} implemented; live verification NOT RUN")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, subprocess.SubprocessError) as error:
        print(f"Operation audit failed: {error}", file=sys.stderr)
        sys.exit(1)
