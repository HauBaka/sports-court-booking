from enum import Enum, auto
from fastapi import Request, status, FastAPI
from starlette.middleware.base import BaseHTTPMiddleware
from app.core.exceptions import BusinessException, error_response
from collections import defaultdict
import time
import asyncio
def _send_too_many_request() -> BusinessException:
    return BusinessException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        code="TOO_MANY_REQUESTS",
        message="Gửi yêu cầu quá tần suất cho phép",
    )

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
    UNKNOWN = 0

    def contains(m: str) -> HTTPMethod:
        m = m.upper()
        for method in HTTPMethod:
            if method.name == m:
                return method

        return HTTPMethod.UNKNOWN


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

    def path(self) -> str:
        return self.PATH.lower()

    def size(self) -> int:
        return self.BUCKET_SIZE

    def rate(self) -> float:
        return self.REFILL_RATE

    def idtype(self) -> IdentityType:
        return self.IDENTITY

policies: list[RateLimitPolicy] = [
    RateLimitPolicy(p = "/auth/login", b_sz = 2, r = 2, id = IdentityType.IP, s_sz=1, h_sz=5, m=HTTPMethod.POST),
    RateLimitPolicy(p = "/auth/register", b_sz = 5, r = 0.5, id = IdentityType.IP, s_sz=100, h_sz=50, m=HTTPMethod.POST),
    RateLimitPolicy(p = "/api/v1/wallets/me", b_sz = 5, r = 30, id = IdentityType.IP, s_sz=1, h_sz=5, m=HTTPMethod.GET),
]

class EndpointLimiter():
    """ Người xử lý chính """
    POLICY: RateLimitPolicy
    CLEANER_PERIOD: int

    ENTRIES: dict[str, tuple[float, float]] # k -> <access time, bucket size then>

    def __init__(self, policy: RateLimitPolicy):
        self.POLICY = policy
        self.CLEANER_PERIOD = 3 * (policy.size() / policy.rate()) # tgian hồi đủ 3 bucket 
        self.ENTRIES = defaultdict(list)

        asyncio.create_task(self.run_entry_cleaner())

    def __calc_add(self, prev: float) -> float:
        return self.POLICY.rate() * (time.perf_counter() - prev) / 60.0

    def process(self, key: str) -> bool:
        key = key.lower()
        
        if key not in self.ENTRIES.keys():
            if (len(self.ENTRIES) >= self.POLICY.HARD_ENTRY_SIZE):
                return False

            print("NOT FOUND KEY: ", key)
            self.ENTRIES[key] = (time.perf_counter(), self.POLICY.size() - 1)
            return True

        print("FOUND KEY: ", key)
        prev_time, prev_sz = self.ENTRIES[key]
        add: float = self.__calc_add(prev_time)
        cur_sz = prev_sz + add - 1
        print("prev t: %f, cur sz: %f", prev_time, cur_sz)
        self.ENTRIES[key] = (time.perf_counter(), cur_sz)

        if (cur_sz < 1):
            return False

        return True
    
    async def run_entry_cleaner(self):
        """ Dọn entries của bucket đầy """
        while True:
            await asyncio.sleep(self.CLEANER_PERIOD)

            if (len(self.ENTRIES) < self.POLICY.SOFT_ENTRY_SIZE):
                continue

            for k in list(self.ENTRIES.keys()):
                v: tuple[float, float] = self.ENTRIES[k]
                add: float = self.__calc_add(v[0])

                if (v[1] + add >= self.POLICY.size()):
                    del self.ENTRIES[k]


class RateLimiter():
    LIMITERS : dict[tuple[str, str], EndpointLimiter] # endpoint & method -> handler

    def __init__(self, path_prefix: str):
        self.LIMITERS = {}

        for policy in policies:
            limiter = EndpointLimiter(policy=policy)
            key = (limiter.POLICY.path(), limiter.POLICY.METHOD.name)
            self.LIMITERS[key] = limiter

    def process(self, request: Request, identity_type: IdentityType, key: str) -> bool:
        path: str = request.url.path.rstrip("/")

        print("key: %s, p: %s, m: %s", key, path, request.method)
        limiter = self.LIMITERS.get((path, request.method))
        if limiter and (limiter.POLICY.idtype() == identity_type) and not limiter.process(key):
            raise _send_too_many_request()

        # if not limiter:
        #     print("NO LIMITER TO HANDLE\nLIST HANDLES:")
        #     for k in self.LIMITERS.keys():
        #         print(k, " ")

    # async def __call__(self, request: Request, call_next):
    #     # TODO: Xử lí req ở mức ip và user + lock
    #     ip_address: str = request.client.host
    #     path:str = request.url.path.lower()
    #     method: int = HTTPMethod.get(request.method)
    #     self.process(key=ip_address, p=path, m=method)
    #     await call_next(request)

async def check_ip_limit(request: Request, call_next):
    limiter = request.app.state.rate_limiter
    try:
        limiter.process(request, IdentityType.IP, request.client.host)
    except BusinessException as exc:
        return error_response(exc.status_code, exc.code, exc.message, exc.details, exc.headers)
    return await call_next(request)
