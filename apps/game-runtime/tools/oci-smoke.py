"""Owned disposable OCI smoke for hardened Pokiwar game runtime."""
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid

assert len(sys.argv) == 2 and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9./:@_-]+", sys.argv[1])
image = sys.argv[1]
name = "aetheria-runtime-smoke-" + uuid.uuid4().hex[:12]
facts = {"scope": "Local OCI production-hardening smoke"}
VALID_JWT = "oci_prod_jwt_signing_secret_minimum_32_bytes_2026"
ALLOWED_ORIGIN = "https://pokiwar.example"


def docker(*args, check=True):
    return subprocess.run(["docker", *args], check=check, capture_output=True, text=True, timeout=30)


def request(base, path, expected, method="GET", headers=None, body=None):
    req = urllib.request.Request(
        base + path,
        data=body,
        headers=headers or {},
        method=method,
    )
    try:
        response = urllib.request.urlopen(req, timeout=3)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        assert response.code == expected, (path, method, response.code, expected)
        return dict(response.headers), response.read(8192)


started = False
try:
    metadata = json.loads(docker("image", "inspect", image).stdout)[0]
    assert metadata["Config"]["User"] == "65532:65532"
    facts["imageId"] = metadata["Id"]
    facts["sourceRevision"] = metadata["Config"]["Labels"].get("org.opencontainers.image.revision")

    # Negative 1: release binary defaults to production and must fail fast when JWT_SECRET is missing.
    missing_secret = docker(
        "run", "--rm", "--network=none", "--read-only", "--cap-drop=ALL",
        "--security-opt=no-new-privileges", image, check=False,
    )
    assert missing_secret.returncode != 0, "Expected fail-fast when JWT_SECRET is missing in release/production"

    # Negative 2: short JWT_SECRET (< 32 bytes) must be rejected in production.
    short_secret = docker(
        "run", "--rm", "--network=none", "--read-only", "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "-e", "APP_ENV=production",
        "-e", "JWT_SECRET=too_short",
        image, check=False,
    )
    assert short_secret.returncode != 0, "Expected fail-fast for <32-byte JWT_SECRET in production"

    # Negative 3: wildcard CORS must be rejected in production.
    wildcard_cors = docker(
        "run", "--rm", "--network=none", "--read-only", "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "-e", "APP_ENV=production",
        "-e", f"JWT_SECRET={VALID_JWT}",
        "-e", "ALLOWED_ORIGINS=*",
        image, check=False,
    )
    assert wildcard_cors.returncode != 0, "Expected fail-fast for ALLOWED_ORIGINS=* in production"

    # Negative 4: missing DATABASE_URL must fail fast in production unless smoke override is set.
    missing_db = docker(
        "run", "--rm", "--network=none", "--read-only", "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "-e", "APP_ENV=production",
        "-e", f"JWT_SECRET={VALID_JWT}",
        "-e", f"ALLOWED_ORIGINS={ALLOWED_ORIGIN}",
        image, check=False,
    )
    assert missing_db.returncode != 0, "Expected fail-fast when DATABASE_URL is missing in production"

    # Positive production container with explicit smoke-only ephemeral store flag and POKIWAR_DEV_SEED=1 (must be ignored).
    docker(
        "run", "-d", "--name", name, "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "--pids-limit=64", "--memory=256m",
        "-e", "APP_ENV=production",
        "-e", f"JWT_SECRET={VALID_JWT}",
        "-e", f"ALLOWED_ORIGINS={ALLOWED_ORIGIN}",
        "-e", "AETHERIA_ALLOW_EPHEMERAL_STORE=1",
        "-e", "POKIWAR_DEV_SEED=1",
        "-p", "127.0.0.1::4400",
        image,
    )
    started = True
    deadline = time.monotonic() + 20
    while True:
        container = json.loads(docker("inspect", name).stdout)[0]
        if container["State"].get("Health", {}).get("Status") == "healthy":
            break
        assert container["State"]["Running"] and time.monotonic() < deadline, "Container did not become live"
        time.sleep(0.2)

    mapping = container["NetworkSettings"]["Ports"]["4400/tcp"]
    assert len(mapping) == 1 and mapping[0]["HostIp"] == "127.0.0.1"
    base = "http://127.0.0.1:" + mapping[0]["HostPort"]

    _, live_raw = request(base, "/health/live", 200)
    _, ready_raw = request(base, "/health/ready", 200)
    _, pokiwar_raw = request(base, "/api/pokiwar/health", 200)
    live = json.loads(live_raw)
    ready = json.loads(ready_raw)
    pokiwar = json.loads(pokiwar_raw)
    assert live["gameplay_enabled"] is True and live["status"] == "ok"
    assert ready["status"] == "ok"
    assert pokiwar["service"] == "aetheria-game-runtime" and pokiwar["pets"] >= 35 and pokiwar.get("stages", 0) >= 30

    # Dev seed must NOT run in production.
    request(
        base,
        "/api/pokiwar/v1/auth/login",
        401,
        method="POST",
        headers={"Content-Type": "application/json"},
        body=b'{"username":"dev_trainer","password":"pokiwar123"}',
    )

    # CORS checks: allowed origin echoed, unknown origin rejected on preflight.
    ok_headers, _ = request(base, "/health/live", 204, method="OPTIONS", headers={"Origin": ALLOWED_ORIGIN})
    lower_headers = {k.lower(): v for k, v in ok_headers.items()}
    assert lower_headers.get("access-control-allow-origin") == ALLOWED_ORIGIN
    request(base, "/health/live", 403, method="OPTIONS", headers={"Origin": "https://evil.example"})

    request(base, "/rt/v1", 404)
    request(base, "/health/live", 405, "POST")
    docker("exec", name, "/usr/local/bin/aetheria-game-runtime", "--healthcheck")

    docker("stop", "--time=5", name)
    stopped = json.loads(docker("inspect", name).stdout)[0]["State"]
    assert stopped["ExitCode"] == 0 and stopped["Running"] is False

    facts.update(
        result="PASS",
        nonroot=True,
        readOnly=True,
        missingJwtRejected=True,
        shortJwtRejected=True,
        wildcardCorsRejected=True,
        missingDatabaseUrlRejected=True,
        devSeedIgnoredInProd=True,
        corsAllowlistVerified=True,
        liveness=200,
        readiness=200,
        gracefulExitCode=0,
    )
finally:
    if started:
        docker("rm", "-f", name)
    facts["ownedContainerCleanupComplete"] = True
    print(json.dumps(facts, indent=2))
