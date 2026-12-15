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
CERT_PATH = os.path.expanduser("~/.mitmproxy/mitmproxy-ca-cert.pem")
CERT_FILENAME = "openproxy-ca.crt"

_PAGE = """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenProxy certificate</title>
<style>
body{{font:16px -apple-system,system-ui,sans-serif;margin:0;padding:32px 20px;color:#1d1d1f;background:#f5f5f7}}
main{{max-width:420px;margin:0 auto}}h1{{font-size:22px}}
a.btn{{display:block;text-align:center;padding:14px;border-radius:12px;background:#0a84ff;color:#fff;text-decoration:none;font-weight:600}}
ol{{padding-left:20px;line-height:1.5}}small{{color:#6e6e73}}
@media (prefers-color-scheme:dark){{body{{background:#1c1c1e;color:#f5f5f7}}}}
</style></head><body><main>
<h1>OpenProxy CA certificate</h1>
<p><a class="btn" href="/{filename}">Download certificate</a></p>
<p><strong>Android</strong></p>
<ol><li>Download the certificate above. On Android 11 and later, tapping the file doesn't install it.</li>
<li>Open Settings and search for <b>CA certificate</b>, or go to:
<ul>
<li>Android 13 to 16: Security &amp; privacy › More security &amp; privacy › Encryption &amp; credentials › Install a certificate › CA certificate</li>
<li>Android 11 and 12: Security › Advanced › Encryption &amp; credentials › Install a certificate › CA certificate</li>
<li>Android 10 and older: Security › Encryption &amp; credentials › Install from storage</li>
<li>Samsung: Security and privacy › More security settings › Install from device storage › CA certificate</li>
</ul></li>
<li>Tap <b>Install anyway</b> and choose <code>{filename}</code> from Downloads. The phone needs a screen lock.</li></ol>
<p><strong>iOS</strong></p>
<ol><li>Settings › General › VPN &amp; Device Management › install the profile.</li>
<li>Settings › General › About › Certificate Trust Settings › turn it on.</li></ol>
<small>Served by OpenProxy on {host}.</small>
</main></body></html>"""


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
        body = _PAGE.format(filename=CERT_FILENAME, host=html.escape(system_helpers.LOCAL_IP)).encode()
    elif method in ("GET", "HEAD") and path in (f"/{CERT_FILENAME}", "/cert"):
        try:
            with open(CERT_PATH, "rb") as f:
                body = f.read()
            status, ctype = "200 OK", "application/x-x509-ca-cert"
            extra = {"Content-Disposition": f'attachment; filename="{CERT_FILENAME}"'}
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
