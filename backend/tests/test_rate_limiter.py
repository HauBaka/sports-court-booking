import asyncio
import time
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import Mock
import pytest
from fastapi import Request, FastAPI, Depends
from fastapi.testclient import TestClient
from app.api import deps
from app.core import rate_limiter
from app.core.exceptions import BusinessException

IP_A = "192.0.0.1"
IP_B = "192.0.0.2"
PATH = "/kiem-tra"
URL = "/api/v1" + PATH

@pytest.fixture
def dong_ho(monkeypatch):
    """Chỉ thay đồng hồ trong module rate_limiter."""
    now = Mock(return_value=0.0)
    monkeypatch.setattr(rate_limiter, "time", SimpleNamespace(perf_counter=now))
    return now

def tao_chinh_sach(
    path="/auth/login",
    suc_chua=3,
    gioi_han=5,
    method=rate_limiter.HTTPMethod.POST,
    identity=rate_limiter.IdentityType.IP
):
    # mặc định: bucket size = 3, tốc độ hồi: 1 token/10s, số entry tối đa: 5
    return rate_limiter.RateLimitPolicy(
        p=path,
        b_sz=suc_chua,
        r=6,
        id=identity,
        s_sz=1,
        h_sz=gioi_han,
        m=method,
    )

@pytest.fixture
def limiter(dong_ho):
    return rate_limiter.EndpointLimiter(tao_chinh_sach())

@pytest.fixture
def tao_limiter(monkeypatch, dong_ho):
    def tao(*policies):
        monkeypatch.setattr(rate_limiter, "policies", list(policies))
        return rate_limiter.RateLimiter(path_prefix="/api/v1")

    return tao

def test_tu_choi_khi_het_token(limiter):
    assert [limiter.process(IP_A) for _ in range(4)] == [True, True, True, False]

def test_hoi_mot_token_sau_muoi_giay(limiter, dong_ho):
    # hồi 6 token/phút.
    for _ in range(3):
        assert limiter.process(IP_A) is True # -> bucket empty

    dong_ho.return_value = 9.99
    assert limiter.process(IP_A) is False # -> chưa fill đầy
    dong_ho.return_value = 10.0 # hồi đc 1 token
    assert limiter.process(IP_A) is True 
    assert limiter.process(IP_A) is False

def test_hoi_token_khong_vuot_suc_chua(limiter, dong_ho):
    # hồi đến khi đầy bucket thì thôi
    assert limiter.process(IP_A) is True
    dong_ho.return_value = 600.0
    assert [limiter.process(IP_A) for _ in range(4)] == [True, True, True, False]

def test_hai_ip_co_han_muc_doc_lap(limiter):
    for _ in range(3):
        assert limiter.process(IP_A) is True
    assert limiter.process(IP_A) is False
    assert limiter.process(IP_B) is True
    assert limiter.process(IP_A) is False

def test_ip_cu_van_duoc_gui_khi_dat_gioi_han_entry(dong_ho):
    # số entry đạt max, nhưng entry nằm trong đó vẫn đc xử lí
    limiter = rate_limiter.EndpointLimiter(tao_chinh_sach(gioi_han=1))
    assert limiter.process(IP_A) is True
    assert limiter.process(IP_B) is False
    assert limiter.process(IP_A) is True
    assert set(limiter.ENTRIES) == {IP_A}

def don_mot_lan(limiter):
    async def chay():
        limiter.CLEANER_PERIOD = 0 # khỏi phải chờ
        task = asyncio.create_task(limiter.run_entry_cleaner())
        await asyncio.sleep(0.01)
        task.cancel()

    asyncio.run(chay())

def test_giu_bucket_chua_day(limiter, dong_ho):
    assert limiter.process(IP_A) is True
    dong_ho.return_value = 5.0
    assert limiter.process(IP_B) is True
    dong_ho.return_value = 10.0
    don_mot_lan(limiter)
    # A đầy trước nên bị xóa, chỉ còn B
    assert set(limiter.ENTRIES) == {IP_B}

def tao_yeu_cau(path, method="POST"):
    return Request({"type": "http", "method": method, "path": "/api/v1" + path, "headers": []})

def test_moi_endpoint_va_method_co_han_muc_rieng(tao_limiter):
    limiter = tao_limiter(
        tao_chinh_sach("/auth/login", 1),
        tao_chinh_sach("/auth/register", 1),
        tao_chinh_sach("/auth/login", 1, method=rate_limiter.HTTPMethod.GET),
    )
    for path, method in (("/auth/login", "POST"), ("/auth/register", "POST"), ("/auth/login", "GET")):
        request = tao_yeu_cau(path, method)
        limiter.process(request, rate_limiter.IdentityType.IP, IP_A)
        with pytest.raises(BusinessException) as loi:
            limiter.process(request, rate_limiter.IdentityType.IP, IP_A)
        assert loi.value.status_code == 429

def test_bo_qua_endpoint_chua_dang_ky(tao_limiter):
    limiter = tao_limiter(tao_chinh_sach(PATH, 1))
    for _ in range(5):
        limiter.process(tao_yeu_cau("/khong-co-chinh-sach"), rate_limiter.IdentityType.IP, IP_A)

def test_middleware_tra_429_va_khong_goi_handler_lan_hai(tao_limiter):
    app = FastAPI()
    app.state.rate_limiter = tao_limiter(tao_chinh_sach(PATH, 1, method=rate_limiter.HTTPMethod.GET))
    app.middleware("http")(rate_limiter.check_ip_limit)
    da_goi = Mock()

    @app.get(URL)
    def xem():
        da_goi()
        return {"ok": True}

    with TestClient(app) as client:
        assert client.get(URL).status_code == 200
        response = client.get(URL)
        assert response.status_code == 429
        assert response.json()["error"]["code"] == "TOO_MANY_REQUESTS"
        da_goi.assert_called_once()
    # ip khác thì vẫn vào được
    with TestClient(app, client=(IP_B, 1)) as client:
        assert client.get(URL).status_code == 200

def test_get_current_user_gioi_han_theo_id_tren_cung_ip(tao_limiter, monkeypatch):
    # giả lập JWT, kiểm tra thu hồi và DB.
    app = FastAPI()
    app.state.rate_limiter = tao_limiter(
        tao_chinh_sach(PATH, 1, method=rate_limiter.HTTPMethod.GET, identity=rate_limiter.IdentityType.USER_ID)
    )
    app.middleware("http")(rate_limiter.check_ip_limit)
    monkeypatch.setattr(deps, "verify_token", lambda token: {"sub": token, "jti": "test"})
    monkeypatch.setattr(deps, "is_token_revoked", lambda db, jti: False)

    def db_gia(request: Request):
        user_id = int(request.headers["Authorization"].split()[-1])
        user = SimpleNamespace(id=user_id, token_version=0, is_active=True)
        db = Mock()
        db.query.return_value.filter.return_value.first.return_value = user
        return db

    app.dependency_overrides[deps.get_db] = db_gia

    @app.get(URL)
    def xem(user=Depends(deps.get_current_user)):
        return {"id": user.id}

    with TestClient(app) as client:
        for user_id in (101, 102):
            headers = {"Authorization": f"Bearer {user_id}"}
            response = client.get(URL, headers=headers)
            assert response.status_code == 200
            assert response.json()["id"] == user_id
            assert client.get(URL, headers=headers).status_code == 429


def test_tat_cleaner(tao_limiter):
    async def chay():
        limiter = tao_limiter(tao_chinh_sach(PATH, 1, method=rate_limiter.HTTPMethod.GET), tao_chinh_sach(PATH, 1))
        limiter.run_cleaners()
        tasks = list(limiter.CLEANERS)
        await asyncio.sleep(0)
        assert len(set(tasks)) == 2
        assert all(not task.done() for task in tasks)
        await asyncio.wait_for(limiter.stop_cleaners(), 1)
        assert not limiter.CLEANERS
        assert all(task.cancelled() for task in tasks)

    asyncio.run(chay())

def test_chu_ky_cleaner(limiter):
    # 3 token, 6 token/phút -> đầy sau 30 giây -> cleaner chạy mỗi 90 giây
    assert limiter.CLEANER_PERIOD == pytest.approx(90)

def cho_hai_luong_gap_nhau(monkeypatch):
    # đọc giờ chậm lại, ko có lock thì 2 luồng sẽ chen nhau
    def doc_gio():
        time.sleep(0.05)
        return 0.0

    monkeypatch.setattr(rate_limiter, "time", SimpleNamespace(perf_counter=doc_gio))

def test_hai_luong_tranh_token_cuoi(monkeypatch):
    # 2 req giống nhau cùng đến
    limiter = rate_limiter.EndpointLimiter(tao_chinh_sach(suc_chua=2))
    ip = IP_A
    limiter.ENTRIES[ip] = (0.0, 1.0)
    cho_hai_luong_gap_nhau(monkeypatch)
    with ThreadPoolExecutor(max_workers=2) as pool:
        ket_qua = list(pool.map(limiter.process, [ip, ip]))
    assert sorted(ket_qua) == [False, True]

def test_hai_luong_khong_vuot_gioi_han_entry(monkeypatch):
    limiter = rate_limiter.EndpointLimiter(tao_chinh_sach(gioi_han=1))
    cho_hai_luong_gap_nhau(monkeypatch)
    with ThreadPoolExecutor(max_workers=2) as pool:
        ket_qua = list(pool.map(limiter.process, [IP_A, IP_B]))
    assert sorted(ket_qua) == [False, True]
    assert len(limiter.ENTRIES) == 1
