CREATE TABLE login_attempts (
    email       VARCHAR(512) NOT NULL,
    failures    INT          NOT NULL,
    expires_at  DATETIME(6)  NOT NULL,
    PRIMARY KEY (email),
    INDEX ix_login_attempts_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
