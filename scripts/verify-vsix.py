"""Validate a platform VSIX and run the server extracted from the archive."""

import json
import struct
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile


def require(condition, message):
    """Fail the build even when Python assertions have been disabled."""
    if not condition:
        raise SystemExit(message)


def check_machine(data, system, arch):
    """Check the binary header because installers may run foreign code via emulation."""
    if system == "linux":
        require(data.startswith(b"\x7fELF\x02\x01"), "Expected little-endian ELF64")
        machine = struct.unpack_from("<H", data, 18)[0]
        expected = {"x64": 62, "arm64": 183}
    elif system == "darwin":
        require(data.startswith(b"\xcf\xfa\xed\xfe"), "Expected 64-bit Mach-O")
        machine = struct.unpack_from("<I", data, 4)[0]
        expected = {"x64": 0x01000007, "arm64": 0x0100000C}
    elif system == "win32":
        require(data.startswith(b"MZ"), "Expected a Windows executable")
        pe = struct.unpack_from("<I", data, 0x3C)[0]
        require(data[pe:pe + 4] == b"PE\0\0", "Missing PE signature")
        machine = struct.unpack_from("<H", data, pe + 4)[0]
        expected = {"x64": 0x8664, "arm64": 0xAA64}
    else:
        raise SystemExit(f"Unsupported platform {system}")
    require(machine == expected.get(arch), f"Unexpected machine {machine:#x} for {arch}")


def verify(target, archive):
    """Match the Marketplace identity, client and single native payload to this build."""
    manifest = json.loads((Path(__file__).resolve().parents[1] / "package.json").read_bytes())
    system, arch = target.split("-")
    executable = "landmark-language-server" + (".exe" if system == "win32" else "")
    server = "extension/server/" + executable
    with ZipFile(archive) as vsix:
        xml = ET.fromstring(vsix.read("extension.vsixmanifest"))
        identity = xml.find("{*}Metadata/{*}Identity")
        require(identity is not None, "Missing VSIX identity")
        require(identity.get("TargetPlatform") == target, "Incorrect VSIX target")
        package = json.loads(vsix.read("extension/package.json"))
        for field, attribute in (("name", "Id"), ("version", "Version"), ("publisher", "Publisher")):
            require(package[field] == identity.get(attribute) == manifest[field],
                    f"Incorrect VSIX {field}")
        names = vsix.namelist()
        require("extension/out/extension.js" in names, "Missing language client")
        require([n for n in names if n.startswith("extension/server/")] == [server],
                "Expected exactly one server and no bundled SDK")
        require(not any(n.startswith(("extension/.github/", "extension/std/")) for n in names),
                "Unexpected workflow files or standard library")
        if system != "win32":
            require((vsix.getinfo(server).external_attr >> 16) & 0o100,
                    "Server is missing its executable bit")
        data = vsix.read(server)
    check_machine(data, system, arch)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / executable
        path.write_bytes(data)
        path.chmod(0o755)
        version = subprocess.check_output([str(path), "--version"], timeout=15, text=True)
        # A valid native executable can still be an older stable release.
        expected = "landmark-language-server " + manifest["landmarkToolchain"]["server"]
        require(version.strip() == expected, f"Expected {expected}, found {version.strip()}")
        print(f"{target} verified with {version.strip()}")


if __name__ == "__main__":
    verify(*sys.argv[1:])
