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
    # Two separate browser contexts, sharing only the invite and reply.
    from subprocess import run
    from sys import executable
    from tempfile import TemporaryDirectory
    from playwright.sync_api import expect

    with TemporaryDirectory() as folder:
        file = Path(folder) / "Neon.html"
        run([executable, str(public.parent / "scripts/phone.py"), str(file)], check=True)
        browser = pw.chromium.launch()
        a, b = [browser.new_page(**pw.devices[d]) for d in ("iPhone 13", "Pixel 5")]
        errors = []
        for phone in (a, b):
            phone.on("pageerror", lambda error: errors.append(str(error)))
            phone.goto(file.as_uri())
            phone.locator("#coop").tap()
        a.locator("#pair-start").tap()
        for sender, receiver in ((a, b), (b, a)):
            sender.locator("#pair-out").wait_for(state="visible")
            receiver.locator("#pair-in").fill(sender.locator("#pair-out").input_value())
            receiver.locator("#pair-accept").tap()
        for phone in (a, b):
            expect(phone.locator("#connection")).to_contain_text("Both phones connected", timeout=20000)
        for first, second in ((a, b), (b, a)):
            for phone in (first, second):
                phone.locator('[data-move="wait"]').tap()
                phone.locator("#commit").tap()
                if phone is first:
                    expect(phone.locator("#turn")).to_have_text("00" if first is a else "01")
            for phone in (a, b):
                expect(phone.locator("#turn")).to_have_text("01" if first is a else "02")
        a.locator("#fallback").tap()
        expect(b.locator("#connection")).to_contain_text("Link closed", timeout=15000)
        assert not errors, errors
        print("Two-phone pairing, synchronized turns and disconnect passed")
        browser.close()
    server.shutdown()
