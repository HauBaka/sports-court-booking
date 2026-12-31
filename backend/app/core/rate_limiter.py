from enum import Enum, auto
from fastapi import Request, Depends
from app.api.deps import get_current_user
import time
import asyncio

class IdentityType(Enum):
    """ Loại đối tượng để phân loại """
    IP = auto()
    USER_ID = auto()

class HTTPMethod(Enum):
    GET = 1
    POST = 1 << 1
    PUT = 1 << 2
    PATCH = 1 << 3
    DELETE = 1 << 4
    ANY = (1 << 5) - 1

class RateLimitPolicy():
    """ Quy tắc limit """
    PATH: str

    BUCKET_SIZE: int # bucket size
    REFILL_RATE: float # tốc độ refill mỗi phút

    HARD_ENTRY_SIZE: int # số lượng entries tối đa có thể chứa, req mới ko accept
    SOFT_ENTRY_SIZE: int # số lượng entries đủ để bắt đầu chạy cleaner

    IDENTITY: IdentityType

    METHOD: HTTPMethod

    def __init__(
            self, 
            p: str, 
            b_sz: int, 
            r: float, 
            id: IdentityType, 
            s_sz: int, 
            h_sz: int, 
            m: HTTPMethod
    ):
        self.PATH = p
        self.BUCKET_SIZE = b_sz
        self.REFILL_RATE = r
        self.SOFT_ENTRY_SIZE = s_sz
        self.HARD_ENTRY_SIZE = h_sz
        self.IDENTITY = id
        self.METHOD = m

    def path(self):
        return self.PATH

    def size(self):
        return self.BUCKET_SIZE

    def rate(self):
        return self.REFILL_RATE

    def idtype(self):
        return self.IDENTITY

policies: list[RateLimitPolicy] = [
    RateLimitPolicy(p = "/auth/login", b_sz = 20, r = 20, id = IdentityType.IP, s_sz=100, h_sz=50, m=HTTPMethod.POST),
    RateLimitPolicy(p = "/auth/register", b_sz = 5, r = 0.5, id = IdentityType.IP, s_sz=100, h_sz=50, m=HTTPMethod.POST),
]

class EndpointLimiter():
    """ Người xử lý chính """
    POLICY: RateLimitPolicy
    CLEANER_PERIOD: int

    ENTRIES: dict[str, tuple[float, float]] # k -> <access time, bucket size then>

    def __init__(self, policy: RateLimitPolicy):
        self.POLICY = policy
        self.CLEANER_PERIOD = 3 * (policy.size / policy.rate) # tgian hồi đủ 3 bucket 
        
        self.run_entry_cleaner()

    def process():
        pass

    async def run_entry_cleaner(self):
        """ Dọn entries của bucket đầy """
        while True:
            await asyncio.sleep(self.CLEANER_PERIOD)

            if (len(self.ENTRIES) < self.POLICY.SOFT_ENTRY_SIZE):
                continue

            for k in list(self.ENTRIES.keys()):
                v: tuple[float, float] = self.ENTRIES[k]
                add: float = self.POLICY.rate * (time.perf_counter() - v[0]) / 60.0

                if (v[1] + add >= self.POLICY.size()):
                    del self.ENTRIES[k]


class RateLimiter():
    LIMITERS : dict[str, EndpointLimiter]

    def __init__(self):
        for policy in policies:
            limiter = EndpointLimiter(policy=policy)
            self.LIMITERS[limiter.POLICY.path()] = limiter

    async def __call__(self, request: Request, call_next):
        # TODO: Xử lí req ở mức ip và user + lock
        # response = await call_next(request)
        # "ip_address": request.client.host,
        # "path_only": request.url.path
        # request.method,
        user = Depends(get_current_user(), use_cache=True)
        pass