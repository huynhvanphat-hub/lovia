CREATE TABLE IF NOT EXISTS users (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL,
 email VARCHAR(254) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NULL,
 google_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
 auth_provider VARCHAR(8) GENERATED ALWAYS AS
   (CASE WHEN google_id IS NULL THEN 'password' WHEN password_hash IS NULL THEN 'google' ELSE 'both' END) STORED,
 role ENUM('user','admin') NOT NULL DEFAULT 'user',
 avatar_url VARCHAR(2048),
 default_lat DECIMAL(10,7),
 default_lng DECIMAL(10,7),
 partner_id BIGINT UNSIGNED UNIQUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 is_verified BOOLEAN NOT NULL DEFAULT FALSE,
 otp_code CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
 otp_expires_at DATETIME,
 owner_key CHAR(64) NOT NULL UNIQUE,
 FOREIGN KEY (partner_id) REFERENCES users(id) ON DELETE SET NULL,
 CHECK ((default_lat IS NULL AND default_lng IS NULL) OR (default_lat IS NOT NULL AND default_lng IS NOT NULL AND default_lat BETWEEN -90 AND 90 AND default_lng BETWEEN -180 AND 180))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS places (
 id VARCHAR(160) PRIMARY KEY,
 name VARCHAR(160) NOT NULL,
 name_no_accent VARCHAR(160) NOT NULL,
 address VARCHAR(350) NOT NULL,
 lat DECIMAL(10,7) NOT NULL,
 lng DECIMAL(10,7) NOT NULL,
 category VARCHAR(64) NOT NULL DEFAULT 'khac',
 gmap_url VARCHAR(2048) NOT NULL,
 tiktok_url VARCHAR(2048),
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 status ENUM('pending','approved') NOT NULL DEFAULT 'pending',
 alias VARCHAR(250) NOT NULL DEFAULT '',
 owner_key CHAR(64),
 website VARCHAR(2048),
 INDEX place_search(name_no_accent),
 INDEX place_filter(status,category),
 INDEX place_owner(owner_key),
 CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS video_templates (
 id VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 title VARCHAR(160) NOT NULL,
 title_no_accent VARCHAR(160) NOT NULL,
 tags VARCHAR(600) NOT NULL DEFAULT '',
 capcut_url VARCHAR(2048),
 tiktok_url VARCHAR(2048),
 preview_url VARCHAR(2048),
 media_url VARCHAR(2048),
 duration SMALLINT UNSIGNED,
 photo_count SMALLINT UNSIGNED,
 music_name VARCHAR(200),
 music_start DOUBLE NULL DEFAULT 0,
 music_end DOUBLE NULL DEFAULT NULL,
 badge VARCHAR(32) DEFAULT 'Mới',
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 kind ENUM('weekly','admin','shared') NOT NULL DEFAULT 'admin',
 edition DATE,
 sort_order INT,
 metadata JSON,
 edited BOOLEAN NOT NULL DEFAULT FALSE,
 INDEX template_search(title_no_accent),
 INDEX template_feed(is_active,kind,sort_order),
 CHECK (capcut_url IS NOT NULL OR tiktok_url IS NOT NULL),
 CHECK (duration > 0 AND photo_count > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS template_keywords (
 template_id VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 keyword VARCHAR(100) NOT NULL,
 label VARCHAR(100),
 media_url VARCHAR(2048),
 submitted_at TIMESTAMP(3) NULL,
 PRIMARY KEY(template_id,keyword),
 FOREIGN KEY(template_id) REFERENCES video_templates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS community_covers (
 template_id VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 thumbnail_url VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin,
 image MEDIUMBLOB,
 checked_at BIGINT NOT NULL,
 INDEX cover_path(thumbnail_url),
 FOREIGN KEY(template_id) REFERENCES video_templates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS login_sessions (
 token_hash CHAR(64) PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME NOT NULL,
 INDEX token_expiry(expires_at),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pair_invites (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 code_hash CHAR(64) NOT NULL UNIQUE,
 expires_at DATETIME NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS favorites (
 owner_key CHAR(64) NOT NULL,
 template VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(owner_key,template)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS place_reviews (
 place VARCHAR(516) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 owner_key CHAR(64) NOT NULL,
 rating TINYINT NOT NULL,
 comment VARCHAR(600) NOT NULL,
 updated BIGINT NOT NULL,
 PRIMARY KEY(place,owner_key),
 CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS migrations (
 name VARCHAR(100) PRIMARY KEY,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS visibility_requests (
 nonce CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 expires_at BIGINT NOT NULL,
 INDEX visibility_expiry(expires_at)
) ENGINE=InnoDB;
