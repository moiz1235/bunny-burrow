"""Run with Playwright Python and its Chromium and WebKit browsers installed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

public = Path(__file__).resolve().parents[1] / "public"
handler = partial(SimpleHTTPRequestHandler, directory=str(public))
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    for engine, phone in [(pw.webkit, "iPhone 13"), (pw.chromium, "Pixel 5")]:
        browser = engine.launch()
        for game in ("index", "neon"):
            page = browser.new_page(**pw.devices[phone])
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(f"http://127.0.0.1:{server.server_port}/{game}.html")
            turn = page.locator("#turn")
            assert turn.inner_text() == "00", (phone, game, errors)
            for width, height in [(320, 568), (390, 844), (412, 915), (667, 375),
                                  (844, 390), (915, 412), (360, 800)]:
                page.set_viewport_size({"width": width, "height": height})
                board = page.locator(".field, .stage").bounding_box()
                print(phone, game, width, board, flush=True)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                assert board["width"] >= 240 and board["height"] > 100
                for button in page.locator(".controls button:visible").all():
                    box = button.bounding_box()
                    assert box["width"] >= 44 and box["height"] >= 44, box
                    assert box["x"] >= 0 and box["x"] + box["width"] <= width, box
            page.locator(".arrows button:first-child").tap()
            assert turn.inner_text() == "01", errors
            page.locator("#wait, [data-move=wait]").tap()
            assert turn.inner_text() == "02", errors
            page.locator("#reset, #restart").tap()
            assert turn.inner_text() == "00", errors
            canvas = page.locator(".field canvas:visible, .stage canvas:visible").first
            canvas.scroll_into_view_if_needed()
            canvas.evaluate("""board => {
                const send = (type, x, y) => board.dispatchEvent(new PointerEvent(type, {
                    pointerType: "touch", isPrimary: true, pointerId: 3,
                    clientX: x, clientY: y, bubbles: true
                }));
                send("pointerdown", 150, 200);
                send("pointercancel", 150, 140);
                send("pointerup", 150, 140);
                send("pointerdown", 150, 200);
                send("pointerup", 151, 120);
            }""")
            assert turn.inner_text() == "01", errors
            assert not errors, errors
            page.close()
        browser.close()
    server.shutdown()
