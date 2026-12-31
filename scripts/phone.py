"""Build a standalone Neon Harvest page with local two-phone pairing."""
import base64
import re
import sys
from pathlib import Path

public = Path(__file__).resolve().parents[1] / "public"
page = (public / "neon.html").read_text()
css = (public / "neon.css").read_text()
for path in re.findall(r'assets/[\w-]+\.webp', css):
    css = css.replace(path, "data:image/webp;base64," + base64.b64encode((public/path).read_bytes()).decode())
page = re.sub('<link rel="stylesheet"[^>]+>', lambda _: '<style>'+css+'</style>', page)
scripts = []
for path in re.findall(r'<script src="([^"?]+)', page):
    js = (public/path).read_text()
    assert "</script" not in js.lower()
    scripts.append('<script>'+js+'\n</script>')
page = re.sub(r'<script src=.*?</script>', '', page)
page = re.sub(r'<a class="brand".*?</a>', '<span class="brand">Bunny Burrow</span>', page)
page = page.replace('</body>', ''.join(scripts)+'</body>')
Path(sys.argv[1]).write_text(page)
