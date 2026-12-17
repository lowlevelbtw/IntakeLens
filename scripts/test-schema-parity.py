#!/usr/bin/env python3
"""Cross-validate Draft 2020-12 JSON Schema against Node parseProfileJson()."""

import json
import subprocess
import sys
from jsonschema import Draft202012Validator, FormatChecker


def main() -> int:
    with open("schemas/profile.schema.json", "r", encoding="utf-8") as f:
        schema = json.load(f)

    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema, format_checker=FormatChecker())

    with open("examples/fictional-photo-profile.json", "r", encoding="utf-8") as f:
        base = json.load(f)

    valid_src = {
        "url": "https://official-authority.gov/guide",
        "title": "Official Guide",
        "publisher": "Official Authority",
        "retrievedAt": "2026-12-07T09:00:00Z",
        "locator": "Section 2",
        "supports": ["photo-main"],
    }

    cases = [
        ("valid_fictional", base, True),
        ("fictional_with_source", {**base, "sources": [valid_src]}, False),
        ("community_without_sources", {**base, "status": "community", "sources": []}, False),
        ("community_with_source", {**base, "status": "community", "sources": [valid_src]}, True),
        (
            "community_verified_prov_conflict",
            {**base, "status": "community", "sources": [valid_src], "provenance": {"verificationStatus": "verified"}},
            False,
        ),
        ("custom_verified_prov_conflict", {**base, "status": "custom", "provenance": {"verificationStatus": "verified"}}, False),
        ("expired_verified_prov_conflict", {**base, "status": "expired", "provenance": {"verificationStatus": "verified"}}, False),
        ("withdrawn_verified_prov_conflict", {**base, "status": "withdrawn", "provenance": {"verificationStatus": "verified"}}, False),
        ("expired_valid", {**base, "status": "expired", "provenance": {"verificationStatus": "expired"}}, True),
        ("withdrawn_valid", {**base, "status": "withdrawn", "provenance": {"verificationStatus": "withdrawn"}}, True),
        (
            "verified_missing_cycle",
            {
                **base,
                "status": "verified",
                "cycle": "",
                "sources": [valid_src],
                "provenance": {"verificationStatus": "verified", "lastVerifiedAt": "2026-12-07T09:00:00Z", "reviewer": "rev"},
            },
            False,
        ),
        (
            "verified_complete",
            {
                **base,
                "status": "verified",
                "cycle": "2026",
                "sources": [valid_src],
                "provenance": {"verificationStatus": "verified", "lastVerifiedAt": "2026-12-07T09:00:00Z", "reviewer": "rev"},
            },
            True,
        ),
        (
            "javascript_url_rejected",
            {**base, "status": "community", "sources": [{**valid_src, "url": "javascript:alert(1)"}]},
            False,
        ),
    ]

    for offset, expected in [("+24:00", False), ("-24:00", False), ("+05:60", False), ("-00:99", False), ("+05:30", True), ("-08:00", True), ("Z", True)]:
        timestamp = "2026-12-07T09:00:00" + offset
        cases.append((
            "source_offset_" + offset,
            {**base, "status": "community", "sources": [{**valid_src, "retrievedAt": timestamp}]},
            expected,
        ))
        cases.append((
            "verification_offset_" + offset,
            {**base, "provenance": {"verificationStatus": "unverified", "lastVerifiedAt": timestamp}},
            expected,
        ))

    for name, obj, expected_ok in cases:
        schema_ok = len(list(validator.iter_errors(obj))) == 0
        res = subprocess.run(
            [
                "node",
                "--input-type=module",
                "-e",
                (
                    "import fs from 'node:fs'; "
                    "import { parseProfileJson } from './src/index.js'; "
                    "const r = parseProfileJson(fs.readFileSync(0, 'utf8')); "
                    "process.stdout.write(r.ok ? 'OK' : 'FAIL');"
                ),
            ],
            input=json.dumps(obj),
            text=True,
            capture_output=True,
            check=True,
        )
        js_ok = res.stdout == "OK"
        assert schema_ok == expected_ok, f"{name}: schema_ok={schema_ok}, expected={expected_ok}"
        assert js_ok == expected_ok, f"{name}: js_ok={js_ok}, expected={expected_ok}"

    print(f"Schema/JS parity matrix: PASS ({len(cases)}/{len(cases)} cases matched identically)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
