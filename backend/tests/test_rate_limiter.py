import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
import pytest
from fastapi import Request
from app.core import rate_limiter
from app.core.exceptions import BusinessException

IP_A = "192.0.0.1"
IP_B = "192.0.0.2"

@pytest.fixture
def dong_ho(monkeypatch):
    """Chỉ thay đồng hồ trong module rate_limiter."""
    now = Mock(return_value=0.0)
    monkeypatch.setattr(rate_limiter, "time", SimpleNamespace(perf_counter=now))
    return now

@pytest.fixture(autouse=True)
def tat_tac_vu_nen(monkeypatch):
    monkeypatch.setattr(rate_limiter, "asyncio", SimpleNamespace(create_task=lambda coro: coro.close()))


def tao_chinh_sach(path="/auth/login", suc_chua=3, gioi_han=5):
    # mặc định: bucket size = 3, tốc độ hồi: 1 token/10s, số entry tối đa: 5
    return rate_limiter.RateLimitPolicy(
        p=path, b_sz=suc_chua, r=6, id=rate_limiter.IdentityType.IP,
        s_sz=1, h_sz=gioi_han, m=rate_limiter.HTTPMethod.POST,
    )


@pytest.fixture
def limiter(dong_ho):
    return rate_limiter.EndpointLimiter(tao_chinh_sach())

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

def test_tu_choi_ip_moi_khi_dat_gioi_han_entry(dong_ho):
    # ko đc thêm vô nữa số entry đã đạt max
    limiter = rate_limiter.EndpointLimiter(tao_chinh_sach(gioi_han=1))
    assert limiter.process(IP_A) is True
    assert limiter.process(IP_B) is False
    assert set(limiter.ENTRIES) == {IP_A}

def test_ip_cu_van_duoc_gui_khi_dat_gioi_han_entry(dong_ho):
    # số entry đạt max, nhưng entry nằm trong đó vẫn đc xử lí
    limiter = rate_limiter.EndpointLimiter(tao_chinh_sach(gioi_han=1))
    assert limiter.process(IP_A) is True
    assert limiter.process(IP_B) is False
    assert limiter.process(IP_A) is True
    assert limiter.ENTRIES[IP_A][1] == 1

def don_mot_lan(limiter):
    # lần sleep đầu cho phép dọn, lần thứ hai dừng vòng lặp vô hạn.
    rate_limiter.asyncio.sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(limiter.run_entry_cleaner())
    assert rate_limiter.asyncio.sleep.await_count == 2

def test_xoa_bucket_da_day(limiter, dong_ho):
    assert limiter.process(IP_A) is True
    dong_ho.return_value = 10.0
    don_mot_lan(limiter) # bucket đầy, bị xóa
    assert IP_A not in limiter.ENTRIES

def test_giu_bucket_chua_day(limiter, dong_ho):
    assert limiter.process(IP_A) is True
    dong_ho.return_value = 5.0
    assert limiter.process(IP_B) is True
    dong_ho.return_value = 10.0
    don_mot_lan(limiter)
    # A đầy trước nên bị xóa, chỉ còn B
    assert set(limiter.ENTRIES) == {IP_B}

@pytest.fixture
def bo_gioi_han(monkeypatch, dong_ho):
    monkeypatch.setattr(rate_limiter, "policies", [
        tao_chinh_sach("/auth/login", suc_chua=1),
        tao_chinh_sach("/auth/register", suc_chua=1),
    ])
    return rate_limiter.RateLimiter(path_prefix="/api/v1")

def tao_yeu_cau(path):
    return Request({"type": "http", "method": "POST", "path": "/api/v1" + path, "headers": []})

def test_hai_endpoint_co_han_muc_doc_lap(bo_gioi_han):
    for path in ("/auth/login", "/auth/register"):
        request = tao_yeu_cau(path)
        bo_gioi_han.process(request, rate_limiter.IdentityType.IP, IP_A)
        with pytest.raises(BusinessException) as loi:
            bo_gioi_han.process(request, rate_limiter.IdentityType.IP, IP_A)
        assert loi.value.status_code == 429
        assert loi.value.code == "TOO_MANY_REQUESTS"

def test_bo_qua_endpoint_chua_dang_ky(bo_gioi_han):
    request = tao_yeu_cau("/khong-co-chinh-sach")
    truoc = set(bo_gioi_han.LIMITERS)
    for _ in range(5):
        bo_gioi_han.process(request, rate_limiter.IdentityType.IP, IP_A)
    assert set(bo_gioi_han.LIMITERS) == truoc
    assert all(not limiter.ENTRIES for limiter in bo_gioi_han.LIMITERS.values())
