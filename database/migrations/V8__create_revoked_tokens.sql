-- Thu hồi JWT: logout ghi jti vào revoked_tokens, worker 60 giây xóa dòng đã hết hạn.
CREATE TABLE revoked_tokens (
    jti         VARCHAR(64) NOT NULL,
    expires_at  DATETIME(6) NOT NULL,
    PRIMARY KEY (jti),
    INDEX ix_revoked_tokens_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Đặt lại mật khẩu không biết jti của các token đã cấp, nên tăng token_version của user.
-- Token mang claim "tv" khác giá trị này bị từ chối.
ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0;
