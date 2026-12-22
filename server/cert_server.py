"""Plain-HTTP server for the CA certificate on the LAN.

The onboarding page on the LAN IP (see runners.py) is a mitmproxy addon, so it
only answers requests that already travel *through* the proxy. A phone that
hasn't set the proxy yet, or one in VPN Mode (the WireGuard client sends
traffic for the endpoint IP outside the tunnel), connects straight to port 80
on this machine, where nothing listens. This is a real listener, so the QR
code in the device setup works however the phone is connected.
"""
import asyncio
import html
import os

from server import system_helpers

CERT_PORT_DEFAULT = 8899
_CONF_DIR = os.path.expanduser("~/.mitmproxy")
CERT_FILENAME = "openproxy-ca.crt"
# path -> (file in ~/.mitmproxy, content type, download name); /cert/* match mitm.it's paths.
_DOWNLOADS = {
    f"/{CERT_FILENAME}": ("mitmproxy-ca-cert.pem", "application/x-x509-ca-cert", CERT_FILENAME),
    "/cert": ("mitmproxy-ca-cert.pem", "application/x-x509-ca-cert", CERT_FILENAME),
    "/cert/pem": ("mitmproxy-ca-cert.pem", "application/x-x509-ca-cert", "openproxy-ca.pem"),
    "/cert/p12": ("mitmproxy-ca-cert.p12", "application/x-pkcs12", "openproxy-ca.p12"),
}

# Flat copy of the app icon's "op" mark (branding/glass/make_svg.py), inlined so packaging needs no asset.
_LOGO_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="100 100 824 824">'
    '<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="347" x2="0" y2="848">'
    '<stop offset="0" stop-color="#8cb6ff"/><stop offset="1" stop-color="#2f6ff0"/></linearGradient></defs>'
    '<rect x="100" y="100" width="824" height="824" rx="185" fill="#fff"/>'
    '<g transform="translate(100 100) scale(.8047)" fill="url(#g)">'
    '<path d="M536 581 A69 69 0 0 1 674 581 V779 A69 69 0 0 1 536 779 Z"/>'
    '<circle cx="323.5" cy="511.5" r="164"/><circle cx="699.5" cy="511.5" r="164"/></g></svg>'
).encode()

_PAGE = """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenProxy certificate</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta name="theme-color" content="#007aff">
<style>
:root{{--bg:#f5f5f7;--card:#fff;--fg:#1d1d1f;--muted:#6e6e73;--line:rgba(0,0,0,.08);--accent:#007aff}}
@media (prefers-color-scheme:dark){{:root{{--bg:#1e1e1e;--card:#2c2c2e;--fg:#f5f5f7;--muted:#98989d;--line:rgba(255,255,255,.1);--accent:#0a84ff}}}}
body{{font:16px/1.5 -apple-system,system-ui,sans-serif;margin:0;padding:32px 16px;color:var(--fg);background:var(--bg)}}
main{{max-width:440px;margin:0 auto}}
header{{display:flex;align-items:center;gap:12px;margin-bottom:24px}}
header img{{width:48px;height:48px;border-radius:11px;box-shadow:0 4px 14px rgba(47,111,240,.25)}}
header b{{font-size:20px;display:block}}header span{{color:var(--muted);font-size:14px}}
section{{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin-bottom:14px}}
h2{{font-size:15px;margin:0 0 6px}}
a.btn{{display:block;text-align:center;padding:14px;border-radius:12px;background:linear-gradient(#3b8bff,var(--accent));color:#fff;text-decoration:none;font-weight:600}}
ol{{padding-left:20px;margin:0}}ul{{padding-left:18px;color:var(--muted);font-size:14px}}
p.note{{color:var(--muted);font-size:14px;margin:10px 0 0}}
ul.dl{{list-style:none;padding:0;margin:0}}ul.dl a{{color:var(--accent);font-weight:600;margin-right:6px}}
code{{font-size:14px}}small{{color:var(--muted);display:block;text-align:center}}
</style></head><body><main>
<header><img src="/favicon.svg" alt=""><div><b>OpenProxy</b><span>CA certificate</span></div></header>
<section><a class="btn" href="/{filename}">Download certificate</a></section>
<section><h2>Android</h2>
<ol><li>Download the certificate above. On Android 11 and later, tapping the file doesn't install it.</li>
<li>Open Settings and search for <b>CA certificate</b>, or go to:
<ul>
<li><b>Android 13 to 16</b> (Pixel and most phones): Security &amp; privacy › More security &amp; privacy › Encryption &amp; credentials › Install a certificate › CA certificate</li>
<li><b>Android 11 and 12:</b> Security › Advanced (or More security settings) › Encryption &amp; credentials › Install a certificate › CA certificate</li>
<li><b>Android 10 and older:</b> Security (› Advanced) › Encryption &amp; credentials › Install from storage, or tap the downloaded file. Give it any name and choose <b>VPN and apps</b>.</li>
<li><b>Samsung (One UI):</b> Security and privacy (older: Biometrics and security) › More security settings (older: Other security settings) › Install from device storage › CA certificate</li>
</ul></li>
<li>Tap <b>Install anyway</b> and choose <code>{filename}</code> from Downloads. The phone needs a screen lock.</li>
<li>To check: Encryption &amp; credentials › Trusted credentials › User lists <b>mitmproxy</b>.</li></ol>
<p class="note">Since Android 7, apps only trust this certificate if they opt in with a <code>network_security_config</code> (debug builds). Browsers work without it.</p></section>
<section><h2>iOS and iPadOS</h2>
<ol><li>Open this page in <b>Safari</b> and tap Download certificate, then <b>Allow</b>. Other browsers can't install profiles.</li>
<li>Install the profile:
<ul>
<li><b>iOS 15 and later:</b> Settings › General › VPN &amp; Device Management › the profile › Install (or tap <b>Profile Downloaded</b> at the top of Settings)</li>
<li><b>iOS 12.2 to 14:</b> Settings › General › Profiles › the profile › Install (or <b>Profile Downloaded</b>)</li>
<li><b>iOS 12.1 and older:</b> the install screen opens right after the download.</li>
</ul></li>
<li>Settings › General › About › Certificate Trust Settings › turn <b>mitmproxy</b> on. Without this, HTTPS still fails (iOS 10.3 and later).</li></ol></section>
<section><h2>Desktop</h2>
<ul class="dl"><li><a href="/cert/pem">Download .pem</a> macOS, Linux, Firefox</li>
<li><a href="/cert/p12">Download .p12</a> Windows</li></ul></section>
<small>Served by OpenProxy on {host}.</small>
</main></body></html>"""


def _page():
    return _PAGE.format(filename=CERT_FILENAME, host=html.escape(system_helpers.LOCAL_IP))


def brand_onboarding_app(app):
    """Gives mitmproxy's onboarding Flask app (mitm.it and LAN IP:80) this page and icon.

    Its /cert/pem, /cert/p12, /cert/cer and /cert/magisk routes stay as they are.
    Call once, before the proxy serves its first request (Flask locks setup after that).
    """
    def favicon():
        return _LOGO_SVG, {"Content-Type": "image/svg+xml"}

    def cert():  # the page's main button links here, so it must work on mitm.it too
        src, ctype, name = _DOWNLOADS[f"/{CERT_FILENAME}"]
        with open(os.path.join(_CONF_DIR, src), "rb") as f:
            return f.read(), {"Content-Type": ctype, "Content-Disposition": f'attachment; filename="{name}"'}

    app.view_functions["index"] = _page
    app.add_url_rule("/favicon.svg", "op_favicon", favicon)
    app.add_url_rule("/favicon.ico", "op_favicon_ico", favicon)
    app.add_url_rule(f"/{CERT_FILENAME}", "op_cert", cert)


async def _handle(bridge, reader, writer):
    peer, src_port = (writer.get_extra_info("peername") or ("?", 0))[:2]
    try:
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=5)
    except (asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError):
        writer.close()
        return

    lines = head.decode("latin-1").split("\r\n")
    parts = lines[0].split(" ")
    method, path = (parts[0], parts[1].split("?")[0]) if len(parts) >= 2 else ("", "")
    headers = {k.strip().lower(): v.strip() for k, _, v in (l.partition(":") for l in lines[1:] if l)}

    status, ctype, body, extra = "404 Not Found", "text/plain; charset=utf-8", b"Not found", {}
    if method in ("GET", "HEAD") and path == "/":
        status, ctype = "200 OK", "text/html; charset=utf-8"
        body = _page().encode()
    elif method in ("GET", "HEAD") and path in ("/favicon.svg", "/favicon.ico"):
        status, ctype, body = "200 OK", "image/svg+xml", _LOGO_SVG
    elif method in ("GET", "HEAD") and path in _DOWNLOADS:
        src, file_ctype, name = _DOWNLOADS[path]
        try:
            with open(os.path.join(_CONF_DIR, src), "rb") as f:
                body = f.read()
            status, ctype = "200 OK", file_ctype
            extra = {"Content-Disposition": f'attachment; filename="{name}"'}
            if method == "GET":
                # Relayed through the proxy, the connection comes from this machine.
                ip, via = bridge.cert_relay_client(src_port)
                await bridge.note_device_event(ip or peer, "cert_downloaded", via=via,
                                               user_agent=headers.get("user-agent", ""))
        except OSError:
            status, body = "503 Service Unavailable", b"Certificate not generated yet. Start the proxy first."

    hdrs = {"Content-Type": ctype, "Content-Length": str(len(body)),
            "Cache-Control": "no-store", "Connection": "close", **extra}
    writer.write((f"HTTP/1.1 {status}\r\n" + "".join(f"{k}: {v}\r\n" for k, v in hdrs.items()) + "\r\n").encode())
    if method != "HEAD":
        writer.write(body)
    try:
        await writer.drain()
    finally:
        writer.close()


async def run_cert_server_forever(bridge):
    """Binds the first free port from CERT_PORT_DEFAULT and keeps serving."""
    while True:
        server = None
        for port in range(CERT_PORT_DEFAULT, CERT_PORT_DEFAULT + 20):
            try:
                server = await asyncio.start_server(lambda r, w: _handle(bridge, r, w), host="", port=port)
                break
            except OSError:
                continue
        if not server:
            print("[ERROR] Cert server: no free port found. Retrying in 10 seconds...")
            await asyncio.sleep(10)
            continue

        bridge.cert_server_port = port
        print(f"[INFO] Serving the CA certificate on http://{system_helpers.LOCAL_IP}:{port}/")
        await bridge.broadcast_to_ui("CERT_SERVER", {"port": port})
        try:
            async with server:
                await server.serve_forever()
        except asyncio.CancelledError:
            break
        except Exception as e:
            print(f"[ERROR] Cert server crashed: {e}. Restarting in 3 seconds...")
            bridge.cert_server_port = None
            await asyncio.sleep(3)
