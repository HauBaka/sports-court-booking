from typing import Generator, List, Optional, cast
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import verify_token
from app.models.user import User
from app.models.facility import Facility, Court, Service
from app.services.token_revocation_service import is_token_revoked
from app.core.rate_limiter import IdentityType
# HTTPBearer với auto_error=False để tự xử lý trả về mã lỗi 401 Unauthorized khi thiếu header
security_bearer = HTTPBearer(auto_error=False)


def _revoked_token_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail={"code": "AUTH_TOKEN_INVALID", "message": "Token đã bị thu hồi hoặc không hợp lệ. Vui lòng đăng nhập lại."},
        headers={"WWW-Authenticate": "Bearer"},
    )

def get_current_user(
    request: Request,
    auth_credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    db: Session = Depends(get_db)
) -> User:
    """
    Dependency lấy thông tin người dùng hiện tại từ JWT token trong header Authorization: Bearer.
    
    Quy tắc nghiệp vụ:
    - Thiếu token: Trả về HTTP 401 Unauthorized.
    - Token hết hạn hoặc sai chữ ký: Trả về HTTP 401 Unauthorized.
    - Token đã bị thu hồi (đăng xuất, đặt lại mật khẩu) hoặc thiếu jti: HTTP 401 AUTH_TOKEN_INVALID.
    - Không tìm thấy người dùng: Trả về HTTP 401 Unauthorized.
    - Tài khoản bị vô hiệu hóa (is_active = false): Bị từ chối (HTTP 400 Bad Request).
    """
    if not auth_credentials or not auth_credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Yêu cầu đăng nhập. Thiếu header Authorization: Bearer.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if auth_credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phương thức xác thực không hợp lệ. Yêu cầu Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = auth_credentials.credentials

    try:
        payload = verify_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token đã hết hạn. Vui lòng đăng nhập lại.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except (jwt.InvalidTokenError, Exception):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token không hợp lệ hoặc sai chữ ký.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    jti = payload.get("jti")
    if not jti or is_token_revoked(db, jti):
        raise _revoked_token_error()

    # Lấy định danh user từ payload (hỗ trợ cả sub lẫn user_id)
    user_id = payload.get("sub") or payload.get("user_id")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Payload của token không hợp lệ (thiếu sub/user_id).",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id_int = int(user_id)
    except (ValueError, TypeError):
        user_id_int = user_id

    user = db.query(User).filter(User.id == user_id_int).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Người dùng không tồn tại trong hệ thống.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Đặt lại mật khẩu tăng token_version: token cấp trước đó mang số cũ nên bị từ chối.
    if payload.get("tv", 0) != user.token_version:
        raise _revoked_token_error()

    # Kiểm tra trạng thái kích hoạt của tài khoản
    if not cast(bool, user.is_active):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tài khoản đã bị vô hiệu hóa.",
        )

    request.app.state.rate_limiter.process(request, IdentityType.USER_ID, key=str(user.id))

    return user


def get_optional_current_user(
    auth_credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if auth_credentials is None:
        return None

    try:
        return get_current_user(auth_credentials, db)
    except HTTPException as exc:
        if exc.status_code in (status.HTTP_400_BAD_REQUEST, status.HTTP_401_UNAUTHORIZED):
            return None
        raise


def can_view_inactive_courts(facility: Facility, user: Optional[User]) -> bool:
    return (
        user is not None
        and cast(int, user.id) == cast(int, facility.owner_id)
        and user.has_role("owner")
    )


def require_role(*roles: str):
    """
    Dependency factory kiểm tra vai trò của người dùng hiện tại (RBAC).
    
    Quy tắc:
    - roles: Danh sách vai trò chấp nhận (truyền dạng chữ thường như 'owner', 'admin', 'customer').
    - Khớp không phân biệt hoa thường với bảng roles ('CUSTOMER', 'OWNER', 'ADMIN').
    - Sai vai trò: Trả về HTTP 403 Forbidden.
    """
    normalized_required_roles = [r.strip().lower() for r in roles]

    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        user_roles = [r.name.lower() for r in current_user.roles]
        # Nếu người dùng có ít nhất một vai trò hợp lệ trong danh sách yêu cầu
        has_permission = any(req_role in user_roles for req_role in normalized_required_roles)

        if not has_permission:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Không đủ quyền truy cập. Yêu cầu một trong các vai trò: {', '.join(normalized_required_roles)}.",
            )

        return current_user

    return role_checker


def get_facility_for_owner(
    facility_id: Optional[int] = None,
    id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Facility:
    """
    Dependency kiểm tra quyền chủ sở hữu đối với cơ sở thể thao (Facility).
    Dùng chung cho SCB-83, 88, 93.
    
    Quy tắc:
    - Cơ sở không tồn tại: Trả về HTTP 404 Not Found.
    - Cơ sở thuộc chủ khác (facility.owner_id != current_user.id): Trả về HTTP 403 Forbidden.
    - Hợp lệ: Trả về đối tượng Facility.
    """
    target_id = facility_id if facility_id is not None else id
    if target_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Thiếu ID cơ sở thể thao.",
        )

    facility = db.query(Facility).filter(Facility.id == target_id).first()
    if not facility:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Cơ sở thể thao với ID {target_id} không tồn tại.",
        )

    if cast(int, facility.owner_id) != cast(int, current_user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền quản lý cơ sở thể thao này.",
        )

    return facility


def get_service_for_owner(
    service_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Service:
    """
    Dependency kiểm tra quyền chủ sở hữu đối với dịch vụ (Service) qua cơ sở cha.

    Quy tắc:
    - Dịch vụ không tồn tại: HTTP 404 Not Found.
    - Cơ sở chứa dịch vụ thuộc chủ khác: HTTP 403 Forbidden.
    """
    service = db.query(Service).filter(Service.id == service_id).first()
    if not service:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dịch vụ với ID {service_id} không tồn tại.",
        )

    facility = db.query(Facility).filter(Facility.id == service.facility_id).first()
    if not facility or cast(int, facility.owner_id) != cast(int, current_user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền quản lý dịch vụ này.",
        )

    return service


def get_court_for_owner(
    court_id: Optional[int] = None,
    id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Court:
    """
    Dependency kiểm tra quyền chủ sở hữu đối với sân con (Court).
    Kiểm tra thông qua cơ sở cha (courts.facility_id -> facilities.owner_id).
    Dùng chung cho SCB-83, 88, 93.
    
    Quy tắc:
    - Sân con không tồn tại: Trả về HTTP 404 Not Found.
    - Cơ sở chứa sân con thuộc chủ khác (court.facility.owner_id != current_user.id): Trả về HTTP 403 Forbidden.
    - Hợp lệ: Trả về đối tượng Court.
    """
    target_id = court_id if court_id is not None else id
    if target_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Thiếu ID sân con.",
        )

    court = db.query(Court).filter(Court.id == target_id).first()
    if not court:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Sân con với ID {target_id} không tồn tại.",
        )

    # Lấy cơ sở cha qua relationship hoặc query
    facility = court.facility or db.query(Facility).filter(Facility.id == court.facility_id).first()
    if not facility:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Cơ sở thể thao của sân con này không tồn tại.",
        )

    if cast(int, facility.owner_id) != cast(int, current_user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền quản lý sân con này.",
        )

    return court
