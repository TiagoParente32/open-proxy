import time

from server import system_helpers

# OpenSSL alerts a client sends when it doesn't trust the proxy's certificate.
_UNTRUSTED_MARKERS = ("unknown ca", "certificate unknown", "bad certificate")
_LOCAL_IPS = {"127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"}


class DeviceWatchMixin:
    """Live checklist for the device setup window: which other devices fetched
    the certificate, reached the proxy, and completed (or refused) HTTPS.

    Fed by the cert server and by mitmproxy's connection and TLS hooks, so it
    works for the Wi-Fi proxy and VPN Mode alike. The UI turns broadcasting
    on while the setup window is open; state is reset each time it does, so
    the checklist reflects what the phone does from then on.
    """

    def _device_watch_init(self):
        self.device_watch_active = False
        self.device_watch = {}      # ip -> state dict, see note_device_event
        self.cert_server_port = None
        # Downloads relayed by the proxy (VPN Mode, or the Wi-Fi proxy) reach the
        # cert server from this machine, not the phone. mitmproxy's upstream
        # source port -> (phone ip, via), so the cert server can credit the phone.
        self._cert_relays = {}

    async def set_device_watch(self, active: bool):
        self.device_watch_active = active
        self.device_watch = {}
        if active:
            await self.broadcast_to_ui("DEVICE_WATCH", {"devices": []})

    async def note_device_event(self, ip, kind, *, via=None, host=None, user_agent=None):
        if not self.device_watch_active or not ip or ip in _LOCAL_IPS or ip == system_helpers.LOCAL_IP:
            return
        d = self.device_watch.setdefault(ip, {
            "ip": ip, "hostname": None, "via": None, "user_agent": None,
            "cert_downloaded": False, "connected": False,
            "tls_ok": 0, "tls_untrusted": 0, "untrusted_host": None, "last_seen": 0,
        })
        before = (d["cert_downloaded"], d["connected"], bool(d["tls_ok"]), bool(d["tls_untrusted"]), d["via"])
        d["last_seen"] = time.time()
        d["hostname"] = system_helpers._hostname_cache.get(ip) or d["hostname"]
        if via:
            d["via"] = via
        if user_agent:
            d["user_agent"] = user_agent
        if kind == "cert_downloaded":
            d["cert_downloaded"] = True
        elif kind == "connected":
            d["connected"] = True
        elif kind == "tls_ok":
            d["connected"] = True
            d["tls_ok"] += 1
        elif kind == "tls_untrusted":
            d["connected"] = True
            d["tls_untrusted"] += 1
            d["untrusted_host"] = host or d["untrusted_host"]

        # Phones open connections constantly: only tell the UI when a step
        # changes, not on every handshake.
        after = (d["cert_downloaded"], d["connected"], bool(d["tls_ok"]), bool(d["tls_untrusted"]), d["via"])
        if after != before:
            await self.broadcast_to_ui("DEVICE_WATCH", {"devices": list(self.device_watch.values())})

    def cert_relay_client(self, source_port):
        """The phone behind a cert-server connection mitmproxy made, if any."""
        return self._cert_relays.pop(source_port, (None, None))

    @staticmethod
    def _client_via(client):
        mode = getattr(getattr(client, "proxy_mode", None), "type_name", "") or ""
        return "vpn" if mode == "wireguard" else "proxy"

    # ---- mitmproxy hooks ---------------------------------------------------
    async def client_connected(self, client):
        if self.device_watch_active and client.peername:
            await self.note_device_event(client.peername[0], "connected", via=self._client_via(client))

    async def server_connected(self, data):
        server, client = data.server, data.client
        if (self.cert_server_port and server.address and server.address[1] == self.cert_server_port
                and server.sockname and client.peername):
            if len(self._cert_relays) > 256:
                self._cert_relays.clear()
            self._cert_relays[server.sockname[1]] = (client.peername[0], self._client_via(client))

    async def requestheaders(self, flow):
        # A decrypted request proves the phone trusts the cert, even on a
        # connection whose handshake happened before the window was opened.
        client = flow.client_conn
        if self.device_watch_active and flow.request.scheme == "https" and client.peername:
            await self.note_device_event(client.peername[0], "tls_ok", via=self._client_via(client))

    async def tls_established_client(self, data):
        client = data.conn
        if self.device_watch_active and client.peername:
            await self.note_device_event(client.peername[0], "tls_ok", via=self._client_via(client))

    async def tls_failed_client(self, data):
        client = data.conn
        if not (self.device_watch_active and client.peername):
            return
        err = (client.error or "").lower()
        if any(m in err for m in _UNTRUSTED_MARKERS):
            await self.note_device_event(client.peername[0], "tls_untrusted",
                                         via=self._client_via(client), host=client.sni)
