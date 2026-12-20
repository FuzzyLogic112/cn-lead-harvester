from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json

root = Path(__file__).resolve().parents[1]
src = root / "cn-lead-harvester"
target = root / "cn-lead-harvester-store.zip"
files = """manifest.json background.js content.js app.js sidepanel.html popup.html panel.css
lib/extractor.js lib/export.js lib/ai.js lib/store.js icons/icon16.png icons/icon48.png
icons/icon128.png LICENSE LICENSE-BOOTSTRAP-ICONS.txt README.md""".split()
files.sort(key=lambda n: (n.partition("/")[0] if "/" in n else "", n.lower()))
version = json.loads((src / "manifest.json").read_text("utf-8"))["version"]
for name in files:
    if not (src / name).is_file():
        raise FileNotFoundError(name)
with ZipFile(target, "w", ZIP_DEFLATED) as archive:
    for name in files:
        # Preserve the tested v2.2.0 ZIP metadata regardless of checkout time.
        updated = name.startswith("icons/") or name == "LICENSE-BOOTSTRAP-ICONS.txt"
        stamp = (2026, 12, 20, 13, 8, 2) if updated else (2026, 12, 20, 0, 0, 0)
        info = ZipInfo(name, stamp)
        info.create_system = 0
        info.external_attr = 0o100666 << 16
        archive.writestr(info, (src / name).read_bytes(), compress_type=ZIP_DEFLATED)
with ZipFile(target) as archive:
    if archive.namelist() != files or any(archive.read(n) != (src/n).read_bytes() for n in files):
        raise ValueError("ZIP verification failed")
print(version, target)
