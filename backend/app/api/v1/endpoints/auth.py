import logging
from typing import Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, security_bearer
from app.core.exceptions import BusinessException
from app.core.otp import PURPOSE_REGISTER, PURPOSE_RESET_PASSWORD, request_otp, verify_otp
from app.core.security import create_access_token, hash_password, verify_password, verify_token
from app.models.user import Role, User, UserRole
from app.models.wallet import Wallet
from app.schemas.auth import (
    LoginRequest,
    LoginResponseData,
    OtpRequest,
    PasswordResetRequest,
    UserBrief,
    UserProfileResponseData,
    UserRegisterRequest,
    UserRegisterResponseData,
    WalletBrief,
)
from app.schemas.common import SingleResponse
from app.services.login_attempt_service import begin_login_attempt, clear_login_attempts, record_login_failure
from app.services.token_revocation_service import revoke_token

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=SingleResponse[UserRegisterResponseData],
    summary="Đăng ký tài khoản mới",
    description=(
        "Tạo người dùng mới (customer hoặc owner), phân vai trò và khởi tạo ví nội bộ "
        "với số dư 0 trong một transaction."
    ),
)
def register(
    payload: UserRegisterRequest,
    db: Session = Depends(get_db),
):
    """
    Quy trình đăng ký tài khoản mới:
    1. Kiểm tra tính trùng lặp của Email và Số điện thoại (trả về HTTP 409 nếu trùng).
    2. Kiểm tra otp_code (POST /auth/otp, purpose REGISTER) trước khi tạo bất kỳ bản ghi nào.
    3. Mã hóa mật khẩu bảo mật bằng thuật toán Bcrypt.
    4. Mở Database Transaction nguyên tử:
       - Tạo bản ghi mới trong bảng 'users'.
       - Gán vai trò chỉ định ('CUSTOMER' hoặc 'OWNER') trong bảng 'user_roles'.
       - Khởi tạo ví nội bộ trong bảng 'wallets' với balance = 0.
       - Đánh dấu OTP đã dùng và commit toàn bộ thay đổi.
    5. Nếu có lỗi ở bất kỳ bước nào (ví dụ lỗi tạo ví), toàn bộ transaction sẽ rollback
       và không để lại bản ghi rác nào trong CSDL.
    """
    # 1. Kiểm tra email đã tồn tại
    existing_email = db.query(User).filter(User.email == payload.email).first()
    if existing_email:
        raise BusinessException(
            status_code=status.HTTP_409_CONFLICT,
            code="AUTH_EMAIL_EXISTS",
            message="Email đã được đăng ký bởi tài khoản khác trong hệ thống.",
        )

    # 2. Kiểm tra số điện thoại đã tồn tại
    existing_phone = db.query(User).filter(User.phone == payload.phone).first()
    if existing_phone:
        raise BusinessException(
            status_code=status.HTTP_409_CONFLICT,
            code="AUTH_PHONE_EXISTS",
            message="Số điện thoại đã được đăng ký trong hệ thống.",
        )

    # 3. Kiểm OTP. Sai thì verify_otp commit riêng số lần thử rồi ném 400, chưa tạo bản ghi nào.
    #    Đúng thì mã chỉ được đánh dấu đã dùng, commit cùng transaction tạo user bên dưới.
    verify_otp(db, payload.email, PURPOSE_REGISTER, payload.otp_code)

    # 4. Lấy hoặc tạo vai trò tương ứng trong hệ thống
    target_role_name = payload.role.upper()
    role_record = db.query(Role).filter(Role.name == target_role_name).first()
    if not role_record:
        role_description = (
            "Khách hàng đặt sân" if target_role_name == "CUSTOMER" else "Chủ cơ sở thể thao"
        )
        role_record = Role(name=target_role_name, description=role_description)
        db.add(role_record)
        db.flush()

    # 5. Hash mật khẩu bằng Bcrypt
    password_hash = hash_password(payload.password)

    # 6. Thực thi Transaction nguyên tử
    try:
        new_user = User(
            name=payload.name,
            email=payload.email,
            phone=payload.phone,
            password_hash=password_hash,
            is_active=True,
            is_system=False,
        )
        db.add(new_user)
        db.flush()

        user_role = UserRole(user_id=new_user.id, role_id=role_record.id)
        db.add(user_role)
        db.flush()

        wallet = Wallet(user_id=new_user.id, balance=0)
        db.add(wallet)
        db.flush()

        db.commit()
        db.refresh(new_user)
        db.refresh(wallet)
    except IntegrityError as exc:
        db.rollback()
        err_msg = str(exc.orig) if hasattr(exc, "orig") else str(exc)
        err_lower = err_msg.lower()
        if "email" in err_lower:
            raise BusinessException(
                status_code=status.HTTP_409_CONFLICT,
                code="AUTH_EMAIL_EXISTS",
                message="Email đã được đăng ký bởi tài khoản khác trong hệ thống.",
            )
        elif "phone" in err_lower or "thoại" in err_lower:
            raise BusinessException(
                status_code=status.HTTP_409_CONFLICT,
                code="AUTH_PHONE_EXISTS",
                message="Số điện thoại đã được đăng ký trong hệ thống.",
            )
        raise
    except Exception as exc:
        db.rollback()
        logger.error(f"Error during user registration transaction: {exc}", exc_info=True)
        raise BusinessException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="INTERNAL_SERVER_ERROR",
            message="Đăng ký tài khoản thất bại do lỗi hệ thống.",
        ) from exc

    return SingleResponse(
        success=True,
        message="Đăng ký tài khoản thành công.",
        data=UserRegisterResponseData(
            id=new_user.id,
            name=new_user.name,
            email=new_user.email,
            phone=new_user.phone,
            role=payload.role.lower(),
            wallet_id=wallet.id,
            balance=wallet.balance,
        ),
    )


@router.post(
    "/otp",
    status_code=status.HTTP_200_OK,
    response_model=SingleResponse[None],
    summary="Gửi mã xác thực OTP qua email",
    description="Tạo mã OTP 6 số (hạn 5 phút, gửi lại sau 60 giây) và gửi qua email cho REGISTER hoặc RESET_PASSWORD.",
)
def send_otp(
    payload: OtpRequest,
    db: Session = Depends(get_db),
):
    request_otp(db, payload.email, payload.purpose)
    return SingleResponse(
        success=True,
        message="Mã xác thực OTP đã được gửi đến email của bạn.",
        data=None,
    )


@router.post(
    "/password/reset",
    status_code=status.HTTP_200_OK,
    response_model=SingleResponse[None],
    summary="Đặt lại mật khẩu",
    description="Kiểm mã OTP, đổi mật khẩu và xóa bộ đếm đăng nhập sai trong cùng một transaction.",
)
def reset_password(
    payload: PasswordResetRequest,
    db: Session = Depends(get_db),
):
    """
    1. verify_otp: sai thì commit riêng số lần thử rồi trả 400.
    2. Đúng thì đổi password_hash, tăng token_version (thu hồi mọi token cũ), đánh dấu OTP đã dùng
    và xóa bộ đếm đăng nhập sai trong cùng một commit.
    Email không có tài khoản trả AUTH_OTP_INVALID như mã sai, để không lộ email nào đã đăng ký.
    """
    verify_otp(db, payload.email, PURPOSE_RESET_PASSWORD, payload.otp_code)

    user = db.query(User).filter(User.email == payload.email).first()
    if user is None:
        db.rollback()
        raise BusinessException(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="AUTH_OTP_INVALID",
            message="Mã OTP không chính xác hoặc đã bị hủy.",
        )

    try:
        user.password_hash = hash_password(payload.new_password)
        # Không biết jti của các token đã cấp nên đổi token_version để vô hiệu tất cả.
        user.token_version = (user.token_version or 0) + 1
        clear_login_attempts(db, payload.email)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.error(f"Error during password reset: {exc}", exc_info=True)
        raise BusinessException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="INTERNAL_SERVER_ERROR",
            message="Đặt lại mật khẩu thất bại do lỗi hệ thống.",
        ) from exc

    return SingleResponse(
        success=True,
        message="Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại với mật khẩu mới.",
        data=None,
    )


@router.post(
    "/login",
    status_code=status.HTTP_200_OK,
    response_model=SingleResponse[LoginResponseData],
    summary="Đăng nhập hệ thống",
    description="Xác thực thông tin qua email/mật khẩu, cấp mã Access Token JWT chuẩn HMAC-SHA256.",
    responses={429: {"description": "Đăng nhập bị giới hạn tạm thời theo email."}},
)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    """
    Quy trình đăng nhập:
    - Kiểm tra giới hạn đăng nhập theo email chuẩn hóa trước khi xác thực mật khẩu.
    - So sánh mật khẩu băm Bcrypt.
    - Bảo mật: Nếu sai email hoặc mật khẩu, trả về cùng mã HTTP 401 Unauthorized
      với cùng error code 'AUTH_INVALID_CREDENTIALS' và message 'Email hoặc mật khẩu không chính xác.'.
    - Kiểm tra trạng thái tài khoản: Nếu is_active = False, từ chối với HTTP 400 Bad Request.
    - Tạo JWT Access Token chứa sub=user.id và role, sau đó xóa bộ đếm đăng nhập sai.
    """
    normalized_email = payload.email.strip().lower()
    attempt = begin_login_attempt(db, normalized_email)
    user = db.query(User).filter(User.email == normalized_email).first()

    # Chống enumeration: sai email hay sai mật khẩu đều trả cùng mã lỗi
    if not user or not verify_password(payload.password, user.password_hash):
        record_login_failure(db, attempt)
        raise BusinessException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="AUTH_INVALID_CREDENTIALS",
            message="Email hoặc mật khẩu không chính xác.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Kiểm tra trạng thái hoạt động của tài khoản
    if not user.is_active:
        raise BusinessException(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_REQUEST",
            message="Tài khoản đã bị vô hiệu hóa.",
        )

    user_role = user.role_names[0] if user.role_names else "customer"

    token_payload = {
        "sub": str(user.id),
        "user_id": user.id,
        "email": user.email,
        "role": user_role,
        "roles": user.role_names,
        "tv": user.token_version,
    }
    access_token = create_access_token(data=token_payload)

    response = SingleResponse(
        success=True,
        message="Đăng nhập thành công.",
        data=LoginResponseData(
            access_token=access_token,
            token_type="bearer",
            user=UserBrief(
                id=user.id,
                name=user.name,
                email=user.email,
                role=user_role,
            ),
        ),
    )
    db.delete(attempt)
    db.commit()
    return response


@router.get(
    "/me",
    status_code=status.HTTP_200_OK,
    response_model=SingleResponse[UserProfileResponseData],
    summary="Lấy thông tin hồ sơ & Số dư ví hiện tại",
    description="Trả về thông tin hồ sơ và số dư ví của tài khoản đang đăng nhập.",
)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Lấy thông tin tài khoản hiện tại:
    - Yêu cầu xác thực qua header 'Authorization: Bearer <token>'.
    - Lấy thông tin người dùng và ví nội bộ tương ứng.
    """
    wallet = current_user.wallet
    if not wallet:
        wallet = db.query(Wallet).filter(Wallet.user_id == current_user.id).first()

    wallet_brief: Optional[WalletBrief] = None
    if wallet:
        wallet_brief = WalletBrief(id=wallet.id, balance=wallet.balance)

    user_role = current_user.role_names[0] if current_user.role_names else "customer"

    return SingleResponse(
        success=True,
        message="Lấy thông tin tài khoản thành công.",
        data=UserProfileResponseData(
            id=current_user.id,
            name=current_user.name,
            email=current_user.email,
            phone=current_user.phone,
            role=user_role,
            avatar_url=current_user.avatar_url,
            wallet=wallet_brief,
        ),
    )


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    response_model=SingleResponse[None],
    summary="Đăng xuất hệ thống",
    description="Đăng xuất khỏi hệ thống, trả data: null theo mục 2.1.C của api-conventions.md.",
)
def logout(
    current_user: User = Depends(get_current_user),
    auth_credentials: HTTPAuthorizationCredentials = Depends(security_bearer),
    db: Session = Depends(get_db),
):
    """
    Đăng xuất:
    - Yêu cầu Bearer token hợp lệ.
    - Ghi jti của token vào revoked_tokens; token này bị từ chối từ lúc đó (AUTH_TOKEN_INVALID, 401).
    - Trả về data: null theo quy ước thao tác không trả dữ liệu.
    """
    # get_current_user đã xác thực token nên giải mã lại ở đây không thể lỗi.
    payload = verify_token(auth_credentials.credentials)
    revoke_token(db, payload["jti"], datetime.fromtimestamp(payload["exp"], tz=timezone.utc))
    return SingleResponse(
        success=True,
        message="Đăng xuất thành công.",
        data=None,
    )
