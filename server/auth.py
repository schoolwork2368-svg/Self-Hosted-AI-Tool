import secrets
import time
from typing import Optional

class SessionAuth:
    def __init__(self, max_clients: int = 1, require_pin: bool = True):
        self.max_clients = max_clients
        self.require_pin = require_pin
        self.pairing_pin = self._generate_pin()
        self.active_token: Optional[str] = None
        self.connected_clients_count = 0
        self.client_id: Optional[str] = None

    def _generate_pin(self) -> str:
        return "".join([str(secrets.randbelow(10)) for _ in range(6)])

    def verify_pin(self, pin: str) -> Optional[str]:
        if not self.require_pin or pin == self.pairing_pin:
            if self.connected_clients_count >= self.max_clients:
                return None  # Max clients reached (1-to-1 lock)
            self.active_token = secrets.token_hex(32)
            return self.active_token
        return None

    def validate_token(self, token: str) -> bool:
        return self.active_token is not None and secrets.compare_digest(self.active_token, token)

    def register_client(self, client_id: str) -> bool:
        if self.connected_clients_count >= self.max_clients:
            return False
        self.client_id = client_id
        self.connected_clients_count = 1
        return True

    def disconnect_client(self, client_id: str):
        if self.client_id == client_id:
            self.client_id = None
            self.connected_clients_count = 0
            self.active_token = None
            self.pairing_pin = self._generate_pin()

session_auth = SessionAuth()
