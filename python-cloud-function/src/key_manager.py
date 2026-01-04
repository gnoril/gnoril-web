
import itertools
from cerebras.cloud.sdk import Cerebras

class KeyManager:
    def __init__(self, api_keys):
        self.api_keys = [k.strip() for k in api_keys if k.strip()]
        self.clients = []
        self._cycle = None
        
        if self.api_keys:
            # Pre-initialize clients for each key to avoid overhead later
            self.clients = [Cerebras(api_key=key) for key in self.api_keys]
            self._cycle = itertools.cycle(self.clients)

    def get_client(self):
        """Returns the next Cerebras client in the rotation."""
        if not self._cycle:
            return None
        return next(self._cycle)

    @property
    def has_keys(self):
        return len(self.clients) > 0
